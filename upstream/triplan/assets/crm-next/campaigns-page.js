/* « Marketing › Campagnes » (#968): WhatsApp campaigns. The list, the open campaign (its draft: audience, consent theme,
   approved marketing template, a source for each variable, the media link, and for a carousel (#967) each card's content
   from the catalogue (a departure, a destination or an activity, whose photo, name, date, price, places and tracked link
   the card's variables may take), media link and variables; or, once launched, what happened to its
   messages) and the send panel (recipients now, the message as the first one reads it, the cost when known, the daily
   limit, the test, the approval above the threshold, the launch now or later). All over triplan_marketing_campaigns;
   the server evaluates every number and decides every right. The form is drawn once per opened campaign, so the preview
   and a save never redraw a draft. A running campaign is read again every 15 seconds while the page is visible. */
(() => {
  'use strict';
  const ACTION = 'triplan_marketing_campaigns';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = (name, family = 'solid') => '<i class="fa-'+family+' fa-'+name+'" aria-hidden="true"></i>';
  const number = value => new Intl.NumberFormat('fr-FR').format(Number(value) || 0);
  const plural = (count, one, many) => number(count)+' '+(Number(count) > 1 ? many : one);
  const when = value => { const date = new Date(value); return value && !Number.isNaN(date.getTime()) ? date.toLocaleString('fr-FR', {day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit'}) : ''; };
  // WhatsApp's *bold* and _italic_, on escaped text.
  const bubble = text => esc(text).replace(/\*([^*\n]+)\*/g, '<strong>$1</strong>').replace(/(^|\s)_([^_\n]+)_(?=\s|$)/g, '$1<em>$2</em>').replace(/\n/g, '<br>');
  const MEDIA = {IMAGE:'Image', VIDEO:'Vidéo', DOCUMENT:'Document'};
  // Whether a source takes a typed value (a fixed text, or the text used when a contact has none): not « Mes préférences », not the catalogue.
  const typed = source => !['preferences_url', 'preferences_key'].includes(source) && !String(source).startsWith('item_');
  const placeholder = (source, media) => media ? 'https://…' : source === 'literal' ? 'Texte' : 'Si absent : texte de remplacement';
  const RUNNING = ['scheduled', 'sending'];
  const PREVIEW_DELAY = 450;
  const POLL = 15000;

  async function call(operation, signal, fields = {}) {
    const config = window.TriplanNextConfig || {}, url = new URL(config.ajaxUrl || '', location.href);
    if (!config.ajaxUrl || !config.nonce || url.origin !== location.origin) throw Error('Session indisponible. Reconnectez-vous.');
    let response, result;
    try {
      response = await fetch(url.href, {method:'POST', credentials:'same-origin', cache:'no-store', signal, body:new URLSearchParams({...fields, action:ACTION, nonce:config.nonce, operation})});
      result = await response.json();
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw Error('Campagnes indisponibles. Réessayez.');
    }
    if (!response.ok || result?.success !== true || !result.data || typeof result.data !== 'object') throw Error(result?.data?.message || 'Action impossible. Réessayez.');
    return result.data;
  }

  function mount(host, options = {}) {
    const notice = options.notice || (() => {});
    const confirm = options.confirm || (spec => window.CrmConfirm.open(spec));
    const request = options.request || call;
    const events = new AbortController(), signal = events.signal;
    let campaigns = [], rights = {}, sending = {enabled:false, paused:false}, threshold = 100, simulated = false, testNumbers = [];
    let choices = {audiences:[], templates:[], others:[], sources:{}, topics:{}};
    let current = null, draft = null, saved = '', busy = '', error = '', stepError = '';
    let preview = null, previewError = '', previewing = false, timer = 0, pending = null, poll = 0;
    // The catalogue's choices for a carousel's cards, read once when a carousel is chosen.
    let catalogue = null, catalogueLoading = false, catalogueError = '';

    host.innerHTML = '<div class="campaigns-page"><div class="campaigns" aria-busy="true">'
      +'<aside class="card campaign-list" aria-labelledby="campaign-list-title"><span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span></aside>'
      +'<section class="card campaign-editor" aria-label="Campagne"><span class="skeleton-bar"></span><span class="skeleton-bar"></span></section>'
      +'<section class="card campaign-panel" aria-labelledby="campaign-panel-title"><span class="skeleton-bar"></span><span class="skeleton-bar"></span></section></div></div>';
    const page = host.querySelector('.campaigns'), list = page.querySelector('.campaign-list'), editor = page.querySelector('.campaign-editor'), panel = page.querySelector('.campaign-panel');

    const isDraft = () => !current || current.status === 'draft';
    const editable = () => rights.can_prepare && isDraft();
    const snapshot = () => JSON.stringify(draft ? {name:draft.name.trim(), audience:draft.audience_id, topic:draft.topic, template:draft.template_id, variables:draft.variables, media:draft.media.trim()} : null);
    const dirty = () => !!draft && editable() && snapshot() !== saved;
    const template = () => choices.templates.find(item => item.id === draft?.template_id) || null;
    const copy = value => Object.fromEntries(Object.entries(value && typeof value === 'object' ? value : {}).map(([key, choice]) => [key, {...choice}]));
    // An unsaved change locks test, approval and launch at once: they act on the saved campaign.
    const lockSteps = () => { if (dirty()) panel.querySelectorAll('[data-campaign="test"], [data-campaign="approve"], [data-campaign="launch"]').forEach(button => button.setAttribute('aria-disabled', 'true')); };
    const badge = item => '<span class="campaign-status" data-status="'+esc(item.status)+'">'+esc(item.status_label)+'</span>';

    function apply(data) {
      if (Array.isArray(data.campaigns)) campaigns = data.campaigns;
      if ('can_prepare' in data) rights = {can_prepare:data.can_prepare === true, can_approve:data.can_approve === true, can_send:data.can_send === true};
      if (data.sending) sending = data.sending;
      if (data.threshold) threshold = Number(data.threshold) || 100;
      if ('simulated' in data) simulated = data.simulated === true;
      if (Array.isArray(data.test_numbers)) testNumbers = data.test_numbers;
      if (data.campaign) {
        current = data.campaign;
        const index = campaigns.findIndex(item => item.id === current.id);
        if (index >= 0) campaigns[index] = {...campaigns[index], ...current}; else campaigns.unshift(current);
      }
    }

    function renderList() {
      const open = current?.id || 0;
      list.innerHTML = '<div class="campaign-list-head"><h3 id="campaign-list-title">Campagnes <span class="count">'+campaigns.length+'</span></h3>'
        +(rights.can_prepare ? '<button type="button" class="button compact" data-campaign="new"'+(busy ? ' disabled' : '')+'>'+icon('plus')+'<span>Nouvelle</span></button>' : '')+'</div>'
        +(campaigns.length ? '<ul class="campaign-items">'+campaigns.map(item => '<li><button type="button" class="campaign-item" data-campaign-open="'+item.id+'"'
          +(item.id === open ? ' aria-current="true"' : '')+'><span class="campaign-item-name">'+esc(item.name)+'</span>'
          +'<span class="campaign-item-meta">'+badge(item)+'<span>'+icon('whatsapp', 'brands')+' '+esc(item.channel_label)+'</span>'
          +(item.status === 'draft' ? '' : '<span>'+plural(item.recipients_count, 'destinataire', 'destinataires')+'</span>')+'</span>'
          +'<span class="campaign-item-date">'+esc(item.status === 'scheduled' ? 'Le '+when(item.scheduled_at) : item.launched_at ? 'Lancée le '+when(item.launched_at) : 'Modifiée le '+when(item.updated_at))+'</span></button></li>').join('')+'</ul>'
          : '<p class="campaign-empty">Aucune campagne.'+(rights.can_prepare ? ' Créez la première avec « Nouvelle ».' : '')+'</p>');
    }

    // The variables of the chosen template, with the draft's choices; a carousel's cards each in their own block.
    function variablesHtml(lock) {
      const chosen = template();
      if (!chosen) return '';
      const row = variable => {
        const choice = draft.variables[variable.key] || {source:variable.source, value:variable.value};
        // Inside its card's block, a card's variable drops « de la carte N » from what is shown.
        const shown = Number.isInteger(variable.card) ? variable.label.replace(/ de la carte \d+$/, '') : variable.label;
        // A card's content: one choice of the catalogue, which its other variables may take from.
        if (variable.slot === 'card_item') return itemHtml(variable, shown, choice.value || '', lock);
        const source = variable.sources.includes(choice.source) ? choice.source : variable.source;
        const media = variable.slot === 'card_media';
        return '<div class="campaign-variable'+(media ? ' is-media' : '')+'" data-variable="'+esc(variable.key)+'"><span class="campaign-variable-label">'+esc(shown)
          +(variable.example ? '<small>Exemple Meta : '+esc(variable.example)+'</small>' : '')+'</span>'
          +'<label class="field"><span class="sr-only">Source de '+esc(variable.label)+'</span><select data-variable-source'+lock+'>'
          +variable.sources.map(key => '<option value="'+esc(key)+'"'+(key === source ? ' selected' : '')+'>'+esc(choices.sources[key] || key)+'</option>').join('')+'</select></label>'
          +'<label class="field"'+(typed(source) ? '' : ' hidden')+'><span class="sr-only">'+(media ? 'Lien https' : source === 'literal' ? 'Texte' : 'Texte si absent')+' pour '+esc(variable.label)+'</span>'
          +'<input data-variable-value'+(media ? ' type="url" inputmode="url"' : '')+' maxlength="'+variable.max+'" value="'+esc(choice.value || '')+'" placeholder="'+placeholder(source, media)+'"'+lock+'></label></div>';
      };
      const rows = chosen.variables.filter(variable => variable.card === null || variable.card === undefined).map(row).join('');
      const cards = [];
      for (const variable of chosen.variables) if (Number.isInteger(variable.card)) (cards[variable.card] ||= []).push(variable);
      const carousel = cards.length ? '<div class="campaign-cards">'+cards.map((items, card) => '<fieldset class="campaign-card"><legend>Carte '+(card + 1)+'</legend>'
        +'<div class="campaign-variables">'+items.map(row).join('')+'</div></fieldset>').join('')+'</div>'
        +'<p class="campaign-hint">Le contenu choisi est relu à chaque envoi : photo, nom, date, prix, places et lien suivi de la campagne. Un départ complet ou retiré met la campagne en pause. '
        +'Un lien d’image saisi doit être public (JPEG ou PNG jusqu’à 5 Mo, MP4 jusqu’à 16 Mo).</p>'+(catalogueError ? '<p class="campaign-hint is-error" role="alert">'+esc(catalogueError)+'</p>' : '') : '';
      const media = chosen.header?.format && MEDIA[chosen.header.format]
        ? '<label class="field">Lien https '+({IMAGE:'de l’image', VIDEO:'de la vidéo', DOCUMENT:'du document'})[chosen.header.format]+'<input name="media" type="url" inputmode="url" maxlength="2000" value="'+esc(draft.media)+'" placeholder="https://…"'+lock+'></label>' : '';
      return '<fieldset class="campaign-group"><legend>Message</legend>'+(rows ? '<div class="campaign-variables">'+rows+'</div>' : cards.length ? '' : '<p class="campaign-hint">Ce modèle n’a pas de variable.</p>')+media+carousel
        +'<p class="campaign-hint">Un contact sans la valeur reçoit le texte de remplacement ; sans texte, il est ignoré. '
        +(chosen.opt_out ? 'Le bouton « Arrêter les promotions » retire le consentement WhatsApp de la personne.' : 'Sans bouton « Arrêter les promotions », une variable doit porter le lien « Mes préférences ».')+'</p></fieldset>';
    }

    // A card's content: the catalogue's departures, destinations and activities; a saved choice no longer offered stays shown.
    function itemHtml(variable, shown, value, lock) {
      const groups = catalogue?.groups || [];
      const known = groups.some(group => group.items.some(item => item.value === value));
      const option = item => '<option value="'+esc(item.value)+'"'+(item.value === value ? ' selected' : '')+'>'+esc(item.label)+'</option>';
      return '<div class="campaign-variable is-item" data-variable="'+esc(variable.key)+'" data-source="catalogue"><label class="field">'+esc(shown)
        +'<select data-variable-value'+(catalogue ? lock : ' disabled')+'><option value="">'+(catalogue ? 'Aucun : valeurs saisies ci-dessous' : catalogueLoading ? 'Chargement du catalogue…' : 'Catalogue indisponible')+'</option>'
        +(value && !known ? option({value, label:catalogue ? 'Plus proposé : '+value : value}) : '')
        +groups.filter(group => group.items.length).map(group => '<optgroup label="'+esc(group.label)+'">'+group.items.map(option).join('')+'</optgroup>').join('')+'</select></label></div>';
    }

    // Read once, when a carousel's cards first need it; the cards are drawn again with the choices.
    async function loadCatalogue() {
      if (catalogue || catalogueLoading || !template()?.variables.some(variable => variable.slot === 'card_item')) return;
      catalogueLoading = true; catalogueError = '';
      try { catalogue = await request('catalogue', signal); }
      catch (failure) { if (failure.name === 'AbortError') return; catalogueError = failure.message; }
      catalogueLoading = false;
      redrawMessage();
    }

    function redrawMessage() {
      const message = editor.querySelector('[data-campaign-message]');
      if (!message) return;
      window.PrototypeControls?.release?.(message);
      message.innerHTML = variablesHtml(editable() ? '' : ' disabled');
      window.PrototypeControls?.enhance?.(message);
    }

    function renderEditor() {
      window.PrototypeControls?.release?.(editor);
      if (!draft && !current) {
        editor.innerHTML = '<p class="campaign-empty">'+(rights.can_prepare ? 'Choisissez une campagne ou créez-en une.' : 'Aucune campagne à afficher.')+'</p>';
        return;
      }
      if (!isDraft()) { renderFollowUp(); return; }
      const lock = editable() ? '' : ' disabled';
      const others = choices.others.length ? '<details class="campaign-others"><summary>'+plural(choices.others.length, 'modèle approuvé non utilisable', 'modèles approuvés non utilisables')+'</summary><ul>'
        +choices.others.map(item => '<li><strong>'+esc(item.name)+' · '+esc(item.language)+'</strong> '+esc(item.reason)+'</li>').join('')+'</ul></details>' : '';
      editor.innerHTML = '<form class="campaign-form" data-campaign-form novalidate>'
        +'<label class="field campaign-name">Nom de la campagne<input name="name" maxlength="120" required value="'+esc(draft.name)+'" autocomplete="off"'+lock+'></label>'
        +(rights.can_prepare ? '' : '<p class="campaign-note">'+icon('lock')+'<span>Lecture seule : préparer une campagne demande le droit « Préparer une campagne ».</span></p>')
        +'<fieldset class="campaign-group"><legend>Destinataires</legend><div class="campaign-fields">'
        +'<label class="field">Audience<select name="audience"'+lock+'><option value="">Choisir…</option>'+choices.audiences.map(item => '<option value="'+item.id+'"'+(item.id === draft.audience_id ? ' selected' : '')+'>'
          +esc(item.name)+(item.count === null ? '' : ' · '+number(item.count))+'</option>').join('')+'</select></label>'
        +'<label class="field">Thème du consentement<select name="topic"'+lock+'><option value="">Tous les thèmes</option>'+Object.entries(choices.topics).map(([key, label]) => '<option value="'+esc(key)+'"'
          +(key === draft.topic ? ' selected' : '')+'>'+esc(label)+'</option>').join('')+'</select></label></div>'
        +'<p class="campaign-hint">Seules les personnes qui acceptent le marketing WhatsApp (et ce thème) et qui ne sont pas sur la liste de suppression reçoivent le message.</p></fieldset>'
        +'<fieldset class="campaign-group"><legend>Modèle</legend><label class="field">Modèle marketing approuvé<select name="template"'+lock+'><option value="">Choisir…</option>'
        +choices.templates.map(item => '<option value="'+esc(item.id)+'"'+(item.id === draft.template_id ? ' selected' : '')+'>'+esc(item.name+' · '+item.language)+'</option>').join('')+'</select></label>'
        +(draft.template_id && !template() ? '<p class="campaign-error" role="alert">'+icon('circle-exclamation')+'<span>Le modèle enregistré n’est plus approuvé : choisissez-en un autre.</span></p>' : '')
        +(choices.templates.length ? '' : '<p class="campaign-hint">Aucun modèle marketing approuvé : créez-en un dans « Modèles WhatsApp ».</p>')+others+'</fieldset>'
        +'<div data-campaign-message>'+variablesHtml(lock)+'</div>'
        +'<div class="campaign-actions" data-campaign-actions></div></form>';
      window.PrototypeControls?.enhance?.(editor);
      renderActions();
      void loadCatalogue();
    }

    function renderActions() {
      const actions = editor.querySelector('[data-campaign-actions]');
      if (!actions) return;
      actions.innerHTML = (error ? '<p class="campaign-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(error)+'</span></p>' : '')
        +(editable() ? '<div class="campaign-buttons">'+(current ? '<button type="button" class="button is-danger" data-campaign="delete"'+(busy ? ' disabled' : '')+'>'+icon('trash')+'<span>'+(busy === 'delete' ? 'Suppression…' : 'Supprimer')+'</span></button>' : '')
          +'<button type="submit" class="button primary"'+(busy || !dirty() ? ' aria-disabled="true"' : '')+'>'+icon('floppy-disk')+'<span>'+(busy === 'save' ? 'Enregistrement…' : 'Enregistrer')+'</span></button></div>' : '')
        +(current?.updated_at ? '<p class="campaign-meta">Modifiée le '+esc(when(current.updated_at))+(current.updated_by ? ' par '+esc(current.updated_by) : '')+'</p>' : '');
    }

    // A launched campaign: its counters from the send and from Meta's reports, its note and its commands.
    function renderFollowUp() {
      const item = current, stats = item.stats || {}, total = item.recipients_count || 0, waiting = stats.pending ?? (item.counts?.queued || 0) + (item.counts?.sending || 0);
      const done = Math.max(0, total - waiting), percent = total ? Math.round(done * 100 / total) : 0;
      const tile = (label, value, hint = '') => '<div class="campaign-tile"><strong>'+number(value)+'</strong><span>'+esc(label)+'</span>'+(hint ? '<small>'+esc(hint)+'</small>' : '')+'</div>';
      const reasons = (title, rows) => rows?.length ? '<div class="campaign-reasons"><h4>'+esc(title)+'</h4><ul>'+rows.map(row => '<li><span>'+esc(row.label)+'</span><span>'+number(row.count)+'</span></li>').join('')+'</ul></div>' : '';
      const command = (name, label, symbol, tone = '') => '<button type="button" class="button'+tone+'" data-campaign="'+name+'"'+(busy ? ' disabled' : '')+'>'+icon(symbol)+'<span>'+(busy === name ? label+'…' : label)+'</span></button>';
      const commands = !rights.can_send ? '' : (item.status === 'scheduled' ? command('cancel', 'Annuler la programmation', 'calendar-xmark') : '')
        +(item.status === 'sending' ? command('pause', 'Mettre en pause', 'pause') : '')
        +(item.status === 'paused' ? command('resume', 'Reprendre', 'play', ' primary') : '')
        +(['scheduled', 'sending', 'paused'].includes(item.status) ? command('stop', 'Arrêter', 'stop', ' is-danger') : '');
      editor.innerHTML = '<div class="campaign-follow"><div class="campaign-follow-head"><h3>'+esc(item.name)+'</h3>'+badge(item)+'</div>'
        +'<p class="campaign-meta">'+esc([item.audience || 'Audience supprimée', item.topic ? choices.topics[item.topic] || item.topic : 'Tous les thèmes', item.template].filter(Boolean).join(' · '))+'</p>'
        +(item.note ? '<p class="campaign-note" role="status">'+icon('circle-info')+'<span>'+esc(item.note)+'</span></p>' : '')
        +(item.status === 'scheduled' ? '<p class="campaign-reach">Envoi prévu le '+esc(when(item.scheduled_at))+' à '+plural(total, 'destinataire', 'destinataires')+' (liste arrêtée au lancement).</p>'
          : '<div class="campaign-progress"><div class="campaign-progress-label"><span>'+number(done)+' sur '+plural(total, 'destinataire', 'destinataires')+' traités</span><span>'+percent+' %</span></div>'
            +'<div class="campaign-bar" role="progressbar" aria-label="Destinataires traités" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+percent+'"><span style="width:'+percent+'%"></span></div></div>')
        +(item.stats ? '<div class="campaign-tiles">'+tile('Acceptés par Meta', stats.accepted)+tile('Remis', stats.delivered)+tile('Lus', stats.read)+tile('Réponses', stats.replied)
          +tile('Échecs', stats.failed)+tile('Ignorés', stats.skipped, 'consentement, valeur absente')
          +(stats.simulated ? tile('Simulés', stats.simulated, 'hors production') : '')+(stats.uncertain ? tile('Incertains', stats.uncertain, 'jamais renvoyés') : '')
          +(stats.cancelled ? tile('Non envoyés', stats.cancelled, 'campagne arrêtée') : '')+tile('En attente', stats.pending)+'</div>'
          +reasons('Échecs', stats.failed_reasons)+reasons('Ignorés', stats.skipped_reasons) : '<span class="skeleton-bar"></span>')
        +(error ? '<p class="campaign-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(error)+'</span></p>' : '')
        +(commands ? '<div class="campaign-buttons"><span class="campaign-buttons-end">'+commands+'</span></div>'
          : ['scheduled', 'sending', 'paused'].includes(item.status) ? '<p class="campaign-hint">Mettre en pause ou arrêter demande le droit « Envoyer une campagne ».</p>' : '')
        +'<p class="campaign-hint">Remis, lus et réponses viennent des accusés de Meta et de la boîte de réception ; les réponses arrivent dans la boîte de réception.</p></div>';
    }

    // The send panel: who receives it, the message, the cost, the limit, then test, approval and launch.
    function renderPanel() {
      // The title and the live region are drawn once; only the body changes.
      if (!panel.querySelector('[data-panel-body]')) panel.innerHTML = '<h3 id="campaign-panel-title"></h3><div class="campaign-panel-body" data-panel-body></div><p class="sr-only" role="status" data-panel-status></p>';
      const body = panel.querySelector('[data-panel-body]'), status = panel.querySelector('[data-panel-status]');
      panel.querySelector('h3').textContent = isDraft() ? 'Envoi' : 'Suivi';
      body.classList.toggle('is-stale', previewing && !!preview && isDraft());
      if (!draft && !current) { body.innerHTML = '<p class="campaign-empty">Aucune campagne ouverte.</p>'; return; }
      if (!isDraft()) { body.innerHTML = timelineHtml(); return; }
      body.innerHTML = preview ? sendHtml() : previewError ? '<p class="campaign-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(previewError)+'</span></p><button type="button" class="button" data-campaign="preview">'+icon('rotate-right')+'<span>Réessayer</span></button>'
        : '<span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span>';
      // Screen readers hear the count once it is fresh.
      if (preview && !previewing) status.textContent = plural(preview.count, 'destinataire', 'destinataires')+' sur WhatsApp.';
    }

    function limitHtml(limit) {
      if (!limit) return '';
      return '<p class="campaign-meta">'+icon('gauge')+' Limite WhatsApp : '+number(limit.used)+' / '+number(limit.limit)+' personnes sur 24 h'+(limit.known ? '' : ' (palier le plus bas supposé)')
        +' · '+number(limit.capacity)+' encore possibles pour les campagnes. Au-delà, l’envoi reprend seul.</p>';
    }

    function sendHtml() {
      const p = preview, item = current, stored = !!item && !dirty();
      const approvalNeeded = p.count > threshold, margin = Math.max(5, Math.ceil((item?.approved?.count || 0) * 0.05));
      const approved = !!item?.approved?.current && p.count <= (item.approved.count || 0) + margin;
      const tested = !!item?.tested?.current;
      const reasons = p.reasons?.length ? '<ul class="campaign-list-reasons">'+p.reasons.map(row => '<li><span>'+esc(row.label)+'</span><span>'+number(row.count)+'</span></li>').join('')+'</ul>' : '';
      const sample = p.sample ? '<div class="campaign-sample"><h4>'+(p.sample.contact ? 'Message de '+esc(p.sample.contact) : 'Message')+'</h4><div class="campaign-bubble">'
        +(p.sample.media_kind ? '<div class="campaign-bubble-media">'+icon(p.sample.media_kind === 'image' ? 'image' : p.sample.media_kind === 'video' ? 'film' : 'file-lines')
          +'<span>'+esc(p.sample.media || 'Lien du média à donner')+'</span></div>' : '')
        +'<p>'+bubble(p.sample.text.replace(/^\[(Image|Vidéo|Document)\]\n\n/, ''))+'</p>'
        +(p.sample.buttons?.length ? '<div class="campaign-bubble-buttons">'+p.sample.buttons.map(text => '<span>'+esc(text)+'</span>').join('')+'</div>' : '')+'</div>'
        +(p.sample.cards?.length ? '<div class="campaign-sample-cards" role="list" aria-label="Cartes du carrousel">'+p.sample.cards.map((card, index) => '<div class="campaign-bubble" role="listitem">'
          +(card.media && card.media_kind === 'image' ? '<img class="campaign-card-photo" src="'+esc(card.media)+'" alt="" loading="lazy">'
            : '<div class="campaign-bubble-media">'+icon(card.media_kind === 'video' ? 'film' : 'image')+'<span>'+esc(card.media || 'Carte '+(index + 1)+' : image à choisir')+'</span></div>')
          +(card.text ? '<p>'+bubble(card.text)+'</p>' : '')
          +(card.buttons?.length ? '<div class="campaign-bubble-buttons">'+card.buttons.map((text, button) => '<span'+(card.links?.[button] ? ' title="'+esc(card.links[button])+'"' : '')+'>'+esc(text)+'</span>').join('')+'</div>' : '')
          +(card.links?.find(Boolean) ? '<p class="campaign-card-link">'+icon('link')+'<span>'+esc(card.links.find(Boolean))+'</span></p>' : '')+'</div>').join('')+'</div>' : '')+'</div>' : '';
      const problems = p.problems?.length ? '<ul class="campaign-problems">'+p.problems.map(text => '<li>'+icon('triangle-exclamation')+'<span>'+esc(text)+'</span></li>').join('')+'</ul>' : '';
      const ready = stored && !p.problems?.length;
      // A test to a test number may go without the opt-out the launch requires.
      const testable = stored && !(p.test_problems || p.problems || []).length;
      const testTo = item?.tested?.to ? '+'+item.tested.to : testNumbers[0] ? '+'+testNumbers[0] : '';
      const test = !rights.can_prepare ? '' : '<div class="campaign-step"><h4>'+icon(tested ? 'circle-check' : 'paper-plane')+'<span>Test</span></h4>'
        +(item?.tested?.at ? '<p class="campaign-meta">'+(tested ? 'Testé' : 'Message changé depuis le test')+' : le '+esc(when(item.tested.at))+(item.tested.to ? ' vers +'+esc(item.tested.to) : '')
          +(item.tested.sent ? '' : ' · échec : '+esc(item.tested.result))+'</p>' : '<p class="campaign-meta">Obligatoire avant le lancement.</p>')
        +'<div class="campaign-inline"><label class="field"><span class="sr-only">Numéro du test</span><input data-test-number type="tel" inputmode="tel" autocomplete="off" value="'+esc(testTo)+'" placeholder="+212…"></label>'
        +'<button type="button" class="button" data-campaign="test"'+(busy || !testable ? ' aria-disabled="true"' : '')+'>'+icon('paper-plane')+'<span>'+(busy === 'test' ? 'Envoi…' : 'Envoyer un test')+'</span></button></div>'
        +(testable && !ready && stored ? '<p class="campaign-hint">Un test vers un numéro de test reste possible ; le lancement attend la correction ci-dessus.</p>' : '')
        +(simulated ? '<p class="campaign-hint">Hors production, seuls les numéros de test (« Clés API ») reçoivent un message.</p>' : '')+'</div>';
      const approval = !approvalNeeded ? '' : '<div class="campaign-step"><h4>'+icon(approved ? 'circle-check' : 'user-check')+'<span>Validation</span></h4>'
        +'<p class="campaign-meta">'+(approved ? 'Validée le '+esc(when(item.approved.at))+' par '+esc(item.approved.by)+' pour '+plural(item.approved.count, 'destinataire', 'destinataires')+'.'
          : 'Au-delà de '+number(threshold)+' destinataires, une personne qui peut valider les campagnes valide celle-ci.')+'</p>'
        +(!approved && rights.can_approve ? '<button type="button" class="button" data-campaign="approve"'+(busy || !ready ? ' aria-disabled="true"' : '')+'>'+icon('user-check')+'<span>'+(busy === 'approve' ? 'Validation…' : 'Valider')+'</span></button>' : '')+'</div>';
      const gate = !sending.enabled ? 'Les envois marketing sont désactivés (« Réglages marketing »).' : sending.paused ? 'Arrêt d’urgence : aucun envoi marketing ne part.' : '';
      const launchable = ready && tested && (!approvalNeeded || approved) && p.count > 0 && !gate;
      const launch = !rights.can_send ? '<p class="campaign-hint">Lancer demande le droit « Envoyer une campagne ».</p>' : '<div class="campaign-step"><h4>'+icon('rocket')+'<span>Lancement</span></h4>'
        +(gate ? '<p class="campaign-note">'+icon('lock')+'<span>'+esc(gate)+'</span></p>' : '')
        +'<div class="campaign-when" role="radiogroup" aria-label="Moment de l’envoi"><label><input type="radio" name="when" value="now"'+(draft.when === 'later' ? '' : ' checked')+'> Maintenant</label>'
        +'<label><input type="radio" name="when" value="later"'+(draft.when === 'later' ? ' checked' : '')+'> Programmer</label></div>'
        +'<label class="field"'+(draft.when === 'later' ? '' : ' hidden')+'>Date et heure (heure du Maroc)<input type="datetime-local" data-launch-at value="'+esc(draft.at)+'"></label>'
        +'<button type="button" class="button primary" data-campaign="launch"'+(busy || !launchable ? ' aria-disabled="true"' : '')+'>'+icon('rocket')+'<span>'+(busy === 'launch' ? 'Lancement…' : draft.when === 'later' ? 'Programmer' : 'Lancer')+'</span></button>'
        +(!stored ? '<p class="campaign-hint">Enregistrez la campagne pour la tester et la lancer.</p>' : !tested && ready ? '<p class="campaign-hint">Envoyez d’abord un test du message actuel.</p>' : '')+'</div>';
      return '<div class="campaign-total"><strong>'+number(p.count)+'</strong><span>'+(p.count > 1 ? 'destinataires' : 'destinataire')+' sur WhatsApp</span></div>'
        +(p.contacts ? '<p class="campaign-meta">Sur '+plural(p.contacts, 'contact', 'contacts')+' de l’audience</p>' : '')+reasons
        +(simulated && p.count ? '<p class="campaign-note">'+icon('flask')+'<span>Hors production : '+plural(p.live, 'numéro de test recevra', 'numéros de test recevront')+' le message ; '+plural(p.simulated, 'envoi simulé', 'envois simulés')+'.</span></p>' : '')
        +'<p class="campaign-cost">'+icon('coins')+'<span>Coût estimé : '+(p.cost ? esc(p.cost.label) : 'indisponible')+'</span></p>'
        +limitHtml(p.limit)+sample+problems
        +(stepError ? '<p class="campaign-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(stepError)+'</span></p>' : '')+test+approval+launch;
    }

    function timelineHtml() {
      const item = current, stats = item.stats || {};
      const rows = [['Créée', item.created_at, item.created_by], ['Lancée', item.launched_at, item.launched_by], ['Programmée pour', item.status === 'scheduled' ? item.scheduled_at : '', ''],
        ['Début de l’envoi', item.started_at, ''], ['Mise en pause', item.status === 'paused' ? item.paused_at : '', item.paused_by || (item.status === 'paused' ? 'automatique' : '')],
        ['Arrêtée', item.stopped_at, item.stopped_by], ['Terminée', item.finished_at, '']].filter(row => row[1]);
      return '<p class="campaign-cost">'+icon('coins')+'<span>Coût réel : '+(stats.cost ? esc(stats.cost.label) : 'indisponible')+'</span></p>'+limitHtml(stats.limit)
        +'<ol class="campaign-timeline">'+rows.map(([label, at, by]) => '<li><span>'+esc(label)+'</span><span>'+esc(when(at))+(by ? ' · '+esc(by) : '')+'</span></li>').join('')+'</ol>'
        +(item.tested?.at ? '<p class="campaign-meta">Test le '+esc(when(item.tested.at))+(item.tested.to ? ' vers +'+esc(item.tested.to) : '')+(item.tested.by ? ' par '+esc(item.tested.by) : '')+'</p>' : '')
        +(item.approved?.at ? '<p class="campaign-meta">Validée le '+esc(when(item.approved.at))+' par '+esc(item.approved.by)+'</p>' : '');
    }

    function read() {
      const form = editor.querySelector('[data-campaign-form]');
      if (!form || !draft) return;
      draft.name = form.elements.name.value;
      draft.audience_id = Number(form.elements.audience.value) || 0;
      draft.topic = form.elements.topic.value;
      const chosen = form.elements.template.value;
      if (chosen !== draft.template_id) { draft.template_id = chosen; draft.variables = {}; draft.media = ''; return 'template'; }
      if (form.elements.media) draft.media = form.elements.media.value;
      form.querySelectorAll('[data-variable]').forEach(row => {
        const source = row.querySelector('[data-variable-source]')?.value || row.dataset.source || 'literal', input = row.querySelector('[data-variable-value]');
        draft.variables[row.dataset.variable] = {source, value:input.value};
        if (input.tagName === 'SELECT') return;
        input.closest('.field').hidden = !typed(source);
        input.placeholder = placeholder(source, row.classList.contains('is-media'));
      });
      return '';
    }

    // Every variable of the chosen template keeps a source, so the saved draft matches what the form shows.
    function variablesOf() {
      const chosen = template(), result = {};
      for (const variable of chosen?.variables || []) {
        const choice = draft.variables[variable.key] || {};
        result[variable.key] = {source:variable.sources.includes(choice.source) ? choice.source : variable.source, value:choice.value ?? variable.value ?? ''};
      }
      return result;
    }

    function schedulePreview(now = false) {
      clearTimeout(timer);
      if (!draft || !isDraft()) return;
      previewing = true;
      panel.querySelector('[data-panel-body]')?.classList.toggle('is-stale', !!preview);
      timer = setTimeout(() => void runPreview(), now ? 0 : PREVIEW_DELAY);
    }

    async function runPreview() {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      signal.addEventListener('abort', () => controller.abort(), {once:true});
      try {
        const data = await request('preview', controller.signal, {audience_id:String(draft.audience_id || ''), topic:draft.topic, template_id:draft.template_id,
          variables:JSON.stringify(variablesOf()), media:draft.media.trim(), name:draft.name.trim()});
        if (pending !== controller) return;
        preview = data; previewError = '';
      } catch (failure) {
        if (failure.name === 'AbortError' || pending !== controller) return;
        previewError = failure.message;
      }
      previewing = false; pending = null;
      renderPanel();
    }

    function open(item) {
      current = item || null;
      draft = item ? {name:item.name, audience_id:item.audience_id, topic:item.topic, template_id:item.template_id, variables:copy(item.variables), media:item.media || '', when:'now', at:''}
        : (rights.can_prepare ? {name:'', audience_id:0, topic:'', template_id:'', variables:{}, media:'', when:'now', at:''} : null);
      // Completed with the template's defaults, as the server keeps them: an untouched draft is not « modified ».
      if (draft && template()) draft.variables = variablesOf();
      saved = snapshot(); error = ''; stepError = ''; preview = null; previewError = '';
      const url = new URL(location.href);
      if (current) url.searchParams.set('campaign', String(current.id)); else url.searchParams.delete('campaign');
      history.replaceState(history.state, '', url);
      renderList(); renderEditor(); renderPanel();
      if (isDraft()) schedulePreview(true); else void refresh();
      watch();
    }

    async function leave() {
      if (!dirty()) return true;
      return confirm({signal, title:'Abandonner les modifications ?', message:'Les modifications de cette campagne ne sont pas enregistrées.', confirmLabel:'Abandonner'});
    }

    async function save() {
      if (busy || !draft || !editable()) return;
      read();
      if (!dirty()) return;
      if (!draft.name.trim()) { error = 'Donnez un nom à la campagne.'; renderActions(); editor.querySelector('input[name="name"]')?.focus(); return; }
      busy = 'save'; error = ''; renderActions(); renderList();
      try {
        const data = await request('save', signal, {id:String(current?.id || ''), name:draft.name, audience_id:String(draft.audience_id || ''), topic:draft.topic, template_id:draft.template_id,
          variables:JSON.stringify(variablesOf()), media:draft.media.trim(), version:current?.updated_at || ''});
        apply(data);
        draft = {...draft, name:current.name, variables:copy(current.variables), media:current.media || ''};
        if (template()) draft.variables = variablesOf();
        saved = snapshot();
        const url = new URL(location.href); url.searchParams.set('campaign', String(current.id)); history.replaceState(history.state, '', url);
        notice('Campagne enregistrée.');
      } catch (failure) {
        if (failure.name === 'AbortError') return;
        error = failure.message;
      }
      busy = ''; renderList(); renderActions(); renderPanel(); schedulePreview(true);
      if (!error) editor.querySelector('button[type="submit"]')?.focus();
    }

    async function remove() {
      if (busy || !current || !editable()) return;
      if (!(await confirm({signal, title:'Supprimer la campagne « '+current.name+' » ?', message:'Seul un brouillon se supprime ; rien n’a été envoyé.', confirmLabel:'Supprimer'}))) return;
      busy = 'delete'; error = ''; renderActions();
      try {
        apply(await request('delete', signal, {id:String(current.id)}));
        busy = ''; notice('Campagne supprimée.');
        open(campaigns[0] || null);
        list.querySelector('[data-campaign-open], [data-campaign="new"]')?.focus();
        return;
      } catch (failure) {
        if (failure.name === 'AbortError') return;
        error = failure.message;
      }
      busy = ''; renderActions();
    }

    // Test, approval and launch: the panel's steps, on the saved campaign.
    async function step(name) {
      if (busy || !current || dirty()) return;
      const fields = {id:String(current.id)};
      if (name === 'test') {
        fields.number = panel.querySelector('[data-test-number]')?.value || '';
        if (!fields.number.trim()) { stepError = 'Saisissez le numéro qui reçoit le test.'; renderPanel(); panel.querySelector('[data-test-number]')?.focus(); return; }
      }
      if (name === 'launch') {
        const later = draft.when === 'later';
        if (later && !draft.at) { stepError = 'Choisissez la date et l’heure de l’envoi.'; renderPanel(); panel.querySelector('[data-launch-at]')?.focus(); return; }
        const details = [{label:'Destinataires', value:number(preview?.count)}, {label:'Audience', value:current.audience}, {label:'Modèle', value:current.template},
          {label:'Envoi', value:later ? when(draft.at) : 'Maintenant'}];
        if (!(await confirm({signal, title:(later ? 'Programmer' : 'Lancer')+' la campagne « '+current.name+' » ?', details,
          message:(simulated ? 'Hors production : seuls les numéros de test reçoivent le message ; les autres envois sont simulés. ' : '')
            +'Le consentement de chaque personne est vérifié juste avant son message. Une campagne lancée ne se modifie plus.',
          confirmLabel:later ? 'Programmer' : 'Lancer'}))) return;
        fields.when = later ? draft.at : '';
        fields.expected = String(preview?.count || 0);
      }
      busy = name; stepError = ''; renderPanel();
      try {
        const data = await request(name, signal, fields);
        apply(data);
        if (name === 'test' && data.sent !== true) stepError = data.notice || 'Test non envoyé.';
        else notice(data.notice || (name === 'test' ? 'Test envoyé.' : 'Fait.'));
        busy = '';
        if (name === 'launch') { open(current); editor.querySelector('.campaign-follow-head h3')?.setAttribute('tabindex', '-1'); editor.querySelector('.campaign-follow-head h3')?.focus(); return; }
      } catch (failure) {
        if (failure.name === 'AbortError') return;
        stepError = failure.message;
      }
      busy = ''; renderList(); renderActions(); renderPanel();
      panel.querySelector('[data-campaign="'+name+'"]')?.focus();
    }

    // Commands of a launched campaign.
    async function command(name) {
      if (busy || !current || !rights.can_send) return;
      if (name === 'stop' && !(await confirm({signal, title:'Arrêter la campagne « '+current.name+' » ?', message:'Les personnes pas encore servies ne recevront pas le message. Une campagne arrêtée ne reprend pas.', confirmLabel:'Arrêter'}))) return;
      if (name === 'cancel' && !(await confirm({signal, title:'Annuler la programmation ?', message:'La campagne redevient un brouillon ; ses destinataires seront recalculés au prochain lancement.', confirmLabel:'Annuler la programmation', cancelLabel:'Garder'}))) return;
      busy = name; error = ''; renderEditor();
      try {
        const data = await request(name, signal, {id:String(current.id)});
        apply(data); busy = ''; notice(data.notice || 'Fait.');
        open(current);
        editor.querySelector('[data-campaign]')?.focus();
        return;
      } catch (failure) {
        if (failure.name === 'AbortError') return;
        error = failure.message;
      }
      busy = ''; renderEditor();
      editor.querySelector('[data-campaign="'+name+'"]')?.focus();
    }

    // The open campaign as the server sees it now, with its figures.
    async function refresh() {
      if (!current) return;
      const id = current.id;
      try {
        const data = await request('get', signal, {id:String(id)});
        if (current?.id !== id) return;
        apply(data);
        if (!busy) { renderList(); renderEditor(); renderPanel(); }
      } catch (failure) {
        if (failure.name === 'AbortError') return;
        if (current?.id === id && !current.stats) { error = failure.message; renderEditor(); }
      }
      watch();
    }

    function watch() {
      clearTimeout(poll);
      if (current && RUNNING.includes(current.status)) poll = setTimeout(() => { if (document.hidden) watch(); else void refresh(); }, POLL);
    }

    host.addEventListener('click', async event => {
      const opener = event.target.closest('[data-campaign-open]'), action = event.target.closest('[data-campaign]');
      if (opener) {
        const item = campaigns.find(row => row.id === Number(opener.dataset.campaignOpen));
        if (!item || item.id === current?.id || busy || !(await leave())) return;
        open(item); list.querySelector('[data-campaign-open="'+item.id+'"]')?.focus();
        return;
      }
      if (!action || action.getAttribute('aria-disabled') === 'true') return;
      const name = action.dataset.campaign;
      if (name === 'new') { if (busy || !(await leave())) return; open(null); editor.querySelector('input[name="name"]')?.focus(); }
      else if (name === 'delete') void remove();
      else if (name === 'preview') { preview = null; previewError = ''; renderPanel(); schedulePreview(true); }
      else if (['test', 'approve', 'launch'].includes(name)) void step(name);
      else if (['cancel', 'pause', 'resume', 'stop'].includes(name)) void command(name);
    }, {signal});
    host.addEventListener('submit', event => { if (event.target.closest('[data-campaign-form]')) { event.preventDefault(); void save(); } }, {signal});
    host.addEventListener('input', event => {
      if (event.target.closest('[data-campaign-form]') && !event.target.matches('select')) { read(); renderActions(); lockSteps(); schedulePreview(); }
      if (event.target.matches('[data-launch-at]')) draft.at = event.target.value;
    }, {signal});
    host.addEventListener('change', event => {
      if (event.target.matches('input[name="when"]')) {
        draft.when = event.target.value;
        const field = panel.querySelector('[data-launch-at]')?.closest('.field');
        if (field) field.hidden = draft.when !== 'later';
        const button = panel.querySelector('[data-campaign="launch"] span');
        if (button) button.textContent = draft.when === 'later' ? 'Programmer' : 'Lancer';
        return;
      }
      if (!event.target.closest('[data-campaign-form]') || event.target.name === 'name') return;
      if (read() === 'template') {
        // Another template: its variables and media replace the previous ones.
        draft.variables = variablesOf();
        redrawMessage();
        void loadCatalogue();
      }
      renderActions(); lockSteps(); schedulePreview();
    }, {signal});
    document.addEventListener('visibilitychange', () => { if (!document.hidden && current && RUNNING.includes(current.status)) void refresh(); }, {signal});
    window.addEventListener('beforeunload', event => { if (dirty()) { event.preventDefault(); event.returnValue = ''; } }, {signal});

    const ready = (async () => {
      const [data, criteria] = await Promise.all([request('list', signal), request('options', signal)]);
      apply(data); choices = {audiences:criteria.audiences || [], templates:criteria.templates || [], others:criteria.others || [], sources:criteria.sources || {}, topics:criteria.topics || {}};
      page.removeAttribute('aria-busy');
      const wanted = Number(new URL(location.href).searchParams.get('campaign'));
      open(campaigns.find(item => item.id === wanted) || campaigns[0] || null);
    })();
    ready.catch(() => {});
    return {ready, destroy() { clearTimeout(timer); clearTimeout(poll); events.abort(); window.PrototypeControls?.release?.(host); }};
  }
  window.TriplanNextCampaigns = {mount};
})();
