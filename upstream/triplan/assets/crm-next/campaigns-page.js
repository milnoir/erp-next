/* « Marketing › Campagnes » (#968): WhatsApp campaigns, and email campaigns (#975: subject, preview text, layout and
   blocks, an image from the media library, departures, cards and a promo code read when the email is built, previewed
   in a sandboxed frame, tested on one address, sent in batches with their results from Amazon SES; an A/B test of the
   subject, with each group's opens and an early choice; each person's destination of interest in the texts and the departures,
   with a default). The list, the open campaign (its draft: audience, consent theme,
   approved marketing template, a source for each variable, the media link, and for a carousel (#967) each card's content
   from the catalogue (a departure, a destination or an activity, whose photo, name, date, price, places and tracked link
   the card's variables may take), media link and variables; or, once launched, what happened to its
   messages) and the send panel (recipients now, the message as the first one reads it, the cost when known, the daily
   limit, the test, the approval above the threshold, the launch now or later). All over triplan_marketing_campaigns;
   the server evaluates every number and decides every right. The form is drawn once per opened campaign, so the preview
   and a save never redraw a draft. A running campaign is read again every 15 seconds while the page is visible.
   « Comparer les campagnes » (#964) takes the whole page: each channel's total, then a line per launched campaign. So does
   « Départs à remplir » (#988, fill-departures.js), which prepares a draft and opens it here, and « Parcours automatiques »
   (#990, journeys.js), whose messages open here too: written, previewed and tested as a campaign, without its audience, its
   A/B test, its launch nor its deletion; they are never in the list. */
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
  const typed = source => !['preferences_url', 'preferences_key', 'trip', 'destination', 'destination_link'].includes(source) && !String(source).startsWith('item_');
  const placeholder = (source, media) => media ? 'https://…' : source === 'literal' ? 'Texte' : 'Si absent : texte de remplacement';
  const RUNNING = ['scheduled', 'sending'];
  const BLOCK_ICONS = {title:'heading', text:'align-left', image:'image', button:'hand-pointer', departures:'calendar-days', cards:'table-cells-large', promo:'ticket'};
  // Blocks read from the catalogue or « Codes promo » when the email is built (#975 part 2).
  const DYNAMIC = ['departures', 'cards', 'promo'];
  const CARDS = 3, DEPARTURES = 6;
  const channelIcon = channel => channel === 'email' ? icon('envelope') : icon('whatsapp', 'brands');
  const emptyBlock = type => type === 'image' ? {type, url:'', alt:'', link:''} : type === 'button' ? {type, label:'', url:''}
    : type === 'departures' ? {type, destination:'', count:'3'} : type === 'cards' ? {type, items:Array(CARDS).fill('')} : type === 'promo' ? {type, promo:''} : {type, text:''};
  // A saved block as the form reads it back: ids and counts as text, a block of cards always with its three choices.
  const cloneBlock = block => block.type === 'departures' ? {type:block.type, destination:block.destination ? String(block.destination) : '', count:String(block.count || 3)}
    : block.type === 'cards' ? {type:block.type, items:Array.from({length:CARDS}, (_, index) => String(block.items?.[index] || ''))}
    : block.type === 'promo' ? {type:block.type, promo:block.promo ? String(block.promo) : ''} : {...block};
  // An email to companies leaves from their own sender and reaches B2B contacts only (#1311).
  const BUSINESS = 'business';
  const toCompanies = email => email?.sender === BUSINESS;
  const cloneEmail = email => ({subject:email?.subject || '', preheader:email?.preheader || '', layout:email?.layout || '', first_name_default:email?.first_name_default || '',
    blocks:(Array.isArray(email?.blocks) ? email.blocks : []).map(cloneBlock),
    // Each absent without one: the companies' sender, the default destination, the A/B test of the subject.
    ...(toCompanies(email) ? {sender:BUSINESS} : {}),
    ...(email?.destination_default ? {destination_default:String(email.destination_default)} : {}),
    ...(email?.ab ? {ab:{subject:email.ab.subject || '', share:Number(email.ab.share), hours:Number(email.ab.hours)}} : {})});
  // Whether removing the block loses something typed or chosen (a count alone is not).
  const filledBlock = block => Object.entries(block).some(([key, value]) => key !== 'type' && key !== 'count' && (Array.isArray(value) ? value.some(item => String(item).trim()) : String(value).trim()));
  // A « Départs » block that shows each person their own destination, and whether an email needs one per person (#975 part 5).
  const PERSONAL = 'interest', PERSONAL_LABEL = 'Destination d’intérêt de chaque personne';
  // The default destination that follows the calendar (#990): the one of the soonest departure on sale.
  const NEXT = {value:'next', label:'Celle du prochain départ en vente'};
  const usesDestination = email => email.blocks.some(block => block.type === 'departures' && block.destination === PERSONAL)
    || [email.subject, email.preheader, email.ab?.subject, ...email.blocks.flatMap(block => [block.text, block.label])].some(text => /\{\{\s*destination\s*\}\}/i.test(text || ''));
  // On a computer CRM Next hides a select behind its own button: the one shown takes and holds the focus.
  const shownField = field => (field?.classList.contains('choice-native-hidden') && field.parentElement.querySelector('.choice-control .dropdown-toggle')) || field;
  const holdsFocus = field => !!field && (document.activeElement === field || !!field.parentElement.querySelector('.choice-control')?.contains(document.activeElement));
  const PREVIEW_DELAY = 450;
  const POLL = 15000;
  // The comparison's columns (#964): with « of », the rate counts and the number is below it. Money needs its right.
  const FIGURES = [{key:'accepted', label:'Envoyés'}, {key:'delivered', label:'Remis', of:'accepted'}, {key:'opened', label:'Ouverts ou lus', of:'delivered'}, {key:'clicked', label:'Clics', of:'delivered'},
    {key:'replied', label:'Réponses', of:'delivered'}, {key:'unsubscribed', label:'Désinscriptions', of:'delivered'}, {key:'complaints', label:'Plaintes', of:'delivered'}, {key:'leads', label:'Demandes'},
    {key:'bookings', label:'Réservations'}, {key:'paid', label:'Payés'}, {key:'received', label:'Encaissé (MAD)', money:true}, {key:'cost', label:'Coût'}, {key:'return', label:'Encaissé pour 1 MAD', money:true}];
  // A figure to compare or sort by; null when the CRM does not know it.
  const figure = (row, column) => column.key === 'cost' ? row.cost?.total ?? null : row[column.key] === null || (column.of && !row[column.of]) ? null : column.of ? row[column.key] / row[column.of] : Number(row[column.key]);
  const rate = value => new Intl.NumberFormat('fr-FR', {style:'percent', maximumFractionDigits:value > 0 && value < .01 ? 2 : 1}).format(value);
  // After a test email: Amazon SES reports a refusal a few seconds later. Each wait follows the previous one.
  const TEST_CHECKS = [5000, 10000, 25000];
  // Below this many people per subject, the A/B test's result hangs on a few opens.
  const SMALL_GROUP = 50;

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
    let campaigns = [], rights = {}, sending = {enabled:false, paused:false}, threshold = 100, simulated = false, testNumbers = [], testEmail = '';
    let choices = {audiences:[], senders:{}, templates:[], others:[], sources:{}, topics:{}, layouts:[], default_layout:'', blocks:{}, split:{shares:[], hours:[]}};
    // The consent topic to take back when an email no longer goes to companies; the channel of the last new campaign, offered again; the email preview's dialog and its width.
    let publicTopic = '', newChannel = 'whatsapp', dialog = null, frameWidth = 'desktop';
    let current = null, draft = null, saved = '', busy = '', error = '', stepError = '';
    // The destination chosen for the preview and the test of an email that shows each person theirs.
    let shownDestination = '';
    let preview = null, previewError = '', previewing = false, timer = 0, pending = null, poll = 0, testCheck = 0;
    // What the open campaign brought in, with its id: read when it opens and when its send ends, not at each refresh.
    let results = null, resultsError = '';
    // The comparison: whether it is shown, its period (launch date), its answer, its order, and the campaign it was opened from.
    let comparing = false, periods = [], period = 90, comparison = null, comparisonError = '', comparisonTurn = 0, order = {key:'launched_at', down:true}, before = 0;
    // « Départs à remplir » or « Parcours automatiques », while it is shown, and how many departures the first lists (null until known).
    let shownView = null, toFill = null;
    // The catalogue's choices for a carousel's cards, read once when a carousel is chosen.
    let catalogue = null, catalogueLoading = false, catalogueError = '';
    // The travel codes a « Code promo » block may show, read once when one first needs them.
    let promos = null, promosLoading = false, promosError = '';

    host.innerHTML = '<div class="campaigns-page"><div class="campaigns" aria-busy="true">'
      +'<aside class="card campaign-list" aria-labelledby="campaign-list-title"><span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span></aside>'
      +'<section class="card campaign-editor" aria-label="Campagne"><span class="skeleton-bar"></span><span class="skeleton-bar"></span></section>'
      +'<section class="card campaign-panel" aria-labelledby="campaign-panel-title"><span class="skeleton-bar"></span><span class="skeleton-bar"></span></section></div></div>';
    const page = host.querySelector('.campaigns'), list = page.querySelector('.campaign-list'), editor = page.querySelector('.campaign-editor'), panel = page.querySelector('.campaign-panel');

    const isDraft = () => !current || current.status === 'draft';
    const editable = () => rights.can_prepare && isDraft();
    const snapshot = () => JSON.stringify(draft ? {channel:draft.channel, name:draft.name.trim(), audience:draft.audience_id, topic:draft.topic, template:draft.template_id, variables:draft.variables,
      media:draft.media.trim(), email:draft.channel === 'email' ? cloneEmail(draft.email) : null} : null);
    const isEmail = () => draft?.channel === 'email';
    // The automatic journey whose message is open (#990); '' for a campaign.
    const journey = () => current?.journey || '';
    const launched = item => !['draft', 'scheduled'].includes(item.status);
    const dirty = () => !!draft && editable() && snapshot() !== saved;
    // A journey's WhatsApp message has its own choice of templates (#990).
    const offered = () => current?.choices || choices;
    const template = () => offered().templates.find(item => item.id === draft?.template_id) || null;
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
      if (Array.isArray(data.periods)) periods = data.periods;
      if (typeof data.test_email === 'string') testEmail = data.test_email;
      if (data.campaign) {
        current = data.campaign;
        const index = campaigns.findIndex(item => item.id === current.id);
        if (current.journey) return;
        if (index >= 0) campaigns[index] = {...campaigns[index], ...current}; else campaigns.unshift(current);
      }
    }

    function renderList() {
      const open = current?.id || 0;
      list.innerHTML = '<div class="campaign-list-head"><h3 id="campaign-list-title">Campagnes <span class="count">'+campaigns.length+'</span></h3>'
        +(rights.can_prepare ? '<button type="button" class="button compact" data-campaign="new"'+(busy ? ' disabled' : '')+'>'+icon('plus')+'<span>Nouvelle</span></button>' : '')+'</div>'
        +(window.TriplanNextFillDepartures ? '<button type="button" class="button compact campaign-compare-open" data-campaign="fill"'+(busy ? ' disabled' : '')+'>'+icon('plane-departure')+'<span>Départs à remplir</span>'
          +(toFill === null ? '' : '<span class="count">'+number(toFill)+'</span>')+'</button>' : '')
        +(window.TriplanNextJourneys ? '<button type="button" class="button compact campaign-compare-open" data-campaign="journeys"'+(busy ? ' disabled' : '')+'>'+icon('route')+'<span>Parcours automatiques</span></button>' : '')
        +(campaigns.filter(launched).length > 1 ? '<button type="button" class="button compact campaign-compare-open" data-campaign="compare"'+(busy ? ' disabled' : '')+'>'+icon('table-columns')+'<span>Comparer les campagnes</span></button>' : '')
        +(campaigns.length ? '<ul class="campaign-items">'+campaigns.map(item => '<li><button type="button" class="campaign-item" data-campaign-open="'+item.id+'"'
          +(item.id === open ? ' aria-current="true"' : '')+'><span class="campaign-item-name">'+esc(item.name)+'</span>'
          +'<span class="campaign-item-meta">'+badge(item)+'<span>'+channelIcon(item.channel)+' '+esc(item.channel_label)+'</span>'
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
        +(chosen.opt_out ? 'Le bouton « Arrêter les promotions » retire le consentement WhatsApp de la personne.' : '')+'</p></fieldset>';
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
      const needed = isEmail() ? usesDestination(draft.email) || draft.email.blocks.some(block => block.type === 'departures' || block.type === 'cards')
        : !!template()?.variables.some(variable => variable.slot === 'card_item');
      if (catalogue || catalogueLoading || !needed) return;
      catalogueLoading = true; catalogueError = '';
      try { catalogue = await request('catalogue', signal); }
      catch (failure) { if (failure.name === 'AbortError') return; catalogueError = failure.message; }
      catalogueLoading = false;
      if (isEmail()) { redrawDynamic(); redrawDestination(); } else redrawMessage();
    }

    async function loadPromos() {
      if (promos || promosLoading || !isEmail() || !draft.email.blocks.some(block => block.type === 'promo')) return;
      promosLoading = true; promosError = '';
      try { promos = (await request('promos', signal)).promos || []; }
      catch (failure) { if (failure.name === 'AbortError') return; promosError = failure.message; }
      promosLoading = false;
      redrawDynamic(['promo']);
    }

    // The departures and cards blocks (or $types) again once their choices are read; the other blocks, and the focus, stay.
    function redrawDynamic(types = ['departures', 'cards']) {
      const lock = editable() ? '' : ' disabled', focused = [...editor.querySelectorAll('[data-block] [data-block-field]')].find(holdsFocus)?.id || '';
      editor.querySelectorAll('[data-block]').forEach(row => {
        const index = Number(row.dataset.block), block = draft?.email?.blocks[index];
        if (!block || !types.includes(block.type)) return;
        window.PrototypeControls?.release?.(row);
        row.outerHTML = blockHtml(block, index, lock);
        const fresh = editor.querySelector('[data-block="'+index+'"]');
        if (fresh) window.PrototypeControls?.enhance?.(fresh);
      });
      if (focused) shownField(document.getElementById(focused))?.focus();
    }

    // The default destination's field: hidden, and its choice unsaved, while nothing speaks of each person's destination.
    function syncDestination() {
      const box = editor.querySelector('[data-destination-default]'), chosen = box?.querySelector('select')?.value || '';
      if (!box) return;
      const own = usesDestination(draft.email);
      if (own && chosen) draft.email.destination_default = chosen; else delete draft.email.destination_default;
      box.hidden = !own;
      if (own && !catalogueError) void loadCatalogue();
    }

    // The same field again with its choices, which come from the catalogue.
    function redrawDestination() {
      const box = editor.querySelector('[data-destination-default]');
      if (!box || !draft?.email) return;
      const focused = holdsFocus(box.querySelector('select'));
      window.PrototypeControls?.release?.(box);
      box.innerHTML = destinationHtml(draft.email, editable() ? '' : ' disabled');
      window.PrototypeControls?.enhance?.(box);
      if (focused) shownField(box.querySelector('select')).focus();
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
      if (comparing) { renderComparison(); return; }
      if (shownView) return;
      if (!draft && !current) {
        editor.innerHTML = '<p class="campaign-empty">'+(rights.can_prepare ? 'Choisissez une campagne ou créez-en une.' : 'Aucune campagne à afficher.')+'</p>';
        return;
      }
      if (!isDraft()) { renderFollowUp(); return; }
      const lock = editable() ? '' : ' disabled';
      const {templates, others:unusable} = offered();
      const others = unusable.length ? '<details class="campaign-others"><summary>'+plural(unusable.length, 'modèle approuvé non utilisable', 'modèles approuvés non utilisables')+'</summary><ul>'
        +unusable.map(item => '<li><strong>'+esc(item.name)+' · '+esc(item.language)+'</strong> '+esc(item.reason)+'</li>').join('')+'</ul></details>' : '';
      const email = isEmail(), companies = email && toCompanies(draft.email);
      if (companies) draft.topic = BUSINESS;
      editor.innerHTML = '<form class="campaign-form" data-campaign-form data-channel="'+(email ? 'email' : 'whatsapp')+'" novalidate>'
        +(current ? '' : '<fieldset class="campaign-group" data-channel-choice><legend>Canal</legend><div class="campaign-when campaign-channel">'
          +['whatsapp', 'email'].map(channel => '<label><input type="radio" name="channel" value="'+channel+'"'+(draft.channel === channel ? ' checked' : '')+lock+'> '
            +channelIcon(channel)+' '+(channel === 'email' ? 'Email' : 'WhatsApp')+'</label>').join('')+'</div></fieldset>')
        +(journey() ? '<div class="campaign-journey"><button type="button" class="button compact" data-campaign="journeys">'+icon('arrow-left')+'<span>Parcours automatiques</span></button><h3 tabindex="-1">'+esc(draft.name)+'</h3></div>'
          : '<label class="field campaign-name">Nom de la campagne<input name="name" maxlength="120" required value="'+esc(draft.name)+'" autocomplete="off"'+lock+'></label>')
        +(rights.can_prepare ? '' : '<p class="campaign-note">'+icon('lock')+'<span>Lecture seule : préparer une campagne demande le droit « Préparer une campagne ».</span></p>')
        +(email && !journey() ? senderHtml(lock) : '')
        +(journey() ? '' : '<fieldset class="campaign-group"><legend>Destinataires</legend><div class="campaign-fields">'
        +'<label class="field">Audience<select name="audience"'+lock+'><option value="">Choisir…</option>'+choices.audiences.map(item => '<option value="'+item.id+'"'+(item.id === draft.audience_id ? ' selected' : '')+'>'
          +esc(item.name)+(item.count === null ? '' : ' · '+number(item.count))+'</option>').join('')+'</select></label>'
        +'<label class="field">Thème du consentement<select name="topic"'+(companies ? ' disabled' : lock)+'><option value="">Tous les thèmes</option>'+Object.entries(choices.topics).map(([key, label]) => '<option value="'+esc(key)+'"'
          +(key === draft.topic ? ' selected' : '')+'>'+esc(label)+'</option>').join('')+'</select></label></div>'
        +'<p class="campaign-hint">'+(companies ? 'Seuls les contacts B2B de l’audience qui acceptent le marketing par email et le thème Business, et qui ne sont pas sur la liste de suppression, reçoivent le message.' : 'Seules les personnes qui acceptent le marketing '+(email ? 'par email' : 'WhatsApp')+' (et ce thème) et qui ne sont pas sur la liste de suppression reçoivent le message.')+'</p></fieldset>')
        +(email ? emailHtml(lock)+'<div class="campaign-actions" data-campaign-actions></div></form>' : '<fieldset class="campaign-group"><legend>Modèle</legend>'+proposalHtml()+'<label class="field">Modèle marketing approuvé<select name="template"'+lock+'><option value="">Choisir…</option>'
        +templates.map(item => '<option value="'+esc(item.id)+'"'+(item.id === draft.template_id ? ' selected' : '')+'>'+esc(item.name+' · '+item.language)+'</option>').join('')+'</select></label>'
        +(draft.template_id && !template() ? '<p class="campaign-error" role="alert">'+icon('circle-exclamation')+'<span>Le modèle enregistré n’est plus approuvé : choisissez-en un autre.</span></p>' : '')
        +(templates.length || current?.proposal ? '' : '<p class="campaign-hint">Aucun modèle marketing approuvé : créez-en un dans « Modèles WhatsApp ».</p>')+others+'</fieldset>'
        +'<div data-campaign-message>'+variablesHtml(lock)+'</div>'
        +'<div class="campaign-actions" data-campaign-actions></div></form>');
      window.PrototypeControls?.enhance?.(editor);
      renderActions();
      void loadCatalogue(); void loadPromos();
    }

    // Who an email leaves from, with the address people see.
    function senderHtml(lock) {
      const chosen = toCompanies(draft.email) ? BUSINESS : 'marketing', address = choices.senders[chosen];
      return '<fieldset class="campaign-group"><legend>Expéditeur</legend><div class="campaign-when campaign-channel">'
        +[['marketing', 'Grand public', 'user-group'], [BUSINESS, 'Entreprises', 'building']].map(([key, label, symbol]) => '<label><input type="radio" name="sender" value="'+key+'"'+(key === chosen ? ' checked' : '')+lock+'> '
          +icon(symbol)+' '+label+'</label>').join('')+'</div>'
        +'<p class="campaign-hint">'+(address ? 'Part de '+esc(address)+'.' : 'Adresse d’expédition à renseigner dans « Réglages marketing ».')+'</p></fieldset>';
    }

    // The journey's own text until Meta approved it: what it says, then where it stands, or the button that submits it.
    function proposalHtml() {
      const own = current?.proposal;
      if (!own || own.status === 'APPROVED') return '';
      const state = {'':own.can_submit ? '' : 'Une personne qui gère les modèles WhatsApp peut l’envoyer à Meta.', PENDING:'Meta relit ce texte. Une fois approuvé, rouvrez ce message depuis « Parcours automatiques ».'}[own.status]
        ?? 'Meta n’accepte pas ce texte pour l’instant : voyez « '+own.name+' » dans « Modèles WhatsApp ».';
      return '<div class="campaign-proposal"><h4>Texte proposé pour ce parcours</h4><div class="campaign-bubble"><p>'+esc(own.text)+'</p><div class="campaign-bubble-buttons">'+own.buttons.map(text => '<span>'+esc(text)+'</span>').join('')+'</div></div>'
        +(state ? '<p class="campaign-hint">'+esc(state)+'</p>' : '<button type="button" class="button" data-campaign="submit-template"'+(busy ? ' aria-disabled="true"' : '')+'>'+icon('paper-plane')+'<span>'+(busy === 'template' ? 'Envoi…' : 'Envoyer à Meta pour validation')+'</span></button>')+'</div>';
    }

    // Meta receives the journey's text; nobody is written to.
    async function submitTemplate() {
      const {proposal} = current;
      if (busy || !(await confirm({signal, title:'Envoyer ce texte à Meta ?', details:[{label:'Modèle', value:proposal.name}, {label:'Texte', value:proposal.text}, {label:'Boutons', value:proposal.buttons.join(', ')}],
        message:'Meta le relit avant tout envoi. Personne ne le reçoit pour l’instant.', confirmLabel:'Envoyer à Meta'}))) return;
      read(); busy = 'template'; error = ''; renderEditor();
      try {
        const data = await request('journey_template', signal, {id:String(current.id)});
        apply(data); notice(data.notice);
      } catch (failure) {
        if (failure.name === 'AbortError') return;
        error = failure.message;
      }
      busy = ''; renderEditor();
      editor.querySelector('[data-campaign="submit-template"], .campaign-journey h3')?.focus();
    }

    // An email campaign's message: subject, preview text, layout, default first name, then its blocks.
    function emailHtml(lock) {
      const e = draft.email, layouts = choices.layouts.some(item => item.key === e.layout) || !e.layout ? choices.layouts : [...choices.layouts, {key:e.layout, name:e.layout+' (indisponible)'}];
      return '<fieldset class="campaign-group"><legend>Email</legend><div class="campaign-fields">'
        +'<label class="field"><span data-subject-label>'+(e.ab ? 'Objet A' : 'Objet')+'</span><input name="subject" maxlength="150" autocomplete="off" value="'+esc(e.subject)+'"'+lock+'></label>'
        +'<label class="field">Texte d’aperçu<input name="preheader" maxlength="150" autocomplete="off" placeholder="Affiché après l’objet dans la boîte" value="'+esc(e.preheader)+'"'+lock+'></label>'
        +'<label class="field">Mise en page<select name="layout"'+lock+'><option value="">Choisir…</option>'+layouts.map(item => '<option value="'+esc(item.key)+'"'+(item.key === e.layout ? ' selected' : '')+'>'
          +esc(item.name)+'</option>').join('')+'</select></label>'
        +'<label class="field">Prénom par défaut<input name="first_name_default" maxlength="40" autocomplete="off" placeholder="Ex. voyageur" value="'+esc(e.first_name_default)+'"'+lock+'></label></div>'
        +'<p class="campaign-hint">'+icon('user')+' Dans l’objet, un titre, un texte ou un bouton : <code>{{prenom}}</code> donne le prénom de chaque personne (sinon le prénom par défaut), <code>{{destination}}</code> sa destination d’intérêt'
          +(journey() === 'trip_anniversary' ? ', <code>{{voyage}}</code> le voyage fait il y a un an' : '')+'.</p>'
        +'<div class="campaign-group" data-destination-default'+(usesDestination(e) ? '' : ' hidden')+'>'+destinationHtml(e, lock)+'</div></fieldset>'
        +(journey() ? '' : splitFieldsHtml(e, lock))
        +'<fieldset class="campaign-group"><legend>Blocs <span class="count">'+e.blocks.length+'</span></legend><ol class="email-blocks" data-email-blocks>'+e.blocks.map((block, index) => blockHtml(block, index, lock)).join('')+'</ol>'
        +(lock ? '' : '<div class="email-add" role="group" aria-label="Ajouter un bloc">'+Object.entries(choices.blocks).map(([type, label]) => '<button type="button" class="button compact" data-block-add="'+esc(type)+'"'
          +(e.blocks.length >= 40 ? ' aria-disabled="true"' : '')+'>'+icon(BLOCK_ICONS[type] || 'plus')+'<span>'+esc(label)+'</span></button>').join('')+'</div>')
        +'<p class="campaign-hint">Texte : une ligne vide sépare les paragraphes ; <code>**gras**</code> ; <code>[texte](https://…)</code> pour un lien. Chaque lien reçoit les UTM '+(journey() ? 'du parcours' : 'de la campagne')+' (newsletter, email).</p>'
        +'<p class="campaign-hint">'+icon('rotate')+' Départs et cartes sont lus à chaque envoi : dates, prix et places du moment. Un départ complet ou un code promo qui n’est plus actif met '+(journey() ? 'le parcours en attente' : 'la campagne en pause')+'.</p></fieldset>';
    }

    // The destination of the people who have none of their own on sale.
    function destinationHtml(e, lock) {
      return '<div class="campaign-fields"><label class="field">Destination par défaut<select name="destination_default"'+(catalogue ? lock : ' disabled')+'>'+onSaleOptions(e.destination_default || '', NEXT)+'</select></label></div>'
        +'<p class="campaign-hint">'+icon('location-dot')+' Chaque personne voit '+(journey() === 'trip_anniversary' ? 'une destination proche de son voyage, sinon ' : '')+'son favori du site, sinon sa dernière demande, jamais un voyage déjà réservé ou fait. Sans départ en vente : la destination par défaut.</p>';
    }

    // The A/B test of the subject: off, its fields stay hidden and nothing of it is saved.
    function splitFieldsHtml(e, lock) {
      const {shares, hours, share, wait} = choices.split, ab = e.ab || {subject:'', share, hours:wait};
      const options = (values, chosen, label) => values.map(value => '<option value="'+value+'"'+(value === chosen ? ' selected' : '')+'>'+label(value)+'</option>').join('');
      return '<fieldset class="campaign-group"><legend>Test A/B de l’objet</legend>'
        +'<label class="field"><span>Tester un deuxième objet</span><span class="switch-field"><span data-split-state>'+(e.ab ? 'Oui' : 'Non')+'</span>'
        +'<input class="crm-toggle" type="checkbox" role="switch" name="ab" aria-label="Tester un deuxième objet"'+(e.ab ? ' checked' : '')+lock+'></span></label>'
        +'<div class="campaign-group" data-split-fields'+(e.ab ? '' : ' hidden')+'><label class="field">Objet B<input name="subject_b" maxlength="150" autocomplete="off" value="'+esc(ab.subject)+'"'+lock+'></label>'
        +'<div class="campaign-fields"><label class="field">Part de l’audience testée<select name="ab_share"'+lock+'>'+options(shares, ab.share, value => value+' %')+'</select></label>'
        +'<label class="field">Attente avant le choix<select name="ab_hours"'+lock+'>'+options(hours, ab.hours, value => plural(value, 'heure', 'heures'))+'</select></label></div>'
        +'<p class="campaign-hint">Une moitié de cette part reçoit l’objet A, l’autre l’objet B. Après l’attente, le reste de l’audience reçoit l’objet le plus ouvert ; à égalité, l’objet A.</p></div></fieldset>';
    }

    function blockHtml(block, index, lock) {
      const n = index + 1, count = draft.email.blocks.length, label = choices.blocks[block.type] || block.type, id = 'email-block-'+n;
      const field = (key, name, attrs = '') => '<label class="field" for="'+id+'-'+key+'">'+name+'<input id="'+id+'-'+key+'" data-block-field="'+key+'" autocomplete="off" value="'+esc(block[key])+'"'+attrs+lock+'></label>';
      const tools = lock ? '' : '<span class="email-block-tools">'
        +'<button type="button" class="icon-button" data-block-move="up" aria-label="Monter le bloc '+n+'"'+(index === 0 ? ' aria-disabled="true"' : '')+'>'+icon('arrow-up')+'</button>'
        +'<button type="button" class="icon-button" data-block-move="down" aria-label="Descendre le bloc '+n+'"'+(index === count - 1 ? ' aria-disabled="true"' : '')+'>'+icon('arrow-down')+'</button>'
        +'<button type="button" class="icon-button" data-block-remove aria-label="Supprimer le bloc '+n+'">'+icon('trash')+'</button></span>';
      const body = block.type === 'title' ? field('text', '<span class="sr-only">Titre du bloc '+n+'</span>', ' maxlength="200" placeholder="Titre"')
        : block.type === 'text' ? (lock ? '' : '<div class="email-text-tools" role="group" aria-label="Mise en forme du bloc '+n+'">'
            +'<button type="button" class="button compact" data-text-tool="bold">'+icon('bold')+'<span>Gras</span></button>'
            +'<button type="button" class="button compact" data-text-tool="link">'+icon('link')+'<span>Lien</span></button>'
            +'<button type="button" class="button compact" data-text-tool="name">'+icon('user')+'<span>Prénom</span></button>'
            +'<button type="button" class="button compact" data-text-tool="destination">'+icon('location-dot')+'<span>Destination</span></button>'
            +(journey() === 'trip_anniversary' ? '<button type="button" class="button compact" data-text-tool="trip">'+icon('suitcase-rolling')+'<span>Voyage</span></button>' : '')+'</div>')
          +'<label class="field" for="'+id+'-text"><span class="sr-only">Texte du bloc '+n+'</span><textarea id="'+id+'-text" data-block-field="text" rows="5" maxlength="5000"'+lock+'>'+esc(block.text)+'</textarea></label>'
        : block.type === 'image' ? '<div class="campaign-fields">'+field('url', 'Lien de l’image', ' type="url" inputmode="url" maxlength="1000" placeholder="https://…"')
            +(lock ? '' : '<button type="button" class="button compact email-block-pick" data-block-pick>'+icon('images')+'<span>Médiathèque</span></button>')
            +field('alt', 'Texte alternatif', ' maxlength="200" placeholder="Ce que montre l’image"')+field('link', 'Lien au clic (facultatif)', ' type="url" inputmode="url" maxlength="1000" placeholder="https://…"')+'</div>'
        : block.type === 'departures' ? departuresHtml(block, id, lock)
        : block.type === 'cards' ? cardsHtml(block, id, lock)
        : block.type === 'promo' ? promoHtml(block, id, lock)
        : '<div class="campaign-fields">'+field('label', 'Texte du bouton', ' maxlength="60" placeholder="Réserver"')+field('url', 'Lien', ' type="url" inputmode="url" maxlength="1000" placeholder="https://…"')+'</div>';
      return '<li class="email-block" data-block="'+index+'" data-type="'+esc(block.type)+'"><div class="email-block-head"><span class="email-block-title">'+icon(BLOCK_ICONS[block.type] || 'square')
        +'<span>Bloc '+n+' · '+esc(label)+'</span></span>'+tools+'</div>'+body+'</li>';
    }

    // What a select of the catalogue says while it is read, or when it could not be.
    const catalogueState = () => catalogue ? '' : catalogueLoading ? 'Chargement du catalogue…' : catalogueError ? 'Catalogue indisponible' : 'Chargement du catalogue…';
    const choice = (value, label, chosen) => '<option value="'+esc(value)+'"'+(value === chosen ? ' selected' : '')+'>'+esc(label)+'</option>';

    // The destinations with departures on sale ($first: a choice put before them); a saved one no longer on sale stays shown.
    function onSaleOptions(chosen, first = null) {
      const onSale = catalogue?.on_sale || [], known = first?.value === chosen || onSale.some(item => item.value === chosen);
      return '<option value="">'+esc(catalogueState() || 'Choisir…')+'</option>'+(first ? choice(first.value, first.label, chosen) : '')
        +(chosen && !known ? choice(chosen, catalogue ? 'Plus de départ en vente ('+chosen+')' : chosen, chosen) : '')
        +onSale.map(item => choice(item.value, item.label, chosen)).join('');
    }

    // « Départs »: a destination with departures on sale, or each person's own, and how many of them.
    function departuresHtml(block, id, lock) {
      return '<div class="campaign-fields email-block-departures"><label class="field" for="'+id+'-destination">Destination<select id="'+id+'-destination" data-block-field="destination"'+(catalogue ? lock : ' disabled')+'>'
        +onSaleOptions(block.destination, {value:PERSONAL, label:PERSONAL_LABEL})+'</select></label>'
        +'<label class="field" for="'+id+'-count">Départs affichés<select id="'+id+'-count" data-block-field="count"'+lock+'>'
        +Array.from({length:DEPARTURES}, (_, index) => choice(String(index + 1), String(index + 1), String(block.count || 3))).join('')+'</select></label></div>'
        +(catalogueError ? '<p class="campaign-hint is-error" role="alert">'+esc(catalogueError)+'</p>' : '');
    }

    // « Cartes »: up to three departures, destinations or activities of the catalogue; a saved choice no longer offered stays shown.
    function cardsHtml(block, id, lock) {
      const groups = catalogue?.groups || [], wait = catalogueState();
      const select = index => {
        const value = block.items?.[index] || '', known = groups.some(group => group.items.some(item => item.value === value));
        return '<label class="field" for="'+id+'-card-'+index+'">Carte '+(index + 1)+'<select id="'+id+'-card-'+index+'" data-block-field="items" data-item="'+index+'"'+(catalogue ? lock : ' disabled')+'>'
          +'<option value="">'+esc(wait || 'Aucune')+'</option>'
          +(value && !known ? choice(value, catalogue ? 'Plus proposé : '+value : value, value) : '')
          +groups.filter(group => group.items.length).map(group => '<optgroup label="'+esc(group.label)+'">'+group.items.map(item => choice(item.value, item.label, value)).join('')+'</optgroup>').join('')
          +'</select></label>';
      };
      return '<div class="campaign-fields email-block-choices">'+Array.from({length:CARDS}, (_, index) => select(index)).join('')+'</div>'
        +(catalogueError ? '<p class="campaign-hint is-error" role="alert">'+esc(catalogueError)+'</p>' : '');
    }

    // « Code promo »: an active travel code of « Codes promo », shown in the email as it is.
    function promoHtml(block, id, lock) {
      const list = promos || [], known = list.some(item => String(item.id) === block.promo);
      const wait = promos ? '' : promosError ? 'Codes indisponibles' : 'Chargement des codes…';
      return '<div class="campaign-fields email-block-choices"><label class="field" for="'+id+'-promo">Code<select id="'+id+'-promo" data-block-field="promo"'+(promos ? lock : ' disabled')+'>'
        +'<option value="">'+esc(wait || 'Choisir…')+'</option>'+(block.promo && !known ? choice(block.promo, promos ? 'Plus accepté au paiement ('+block.promo+')' : block.promo, block.promo) : '')
        +list.map(item => choice(String(item.id), item.label, block.promo)).join('')+'</select></label></div>'
        +(promosError ? '<p class="campaign-hint is-error" role="alert">'+esc(promosError)+'</p>'
          : promos && !list.length ? '<p class="campaign-hint">Aucun code voyage actif : créez-en un dans « Codes promo ».</p>' : '');
    }

    // The blocks again after an addition, a move or a removal; the rest of the form stays as typed.
    function redrawBlocks(focus) {
      const host = editor.querySelector('[data-email-blocks]');
      if (!host) return;
      window.PrototypeControls?.release?.(host);
      host.innerHTML = draft.email.blocks.map((block, index) => blockHtml(block, index, '')).join('');
      window.PrototypeControls?.enhance?.(host);
      const legend = host.closest('fieldset')?.querySelector('legend .count');
      if (legend) legend.textContent = String(draft.email.blocks.length);
      const full = draft.email.blocks.length >= 40;
      editor.querySelectorAll('[data-block-add]').forEach(button => { if (full) button.setAttribute('aria-disabled', 'true'); else button.removeAttribute('aria-disabled'); });
      focus?.();
      syncDestination();
      renderActions(); lockSteps(); schedulePreview();
    }

    async function blockAction(control) {
      if (!editable()) return;
      read();
      const row = control.closest('[data-block]'), blocks = draft.email.blocks;
      if (control.dataset.blockAdd) {
        if (blocks.length >= 40) return;
        blocks.push(emptyBlock(control.dataset.blockAdd));
        const first = (index => () => editor.querySelector('[data-block="'+index+'"] [data-block-field]'))(blocks.length - 1);
        redrawBlocks(() => shownField(first())?.focus());
        // A departures, cards or promo block's first select waits for its choices: the focus goes there once they are read.
        if (!holdsFocus(first())) void Promise.all([loadCatalogue(), loadPromos()]).then(() => { if (document.activeElement === control || document.activeElement === document.body) shownField(first())?.focus(); });
        return;
      }
      const index = Number(row?.dataset.block);
      if (!Number.isInteger(index) || !blocks[index]) return;
      if (control.dataset.blockMove) {
        const to = control.dataset.blockMove === 'up' ? index - 1 : index + 1;
        if (to < 0 || to >= blocks.length) return;
        [blocks[index], blocks[to]] = [blocks[to], blocks[index]];
        redrawBlocks(() => {
          const moved = editor.querySelector('[data-block="'+to+'"]');
          (moved?.querySelector('[data-block-move="'+control.dataset.blockMove+'"]:not([aria-disabled])') || moved?.querySelector('[data-block-move]:not([aria-disabled])'))?.focus();
        });
        return;
      }
      if (filledBlock(blocks[index]) && !(await confirm({signal, title:'Supprimer le bloc '+(index + 1)+' ?', message:'Son contenu sera perdu.', confirmLabel:'Supprimer'}))) return;
      blocks.splice(index, 1);
      redrawBlocks(() => (editor.querySelector('[data-block="'+Math.min(index, blocks.length - 1)+'"] [data-block-remove]') || editor.querySelector('[data-block-add]'))?.focus());
    }

    // An image block's picture from the media library (scope « campaign »): its light JPEG copy for emails (#975), or
    // its large size when none can be made, and its alternative text.
    let picking = null;
    async function pickImage(control) {
      if (!editable() || picking) return;
      read();
      const index = Number(control.closest('[data-block]')?.dataset.block), block = draft.email.blocks[index];
      if (!block) return;
      if (!window.CrmMediaLibrary?.pick) { notice('La médiathèque est indisponible. Réessayez.'); return; }
      picking = window.CrmMediaLibrary.pick({multiple:false, scope:'campaign', recordId:current?.id || 0, anchor:control});
      const item = (await picking)?.[0];
      picking = null;
      if (!item || draft?.email?.blocks[index] !== block) return;
      let url = item.sizes?.large?.url || item.url || '';
      if (Number(item.id) > 0) {
        try { url = (await request('photo', signal, {attachment:String(item.id)})).url || url; }
        catch (failure) { if (failure.name === 'AbortError') return; }
        if (draft?.email?.blocks[index] !== block) return;
      }
      block.url = url;
      if (!block.alt.trim()) block.alt = item.alt || '';
      redrawBlocks(() => editor.querySelector('[data-block="'+index+'"] [data-block-pick]')?.focus());
    }

    // Bold, a link, the first name or the destination at the caret of a text block.
    function textTool(control) {
      const area = control.closest('[data-block]')?.querySelector('textarea');
      if (!area || area.disabled) return;
      const start = area.selectionStart, end = area.selectionEnd, chosen = area.value.slice(start, end);
      const tool = control.dataset.textTool;
      const text = tool === 'bold' ? '**'+(chosen || 'texte')+'**' : tool === 'link' ? '['+(chosen || 'texte du lien')+'](https://)' : tool === 'destination' ? '{{destination}}' : tool === 'trip' ? '{{voyage}}' : '{{prenom}}';
      area.focus();
      area.setRangeText(text, start, end, 'end');
      // A new link selects its address, to type it at once.
      if (tool === 'link') { const at = area.selectionEnd - 9; area.setSelectionRange(at, at + 8); }
      area.dispatchEvent(new Event('input', {bubbles:true}));
    }

    function renderActions() {
      const actions = editor.querySelector('[data-campaign-actions]');
      if (!actions) return;
      actions.innerHTML = (error ? '<p class="campaign-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(error)+'</span></p>' : '')
        +(editable() ? '<div class="campaign-buttons">'+(current && !journey() ? '<button type="button" class="button is-danger" data-campaign="delete"'+(busy ? ' disabled' : '')+'>'+icon('trash')+'<span>'+(busy === 'delete' ? 'Suppression…' : 'Supprimer')+'</span></button>' : '')
          +'<button type="submit" class="button primary"'+(busy || !dirty() ? ' aria-disabled="true"' : '')+'>'+icon('floppy-disk')+'<span>'+(busy === 'save' ? 'Enregistrement…' : 'Enregistrer')+'</span></button></div>' : '')
        +(current?.updated_at ? '<p class="campaign-meta">Modifiée le '+esc(when(current.updated_at))+(current.updated_by ? ' par '+esc(current.updated_by) : '')+'</p>' : '');
    }

    // A launched campaign: its counters from the send and from Meta's reports, its note and its commands.
    function renderFollowUp() {
      const item = current, email = item.channel === 'email', stats = item.stats || {}, total = item.recipients_count || 0, waiting = stats.pending ?? (item.counts?.queued || 0) + (item.counts?.sending || 0);
      const done = Math.max(0, total - waiting), percent = total ? Math.round(done * 100 / total) : 0;
      const tile = (label, value, hint = '') => '<div class="campaign-tile"><strong>'+number(value)+'</strong><span>'+esc(label)+'</span>'+(hint ? '<small>'+esc(hint)+'</small>' : '')+'</div>';
      const left = tile('Désinscriptions', stats.unsubscribed, 'sous 30 jours');
      const reasons = (title, rows) => rows?.length ? '<div class="campaign-reasons"><h4>'+esc(title)+'</h4><ul>'+rows.map(row => '<li><span>'+esc(row.label)+'</span><span>'+number(row.count)+'</span></li>').join('')+'</ul></div>' : '';
      const command = (name, label, symbol, tone = '') => '<button type="button" class="button'+tone+'" data-campaign="'+name+'"'+(busy ? ' disabled' : '')+'>'+icon(symbol)+'<span>'+(busy === name ? label+'…' : label)+'</span></button>';
      const commands = !rights.can_send ? '' : (item.status === 'scheduled' ? command('cancel', 'Annuler la programmation', 'calendar-xmark') : '')
        +(item.status === 'sending' ? command('pause', 'Mettre en pause', 'pause') : '')
        +(item.status === 'paused' ? command('resume', 'Reprendre', 'play', ' primary') : '')
        +(['scheduled', 'sending', 'paused'].includes(item.status) ? command('stop', 'Arrêter', 'stop', ' is-danger') : '');
      editor.innerHTML = '<div class="campaign-follow"><div class="campaign-follow-head"><h3>'+esc(item.name)+'</h3>'+badge(item)+'</div>'
        +'<p class="campaign-meta">'+esc([email ? item.channel_label : 'WhatsApp', item.audience || 'Audience supprimée', item.topic ? choices.topics[item.topic] || item.topic : 'Tous les thèmes', email ? (item.ab ? '' : item.email?.subject) : item.template].filter(Boolean).join(' · '))+'</p>'
        +(item.note ? '<p class="campaign-note" role="status">'+icon('circle-info')+'<span>'+esc(item.note)+'</span></p>' : '')
        +(item.status === 'scheduled' ? '<p class="campaign-reach">Envoi prévu le '+esc(when(item.scheduled_at))+' à '+plural(total, 'destinataire', 'destinataires')+' (liste arrêtée au lancement).</p>'
          : '<div class="campaign-progress"><div class="campaign-progress-label"><span>'+number(done)+' sur '+plural(total, 'destinataire', 'destinataires')+' traités</span><span>'+percent+' %</span></div>'
            +'<div class="campaign-bar" role="progressbar" aria-label="Destinataires traités" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+percent+'"><span style="width:'+percent+'%"></span></div></div>')
        +splitHtml(item)
        +(item.stats ? '<div class="campaign-tiles">'+(email ? tile('Envoyés', stats.accepted)+tile('Remis', stats.delivered)+tile('Ouverts', stats.opened)+tile('Cliqués', stats.clicked)+left
            +tile('Rebonds', stats.bounced)+(stats.complaints ? tile('Plaintes', stats.complaints, 'signalé comme spam') : '')
            : tile('Acceptés par Meta', stats.accepted)+tile('Remis', stats.delivered)+tile('Lus', stats.read)+tile('Réponses', stats.replied)+left)
          +tile('Échecs', stats.failed)+tile('Ignorés', stats.skipped, 'consentement, valeur absente')
          +(stats.simulated ? tile('Simulés', stats.simulated, 'hors production') : '')+(stats.uncertain ? tile('Incertains', stats.uncertain, 'jamais renvoyés') : '')
          +(stats.cancelled ? tile('Non envoyés', stats.cancelled, 'campagne arrêtée') : '')+tile('En attente', stats.pending)+'</div>'
          +reasons('Échecs', stats.failed_reasons)+reasons('Ignorés', stats.skipped_reasons) : '<span class="skeleton-bar"></span>')
        +resultsHtml()
        +(error ? '<p class="campaign-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(error)+'</span></p>' : '')
        +(commands ? '<div class="campaign-buttons"><span class="campaign-buttons-end">'+commands+'</span></div>'
          : ['scheduled', 'sending', 'paused'].includes(item.status) ? '<p class="campaign-hint">Mettre en pause ou arrêter demande le droit « Envoyer une campagne ».</p>' : '')
        +'<p class="campaign-hint">'+(email ? 'Remis, ouverts, cliqués et rebonds viennent des événements d’Amazon SES ; une ouverture compte seulement si la messagerie affiche les images.'
          : 'Remis, lus et réponses viennent des accusés de Meta et de la boîte de réception ; les réponses arrivent dans la boîte de réception.')+'</p></div>';
    }

    // What the campaign brought in, with Pilotage's words: by its link, then after a reply (WhatsApp).
    function resultsHtml() {
      if (!current || isDraft() || current.status === 'scheduled') return '';
      const open = '<section class="campaign-results" data-campaign-results aria-labelledby="campaign-results-title"><h4 id="campaign-results-title" tabindex="-1">Résultats</h4>';
      if (resultsError) return open+'<p class="campaign-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(resultsError)+'</span></p>'
        +'<button type="button" class="button" data-campaign="results">'+icon('rotate-right')+'<span>Réessayer</span></button></section>';
      if (results?.id !== current.id) return open+'<span class="skeleton-bar"></span><span class="skeleton-bar"></span></section>';
      const email = current.channel === 'email', money = results.total.received !== null, names = {link:'Par le lien', reply:'Après une réponse'};
      const columns = [...results.rows.map(row => [names[row.key] || row.key, row]), ...(results.rows.length > 1 ? [['Total', results.total]] : [])];
      const line = (label, key) => '<tr><th scope="row">'+label+'</th>'+columns.map(([, row]) => '<td>'+number(Math.round(row[key]))+'</td>').join('')+'</tr>';
      const cost = email ? 'Coût des emails non suivi dans le CRM.' : !results.cost ? 'Coût indisponible.'
        : 'Coût : '+results.cost.label+(!money ? '' : results.return !== null ? ' · '+number(results.return)+' MAD encaissés pour 1 MAD dépensé' : results.cost.currency !== 'MAD' ? ' · autre devise que l’encaissé, sans rapport calculé' : '')+'.';
      const notes = [cost, results.outside_report ? 'Dont '+plural(results.outside_report, 'demande', 'demandes')+' hors voyages de groupe, absente'+(results.outside_report > 1 ? 's' : '')+' de « Rentabilité des campagnes ».' : '',
        results.other_currencies ? plural(results.other_currencies, 'encaissement', 'encaissements')+' dans une autre devise, non compté'+(results.other_currencies > 1 ? 's' : '')+'.' : ''].filter(Boolean);
      return open+'<div class="campaign-results-table"><table><thead><tr><th scope="col"><span class="sr-only">Résultat</span></th>'+columns.map(([label]) => '<th scope="col">'+esc(label)+'</th>').join('')+'</tr></thead>'
        +'<tbody>'+line('Demandes', 'leads')+line('Réservations', 'bookings')+line('Payés', 'paid')+(money ? line('Encaissé (MAD)', 'received') : '')+'</tbody></table></div>'
        +(results.departure ? '<p class="campaign-reach"><strong>'+plural(results.departure.seats, 'place remplie', 'places remplies')+'</strong> sur le départ '+esc(results.departure.label)+'.</p>' : '')
        +notes.map(text => '<p class="campaign-meta">'+esc(text)+'</p>').join('')
        +'<p class="campaign-hint">Demandes faites dans les '+results.days+' jours après '+(email ? 'un clic dans l’email' : 'un clic sur une carte ou une réponse au message')+'.</p></section>';
    }

    async function loadResults() {
      if (!current || isDraft() || current.status === 'scheduled') return;
      const id = current.id;
      try {
        const data = await request('results', signal, {id:String(id)});
        if (current?.id !== id) return;
        results = {...data.results, id}; resultsError = '';
      } catch (failure) {
        if (failure.name === 'AbortError' || current?.id !== id) return;
        // Figures already on screen stay: they are only older.
        if (results?.id !== id) resultsError = failure.message;
      }
      drawResults();
    }

    // The section alone, again: the focus it held goes to « Réessayer », else to its title.
    function drawResults() {
      const section = editor.querySelector('[data-campaign-results]');
      if (!section) return;
      const held = section.contains(document.activeElement);
      section.outerHTML = resultsHtml();
      if (held) (editor.querySelector('[data-campaign="results"]') || editor.querySelector('#campaign-results-title')).focus();
    }

    // The head stays while the period changes, so its field keeps the focus; the table is drawn again.
    function renderComparison() {
      editor.innerHTML = '<div class="campaign-compare"><div class="campaign-compare-head"><button type="button" class="button compact" data-campaign="back">'+icon('arrow-left')+'<span>Campagnes</span></button>'
        +'<h3 id="campaign-compare-title" tabindex="-1">Comparer les campagnes</h3><label class="field"><span>Lancées dans les</span><select data-compare-period>'
        +periods.map(item => '<option value="'+item.days+'"'+(item.days === period ? ' selected' : '')+'>'+esc(item.label)+'</option>').join('')+'</select></label></div>'
        +'<div class="campaign-compare-body" data-compare-body>'+comparisonHtml()+'</div><p class="sr-only" role="status" data-compare-status></p></div>';
      window.PrototypeControls?.enhance?.(editor);
    }

    function comparisonHtml() {
      if (comparisonError) return '<p class="campaign-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(comparisonError)+'</span></p>'
        +'<button type="button" class="button" data-campaign="comparison">'+icon('rotate-right')+'<span>Réessayer</span></button>';
      if (!comparison) return '<span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span>';
      if (!comparison.campaigns.length) return '<p class="campaign-empty">Aucune campagne lancée sur cette période.</p>';
      const money = comparison.campaigns[0].received !== null, columns = FIGURES.filter(column => money || !column.money);
      const cell = (row, column) => {
        const value = figure(row, column);
        if (value === null) return '<td><span aria-hidden="true">—</span><span class="sr-only">Non disponible</span></td>';
        return column.of ? '<td>'+rate(value)+'<small>'+number(row[column.key])+'</small></td>' : '<td>'+(column.key === 'cost' ? esc(row.cost.label) : number(column.key === 'received' ? Math.round(value) : value))+'</td>';
      };
      const line = (head, row) => '<tr><th scope="row">'+head+'</th>'+columns.map(column => cell(row, column)).join('')+'</tr>';
      const sorter = (key, label, title = '') => '<th scope="col" aria-sort="'+(order.key !== key ? 'none' : order.down ? 'descending' : 'ascending')+'"><button type="button" data-compare-sort="'+key+'"'+(title ? ' title="'+esc(title)+'"' : '')+'>'
        +'<span>'+esc(label)+'</span>'+icon(order.key !== key ? 'sort' : order.down ? 'sort-down' : 'sort-up')+'</button></th>';
      const column = FIGURES.find(item => item.key === order.key), value = row => column ? figure(row, column) : Date.parse(row.launched_at);
      // What is not known stays last, whatever the order.
      const rows = [...comparison.campaigns].sort((a, b) => { const x = value(a), y = value(b); return x === y ? 0 : x === null ? 1 : y === null ? -1 : order.down ? y - x : x - y; });
      const notes = ['Remis : part des envoyés. Ouverts, clics, réponses, désinscriptions et plaintes : part des remis. Une ouverture d’email est approximative : comparez plutôt les clics.',
        'Demandes : dans les '+comparison.window+' jours après un clic ou une réponse. Désinscriptions : dans les '+comparison.window+' jours après la dernière campagne reçue.',
        '— : non disponible, comme les clics sur WhatsApp, les réponses aux emails et leur coût.',
        comparison.outside_report ? 'Dont '+plural(comparison.outside_report, 'demande', 'demandes')+' hors voyages de groupe, absente'+(comparison.outside_report > 1 ? 's' : '')+' de « Rentabilité des campagnes ».' : '',
        comparison.other_currencies ? plural(comparison.other_currencies, 'encaissement', 'encaissements')+' dans une autre devise, non compté'+(comparison.other_currencies > 1 ? 's' : '')+'.' : ''].filter(Boolean);
      return '<div class="campaign-compare-table" tabindex="0" role="region" aria-labelledby="campaign-compare-title"><table><thead><tr>'+sorter('launched_at', 'Campagne', 'Trier par date de lancement')
        +columns.map(item => sorter(item.key, item.label)).join('')+'</tr></thead>'
        +'<tbody class="campaign-compare-channels">'+comparison.channels.map(row => line('<span>'+channelIcon(row.channel)+' '+esc(row.label)+'</span><small>'+plural(row.campaigns, 'campagne', 'campagnes')+'</small>', row)).join('')+'</tbody>'
        +'<tbody>'+rows.map(row => line('<button type="button" data-campaign-open="'+row.id+'">'+esc(row.name)+'</button><small>'+channelIcon(row.channel)+'<span class="sr-only">'+esc(row.channel === 'email' ? 'Email' : 'WhatsApp')+'</span> '
          +esc(when(row.launched_at).slice(0, 10))+'</small>', row)).join('')+'</tbody></table></div>'
        +notes.map(text => '<p class="campaign-hint">'+esc(text)+'</p>').join('');
    }

    function drawComparison() {
      const body = editor.querySelector('[data-compare-body]');
      if (!body) return;
      const held = body.contains(document.activeElement);
      body.innerHTML = comparisonHtml();
      body.removeAttribute('aria-busy');
      if (held) (body.querySelector('[data-campaign="comparison"]') || editor.querySelector('#campaign-compare-title')).focus();
    }

    async function loadComparison() {
      const turn = ++comparisonTurn;
      editor.querySelector('[data-compare-body]')?.setAttribute('aria-busy', 'true');
      try {
        const data = await request('compare', signal, {days:String(period)});
        if (turn !== comparisonTurn || !comparing) return;
        comparison = data; comparisonError = '';
        drawComparison();
        editor.querySelector('[data-compare-status]').textContent = plural(data.campaigns.length, 'campagne', 'campagnes')+' sur cette période.';
      } catch (failure) {
        if (failure.name === 'AbortError' || turn !== comparisonTurn || !comparing) return;
        comparisonError = failure.message;
        drawComparison();
      }
    }

    // A view that takes the whole page: the open campaign is left, and « Campagnes » goes back to it.
    function wholePage(view) {
      before = (!journey() && current?.id) || before;
      shownView?.destroy(); shownView = null;
      comparing = view === 'compare'; current = null; draft = null; error = '';
      clearTimeout(poll); clearTimeout(testCheck); dropPreview();
      page.dataset.view = view;
      const url = new URL(location.href);
      url.searchParams.set('view', view); url.searchParams.delete('campaign');
      history.replaceState(history.state, '', url);
    }

    function compare() {
      wholePage('compare');
      comparison = null; comparisonError = '';
      renderEditor();
      void loadComparison();
    }

    function fill() {
      wholePage('fill');
      window.PrototypeControls?.release?.(editor);
      shownView = window.TriplanNextFillDepartures.mount(editor, {request, notice, counted:count => { toFill = count; },
        open:id => { const item = campaigns.find(row => row.id === id); if (item) { open(item); list.querySelector('[data-campaign-open="'+id+'"]')?.focus(); } },
        prepared:data => { apply(data); choices.audiences = data.audiences; open(current); editor.querySelector('input[name="name"]')?.focus(); }});
    }

    function journeys() {
      wholePage('journeys');
      window.PrototypeControls?.release?.(editor);
      shownView = window.TriplanNextJourneys.mount(editor, {request, notice, confirm, open:id => openJourney(id, true)});
    }

    // A journey's message, read apart: it is not in the list. $focus: whether it was just asked for.
    async function openJourney(id, focus = false) {
      const {campaign} = await request('get', signal, {id:String(id)});
      open(campaign);
      if (focus) editor.querySelector('.campaign-journey h3')?.focus();
    }

    // A launched campaign's A/B test: what each subject got, the one kept, or the choice before the end of the wait.
    function splitHtml(item) {
      const ab = item.ab;
      if (!ab) return '';
      const others = plural(ab.rest, 'autre personne', 'autres personnes'), waiting = !ab.winner && !!ab.until, open = ['sending', 'paused'].includes(item.status);
      const state = ab.winner ? 'Objet '+ab.winner.toUpperCase()+(ab.decided_by ? ' choisi par '+ab.decided_by : ' retenu automatiquement')+' le '+when(ab.decided_at)+', pour '+others+'.'
        : !open && item.status !== 'scheduled' ? 'Campagne arrêtée avant le choix de l’objet.'
        : waiting && item.status === 'paused' ? 'En pause : '+others+' en attente de la reprise.'
        : waiting ? 'L’objet le plus ouvert part le '+when(ab.until)+' à '+others+'.'
        : 'Les deux objets partent d’abord ; le plus ouvert part '+plural(ab.hours, 'heure', 'heures')+' après à '+others+'.';
      const option = (key, group) => {
        const name = 'Objet '+key.toUpperCase(), rate = group.sent ? (group.opened * 100 / group.sent).toLocaleString('fr-FR', {maximumFractionDigits:1}) : '0';
        return '<li class="campaign-split-option"'+(ab.winner === key ? ' data-kept' : '')+'><p class="campaign-split-name"><strong>'+name+'</strong>'+(ab.winner === key ? '<span class="campaign-status" data-status="done">'+icon('check')+' Retenu</span>' : '')+'</p>'
          +'<p class="campaign-split-subject">'+esc(group.subject)+'</p><p class="campaign-meta">'+plural(group.sent, 'envoyé', 'envoyés')+' · '+plural(group.opened, 'ouvert', 'ouverts')+' ('+rate+' %) · '+plural(group.clicked, 'cliqué', 'cliqués')+'</p>'
          +(waiting && open && rights.can_send ? '<button type="button" class="button" data-campaign="winner" data-variant="'+key+'"'+(busy ? ' disabled' : '')+'>'+icon('paper-plane')+'<span>Choisir l’objet '+key.toUpperCase()+'</span></button>' : '')+'</li>';
      };
      return '<section class="campaign-split" aria-labelledby="campaign-split-title"><h4 id="campaign-split-title">Test A/B de l’objet</h4><p class="campaign-meta">'+esc(state)+'</p>'
        +'<ul class="campaign-split-options">'+option('a', ab.a)+option('b', ab.b)+'</ul></section>';
    }

    // The send panel: who receives it, the message, the cost, the limit, then test, approval and launch.
    function renderPanel() {
      // The title and the live region are drawn once; only the body changes.
      if (!panel.querySelector('[data-panel-body]')) panel.innerHTML = '<h3 id="campaign-panel-title"></h3><div class="campaign-panel-body" data-panel-body></div><p class="sr-only" role="status" data-panel-status></p>';
      const body = panel.querySelector('[data-panel-body]'), status = panel.querySelector('[data-panel-status]');
      panel.querySelector('h3').textContent = journey() ? 'Aperçu et test' : isDraft() ? 'Envoi' : 'Suivi';
      body.classList.toggle('is-stale', previewing && !!preview && isDraft());
      if (!draft && !current) { body.innerHTML = '<p class="campaign-empty">Aucune campagne ouverte.</p>'; return; }
      if (!isDraft()) { body.innerHTML = timelineHtml(); return; }
      const choosing = holdsFocus(body.querySelector('[data-shown-destination]'));
      body.innerHTML = preview ? (isEmail() ? emailSendHtml() : sendHtml()) : previewError ? '<p class="campaign-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(previewError)+'</span></p><button type="button" class="button" data-campaign="preview">'+icon('rotate-right')+'<span>Réessayer</span></button>'
        : '<span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span>';
      if (choosing) { window.PrototypeControls?.enhance?.(body); shownField(body.querySelector('[data-shown-destination]'))?.focus(); }
      // Screen readers hear the count once it is fresh.
      if (preview && !previewing && !journey()) status.textContent = plural(preview.count, 'destinataire', 'destinataires')+(isEmail() ? ' par email.' : ' sur WhatsApp.');
    }

    function limitHtml(limit) {
      if (!limit) return '';
      return '<p class="campaign-meta">'+icon('gauge')+' Limite WhatsApp : '+number(limit.used)+' / '+number(limit.limit)+' personnes sur 24 h'+(limit.known ? '' : ' (palier le plus bas supposé)')
        +' · '+number(limit.capacity)+' encore possibles pour les campagnes. Au-delà, l’envoi reprend seul.</p>';
    }

    // The daily cap of the email's sender (« Réglages marketing »), its campaigns together; nothing without one.
    function capHtml(cap, companies) {
      return !cap?.cap ? '' : '<p class="campaign-meta">'+icon('gauge')+' Plafond quotidien : '+number(cap.used)+' / '+plural(cap.cap, 'email', 'emails')+(companies ? ' aux entreprises' : '')+' sur 24 h, toutes campagnes confondues'
        +(cap.days > 1 ? ' · envoi sur environ '+number(cap.days)+' jours' : '')+'. Au-delà, l’envoi reprend seul.</p>';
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
      const testTo = item?.tested?.to ? '+'+item.tested.to : testNumbers[0] ? '+'+testNumbers[0] : '';
      const test = !rights.can_prepare ? '' : '<div class="campaign-step"><h4>'+icon(tested ? 'circle-check' : 'paper-plane')+'<span>Test</span></h4>'
        +(item?.tested?.at ? '<p class="campaign-meta">'+(tested ? 'Testé' : item.tested.sent ? 'Message changé depuis le test' : 'Test échoué')+' : le '+esc(when(item.tested.at))+(item.tested.to ? ' vers +'+esc(item.tested.to) : '')
          +(item.tested.sent ? '' : ' · '+esc(item.tested.result))+'</p>' : '<p class="campaign-meta">'+(journey() ? 'Obligatoire avant la mise en marche.' : 'Obligatoire avant le lancement.')+'</p>')
        +'<div class="campaign-inline"><label class="field"><span class="sr-only">Numéro du test</span><input data-test-number type="tel" inputmode="tel" autocomplete="off" value="'+esc(testTo)+'" placeholder="+212…"></label>'
        +'<button type="button" class="button" data-campaign="test"'+(busy || !ready ? ' aria-disabled="true"' : '')+'>'+icon('paper-plane')+'<span>'+(busy === 'test' ? 'Envoi…' : 'Envoyer un test')+'</span></button></div>'
        +(!stored && journey() ? '<p class="campaign-hint">Enregistrez le message pour le tester.</p>' : '')
        +(simulated ? '<p class="campaign-hint">Hors production, seuls les numéros de test (« Clés API ») reçoivent un message.</p>' : '')+'</div>';
      if (journey()) return limitHtml(p.limit)+sample+problems+journeyEnd(test, ready && tested);
      const approval = approvalHtml(approvalNeeded, approved, ready);
      const launch = launchHtml(ready && tested && (!approvalNeeded || approved) && p.count > 0, stored, tested, ready, '');
      return '<div class="campaign-total"><strong>'+number(p.count)+'</strong><span>'+(p.count > 1 ? 'destinataires' : 'destinataire')+' sur WhatsApp</span></div>'
        +(p.contacts ? '<p class="campaign-meta">Sur '+plural(p.contacts, 'contact', 'contacts')+' de l’audience</p>' : '')+reasons
        +(simulated && p.count ? '<p class="campaign-note">'+icon('flask')+'<span>Hors production : '+plural(p.live, 'numéro de test recevra', 'numéros de test recevront')+' le message ; '+plural(p.simulated, 'envoi simulé', 'envois simulés')+'.</span></p>' : '')
        +'<p class="campaign-cost">'+icon('coins')+'<span>Coût estimé : '+(p.cost ? esc(p.cost.label) : 'indisponible')+'</span></p>'
        +limitHtml(p.limit)+sample+problems
        +(stepError ? '<p class="campaign-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(stepError)+'</span></p>' : '')+test+approval+launch;
    }

    // A journey's message ends with its test: the journey itself is turned on on its own page.
    const journeyEnd = (test, done) => (stepError ? '<p class="campaign-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(stepError)+'</span></p>' : '')+test
      +(done ? '<p class="campaign-note" data-ready>'+icon('circle-check')+'<span>Message prêt : mettez le parcours en marche dans « Parcours automatiques ».</span></p>' : '');

    // The launch: now or at a date, once the message is ready, tested and approved; $blocked: why it cannot leave.
    function launchHtml(allowed, stored, tested, ready, blocked) {
      const gate = !sending.enabled ? 'Les envois marketing sont désactivés (« Réglages marketing »).' : sending.paused ? 'Arrêt d’urgence : aucun envoi marketing ne part.' : blocked;
      const launchable = allowed && !gate;
      return !rights.can_send ? '<p class="campaign-hint">Lancer demande le droit « Envoyer une campagne ».</p>' : '<div class="campaign-step"><h4>'+icon('rocket')+'<span>Lancement</span></h4>'
        +(gate ? '<p class="campaign-note">'+icon('lock')+'<span>'+esc(gate)+'</span></p>' : '')
        +'<div class="campaign-when" role="radiogroup" aria-label="Moment de l’envoi"><label><input type="radio" name="when" value="now"'+(draft.when === 'later' ? '' : ' checked')+'> Maintenant</label>'
        +'<label><input type="radio" name="when" value="later"'+(draft.when === 'later' ? ' checked' : '')+'> Programmer</label></div>'
        +'<label class="field"'+(draft.when === 'later' ? '' : ' hidden')+'>Date et heure (heure du Maroc)<input type="datetime-local" data-launch-at value="'+esc(draft.at)+'"></label>'
        +'<button type="button" class="button primary" data-campaign="launch"'+(busy || !launchable ? ' aria-disabled="true"' : '')+'>'+icon('rocket')+'<span>'+(busy === 'launch' ? 'Lancement…' : draft.when === 'later' ? 'Programmer' : 'Lancer')+'</span></button>'
        +(!stored ? '<p class="campaign-hint">Enregistrez la campagne pour la tester et la lancer.</p>' : !tested && ready ? '<p class="campaign-hint">Envoyez d’abord un test du message actuel.</p>' : '')+'</div>';
    }

    function approvalHtml(needed, approved, ready) {
      const item = current;
      return !needed ? '' : '<div class="campaign-step"><h4>'+icon(approved ? 'circle-check' : 'user-check')+'<span>Validation</span></h4>'
        +'<p class="campaign-meta">'+(approved ? 'Validée le '+esc(when(item.approved.at))+' par '+esc(item.approved.by)+' pour '+plural(item.approved.count, 'destinataire', 'destinataires')+'.'
          : 'Au-delà de '+number(threshold)+' destinataires, une personne qui peut valider les campagnes valide celle-ci.')+'</p>'
        +(!approved && rights.can_approve ? '<button type="button" class="button" data-campaign="approve"'+(busy || !ready ? ' aria-disabled="true"' : '')+'>'+icon('user-check')+'<span>'+(busy === 'approve' ? 'Validation…' : 'Valider')+'</span></button>' : '')+'</div>';
    }

    // The email as it leaves, in a sandboxed frame: no script runs, its links open a new tab.
    const frame = (html, title) => '<iframe class="campaign-email-iframe" title="'+esc(title)+'" sandbox="allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" srcdoc="'
      +esc(String(html || '').replace('<head>', '<head><base target="_blank">'))+'"></iframe>';

    // An email campaign's panel: its email recipients, the first one's email, the test to one address, the approval.
    function emailSendHtml() {
      const p = preview, item = current, stored = !!item && !dirty(), sample = p.sample;
      const approvalNeeded = p.count > threshold, margin = Math.max(5, Math.ceil((item?.approved?.count || 0) * 0.05));
      const approved = !!item?.approved?.current && p.count <= (item.approved.count || 0) + margin;
      const tested = !!item?.tested?.current, ready = stored && !p.problems?.length, testable = stored && !(p.test_problems || p.problems || []).length;
      const reasons = p.reasons?.length ? '<ul class="campaign-list-reasons">'+p.reasons.map(row => '<li><span>'+esc(row.label)+'</span><span>'+number(row.count)+'</span></li>').join('')+'</ul>' : '';
      const email = sample ? '<div class="campaign-sample campaign-email-sample"><div class="campaign-email-head"><h4>'+(sample.contact ? 'Email de '+esc(sample.contact) : 'Email')+'</h4>'
        +'<button type="button" class="button compact" data-email-expand>'+icon('up-right-and-down-left-from-center')+'<span>Agrandir</span></button></div>'
        +'<p class="campaign-email-subject"><span>'+(sample.subject_b === undefined ? 'Objet' : 'Objet A')+'</span> '+esc(sample.subject || 'Sans objet')+'</p>'
        +(sample.subject_b === undefined ? '' : '<p class="campaign-email-subject"><span>Objet B</span> '+esc(sample.subject_b || 'Sans objet')+'</p>')
        +(sample.preheader ? '<p class="campaign-email-preheader">'+esc(sample.preheader)+'</p>' : '')
        +'<div class="campaign-email-frame">'+frame(sample.html, 'Aperçu de l’email')+'</div></div>' : '';
      const problems = p.problems?.length ? '<ul class="campaign-problems">'+p.problems.map(text => '<li>'+icon('triangle-exclamation')+'<span>'+esc(text)+'</span></li>').join('')+'</ul>' : '';
      const places = destinationsHtml(p);
      const test = !rights.can_prepare ? '' : '<div class="campaign-step"><h4>'+icon(tested ? 'circle-check' : 'paper-plane')+'<span>Test</span></h4>'
        +(item?.tested?.at ? '<p class="campaign-meta">'+(tested ? 'Testé' : item.tested.sent ? 'Email changé depuis le test' : 'Test échoué')+' : le '+esc(when(item.tested.at))+(item.tested.to ? ' vers '+esc(item.tested.to) : '')
          +(item.tested.sent ? '' : ' · '+esc(item.tested.result))+'</p>' : '<p class="campaign-meta">'+(journey() ? 'Obligatoire avant la mise en marche.' : 'Obligatoire avant le lancement.')+'</p>')
        +'<div class="campaign-inline"><label class="field"><span class="sr-only">Adresse du test</span><input data-test-email type="email" inputmode="email" autocomplete="email" value="'
          +esc(item?.tested?.to || testEmail)+'" placeholder="nom@triplan.ma"></label>'
        +'<button type="button" class="button" data-campaign="test"'+(busy || !testable ? ' aria-disabled="true"' : '')+'>'+icon('paper-plane')+'<span>'+(busy === 'test' ? 'Envoi…' : 'Envoyer un test')+'</span></button></div>'
        +(!stored ? '<p class="campaign-hint">Enregistrez '+(journey() ? 'le message' : 'la campagne')+' pour '+(journey() ? 'le' : 'la')+' tester.</p>' : '')
        +(simulated ? '<p class="campaign-hint">Hors production, le test part seulement vers une adresse @triplan.ma.</p>' : '')+'</div>';
      const split = p.ab && draft.email.ab ? '<p class="campaign-meta">'+icon('code-compare')+' Test A/B : '+plural(p.ab.each, 'personne reçoit', 'personnes reçoivent')+' l’objet A, '+number(p.ab.each)+' l’objet B ; '
        +(p.ab.rest > 1 ? 'les '+number(p.ab.rest)+' autres reçoivent' : 'la dernière reçoit')+' le plus ouvert '+plural(draft.email.ab.hours, 'heure', 'heures')+' après.'
        +(p.ab.each < SMALL_GROUP ? ' Groupes petits : quelques ouvertures suffisent à décider.' : '')+'</p>' : '';
      // Marketing email leaves only through Amazon SES.
      const launch = launchHtml(ready && tested && (!approvalNeeded || approved) && p.count > 0, stored, tested, ready,
        p.ses_ready === false ? 'Amazon SES ne porte pas encore les emails du site (« Réglages marketing › Service d’envoi des emails ») : la campagne ne peut pas partir.' : '');
      if (journey()) return email+problems+journeyEnd(test, ready && tested);
      return '<div class="campaign-total"><strong>'+number(p.count)+'</strong><span>'+(p.count > 1 ? 'destinataires' : 'destinataire')+' par email</span></div>'
        +(p.contacts ? '<p class="campaign-meta">Sur '+plural(p.contacts, 'contact', 'contacts')+' de l’audience</p>' : '')+reasons
        +(simulated && p.count ? '<p class="campaign-note">'+icon('flask')+'<span>Hors production : '+plural(p.live, 'adresse @triplan.ma recevrait', 'adresses @triplan.ma recevraient')
          +' l’email ; '+plural(p.simulated, 'envoi simulé', 'envois simulés')+'.</span></p>' : '')
        +capHtml(p.cap, toCompanies(draft.email))+split+places+email+problems+(stepError ? '<p class="campaign-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(stepError)+'</span></p>' : '')
        +test+approvalHtml(approvalNeeded, approved, ready)+launch;
    }

    // Who sees their own destination, and the one the preview and the test show.
    function destinationsHtml(p) {
      const list = p.destinations?.list || [], own = p.destinations?.own || 0, others = Math.max(0, p.count - own);
      // Without a default destination, the problem below asks for it.
      if (!p.count || !list[0]?.name) return '';
      return '<p class="campaign-meta">'+icon('location-dot')+' '+(own ? plural(own, 'personne voit sa', 'personnes voient leur')+' destination d’intérêt'+(others ? ', '+number(others)+' la destination par défaut' : '')
          : 'Personne n’a de destination d’intérêt en vente : tous voient la destination par défaut')+'.</p>'
        +(list.length > 1 ? '<label class="field">Destination dans l’aperçu et le test<select data-shown-destination>'
          +list.map(item => choice(String(item.id), item.name+(item.default ? ' (par défaut)' : '')+' · '+plural(item.count, 'personne', 'personnes'), String(p.destinations.shown))).join('')+'</select></label>' : '');
    }

    // The email in a dialog, as wide as a computer's mail client or a phone (375 px).
    function expandPreview(opener) {
      const sample = preview?.sample;
      if (!sample?.html) return;
      dialog?.remove();
      // The shared segmented control when the page has it (CRM Next's), plain pressed buttons otherwise.
      const segments = window.CrmNextUiSegments;
      dialog = document.createElement('dialog');
      dialog.className = 'campaign-email-dialog';
      dialog.setAttribute('aria-labelledby', 'campaign-email-dialog-title');
      dialog.innerHTML = '<header class="campaign-email-dialog-head"><h2 id="campaign-email-dialog-title">Aperçu de l’email</h2>'
        +(segments ? segments.html('Largeur de l’aperçu', [['desktop', 'Ordinateur'], ['mobile', 'Mobile']], frameWidth, {className:'campaign-frame-switch', attribute:'data-frame-width'})
          : '<div class="campaign-frame-switch" role="group" aria-label="Largeur de l’aperçu">'+[['desktop', 'Ordinateur', 'desktop'], ['mobile', 'Mobile', 'mobile-screen']]
            .map(([key, label, name]) => '<button type="button" class="button compact" data-frame-width="'+key+'" aria-pressed="'+(frameWidth === key)+'">'+icon(name)+'<span>'+label+'</span></button>').join('')+'</div>')
        +'<button type="button" class="icon-button" data-dialog-close aria-label="Fermer l’aperçu">'+icon('xmark')+'</button></header>'
        +'<p class="campaign-email-subject"><span>Objet</span> '+esc(sample.subject || 'Sans objet')+'</p>'
        +'<div class="campaign-email-stage" data-width="'+frameWidth+'">'+frame(sample.html, 'Aperçu de l’email en grand')+'</div>';
      const shown = dialog;
      // Browsers without the modal dialog (and the tests' DOM) still close it.
      const close = () => { if (typeof shown.close === 'function') shown.close(); else { shown.removeAttribute('open'); shown.dispatchEvent(new Event('close')); } };
      shown.addEventListener('click', event => {
        const size = event.target.closest('[data-frame-width]');
        if (size) {
          frameWidth = size.dataset.frameWidth;
          shown.querySelectorAll('[data-frame-width]').forEach(button => button.setAttribute('aria-pressed', String(button === size)));
          shown.querySelector('.campaign-email-stage').dataset.width = frameWidth;
        } else if (event.target.closest('[data-dialog-close]') || event.target === shown) close();
      });
      shown.addEventListener('keydown', event => { if (event.key === 'Escape' && typeof shown.showModal !== 'function') close(); });
      let unmount = null;
      shown.addEventListener('close', () => { unmount?.(); shown.remove(); if (dialog === shown) dialog = null; opener?.focus?.(); }, {once:true});
      host.append(shown);
      if (typeof shown.showModal === 'function') shown.showModal(); else shown.setAttribute('open', '');
      unmount = segments?.mount?.(shown) || null;
      shown.querySelector('[data-frame-width][aria-pressed="true"]')?.focus();
    }

    function timelineHtml() {
      const item = current, stats = item.stats || {}, email = item.channel === 'email';
      const rows = [['Créée', item.created_at, item.created_by], ['Lancée', item.launched_at, item.launched_by], ['Programmée pour', item.status === 'scheduled' ? item.scheduled_at : '', ''],
        ['Début de l’envoi', item.started_at, ''], ['Mise en pause', item.status === 'paused' ? item.paused_at : '', item.paused_by || (item.status === 'paused' ? 'automatique' : '')],
        ['Arrêtée', item.stopped_at, item.stopped_by], ['Terminée', item.finished_at, '']].filter(row => row[1]);
      // Meta's cost and daily limit are WhatsApp's.
      return (email ? (['scheduled', 'sending', 'paused'].includes(item.status) ? capHtml(stats.cap, toCompanies(item.email)) : '') : '<p class="campaign-cost">'+icon('coins')+'<span>Coût réel : '+(stats.cost ? esc(stats.cost.label) : 'indisponible')+'</span></p>'+limitHtml(stats.limit))
        +'<ol class="campaign-timeline">'+rows.map(([label, at, by]) => '<li><span>'+esc(label)+'</span><span>'+esc(when(at))+(by ? ' · '+esc(by) : '')+'</span></li>').join('')+'</ol>'
        +(item.tested?.at ? '<p class="campaign-meta">Test le '+esc(when(item.tested.at))+(item.tested.to ? ' vers '+(email ? '' : '+')+esc(item.tested.to) : '')+(item.tested.by ? ' par '+esc(item.tested.by) : '')+'</p>' : '')
        +(item.approved?.at ? '<p class="campaign-meta">Validée le '+esc(when(item.approved.at))+' par '+esc(item.approved.by)+'</p>' : '');
    }

    function read() {
      const form = editor.querySelector('[data-campaign-form]');
      if (!form || !draft) return;
      if (!journey()) {
        draft.name = form.elements.name.value;
        draft.audience_id = Number(form.elements.audience.value) || 0;
        draft.topic = form.elements.topic.value;
      }
      if (form.dataset.channel !== draft.channel) return '';
      if (draft.channel === 'email') {
        const e = draft.email;
        for (const key of ['subject', 'preheader', 'layout', 'first_name_default']) e[key] = form.elements[key].value;
        if (!journey()) {
          const split = form.elements.ab.checked;
          form.querySelector('[data-split-fields]').hidden = !split;
          form.querySelector('[data-split-state]').textContent = split ? 'Oui' : 'Non';
          form.querySelector('[data-subject-label]').textContent = split ? 'Objet A' : 'Objet';
          // Turned off, the typed subject stays in its hidden field until the campaign is left.
          if (split) e.ab = {subject:form.elements.subject_b.value, share:Number(form.elements.ab_share.value), hours:Number(form.elements.ab_hours.value)}; else delete e.ab;
        }
        form.querySelectorAll('[data-block]').forEach(row => {
          const block = e.blocks[Number(row.dataset.block)];
          if (!block) return;
          row.querySelectorAll('[data-block-field]').forEach(input => {
            if (input.dataset.item === undefined) { block[input.dataset.blockField] = input.value; return; }
            if (!Array.isArray(block.items)) block.items = Array(CARDS).fill('');
            block.items[Number(input.dataset.item)] = input.value;
          });
        });
        syncDestination();
        return '';
      }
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

    // Another message or channel: an answer still on its way is about the previous one, and may not even have its shape.
    function dropPreview() {
      clearTimeout(timer); pending?.abort(); pending = null; previewing = false;
      preview = null; previewError = '';
    }

    async function runPreview() {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      signal.addEventListener('abort', () => controller.abort(), {once:true});
      try {
        const data = await request('preview', controller.signal, isEmail()
          ? {channel:'email', audience_id:String(draft.audience_id || ''), topic:draft.topic, email:JSON.stringify(draft.email), name:draft.name.trim(), ...(journey() ? {journey:journey()} : {}), ...(shownDestination ? {destination:shownDestination} : {})}
          : {audience_id:String(draft.audience_id || ''), topic:draft.topic, template_id:draft.template_id, variables:JSON.stringify(variablesOf()), media:draft.media.trim(), name:draft.name.trim(), ...(journey() ? {journey:journey()} : {})});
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
      shownView?.destroy(); shownView = null;
      comparing = false; delete page.dataset.view;
      current = item || null; publicTopic = '';
      draft = item ? {channel:item.channel || 'whatsapp', name:item.name, audience_id:item.audience_id, topic:item.topic, template_id:item.template_id, variables:copy(item.variables),
          media:item.media || '', email:cloneEmail(item.email), when:'now', at:''}
        : (rights.can_prepare ? {channel:newChannel, name:'', audience_id:0, topic:'', template_id:'', variables:{}, media:'',
          email:cloneEmail({layout:choices.default_layout, blocks:[emptyBlock('text')]}), when:'now', at:''} : null);
      // Completed with the template's defaults, as the server keeps them: an untouched draft is not « modified ».
      if (draft && template()) draft.variables = variablesOf();
      saved = snapshot(); error = ''; stepError = ''; shownDestination = ''; resultsError = ''; dropPreview();
      const url = new URL(location.href);
      url.searchParams.delete('view');
      if (current) url.searchParams.set('campaign', String(current.id)); else url.searchParams.delete('campaign');
      history.replaceState(history.state, '', url);
      renderList(); renderEditor(); renderPanel();
      if (isDraft()) schedulePreview(true); else { void refresh(); void loadResults(); }
      watch();
    }

    async function leave() {
      if (!dirty()) return true;
      return confirm({signal, title:'Abandonner les modifications ?', message:'Les modifications de '+(journey() ? 'ce message' : 'cette campagne')+' ne sont pas enregistrées.', confirmLabel:'Abandonner'});
    }

    async function save() {
      if (busy || !draft || !editable()) return;
      read();
      if (!dirty()) return;
      if (!draft.name.trim()) { error = 'Donnez un nom à la campagne.'; renderActions(); editor.querySelector('input[name="name"]')?.focus(); return; }
      busy = 'save'; error = ''; renderActions(); renderList();
      const created = !current;
      try {
        const data = await request('save', signal, {id:String(current?.id || ''), name:draft.name, audience_id:String(draft.audience_id || ''), topic:draft.topic, template_id:draft.template_id,
          variables:JSON.stringify(variablesOf()), media:draft.media.trim(), version:current?.updated_at || '', channel:draft.channel,
          ...(isEmail() ? {email:JSON.stringify(draft.email)} : {})});
        apply(data);
        draft = {...draft, channel:current.channel, name:current.name, variables:copy(current.variables), media:current.media || ''};
        // Saved: the channel is the campaign's for good.
        if (created) editor.querySelector('[data-channel-choice]')?.remove();
        if (template()) draft.variables = variablesOf();
        saved = snapshot();
        const url = new URL(location.href); url.searchParams.set('campaign', String(current.id)); history.replaceState(history.state, '', url);
        notice(journey() ? 'Message enregistré.' : 'Campagne enregistrée.');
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
        fields.number = panel.querySelector('[data-test-number], [data-test-email]')?.value || '';
        if (!fields.number.trim()) {
          stepError = isEmail() ? 'Saisissez l’adresse qui reçoit le test.' : 'Saisissez le numéro qui reçoit le test.';
          renderPanel(); panel.querySelector('[data-test-number], [data-test-email]')?.focus(); return;
        }
        // The test is the email the preview shows.
        if (isEmail() && preview?.destinations) fields.destination = String(preview.destinations.shown || '');
      }
      if (name === 'launch') {
        const later = draft.when === 'later';
        if (later && !draft.at) { stepError = 'Choisissez la date et l’heure de l’envoi.'; renderPanel(); panel.querySelector('[data-launch-at]')?.focus(); return; }
        const details = [{label:'Destinataires', value:number(preview?.count)}, {label:'Audience', value:current.audience},
          ...(isEmail() && choices.senders[toCompanies(draft.email) ? BUSINESS : 'marketing'] ? [{label:'Expéditeur', value:choices.senders[toCompanies(draft.email) ? BUSINESS : 'marketing']}] : []),
          ...(!isEmail() ? [{label:'Modèle', value:current.template}] : !draft.email.ab ? [{label:'Objet', value:draft.email.subject}]
            : [{label:'Objet A', value:draft.email.subject}, {label:'Objet B', value:draft.email.ab.subject},
              {label:'Test A/B', value:draft.email.ab.share+' % de l’audience, puis le plus ouvert '+plural(draft.email.ab.hours, 'heure', 'heures')+' après'}]), {label:'Envoi', value:later ? when(draft.at) : 'Maintenant'},
          ...(isEmail() && preview?.cap?.days > 1 ? [{label:'Durée', value:'Environ '+number(preview.cap.days)+' jours (plafond quotidien)'}] : [])];
        if (!(await confirm({signal, title:(later ? 'Programmer' : 'Lancer')+' la campagne « '+current.name+' » ?', details,
          message:(simulated ? (isEmail() ? 'Hors production : seules les adresses @triplan.ma reçoivent l’email ; les autres envois sont simulés. '
            : 'Hors production : seuls les numéros de test reçoivent le message ; les autres envois sont simulés. ') : '')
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
        if (name === 'test' && data.sent === true) checkTest(current.id, current.tested?.at);
        busy = '';
        if (name === 'launch') { open(current); editor.querySelector('.campaign-follow-head h3')?.setAttribute('tabindex', '-1'); editor.querySelector('.campaign-follow-head h3')?.focus(); return; }
      } catch (failure) {
        if (failure.name === 'AbortError') return;
        stepError = failure.message;
      }
      busy = ''; renderList(); renderActions(); renderPanel();
      panel.querySelector('[data-campaign="'+name+'"]')?.focus();
    }

    // The test left, but the recipient's mailbox or Meta may refuse it: the panel says so and the launch waits for another test.
    function checkTest(id, at, turn = 0) {
      clearTimeout(testCheck);
      if (turn >= TEST_CHECKS.length) return;
      testCheck = setTimeout(async () => {
        const same = () => current?.id === id && current.tested?.at === at;
        if (!same()) return;
        let tested = null;
        try { tested = (await request('get', signal, {id:String(id)})).campaign?.tested; }
        catch (failure) { if (failure.name === 'AbortError') return; }
        if (!same()) return;
        if (busy || !tested || tested.at !== at || tested.sent) { checkTest(id, at, turn + 1); return; }
        // Only the test's result: a change being typed in the form or the address stays.
        const field = '[data-test-email], [data-test-number]', typed = panel.querySelector(field)?.value, focused = panel.contains(document.activeElement) ? document.activeElement : null;
        const held = focused?.matches(field) ? field : focused?.dataset.campaign ? '[data-campaign="'+focused.dataset.campaign+'"]' : '';
        current.tested = tested;
        const row = campaigns.find(item => item.id === id);
        if (row) row.tested = tested;
        stepError = 'Le test n’est pas arrivé : '+tested.result;
        renderPanel();
        const next = panel.querySelector(field);
        if (next && typed !== undefined) next.value = typed;
        if (held) panel.querySelector(held)?.focus({preventScroll:true});
      }, TEST_CHECKS[turn]);
    }

    // Commands of a launched campaign.
    async function command(name, variant = '') {
      if (busy || !current || !rights.can_send) return;
      if (name === 'stop' && !(await confirm({signal, title:'Arrêter la campagne « '+current.name+' » ?', message:'Les personnes pas encore servies ne recevront pas le message. Une campagne arrêtée ne reprend pas.', confirmLabel:'Arrêter'}))) return;
      if (name === 'cancel' && !(await confirm({signal, title:'Annuler la programmation ?', message:'La campagne redevient un brouillon ; ses destinataires seront recalculés au prochain lancement.', confirmLabel:'Annuler la programmation', cancelLabel:'Garder'}))) return;
      if (name === 'resume' && current.reputation_hold && !(await confirm({signal, title:'Reprendre malgré ces chiffres ?', message:current.note+' Le calcul recommence pour toutes les campagnes email : la prochaine pause automatique attend 100 nouveaux emails.', confirmLabel:'Reprendre'}))) return;
      if (name === 'winner' && !(await confirm({signal, title:'Choisir l’objet '+variant.toUpperCase()+' ?', details:[{label:'Objet '+variant.toUpperCase(), value:current.ab?.[variant]?.subject}, {label:'Destinataires', value:number(current.ab?.rest)}],
        message:(current.status === 'paused' ? 'Le reste de l’audience le reçoit à la reprise.' : 'Le reste de l’audience le reçoit maintenant, sans attendre la fin du test.')+' Ce choix est définitif.', confirmLabel:'Choisir cet objet'}))) return;
      busy = name; error = ''; renderEditor();
      try {
        const data = await request(name, signal, {id:String(current.id), ...(variant ? {variant} : {})});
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
        const status = current.status;
        apply(data);
        if (current.status !== status) void loadResults();
        if (!busy) {
          // The follow-up is drawn again every 15 seconds: the button in use keeps the focus.
          const held = editor.contains(document.activeElement) ? document.activeElement.dataset : {};
          renderList(); renderEditor(); renderPanel();
          if (held.campaign) editor.querySelector('[data-campaign="'+held.campaign+'"]'+(held.variant ? '[data-variant="'+held.variant+'"]' : ''))?.focus({preventScroll:true});
        }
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
      if (event.target.closest('.campaign-email-dialog')) return;
      const block = event.target.closest('[data-block-add], [data-block-move], [data-block-remove]'), tool = event.target.closest('[data-text-tool]'), pick = event.target.closest('[data-block-pick]');
      if (pick) { void pickImage(pick); return; }
      if (block) { if (block.getAttribute('aria-disabled') !== 'true') void blockAction(block); return; }
      if (tool) { textTool(tool); return; }
      if (event.target.closest('[data-email-expand]')) { expandPreview(event.target.closest('[data-email-expand]')); return; }
      const sorted = event.target.closest('[data-compare-sort]');
      if (sorted) {
        const key = sorted.dataset.compareSort;
        order = {key, down:order.key === key ? !order.down : true};
        const left = editor.querySelector('.campaign-compare-table').scrollLeft;
        drawComparison();
        editor.querySelector('.campaign-compare-table').scrollLeft = left;
        editor.querySelector('[data-compare-sort="'+key+'"]').focus({preventScroll:true});
        return;
      }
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
      else if (name === 'compare') { if (busy || !(await leave())) return; compare(); editor.querySelector('#campaign-compare-title').focus(); }
      else if (name === 'fill') { if (busy || !(await leave())) return; fill(); editor.querySelector('#fill-title').focus(); }
      else if (name === 'journeys') { if (busy || !(await leave())) return; journeys(); editor.querySelector('#journeys-title').focus(); }
      else if (name === 'back') {
        const from = page.dataset.view;
        open(campaigns.find(item => item.id === before) || campaigns[0] || null); list.querySelector('[data-campaign="'+from+'"]')?.focus();
      }
      else if (name === 'comparison') { comparisonError = ''; drawComparison(); void loadComparison(); }
      else if (name === 'delete') void remove();
      else if (name === 'submit-template') void submitTemplate();
      else if (name === 'results') { resultsError = ''; drawResults(); void loadResults(); }
      else if (name === 'preview') { preview = null; previewError = ''; renderPanel(); schedulePreview(true); }
      else if (['test', 'approve', 'launch'].includes(name)) void step(name);
      else if (['cancel', 'pause', 'resume', 'stop'].includes(name)) void command(name);
      else if (name === 'winner') void command(name, action.dataset.variant);
    }, {signal});
    host.addEventListener('submit', event => { if (event.target.closest('[data-campaign-form]')) { event.preventDefault(); void save(); } }, {signal});
    host.addEventListener('input', event => {
      if (event.target.closest('[data-campaign-form]') && !event.target.matches('select')) { read(); renderActions(); lockSteps(); schedulePreview(); }
      if (event.target.matches('[data-launch-at]')) draft.at = event.target.value;
    }, {signal});
    host.addEventListener('change', event => {
      if (event.target.matches('[data-compare-period]')) { period = Number(event.target.value); comparisonError = ''; void loadComparison(); return; }
      if (event.target.matches('input[name="when"]')) {
        draft.when = event.target.value;
        const field = panel.querySelector('[data-launch-at]')?.closest('.field');
        if (field) field.hidden = draft.when !== 'later';
        const button = panel.querySelector('[data-campaign="launch"] span');
        if (button) button.textContent = draft.when === 'later' ? 'Programmer' : 'Lancer';
        return;
      }
      if (event.target.matches('[data-shown-destination]')) { shownDestination = event.target.value; schedulePreview(true); return; }
      if (event.target.matches('input[name="channel"]') && draft && !current) {
        read();
        draft.channel = newChannel = event.target.value === 'email' ? 'email' : 'whatsapp';
        dropPreview(); stepError = '';
        renderEditor(); renderPanel(); schedulePreview(true);
        editor.querySelector('input[name="channel"]:checked')?.focus();
        return;
      }
      if (event.target.matches('input[name="sender"]') && draft) {
        read();
        // Companies accept the « Business » topic: the form shows it, and takes the previous one back with the public's sender.
        if (event.target.value === BUSINESS) { publicTopic = draft.topic; draft.email.sender = draft.topic = BUSINESS; } else { delete draft.email.sender; draft.topic = publicTopic; }
        stepError = '';
        renderEditor(); renderActions(); lockSteps(); schedulePreview(true);
        editor.querySelector('input[name="sender"]:checked')?.focus();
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
      apply(data); choices = {audiences:criteria.audiences || [], senders:criteria.senders || {}, templates:criteria.templates || [], others:criteria.others || [], sources:criteria.sources || {}, topics:criteria.topics || {},
        layouts:criteria.layouts || [], default_layout:criteria.default_layout || '', blocks:criteria.blocks || {},
        split:criteria.subject_split || {shares:[], hours:[]}};
      page.removeAttribute('aria-busy');
      const wanted = Number(new URL(location.href).searchParams.get('campaign'));
      const view = new URL(location.href).searchParams.get('view');
      if (view === 'compare') { renderList(); compare(); return; }
      if (view === 'journeys' && window.TriplanNextJourneys) { renderList(); journeys(); return; }
      if (window.TriplanNextFillDepartures) {
        if (view === 'fill') { renderList(); fill(); return; }
        // How many departures are to fill, on the button: read apart, it does not hold the page back.
        request('fill', signal).then(data => { toFill = Number(data.count) || 0; if (!busy) renderList(); }).catch(() => {});
      }
      const found = campaigns.find(item => item.id === wanted);
      // Not in the list: a journey's message, or a campaign deleted since.
      if (wanted && !found) { try { await openJourney(wanted); return; } catch (failure) { if (failure.name === 'AbortError') return; } }
      open(found || campaigns[0] || null);
    })();
    ready.catch(() => {});
    return {ready, destroy() { shownView?.destroy(); clearTimeout(timer); clearTimeout(poll); clearTimeout(testCheck); dialog?.remove(); picking?.remove?.(); events.abort(); window.PrototypeControls?.release?.(host); }};
  }
  window.TriplanNextCampaigns = {mount};
})();
