/* « Marketing › Audiences » (#963): the saved audiences, the criteria of the one open, and the preview of who each
   channel would really reach (suppression list, consent and topic, weekly cap, one message per address). All over
   triplan_marketing_audiences; the server evaluates every number. Without « Préparer une campagne » the page only
   reads. The criteria form is drawn once per opened audience, so the preview and a save never redraw a draft.
   Fixed lists: a new one is imported from pasted text or a file (read on the server, never kept); « Figer » freezes
   the contacts of a saved dynamic audience; either keeps only its exclusions. */
(() => {
  'use strict';
  const ACTION = 'triplan_marketing_audiences';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = (name, family = 'solid') => '<i class="fa-'+family+' fa-'+name+'" aria-hidden="true"></i>';
  const number = value => new Intl.NumberFormat('fr-FR').format(Number(value) || 0);
  const day = value => { const date = new Date(value); return value && !Number.isNaN(date.getTime()) ? date.toLocaleDateString('fr-FR', {day:'2-digit', month:'2-digit', year:'numeric'}) : ''; };
  const plural = (count, one, many) => number(count)+' '+(Number(count) > 1 ? many : one);
  const LEADS = [['kinds', 'Produit'], ['destinations', 'Destination'], ['activities', 'Activité'], ['editions', 'Édition'], ['statuses', 'Statut de la demande'], ['payments', 'Paiement'], ['origins', 'Origine de la demande']];
  const CONTACTS = [['cities', 'Ville'], ['consent', 'Consentement']];
  const TRIP = [['', 'Indifférent'], ['within', 'Dans les derniers mois'], ['before', 'Il y a plus de'], ['never', 'Jamais parti']];
  const ENGAGEMENT = [['', 'Indifférent'], ['within', 'Dans les derniers jours'], ['not_within', 'Pas depuis']];
  const TYPES = [['dynamic', 'Dynamique', 'Recalculée à chaque utilisation, d’après des critères.'], ['fixed', 'Liste importée', 'Des adresses email ou des numéros, collés ou dans un fichier.']];
  const blank = () => ({leads:{kinds:[], destinations:[], activities:[], editions:[], statuses:[], payments:[], origins:[], score:0},
    contacts:{cities:[], consent:[], last_trip:{mode:'', months:0}, last_click:{mode:'', days:0}, last_reply:{mode:'', days:0}, interest:{destinations:[], near:[]}}, exclude:{editions:[]}});
  const PREVIEW_DELAY = 450;
  const FILE_MAX = 2000000;

  async function call(operation, signal, fields = {}) {
    const config = window.TriplanNextConfig || {}, url = new URL(config.ajaxUrl || '', location.href);
    if (!config.ajaxUrl || !config.nonce || url.origin !== location.origin) throw Error('Session indisponible. Reconnectez-vous.');
    let response, result;
    try {
      response = await fetch(url.href, {method:'POST', credentials:'same-origin', cache:'no-store', signal, body:new URLSearchParams({...fields, action:ACTION, nonce:config.nonce, operation})});
      result = await response.json();
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw Error('Audiences indisponibles. Réessayez.');
    }
    if (!response.ok || result?.success !== true || !result.data || typeof result.data !== 'object') throw Error(result?.data?.message || 'Action impossible. Réessayez.');
    return result.data;
  }

  function mount(host, options = {}) {
    const notice = options.notice || (() => {});
    const confirm = options.confirm || (spec => window.CrmConfirm.open(spec));
    const request = options.request || call;
    const config = window.TriplanNextConfig || {};
    const events = new AbortController(), signal = events.signal;
    let audiences = [], canPrepare = false, weeklyCap = 2, choices = {}, current = null, draft = null, saved = '', busy = '', error = '';
    let preview = null, previewError = '', previewing = false, topic = '', timer = 0, pending = null;

    host.innerHTML = '<div class="audiences-page"><div class="audiences" aria-busy="true">'
      +'<aside class="card audience-list" aria-labelledby="audience-list-title"><span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span></aside>'
      +'<section class="card audience-editor" aria-label="Critères de l’audience"><span class="skeleton-bar"></span><span class="skeleton-bar"></span></section>'
      +'<section class="card audience-preview" aria-labelledby="audience-preview-title"><span class="skeleton-bar"></span><span class="skeleton-bar"></span></section></div></div>';
    const page = host.querySelector('.audiences'), list = page.querySelector('.audience-list'), editor = page.querySelector('.audience-editor'), panel = page.querySelector('.audience-preview');

    const snapshot = () => JSON.stringify({name:draft?.name.trim() || '', rules:draft?.rules || null, type:draft?.type || '', list:draft?.list || ''});
    const dirty = () => !!draft && snapshot() !== saved;
    // A new imported list: its addresses are read from the text until it is saved.
    const importing = () => !current && draft?.type === 'fixed';
    const label = (field, value) => (choices[field] || []).find(option => String(option.value) === String(value))?.label || '#'+value;
    const field = name => ['statuses', 'kinds', 'payments', 'destinations', 'activities', 'editions', 'origins'].includes(name) ? 'leads' : 'contacts';

    function summary(item) {
      const rules = item.rules, parts = [];
      if (item.kind === 'fixed') parts.push(item.origin?.type === 'snapshot' ? 'Figée depuis « '+(item.origin.audience_name || 'une audience')+' »' : 'Liste importée'+(item.origin?.file ? ' · '+item.origin.file : ''));
      for (const [name] of LEADS) for (const value of rules.leads[name]) parts.push(label(name, value));
      if (rules.leads.score) parts.push('Score au moins '+rules.leads.score);
      for (const value of rules.contacts.cities) parts.push(value);
      for (const value of rules.contacts.consent) parts.push('Consentement '+label('channels', value));
      const interest = rules.contacts.interest;
      if (interest.destinations.length) parts.push('Intéressés par '+interest.destinations.map(value => label('destinations', value)).join(', '));
      if (interest.near.length) parts.push('Anciens voyageurs de '+plural(interest.near.length, 'destination', 'destinations'));
      const trip = rules.contacts.last_trip;
      if (trip.mode === 'never') parts.push('Jamais parti');
      else if (trip.mode) parts.push((trip.mode === 'within' ? 'Voyage depuis ' : 'Pas de voyage depuis ')+trip.months+' mois');
      for (const [key, what] of [['last_click', 'clic'], ['last_reply', 'réponse']]) {
        const rule = rules.contacts[key];
        if (rule?.mode) parts.push((rule.mode === 'within' ? what[0].toUpperCase()+what.slice(1)+' depuis ' : 'Pas de '+what+' depuis ')+rule.days+' j');
      }
      if (rules.exclude.editions.length) parts.push('Sans les inscrits de '+plural(rules.exclude.editions.length, 'édition', 'éditions'));
      if (!parts.length) return 'Tous les contacts';
      return parts.slice(0, 3).join(' · ')+(parts.length > 3 ? ' · +'+(parts.length - 3) : '');
    }

    function renderList() {
      const open = current?.id || 0;
      list.innerHTML = '<div class="audience-list-head"><h3 id="audience-list-title">Audiences <span class="count">'+audiences.length+'</span></h3>'
        +(canPrepare ? '<button type="button" class="button compact" data-audience="new"'+(busy ? ' disabled' : '')+'>'+icon('plus')+'<span>Nouvelle</span></button>' : '')+'</div>'
        +(audiences.length ? '<ul class="audience-items">'+audiences.map(item => '<li><button type="button" class="audience-item'+(item.id === open ? ' is-open' : '')+'" data-audience-open="'+item.id+'"'
          +(item.id === open ? ' aria-current="true"' : '')+'><span class="audience-item-name">'+esc(item.name)+'</span><span class="audience-item-rules">'+esc(summary(item))+'</span>'
          +'<span class="audience-item-meta">'+(item.count === null ? 'Non compté' : plural(item.count, 'contact', 'contacts'))+(item.counted_at ? ' · le '+esc(day(item.counted_at)) : '')+'</span></button></li>').join('')+'</ul>'
          : '<p class="audience-empty">Aucune audience.'+(canPrepare ? ' Créez la première avec « Nouvelle ».' : '')+'</p>');
    }

    function select(name, values, text, attributes = '', none = 'Tous') {
      const options = [...(choices[name] || [])];
      for (const value of values) if (!options.some(option => String(option.value) === String(value))) options.push({value, label:'#'+value});
      return '<label class="field">'+esc(text)+'<select multiple data-placeholder="'+none+'" data-rule="'+name+'"'+attributes+'>'
        +options.map(option => '<option value="'+esc(option.value)+'"'+(values.map(String).includes(String(option.value)) ? ' selected' : '')+'>'+esc(option.label)+'</option>').join('')+'</select></label>';
    }

    // Where a fixed list came from: an import or a snapshot (« Figer »).
    function origin(item) {
      const from = item?.origin || {}, by = item?.created_by ? ' par '+item.created_by : '';
      if (from.type === 'snapshot') return 'Figée le '+day(item.created_at)+by+' depuis « '+(from.audience_name || 'une audience')+' ».';
      return 'Importée le '+day(item?.created_at)+(from.file ? ' depuis '+from.file : '')+by+' : '+plural(from.matched, 'adresse reconnue', 'adresses reconnues')+' sur '+number(from.addresses)
        +(from.unknown ? ', '+plural(from.unknown, 'inconnue', 'inconnues') : '')
        +(from.undeliverable ? ', '+plural(from.undeliverable, 'sans messagerie', 'sans messagerie') : '')+'.';
    }

    function renderEditor() {
      window.PrototypeControls?.release?.(editor);
      if (!draft) {
        editor.innerHTML = '<p class="audience-empty">'+(canPrepare ? 'Choisissez une audience ou créez-en une.' : 'Aucune audience à afficher.')+'</p>';
        return;
      }
      const lock = canPrepare ? '' : ' disabled', rules = draft.rules, trip = rules.contacts.last_trip;
      const engagement = (key, text) => {
        const rule = rules.contacts[key] || {mode:'', days:0};
        return '<div class="audience-trip"><label class="field">'+text+'<select data-engagement="'+key+'"'+lock+'>'+ENGAGEMENT.map(([value, name]) => '<option value="'+value+'"'+(rule.mode === value ? ' selected' : '')+'>'+name+'</option>').join('')+'</select></label>'
          +'<label class="field audience-months"'+(rule.mode ? '' : ' hidden')+'>Jours<input type="number" inputmode="numeric" min="1" max="365" data-engagement-days="'+key+'" value="'+(rule.days || 30)+'"'+lock+'></label></div>';
      };
      let body;
      if (importing()) {
        body = '<fieldset class="audience-group"><legend>Liste</legend>'
          +'<label class="field">Adresses email ou numéros<textarea data-import-list rows="6" spellcheck="false" placeholder="nadia@exemple.com&#10;06 12 34 56 78">'+esc(draft.list)+'</textarea></label>'
          +'<div class="audience-file"><label class="button compact"><input type="file" class="sr-only" accept=".csv,.txt,text/csv,text/plain" data-import-file>'+icon('file-import')+'<span>Choisir un fichier</span></label>'
          +'<span class="audience-meta" data-import-file-name>'+esc(draft.file || 'CSV ou texte, 2 Mo au plus')+'</span></div>'
          +'<p class="audience-hint">Les adresses email et les numéros (+212…, 06…) sont reconnus ; le reste est ignoré. Seuls les contacts déjà dans le CRM entrent dans la liste. Le texte n’est pas conservé.</p></fieldset>';
      } else if (draft.type === 'fixed') {
        body = '<p class="audience-origin">'+icon('snowflake')+'<span>'+esc(origin(current))+' Ses membres ne changent plus ; les exclusions s’appliquent à chaque utilisation.</span></p>';
      } else {
        body = '<fieldset class="audience-group"><legend>Demandes</legend><p class="audience-hint">Une même demande doit remplir tous les critères choisis.</p><div class="audience-fields">'
          +LEADS.map(([name, text]) => select(name, rules.leads[name], text, lock)).join('')
          +'<label class="field">Score au moins<input type="number" inputmode="numeric" min="1" max="100" step="1" placeholder="Indifférent" data-lead-score value="'+(rules.leads.score || '')+'"'+lock+'></label></div>'
          +'<p class="audience-hint">Score de 0 à 100 : plus il est haut, plus une demande en attente a de chances d’être payée. Une demande payée, annulée ou passée n’en a pas.</p></fieldset>'
          +'<fieldset class="audience-group"><legend>Contacts</legend><div class="audience-fields">'
          +select('cities', rules.contacts.cities, 'Ville', lock)+select('channels', rules.contacts.consent, 'Consentement', ' data-rule-key="consent"'+lock)
          +'<div class="audience-trip"><label class="field">Dernier voyage<select data-trip-mode'+lock+'>'+TRIP.map(([value, text]) => '<option value="'+value+'"'+(trip.mode === value ? ' selected' : '')+'>'+text+'</option>').join('')+'</select></label>'
          +'<label class="field audience-months"'+(['within', 'before'].includes(trip.mode) ? '' : ' hidden')+'>Mois<input type="number" inputmode="numeric" min="1" max="120" data-trip-months value="'+(trip.months || 12)+'"'+lock+'></label></div>'
          +engagement('last_click', 'Dernier clic')+engagement('last_reply', 'Dernière réponse')
          +select('destinations', rules.contacts.interest.destinations, 'Intéressés par la destination', ' data-rule-key="interest"'+lock, 'Indifférent')
          +select('destinations', rules.contacts.interest.near, 'Ou déjà partis vers', ' data-rule-key="near"'+lock, 'Indifférent')
          +'</div><p class="audience-hint">Intéressés : un favori, une demande ou une liste d’attente. Qui a déjà réservé la destination ou y est allé est retiré.</p><p class="audience-hint">Dernier clic : sur un lien d’un email envoyé. Dernière réponse : un message reçu de la personne.</p></fieldset>';
      }
      editor.innerHTML = '<form class="audience-form" data-audience-form novalidate>'
        +'<label class="field audience-name">Nom de l’audience<input name="name" maxlength="120" required value="'+esc(draft.name)+'" autocomplete="off"'+lock+'></label>'
        +(canPrepare ? '' : '<p class="audience-note">'+icon('lock')+'<span>Lecture seule : préparer une audience demande le droit « Préparer une campagne ».</span></p>')
        +(!current && canPrepare ? '<fieldset class="audience-group"><legend>Type</legend><div class="audience-types">'+TYPES.map(([value, text, detail]) => '<label class="audience-type"><input type="radio" name="audience-type" value="'+value+'"'
          +(draft.type === value ? ' checked' : '')+'><span><strong>'+text+'</strong><small>'+detail+'</small></span></label>').join('')+'</div></fieldset>' : '')
        +body
        +'<fieldset class="audience-group"><legend>Exclusions</legend><div class="audience-fields">'+select('editions', rules.exclude.editions, 'Déjà inscrits à l’édition', ' data-rule-key="exclude"'+lock)+'</div>'
        +'<p class="audience-hint">Toujours exclus : les contacts en liste noire. Sur chaque canal, l’aperçu retire aussi la liste de suppression, les personnes sans consentement et celles qui ont reçu '+plural(weeklyCap, 'message', 'messages')+' cette semaine ; par email, celles sans clic ni nouveau consentement depuis 6 mois.</p></fieldset>'
        +'<div class="audience-actions" data-audience-actions></div></form>';
      window.PrototypeControls?.enhance?.(editor);
      renderActions();
    }

    function renderActions() {
      const actions = editor.querySelector('[data-audience-actions]');
      if (!actions) return;
      actions.innerHTML = (error ? '<p class="audience-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(error)+'</span></p>' : '')
        +(canPrepare ? '<div class="audience-buttons">'+(current ? '<button type="button" class="button is-danger" data-audience="delete"'+(busy ? ' disabled' : '')+'>'+icon('trash')+'<span>'+(busy === 'delete' ? 'Suppression…' : 'Supprimer')+'</span></button>' : '')
          +'<span class="audience-buttons-end">'
          // « Figer » freezes the saved criteria: unsaved changes must be saved first.
          +(current?.kind === 'dynamic' ? '<button type="button" class="button" data-audience="snapshot"'+(busy || dirty() ? ' aria-disabled="true"' : '')+' title="Créer une liste figée avec les contacts actuels">'
            +icon('snowflake')+'<span>'+(busy === 'snapshot' ? 'Création…' : 'Figer')+'</span></button>' : '')
          // aria-disabled, not disabled: the button keeps the keyboard focus once saved.
          +'<button type="submit" class="button primary"'+(busy || !dirty() ? ' aria-disabled="true"' : '')+'>'+icon(importing() ? 'file-import' : 'floppy-disk')+'<span>'
          +(busy === 'save' ? 'Enregistrement…' : importing() ? 'Créer la liste' : 'Enregistrer')+'</span></button></span></div>' : '')
        +(current?.updated_at ? '<p class="audience-meta">Modifiée le '+esc(day(current.updated_at))+(current.updated_by ? ' par '+esc(current.updated_by) : '')+'</p>' : '');
    }

    // The head (and its « Thème » choice) is drawn once: only the figures below it change.
    function renderPreviewHead() {
      panel.innerHTML = '<div class="audience-preview-head"><h3 id="audience-preview-title">Aperçu</h3><label class="field audience-topic">Thème'
        +'<select data-preview-topic data-placeholder="Tous les thèmes"><option value="">Tous les thèmes</option>'
        +(choices.topics || []).map(option => '<option value="'+esc(option.value)+'">'+esc(option.label)+'</option>').join('')+'</select></label></div>'
        +'<div class="audience-preview-body" data-preview-body></div><p class="sr-only" role="status" data-preview-status></p>';
      window.PrototypeControls?.enhance?.(panel);
    }

    function renderPreview() {
      const body = panel.querySelector('[data-preview-body]');
      if (!body) return;
      body.classList.toggle('is-stale', previewing && !!preview);
      if (!draft) { body.innerHTML = '<p class="audience-empty">Aucune audience ouverte.</p>'; return; }
      if (previewError && !preview) {
        body.innerHTML = '<p class="audience-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(previewError)+'</span></p><button type="button" class="button" data-audience="preview">'+icon('rotate-right')+'<span>Réessayer</span></button>';
        return;
      }
      if (!preview) { body.innerHTML = '<span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span>'; return; }
      // Screen readers hear the totals only, once they are fresh.
      const status = panel.querySelector('[data-preview-status]');
      if (status && !previewing) status.textContent = plural(preview.count, 'contact', 'contacts')+', '+number(preview.channels.email?.count)+' joignables par email, '+number(preview.channels.whatsapp?.count)+' sur WhatsApp.';
      const channel = (key, text) => {
        const data = preview.channels[key] || {count:0, reasons:[]};
        return '<div class="audience-channel"><h4>'+icon(key === 'email' ? 'envelope' : 'whatsapp', key === 'email' ? 'solid' : 'brands')+'<span>'+text+'</span><strong>'+number(data.count)+'</strong></h4>'
          +(data.reasons.length ? '<ul>'+data.reasons.map(row => '<li><span>'+esc(row.label)+'</span><span>'+number(row.count)+'</span></li>').join('')+'</ul>' : '')+'</div>';
      };
      const excluded = [];
      if (preview.excluded.blacklist) excluded.push(plural(preview.excluded.blacklist, 'contact en liste noire', 'contacts en liste noire'));
      if (preview.excluded.editions) excluded.push(plural(preview.excluded.editions, 'déjà inscrit', 'déjà inscrits'));
      if (preview.excluded.gone) excluded.push(plural(preview.excluded.gone, 'supprimé du CRM depuis', 'supprimés du CRM depuis'));
      const base = config.baseUrl || '/CRM/', found = preview.import;
      // A new imported list: what the text gave, before the contacts it makes.
      const imported = !found ? '' : !found.addresses ? '<p class="audience-meta">Aucune adresse email ni numéro trouvé pour l’instant.</p>'
        : '<div class="audience-import"><p class="audience-reach">'+plural(found.matched, 'adresse reconnue', 'adresses reconnues')+' sur '+number(found.addresses)+'</p>'
          +(found.unknown || found.shared || found.undeliverable ? '<ul>'+(found.unknown ? '<li><span>Sans contact dans le CRM</span><span>'+number(found.unknown)+'</span></li>' : '')
            +(found.shared ? '<li><span>Partagées par plusieurs contacts</span><span>'+number(found.shared)+'</span></li>' : '')
            +(found.undeliverable ? '<li><span>Domaine sans messagerie</span><span>'+number(found.undeliverable)+'</span></li>' : '')+'</ul>' : '')
          +(found.unknown_sample?.length ? '<p class="audience-meta">Inconnues : '+esc(found.unknown_sample.join(', '))+(found.unknown > found.unknown_sample.length ? '…' : '')+'</p>' : '')
          +(found.undeliverable_sample?.length ? '<p class="audience-meta">Sans messagerie : '+esc(found.undeliverable_sample.join(', '))+(found.undeliverable > found.undeliverable_sample.length ? '…' : '')+'</p>' : '')+'</div>';
      body.innerHTML = imported+'<div class="audience-total"><strong>'+number(preview.count)+'</strong><span>'+(preview.count > 1 ? 'contacts' : 'contact')+'</span></div>'
        +(excluded.length ? '<p class="audience-meta">Exclus : '+esc(excluded.join(' · '))+'</p>' : '')
        +'<p class="audience-reach">'+plural(preview.reachable, 'personne joignable', 'personnes joignables')+' sur au moins un canal</p>'
        +channel('email', 'Joignables par email')+channel('whatsapp', 'Joignables sur WhatsApp')
        +(previewError ? '<p class="audience-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(previewError)+'</span></p>' : '')
        +(preview.sample.length ? '<div class="audience-sample"><h4>Derniers contacts de l’audience</h4><ul>'+preview.sample.map(row => '<li><a href="'+esc(base+'contacts/?contact_id='+row.id)+'">'+esc(row.name || 'Contact #'+row.id)+'</a>'
          +'<span class="audience-sample-city">'+esc(row.city)+'</span><span class="audience-sample-reach">'
          +(row.email ? '<span title="Joignable par email">'+icon('envelope')+'<span class="sr-only">Email</span></span>' : '')
          +(row.whatsapp ? '<span title="Joignable sur WhatsApp">'+icon('whatsapp', 'brands')+'<span class="sr-only">WhatsApp</span></span>' : '')+'</span></li>').join('')+'</ul></div>' : '');
    }

    function schedulePreview(now = false) {
      clearTimeout(timer);
      if (!draft) return;
      previewing = true;
      panel.querySelector('[data-preview-body]')?.classList.toggle('is-stale', !!preview);
      timer = setTimeout(() => void runPreview(), now ? 0 : PREVIEW_DELAY);
    }

    async function runPreview() {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      signal.addEventListener('abort', () => controller.abort(), {once:true});
      try {
        const result = await request('preview', controller.signal, {rules:JSON.stringify(draft.rules), topic, id:String(current?.id || ''), type:draft.type, list:importing() ? draft.list : ''});
        if (pending !== controller) return;
        preview = result; previewError = '';
        const item = current && !dirty() ? audiences.find(row => row.id === current.id) : null;
        if (item) {
          item.count = result.count; item.counted_at = new Date().toISOString();
          const meta = list.querySelector('[data-audience-open="'+item.id+'"] .audience-item-meta');
          if (meta) meta.textContent = plural(item.count, 'contact', 'contacts')+' · le '+day(item.counted_at);
        }
      } catch (failure) {
        if (failure.name === 'AbortError' || pending !== controller) return;
        previewError = failure.message;
      }
      previewing = false; pending = null;
      renderPreview();
    }

    function open(item) {
      current = item || null;
      draft = item ? {name:item.name, rules:JSON.parse(JSON.stringify(item.rules)), type:item.kind, list:'', file:''} : (canPrepare ? {name:'', rules:blank(), type:'dynamic', list:'', file:''} : null);
      saved = snapshot(); error = ''; preview = null; previewError = '';
      const url = new URL(location.href);
      if (current) url.searchParams.set('audience', String(current.id)); else url.searchParams.delete('audience');
      history.replaceState(history.state, '', url);
      renderList(); renderEditor(); renderPreview(); schedulePreview(true);
    }

    async function leave() {
      if (!dirty()) return true;
      return confirm({signal, title:'Abandonner les modifications ?', message:'Les critères modifiés de cette audience ne sont pas enregistrés.', confirmLabel:'Abandonner'});
    }

    function read() {
      const form = editor.querySelector('[data-audience-form]');
      if (!form || !draft) return;
      draft.name = form.elements.name.value;
      draft.type = form.querySelector('input[name="audience-type"]:checked')?.value || draft.type;
      const text = form.querySelector('[data-import-list]');
      if (text) draft.list = text.value;
      // A fixed list draws no criterion: the criteria typed before switching type stay in the draft.
      form.querySelectorAll('select[data-rule]').forEach(input => {
        const values = [...input.selectedOptions].map(option => ['destinations', 'activities', 'editions'].includes(input.dataset.rule) ? Number(option.value) : option.value);
        if (input.dataset.ruleKey === 'consent') draft.rules.contacts.consent = values;
        else if (input.dataset.ruleKey === 'exclude') draft.rules.exclude.editions = values;
        else if (input.dataset.ruleKey === 'interest') draft.rules.contacts.interest = {...draft.rules.contacts.interest, destinations:values};
        else if (input.dataset.ruleKey === 'near') draft.rules.contacts.interest = {...draft.rules.contacts.interest, near:values};
        else draft.rules[field(input.dataset.rule)][input.dataset.rule] = values;
      });
      const leadScore = form.querySelector('[data-lead-score]');
      if (leadScore) draft.rules.leads.score = Math.min(100, Math.max(0, Math.round(Number(leadScore.value) || 0)));
      const tripMode = form.querySelector('[data-trip-mode]');
      if (tripMode) {
        const mode = tripMode.value, months = Math.min(120, Math.max(1, Math.round(Number(form.querySelector('[data-trip-months]').value) || 12)));
        draft.rules.contacts.last_trip = {mode, months:['within', 'before'].includes(mode) ? months : 0};
        tripMode.closest('.audience-trip').querySelector('.audience-months').hidden = !['within', 'before'].includes(mode);
      }
      form.querySelectorAll('select[data-engagement]').forEach(input => {
        const key = input.dataset.engagement, mode = input.value, days = Math.min(365, Math.max(1, Math.round(Number(form.querySelector('[data-engagement-days="'+key+'"]').value) || 30)));
        draft.rules.contacts[key] = {mode, days:mode ? days : 0};
        input.closest('.audience-trip').querySelector('.audience-months').hidden = !mode;
      });
    }

    // A CSV or text file: its text goes in the list, read on the server like a paste.
    async function loadFile(input) {
      const file = input.files?.[0];
      input.value = '';
      if (!file || !draft) return;
      if (file.size > FILE_MAX) { error = 'Fichier trop lourd : 2 Mo au plus.'; renderActions(); return; }
      try { draft.list = await file.text(); } catch { error = 'Fichier illisible.'; renderActions(); return; }
      draft.file = file.name; error = '';
      const text = editor.querySelector('[data-import-list]'), name = editor.querySelector('[data-import-file-name]');
      if (text) text.value = draft.list;
      if (name) name.textContent = file.name;
      renderActions(); schedulePreview(true);
    }

    async function save() {
      if (busy || !draft || !canPrepare) return;
      read();
      if (!dirty()) return;
      if (!draft.name.trim()) { error = 'Donnez un nom à l’audience.'; renderActions(); editor.querySelector('input[name="name"]')?.focus(); return; }
      busy = 'save'; error = ''; renderActions(); renderList();
      const created = !current, imported = importing();
      try {
        const result = await request('save', signal, {id:String(current?.id || ''), name:draft.name, rules:JSON.stringify(draft.rules), version:current?.updated_at || '',
          type:draft.type, list:imported ? draft.list : '', file:imported ? draft.file : ''});
        audiences = result.audiences; canPrepare = result.can_prepare === true; current = audiences.find(row => row.id === result.audience.id) || result.audience;
        draft = {name:current.name, rules:JSON.parse(JSON.stringify(current.rules)), type:current.kind, list:'', file:''}; saved = snapshot();
        const url = new URL(location.href); url.searchParams.set('audience', String(current.id)); history.replaceState(history.state, '', url);
        notice(imported ? 'Liste créée : '+plural(current.count, 'contact', 'contacts')+'.' : 'Audience enregistrée.');
      } catch (failure) {
        if (failure.name === 'AbortError') return;
        error = failure.message;
      }
      busy = ''; renderList();
      // A new audience loses its type choice; a new list shows where it came from instead of its text.
      if (created && !error) { renderEditor(); if (imported) { preview = null; renderPreview(); schedulePreview(true); } }
      else renderActions();
      if (!error) editor.querySelector('button[type="submit"]')?.focus();
    }

    // « Figer »: a fixed list of the contacts the saved criteria take now; it opens once created.
    async function freeze() {
      if (busy || !current || current.kind !== 'dynamic' || !canPrepare) return;
      if (dirty()) { error = 'Enregistrez d’abord les modifications, puis figez l’audience.'; renderActions(); editor.querySelector('[data-audience="snapshot"]')?.focus(); return; }
      busy = 'snapshot'; error = ''; renderActions(); renderList();
      try {
        const result = await request('snapshot', signal, {id:String(current.id)});
        audiences = result.audiences; canPrepare = result.can_prepare === true; busy = '';
        notice('Liste figée : '+plural(result.audience.count, 'contact', 'contacts')+'.');
        open(audiences.find(row => row.id === result.audience.id) || result.audience);
        list.querySelector('[data-audience-open="'+result.audience.id+'"]')?.focus();
        return;
      } catch (failure) {
        if (failure.name === 'AbortError') return;
        error = failure.message;
      }
      busy = ''; renderList(); renderActions();
      editor.querySelector('[data-audience="snapshot"]')?.focus();
    }

    async function remove() {
      if (busy || !current || !canPrepare) return;
      if (!(await confirm({signal, title:'Supprimer l’audience « '+current.name+' » ?', message:'Les contacts ne changent pas. Une campagne déjà envoyée garde ses destinataires.', confirmLabel:'Supprimer'}))) return;
      busy = 'delete'; error = ''; renderActions();
      try {
        const result = await request('delete', signal, {id:String(current.id)});
        audiences = result.audiences; canPrepare = result.can_prepare === true;
        busy = ''; notice('Audience supprimée.');
        open(audiences[0] || null);
        list.querySelector('[data-audience-open], [data-audience="new"]')?.focus();
        return;
      } catch (failure) {
        if (failure.name === 'AbortError') return;
        error = failure.message;
      }
      busy = ''; renderActions();
      editor.querySelector('[data-audience="delete"]')?.focus();
    }

    host.addEventListener('click', async event => {
      const opener = event.target.closest('[data-audience-open]'), action = event.target.closest('[data-audience]');
      if (opener) {
        const item = audiences.find(row => row.id === Number(opener.dataset.audienceOpen));
        if (!item || item.id === current?.id || busy || !(await leave())) return;
        open(item); list.querySelector('[data-audience-open="'+item.id+'"]')?.focus();
      } else if (action?.dataset.audience === 'new') {
        if (busy || !(await leave())) return;
        open(null); editor.querySelector('input[name="name"]')?.focus();
      } else if (action?.dataset.audience === 'delete') void remove();
      else if (action?.dataset.audience === 'snapshot') void freeze();
      else if (action?.dataset.audience === 'preview') { preview = null; previewError = ''; renderPreview(); schedulePreview(true); }
    }, {signal});
    host.addEventListener('submit', event => { if (event.target.closest('[data-audience-form]')) { event.preventDefault(); void save(); } }, {signal});
    host.addEventListener('input', event => {
      if (!event.target.closest('[data-audience-form]') || event.target.matches('[data-import-file], input[name="audience-type"]')) return;
      read(); renderActions();
      if (event.target.matches('[data-trip-months], [data-engagement-days], [data-lead-score], [data-import-list]')) schedulePreview();
    }, {signal});
    host.addEventListener('change', event => {
      if (event.target.matches('[data-preview-topic]')) { topic = event.target.value; schedulePreview(true); return; }
      if (event.target.matches('[data-import-file]')) { void loadFile(event.target); return; }
      if (!event.target.closest('[data-audience-form]') || event.target.name === 'name') return;
      read();
      if (event.target.matches('input[name="audience-type"]')) {
        // The form changes with the type: drawn again, the chosen type keeps the focus.
        error = ''; preview = null; renderEditor(); renderPreview(); schedulePreview(true);
        editor.querySelector('input[name="audience-type"]:checked')?.focus();
        return;
      }
      renderActions(); schedulePreview();
    }, {signal});
    window.addEventListener('beforeunload', event => { if (dirty()) { event.preventDefault(); event.returnValue = ''; } }, {signal});

    const ready = (async () => {
      const [data, criteria] = await Promise.all([request('list', signal), request('options', signal)]);
      audiences = data.audiences || []; canPrepare = data.can_prepare === true; weeklyCap = Number(data.weekly_cap) || 2; choices = criteria;
      page.removeAttribute('aria-busy');
      renderPreviewHead();
      const wanted = Number(new URL(location.href).searchParams.get('audience'));
      open(audiences.find(item => item.id === wanted) || audiences[0] || null);
    })();
    ready.catch(() => {});
    return {ready, destroy() { clearTimeout(timer); events.abort(); window.PrototypeControls?.release?.(host); }};
  }
  window.TriplanNextAudiences = {mount};
})();
