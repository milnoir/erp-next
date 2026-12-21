/* « Options Triplan » (#663): the classic /CRM/triplan-options page. One tab per classic section: the WhatsApp group
   invitation message, the group-trip payment settings (methods, bank transfer handling, single supplement, advances,
   bank details, with the inheritance order beside them), the site variables, the CGV and the legal notices.
   The page reads through triplan_next_triplan_options and saves exactly as the classic page does: the WhatsApp message
   through the classic triplan_wa_group_message (CrmNextTransport), the four other sections as the classic forms, posted
   to their unchanged admin-post handlers with the hidden fields the read gives (action, nonce, return address). Those
   handlers save the whole form (a field left out is deleted), so every classic field is always posted and a field of an
   editable form is never disabled. Back on the page, the flag the handler added says whether it saved; it is then
   removed from the address. Each form keeps its handler's right: without it the section is read-only. ?tab= opens a
   tab and follows it. */
(() => {
  'use strict';
  const ACTION = 'triplan_next_triplan_options';
  const TABS = [['whatsapp', 'WhatsApp', 'fa-brands fa-whatsapp'], ['paiement', 'Paiement', 'fa-solid fa-credit-card'], ['variables', 'Variables du site', 'fa-solid fa-building'],
    ['cgv', 'CGV', 'fa-solid fa-file-signature'], ['mentions-legales', 'Mentions légales', 'fa-solid fa-scale-balanced']];
  // The tabs posted as classic forms: their part of the read.
  const FORMS = {paiement:'payment', variables:'variables', cgv:'terms', 'mentions-legales':'legal'};
  const RICH = {cgv:['triplan_booking_terms_cgv', 'Conditions générales de vente'], 'mentions-legales':['triplan_legal_notice', 'Mentions légales']};
  const SAVED = {payment:'Les options de paiement ont été enregistrées.', variables:'Les variables ont été sauvegardées.', terms:'Les CGV ont été sauvegardées.',
    legal:'Les mentions légales ont été sauvegardées.'};
  const INVALID_ADVANCES = 'Merci de saisir des montants valides pour les avances.';
  const METHODS = [['online', 'Paiement en ligne', 'Paiement sécurisé par carte bancaire.', 'credit-card'], ['transfer', 'Virement bancaire', 'Versement direct vers le compte Triplan.', 'building-columns']];
  const MODES = [['instant', 'Virement instantané', 'Affiche le RIB, bloque la place 10 minutes et exige un justificatif.'],
    ['manual_followup', 'Suivi manuel', 'Ne bloque pas la place et transmet un nouveau lead à l’équipe commerciale.']];
  const BANK = [['bank_name', 'Banque'], ['account_holder', 'Titulaire du compte'], ['rib', 'RIB', 'numeric'], ['iban', 'IBAN'], ['reference_prefix', 'Préfixe de référence']];
  const MESSAGE_MAX = 4000;
  const messages = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Connexion impossible. Réessayez.',
    invalid:'Réponse invalide ou session expirée. Rechargez la page.', denied:'Accès refusé ou session expirée. Rechargez la page.', failed:'Options Triplan indisponibles. Réessayez.',
    incomplete:'Réponse du serveur incomplète.', uncertain:'Résultat de l’enregistrement inconnu. Rechargez la page pour vérifier le message avant de recommencer.'};
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = classes => '<i class="'+classes+'" aria-hidden="true"></i>';
  const text = value => (typeof value === 'string' ? value : value == null ? '' : String(value));
  const safe = value => { try { const url = new URL(value, location.href); return /^https?:$/.test(url.protocol) && url.origin === location.origin ? url.href : ''; } catch { return ''; } };

  /** The classic InvitationMessage::validate(), so a refused message is explained before it is sent; the server checks again. */
  function messageProblem(value, variables) {
    const message = value.trim();
    if (!message || message.length > MESSAGE_MAX || !message.includes('{group_link}')) return 'Le message doit contenir {group_link} et ne pas dépasser 4 000 caractères.';
    for (const [, name] of message.matchAll(/\{([^{}]+)\}/gu)) if (!variables.includes(name)) return 'Variable inconnue : {'+name+'}.';
    return '';
  }

  /** Whether rich text has nothing to show: an empty text brings back the default text on the public site. */
  function blank(html) {
    const box = document.createElement('div');
    box.innerHTML = html;
    return !box.textContent.replace(/[\s ​﻿]/g, '') && !box.querySelector('img, video, audio, iframe, table, hr');
  }

  function mount(host, options = {}) {
    const transport = () => options.transport || window.CrmNextTransport;
    const notice = options.notice || (() => {});
    const confirm = options.confirm || (spec => window.CrmConfirm?.open(spec) ?? Promise.resolve(false));
    const where = () => options.location || window.location;
    const events = new AbortController(), on = (type, handler, target = host) => target.addEventListener(type, handler, {signal:events.signal});
    const baselines = new Map(), touched = new Set(), flash = new Map();
    let data = null, failure = '', tab = '', reading = null, dead = false, sending = '', submitting = '', flagsRead = false;
    const q = selector => host.querySelector(selector);
    const form = key => q('[data-opt-form="'+key+'"]');
    const section = key => (FORMS[key] ? data?.[FORMS[key]] : data?.whatsapp) || {};
    // A classic form posts only to a same-origin address: without one it stays read-only, never posted to this page.
    const editable = key => !!section(key).canEdit && (!FORMS[key] || !!safe(section(key).url));

    // ---- Markup ----
    function head(key, title, copy, name) {
      return '<header class="opt-card-head"><span class="opt-card-icon">'+icon(name)+'</span><div><h2 id="opt-'+key+'-title">'+esc(title)+'</h2><p>'+copy+'</p></div></header>';
    }

    function savebar(key, label, note = '') {
      if (!editable(key)) {
        const who = key === 'paiement' ? 'Votre rôle ne permet pas de modifier le paiement.' : 'Seuls les administrateurs modifient cette section.';
        return '<p class="opt-readonly" role="note">'+icon('fa-solid fa-lock')+'Lecture seule. '+who+'</p>';
      }
      const [tone, line] = flash.get(key) || ['', ''];
      return '<div class="opt-savebar">'+(note ? '<p class="opt-note">'+icon('fa-solid fa-circle-info')+esc(note)+'</p>' : '')
        +'<p class="opt-status" role="status" data-opt-status data-tone="'+tone+'">'+esc(line)+'</p>'
        +'<button type="submit" class="button primary" data-opt-save>'+icon('fa-solid fa-floppy-disk')+'<span>'+esc(label)+'</span></button></div>';
    }

    // The classic form's hidden fields, as the read gives them; none without the right.
    function hidden(key) {
      return Object.entries(section(key).fields || {}).map(([name, value]) => '<input type="hidden" name="'+esc(name)+'" value="'+esc(value)+'">').join('');
    }

    function opening(key) {
      const formKey = FORMS[key], ro = editable(key) ? '' : ' data-opt-readonly';
      if (!formKey) return '<form class="card opt-card" data-opt-form="'+key+'" aria-labelledby="opt-'+key+'-title" novalidate'+ro+'>';
      const action = editable(key) ? ' method="post" action="'+esc(safe(section(key).url))+'"' : '';
      return '<form class="card opt-card" data-opt-form="'+key+'" aria-labelledby="opt-'+key+'-title"'+action+' novalidate'+ro+'>'+hidden(key);
    }

    function whatsappPanel() {
      const wa = data.whatsapp || {}, off = wa.canEdit ? '' : ' disabled';
      const variables = (wa.variables || []).map(item => '<div><dt><code>{'+esc(item.key)+'}</code></dt><dd>'+esc(item.label)+'</dd></div>').join('');
      return opening('whatsapp')+head('whatsapp', 'Message d’invitation au groupe WhatsApp', 'Message copié depuis la fiche lead, à envoyer manuellement.', 'fa-brands fa-whatsapp')
        +'<div class="field opt-field"><label for="opt-wa-message">Texte du message</label><textarea id="opt-wa-message" name="message" rows="8" maxlength="'+MESSAGE_MAX+'" required aria-describedby="opt-wa-variables"'+off+'>'
        +esc(wa.message)+'</textarea><p class="opt-error" id="opt-wa-error" hidden></p></div>'
        +'<dl class="opt-variables" id="opt-wa-variables">'+variables+'</dl>'+savebar('whatsapp', 'Enregistrer le message')+'</form>';
    }

    function choice(type, name, value, checked, title, copy, glyph, off) {
      return '<label class="opt-choice"><input type="'+type+'" name="'+esc(name)+'" value="'+esc(value)+'"'+(checked ? ' checked' : '')+off+'>'
        +(glyph ? '<span class="opt-choice-icon">'+icon('fa-solid fa-'+glyph)+'</span>' : '')+'<span class="opt-choice-copy"><strong>'+esc(title)+'</strong><small>'+esc(copy)+'</small></span></label>';
    }

    function input(id, name, label, value, attributes, hint, off, long = false) {
      return '<div class="field opt-field'+(long ? ' opt-long' : '')+'"><label for="'+id+'">'+esc(label)+'</label><input id="'+id+'" name="'+esc(name)+'" value="'+esc(value)+'" '+attributes+off
        +(hint ? ' aria-describedby="'+id+'-hint">'+'<p class="field-hint" id="'+id+'-hint">'+esc(hint)+'</p>' : '>')+'</div>';
    }

    function paymentPanel() {
      const pay = data.payment || {}, off = editable('paiement') ? '' : ' disabled', methods = pay.methods || [], bank = pay.bank || {};
      // payment_methods[n]: the handler keeps only the values (normaliseMethods()), so it saves the same list as the classic
    // payment_methods[]; the indexed names let the local preview, which keeps one value per name, receive both.
      const steps = [['Édition', 'Un départ peut personnaliser son avance et ses moyens de paiement.'], ['Destination', 'Utilisée lorsqu’aucune personnalisation n’existe sur l’édition.'],
        ['Options globales', 'Valeur de repli commune à tous les voyages de groupe.']];
      const links = [[data.links?.editions, 'Gérer les éditions', 'calendar-days'], [data.links?.destinations, 'Gérer les destinations', 'map-location-dot']]
        .filter(([url]) => safe(url)).map(([url, label, glyph]) => '<a class="button" href="'+esc(safe(url))+'">'+icon('fa-solid fa-'+glyph)+'<span>'+esc(label)+'</span></a>').join('');
      return '<div class="opt-payment">'+opening('paiement')
        +head('paiement', 'Paiement des voyages de groupe', 'Moyens de paiement, avances et coordonnées bancaires appliqués par défaut.', 'fa-solid fa-wallet')
        +'<fieldset class="opt-group"><legend>Moyens de paiement</legend><p class="opt-group-copy">Activez les choix proposés par défaut sur les voyages de groupe.</p><div class="opt-choices">'
        +METHODS.map(([value, title, copy, glyph], index) => choice('checkbox', 'payment_methods['+index+']', value, methods.includes(value), title, copy, glyph, off)).join('')+'</div></fieldset>'
        +'<fieldset class="opt-group"><legend>Traitement du virement bancaire</legend><div class="opt-choices">'
        +MODES.map(([value, title, copy]) => choice('radio', 'bank_transfer_mode', value, pay.transferMode === value, title, copy, '', off)).join('')+'</div></fieldset>'
        +'<fieldset class="opt-group"><legend>Chambre single</legend><p class="opt-group-copy">Un supplément par voyageur, pour l’ensemble du séjour. La demande reste à confirmer auprès de l’hébergement.</p>'
        +'<div class="opt-grid">'+input('opt-single', 'group_trip_single_supplement', 'Supplément par défaut (MAD / séjour)', text(pay.singleSupplement), 'type="number" min="0" step="0.01" inputmode="decimal" placeholder="Tarif à définir"',
          'Les destinations et éditions peuvent définir leur propre montant. Sans tarif, la demande reste indisponible sur le formulaire. Saisissez 0 pour un supplément gratuit.', off, true)+'</div></fieldset>'
        +'<fieldset class="opt-group"><legend>Avances par défaut</legend><p class="opt-group-copy">Ces montants s’appliquent uniquement quand la destination et l’édition n’ont pas de valeur propre.</p><div class="opt-grid">'
        +input('opt-advance', 'avance', 'Avance nationale (Dhs)', text(pay.avance), 'type="number" min="0" step="1" inputmode="numeric" required', 'Dernier niveau d’héritage pour les destinations nationales.', off)
        +input('opt-advance-international', 'avance_international', 'Avance internationale (Dhs)', text(pay.avanceInternational), 'type="number" min="0" step="1" inputmode="numeric"',
          'Laissez vide pour réutiliser automatiquement l’avance nationale.', off)+'</div></fieldset>'
        +'<fieldset class="opt-group"><legend>Coordonnées bancaires</legend><p class="opt-group-copy">Informations affichées au client lorsque le virement instantané est disponible.</p><div class="opt-grid">'
        +BANK.map(([key, label, mode]) => input('opt-bank-'+key.replace(/_/g, '-'), 'bank_transfer['+key+']', label, text(bank[key]), 'type="text" autocomplete="off" spellcheck="false"'+(mode ? ' inputmode="'+mode+'"' : ''),
          key === 'reference_prefix' ? 'Ajouté automatiquement devant la référence de réservation.' : '', off, key === 'rib' || key === 'iban')).join('')+'</div></fieldset>'
        +savebar('paiement', 'Enregistrer les options', 'Les destinations et éditions personnalisées ne seront pas modifiées.')+'</form>'
        +'<aside class="card opt-card opt-inheritance" aria-labelledby="opt-inheritance-title"><header class="opt-card-head"><span class="opt-card-icon">'+icon('fa-solid fa-layer-group')+'</span>'
        +'<div><h2 id="opt-inheritance-title">Ordre d’héritage</h2><p>Le réglage le plus précis a toujours la priorité.</p></div></header>'
        +'<ol class="opt-steps">'+steps.map(([title, copy]) => '<li><strong>'+esc(title)+'</strong><span>'+esc(copy)+'</span></li>').join('')+'</ol>'
        +(links ? '<div class="opt-links">'+links+'</div>' : '')+'</aside></div>';
    }

    function variablesPanel() {
      const off = editable('variables') ? '' : ' disabled';
      return opening('variables')+head('variables', 'Variables du site', 'Coordonnées de l’entreprise reprises automatiquement dans les contenus du site par leur jeton.', 'fa-solid fa-building')
        +(data.variables?.groups || []).map(group => '<fieldset class="opt-group"><legend>'+esc(group.label)+'</legend><div class="opt-grid">'+(group.fields || []).map(field => {
          const id = 'opt-var-'+String(field.key).replace(/[^a-z0-9_]/gi, '').replace(/_/g, '-'), name = 'vars['+field.key+']';
          const control = field.multiline ? '<textarea id="'+id+'" name="'+esc(name)+'" rows="2"'+off+'>'+esc(field.value)+'</textarea>'
            : '<input id="'+id+'" type="text" name="'+esc(name)+'" value="'+esc(field.value)+'"'+off+'>';
          return '<div class="field opt-field'+(field.multiline ? ' opt-wide' : '')+'"><label for="'+id+'"><span>'+esc(field.label)+'</span><code class="opt-token">{{'+esc(field.key)+'}}</code></label>'+control+'</div>';
        }).join('')+'</div></fieldset>').join('')
        +savebar('variables', 'Sauvegarder les variables')+'</form>';
    }

    function richPanel(key) {
      const part = data[FORMS[key]] || {}, [name, label] = RICH[key];
      const copy = key === 'cgv' ? 'Contenu affiché dans la fenêtre CGV de tous les formulaires de réservation. L\'article dont le titre contient « annulation » s\'affiche aussi sur la page Politique d\'annulation.' : 'Contenu de la page publique. Les jetons <code>{{cle}}</code> reprennent les variables du site.';
      // The classic CrmRichEditor::field() markup: the shared rich editor mounts it and fills the hidden textarea.
      return opening(key)+head(key, label, copy, key === 'cgv' ? 'fa-solid fa-file-signature' : 'fa-solid fa-scale-balanced')
        +'<div class="tp-booking-terms-editor__editor crm-rich-field opt-rich" data-booking-terms-editor data-rich-scope="options">'
        +'<textarea name="'+name+'" aria-label="'+esc(label)+'" data-booking-terms-input hidden>'+esc(part.content)+'</textarea>'
        +'<div class="tp-booking-terms-editor__surface" contenteditable="'+(editable(key) ? 'true' : 'false')+'" role="textbox" aria-multiline="true" aria-label="'+esc(label)+'" data-booking-terms-surface>'
        +text(part.content)+'</div></div>'
        +savebar(key, key === 'cgv' ? 'Sauvegarder les CGV' : 'Sauvegarder les mentions légales')+'</form>';
    }

    function render() {
      if (!data) {
        host.innerHTML = failure
          ? '<div class="empty-state opt-error">'+icon('fa-solid fa-triangle-exclamation')+'<strong>Options Triplan indisponibles</strong><p>'+esc(failure)+'</p><button type="button" class="button" data-opt-retry>Réessayer</button></div>'
          : '<div class="opt-loading" role="status" aria-busy="true">Chargement des options…</div>';
        return;
      }
      if (!TABS.some(([key]) => key === tab)) tab = TABS.some(([key]) => key === options.tab) ? options.tab : TABS[0][0];
      const panels = {whatsapp:whatsappPanel, paiement:paymentPanel, variables:variablesPanel, cgv:() => richPanel('cgv'), 'mentions-legales':() => richPanel('mentions-legales')};
      host.innerHTML = '<div class="opt-page"><header class="opt-head"><p class="opt-eyebrow">'+icon('fa-solid fa-sliders')+'Configuration centrale</p><h1>Options Triplan</h1>'
        +'<p>Paiements, informations de l’entreprise et contenus légaux, valables pour tout le site.</p></header>'
        +'<div class="opt-tabs" role="tablist" aria-label="Sections des options">'+TABS.map(([key, label, name]) => '<button type="button" role="tab" id="opt-tab-'+key+'" aria-controls="opt-panel-'+key
          +'" aria-selected="'+(key === tab)+'" tabindex="'+(key === tab ? '0' : '-1')+'" data-opt-tab="'+key+'">'+icon(name)+'<span>'+esc(label)+'</span><span class="opt-dirty" data-opt-dirty hidden>'
          +'<span aria-hidden="true">•</span><span class="visually-hidden">, modifications non enregistrées</span></span></button>').join('')+'</div>'
        +TABS.map(([key]) => '<section class="opt-panel" role="tabpanel" id="opt-panel-'+key+'" aria-labelledby="opt-tab-'+key+'"'+(key === tab ? '' : ' hidden')+'>'+panels[key]()+'</section>').join('')+'</div>';
      baselines.clear(); touched.clear();
      TABS.forEach(([key]) => baselines.set(key, snapshot(key)));
      window.TriplanRichEditor?.init(host);
      keepTabInView();
    }

    // ---- Drafts ----
    // What a form would send, its hidden fields aside. Rich text counts as changed once edited (the editor may
    // rewrite its markup when it starts).
    function snapshot(key) {
      const node = form(key);
      if (!node || RICH[key]) return '';
      const values = [];
      node.querySelectorAll('input:not([type="hidden"]), textarea, select').forEach(field => {
        if ((field.type === 'checkbox' || field.type === 'radio') && !field.checked) return;
        values.push([field.name, field.value]);
      });
      return JSON.stringify(values);
    }

    const dirty = key => editable(key) && (RICH[key] ? touched.has(key) : snapshot(key) !== baselines.get(key));

    function status(key, line, tone = '') {
      const node = form(key)?.querySelector('[data-opt-status]');
      if (node) { node.textContent = line; node.dataset.tone = tone; }
    }

    function mark(key) {
      const changed = dirty(key);
      const marker = q('[data-opt-tab="'+key+'"] [data-opt-dirty]');
      if (marker) marker.hidden = !changed;
      if (sending === key || submitting === key) return;
      if (changed) { flash.delete(key); status(key, 'Modifications non enregistrées.', 'warn'); }
      else if (q('[data-opt-form="'+key+'"] [data-opt-status]')?.dataset.tone === 'warn') status(key, '');
    }

    // ---- Tabs ----
    function keepTabInView() {
      const current = q('[data-opt-tab][aria-selected="true"]'), bar = q('.opt-tabs');
      if (current && bar && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = Math.max(0, current.offsetLeft - (bar.clientWidth - current.offsetWidth) / 2);
    }

    // Tabs only show or hide their panel: what was typed in another tab stays there.
    function show(next, focus = false) {
      if (!TABS.some(([key]) => key === next)) return;
      tab = next;
      host.querySelectorAll('[data-opt-tab]').forEach(button => { const open = button.dataset.optTab === tab; button.setAttribute('aria-selected', String(open)); button.tabIndex = open ? 0 : -1; });
      host.querySelectorAll('.opt-panel').forEach(panel => { panel.hidden = panel.id !== 'opt-panel-'+tab; });
      try { const url = new URL(where().href); url.searchParams.set('tab', tab); history.replaceState(history.state, '', url); } catch {}
      keepTabInView();
      if (focus) q('[data-opt-tab="'+tab+'"]')?.focus();
    }

    // ---- Back from a classic save: the handler's flag, then the address without it ----
    function readFlags() {
      if (flagsRead) return;
      flagsRead = true;
      let url;
      try { url = new URL(where().href); } catch { return; }
      let opened = '';
      for (const [key, part] of Object.entries(FORMS)) {
        const entry = data[part] || {};
        if (entry.saved && url.searchParams.get(entry.saved) === '1') { flash.set(key, ['success', SAVED[part]]); opened = key; }
        if (entry.error && url.searchParams.has(entry.error)) { flash.set(key, ['danger', INVALID_ADVANCES]); opened = key; }
        [entry.saved, entry.error].filter(Boolean).forEach(name => url.searchParams.delete(name));
      }
      if (!opened) return;
      tab = opened;
      url.searchParams.set('tab', opened);
      try { history.replaceState(history.state, '', url); } catch {}
      const [tone, line] = flash.get(opened);
      notice(line, tone === 'danger' ? 'error' : 'success');
    }

    async function load() {
      reading?.abort(); reading = new AbortController();
      const signal = reading.signal;
      failure = ''; if (!data) render();
      try {
        const next = await transport().read(ACTION, {operation:'read'}, signal, 'POST', {object:true, messages});
        if (dead || signal.aborted) return;
        data = next;
        readFlags();
      } catch (error) {
        if (error.name === 'AbortError' || dead) return;
        data = null; failure = error.message;
      }
      render();
    }

    // ---- Saves ----
    function messageError(line) {
      const field = q('#opt-wa-message'), box = q('#opt-wa-error');
      if (!field || !box) return;
      box.textContent = line; box.hidden = !line;
      if (line) { field.setAttribute('aria-invalid', 'true'); field.setAttribute('aria-describedby', 'opt-wa-error opt-wa-variables'); field.focus(); }
      else { field.removeAttribute('aria-invalid'); field.setAttribute('aria-describedby', 'opt-wa-variables'); }
    }

    function busy(key, on, label = 'Enregistrement…') {
      const button = form(key)?.querySelector('[data-opt-save]');
      if (!button) return;
      // The button stays focusable while busy (aria-disabled): the focus stays where the user acted.
      button.toggleAttribute('aria-busy', on);
      if (on) button.setAttribute('aria-disabled', 'true'); else button.removeAttribute('aria-disabled');
      button.querySelector('i').className = on ? 'fa-solid fa-spinner fa-spin' : 'fa-solid fa-floppy-disk';
      if (on) { button.dataset.label = button.querySelector('span').textContent; button.querySelector('span').textContent = label; }
      else if (button.dataset.label) button.querySelector('span').textContent = button.dataset.label;
    }

    async function saveMessage() {
      if (sending || submitting || !editable('whatsapp')) return;
      const field = q('#opt-wa-message'), problem = messageProblem(field.value, (data.whatsapp.variables || []).map(item => item.key));
      messageError(problem);
      if (problem) { status('whatsapp', problem, 'danger'); return; }
      sending = 'whatsapp'; busy('whatsapp', true); status('whatsapp', 'Enregistrement…');
      try {
        const saved = await transport().read('triplan_wa_group_message', {message:field.value}, undefined, 'POST', {write:true, object:true, messages});
        if (dead) return;
        data.whatsapp.message = text(saved.message);
        field.value = data.whatsapp.message;
        baselines.set('whatsapp', snapshot('whatsapp'));
        sending = ''; busy('whatsapp', false); mark('whatsapp');
        status('whatsapp', 'Message enregistré.', 'success'); notice('Message enregistré.', 'success');
      } catch (error) {
        if (dead) return;
        sending = ''; busy('whatsapp', false); mark('whatsapp');
        if (error.status === 422) messageError(error.message);
        status('whatsapp', error.message, 'danger'); notice(error.message, 'error');
      }
    }

    // A classic form: checked here as the browser would, then posted as the classic page posts it. The page reloads.
    async function submit(key) {
      const node = form(key);
      if (!node || sending || submitting || !editable(key)) return;
      if (!node.reportValidity()) return;
      if (RICH[key]) {
        const surface = node.querySelector('[data-booking-terms-surface]'), field = node.querySelector('[data-booking-terms-input]'), editor = window.TriplanRichEditor;
        if (editor?.isUploading?.(surface)) { status(key, 'Attendez la fin de l’ajout de l’image.', 'warn'); return; }
        let html = null;
        try { html = editor ? editor.getContent(surface) : surface.innerHTML; } catch {}
        if (typeof html !== 'string') { status(key, 'Le texte n’a pas pu être lu. Rechargez la page avant d’enregistrer.', 'danger'); return; }
        field.value = html.trim();
        if (blank(field.value) && !await confirm({title:'Rétablir le texte par défaut ?', message:'Le texte est vide : le site affichera de nouveau le texte par défaut.',
          confirmLabel:'Enregistrer', cancelLabel:'Annuler', danger:true})) return;
      }
      const others = TABS.filter(([other]) => other !== key && dirty(other)).map(([, label]) => label);
      if (others.length && !await confirm({title:'Enregistrer cet onglet seulement ?', message:'L’enregistrement recharge la page. Les modifications non enregistrées de « '+others.join(' », « ')+' » seront perdues.',
        confirmLabel:'Enregistrer quand même', cancelLabel:'Annuler'})) return;
      if (dead || submitting || !node.isConnected) return;
      submitting = key; busy(key, true); status(key, 'Enregistrement…');
      // submit() skips the submit event: the rich editor's own copy into the textarea was done above.
      (options.post || (target => target.submit()))(node);
    }

    // ---- Events ----
    on('click', event => {
      const control = event.target.closest('button');
      if (!control || !host.contains(control)) return;
      if (control.matches('[data-opt-retry]')) { void load(); return; }
      if (control.matches('[data-opt-tab]')) show(control.dataset.optTab);
    });
    on('keydown', event => {
      const current = event.target.closest?.('[data-opt-tab]');
      if (!current || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const keys = TABS.map(([key]) => key), index = keys.indexOf(current.dataset.optTab);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? keys.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + keys.length) % keys.length;
      show(keys[next], true);
    });
    on('submit', event => {
      const node = event.target.closest?.('[data-opt-form]');
      if (!node) return;
      event.preventDefault();
      const key = node.dataset.optForm;
      if (key === 'whatsapp') void saveMessage(); else void submit(key);
    });
    const changed = event => {
      const key = event.target.closest?.('[data-opt-form]')?.dataset.optForm;
      if (!key) return;
      if (RICH[key] && event.target.closest('[data-booking-terms-editor]')) touched.add(key);
      if (key === 'whatsapp' && event.target.id === 'opt-wa-message' && event.target.getAttribute('aria-invalid')) messageError('');
      mark(key);
    };
    on('input', changed);
    on('change', changed);
    on('beforeunload', event => { if (!submitting && TABS.some(([key]) => dirty(key))) { event.preventDefault(); event.returnValue = ''; } }, window);
    // Back to this page from the browser cache after a post: the form is usable again.
    on('pageshow', event => { if (event.persisted && submitting) { const key = submitting; submitting = ''; busy(key, false); status(key, ''); mark(key); } }, window);

    const ready = load();
    return {ready, busy:() => !!sending || !!submitting, dirty:() => !!data && TABS.some(([key]) => dirty(key)),
      destroy() { dead = true; events.abort(); reading?.abort(); }};
  }

  window.TriplanNextTriplanOptions = {mount, messageProblem};
})();
