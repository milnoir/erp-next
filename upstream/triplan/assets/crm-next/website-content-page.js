/* « Contenu du site » (#665): the classic /CRM/website-content editor of the public pages' texts and images. The
   pages come in the classic order and groups (Pages du site, Fiches et réservation, Éléments communs); ?page_tab= opens
   one and follows the open page, as the classic page. The search looks through every page, block, label and current
   text; it keeps only the pages and fields that match. Each block opens and closes; « Aller à un bloc », « Tout ouvrir »
   and « Tout fermer » are the classic tools. Only the fields changed are sent (triplan_next_website_content, op save):
   the server merges them into the saved copy and purges the public cache, as the classic form. A header or footer
   text shown on the homepage is the same value as on its own page. « Réinitialiser » forgets the page's saved copy
   (op reset), after a confirmation. Images upload through the classic action (triplan_upload_website_image) and are
   published with the next save.
   The classic rich editors (part 2) work on a list and save it as their classic hidden field posts it: the desktop
   menu (links with a label, a link checked as the server checks it and « Nouvel onglet », 20 at most, the last removal
   undone), the « À propos » cards and the Business activities (cards with their fields and images, added, moved and
   removed) as JSON in content[page][field]; the B2B logos (24 at most, uploaded through triplan_upload_b2b_logo, 2 Mo,
   titled, described, moved and removed) as b2b_logos[] with b2b_logos_present, only when they changed. */
(() => {
  'use strict';
  const ACTION = 'triplan_next_website_content';
  const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
  // The fields edited as a list and saved as JSON.
  const RICH = new Set(['header_navigation', 'about_collection', 'business_activities']);
  const MENU_WORDS = 'menu navigation ordinateur liens nouvel onglet';
  const MENU_LINK = 'Choisissez une page, un chemin /page/, une ancre #section ou un lien HTTP(S).';
  // The classic wording of each card collection (about-collection-editor.php, business-activities-editor.php).
  const KINDS = {
    about: {intro:'Ouvrez une carte pour modifier son contenu. Ajoutez, retirez ou réordonnez les cartes, puis enregistrez pour publier.', fresh:'Nouvel élément',
      empty:'Aucune carte. Ajoutez votre premier élément.', add:'Ajouter un élément', remove:'Retirer', added:'Élément ajouté. Enregistrez pour le publier.',
      removed:'Élément retiré. Enregistrez pour publier ce changement.', moved:'Ordre des éléments modifié.', imageHint:'PNG, JPG ou WebP, 8 Mo max.'},
    business: {intro:'Ajoutez autant d’activités que souhaité. Ouvrez une carte pour modifier son contenu. Enregistrez pour publier les changements.', fresh:'Nouvelle activité',
      empty:'Aucune activité. Ajoutez votre première carte.', add:'Ajouter une activité', remove:'Retirer l’activité', added:'Activité ajoutée. Enregistrez pour la publier.',
      removed:'Activité retirée. Enregistrez pour publier ce changement.', moved:'Ordre des activités modifié.', imageHint:'PNG, JPG ou WebP, 8 Mo max. Le titre décrit aussi l’image pour les lecteurs d’écran.'}
  };
  // The attributes of the controls whose focus and caret survive a redraw.
  const KEEP = {contentField:'content-field', menuInput:'menu-input', cardField:'card-field', logoInput:'logo-input'};
  // The classic helper texts under these fields.
  const HINTS = {
    video: 'URL HTTPS directe d’un fichier MP4 ou WebM. Laisser vide pour afficher l’image de cet appareil. L’image reste visible si la vidéo ne peut pas démarrer.',
    url: 'Lien complet, chemin /nos-voyage-en-groupe/ ou ancre #programmes.',
    icon: 'Classes Font Awesome, par exemple : fa-solid fa-people-group.'
  };
  const LOGO_WORDS = 'logos clients b2b entreprises partenaires references';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = (name, family = 'solid') => '<i class="fa-'+family+' fa-'+name+'" aria-hidden="true"></i>';
  const normalize = value => String(value || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const matches = (text, term) => term.split(/\s+/).every(word => text.includes(word));
  const safe = value => { if (!value) return ''; try { const url = new URL(value, location.href); return /^https?:$/.test(url.protocol) ? url.href : ''; } catch { return ''; } };
  const fid = field => field.page+':'+field.key;
  // Page and field keys are plain identifiers; quotes and backslashes are escaped for selectors all the same.
  const sel = value => String(value).replace(/["\\]/g, '\\$&');
  // HeaderNavigation::validUrl: a path, an anchor or an HTTP(S) address without credentials or control characters.
  const validLink = value => {
    if (!value || value.length > 2048 || /[\s\x00-\x1f\x7f\\]/.test(value) || /%(?:0a|0d|5c)/i.test(value)) return false;
    if (/^(?:\/(?!\/)|#[^#])/.test(value)) return true;
    if (!/^https?:\/\//i.test(value)) return false;
    try { const url = new URL(value); return /^https?:$/.test(url.protocol) && !!url.hostname && !url.username && !url.password; } catch { return false; }
  };

  async function call(operation, fields = {}, signal) {
    const config = window.TriplanNextConfig || {}, url = new URL(config.ajaxUrl || '', location.href);
    if (!config.ajaxUrl || !config.nonce || url.origin !== location.origin) throw Error('Session indisponible. Reconnectez-vous.');
    // Every field goes, empty ones included: clearing a text is a change.
    const body = new URLSearchParams({action:ACTION, nonce:config.nonce, operation});
    Object.entries(fields).forEach(([key, value]) => body.append(key, String(value)));
    let response, result;
    try {
      response = await fetch(url.href, {method:'POST', credentials:'same-origin', cache:'no-store', signal, body});
      result = await response.json();
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw Error('Contenu du site indisponible. Réessayez.');
    }
    if (!response.ok || result?.success !== true || !result.data || typeof result.data !== 'object') throw Error(result?.data?.message || 'Action impossible. Réessayez.');
    return result.data;
  }

  // The classic uploads, each with its own nonce: images (triplan_upload_website_image, image_file, 8 Mo) and B2B logos
  // (triplan_upload_b2b_logo, logo_file, 2 Mo). PNG, JPG or WebP; the server checks the file again.
  const poster = (action, name) => async (file, nonce, signal) => {
    const config = window.TriplanNextConfig || {}, url = new URL(config.ajaxUrl || '', location.href);
    if (!config.ajaxUrl || url.origin !== location.origin) throw Error('Session indisponible. Reconnectez-vous.');
    const body = new FormData();
    body.set('action', action); body.set('nonce', nonce || ''); body.set(name, file, file.name);
    let response, result;
    try {
      response = await fetch(url.href, {method:'POST', credentials:'same-origin', cache:'no-store', signal, body});
      result = await response.json();
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw Error('Le téléversement a échoué. Réessayez.');
    }
    if (!response.ok || result?.success !== true || !result.data) throw Error(result?.data?.message || 'Le téléversement a échoué. Réessayez.');
    return result.data;
  };

  function mount(host, options = {}) {
    const notice = options.notice || (() => {});
    const confirm = options.confirm || (spec => window.CrmConfirm.open(spec));
    const request = options.request || call, send = options.upload || poster('triplan_upload_website_image', 'image_file');
    const sendLogo = options.uploadLogo || poster('triplan_upload_b2b_logo', 'logo_file');
    const events = new AbortController(), signal = events.signal;
    let data = null, pageKey = String(options.page || ''), term = '', saving = false, resetting = false, failure = '';
    // Rich fields: the list being edited by field (rows or cards, each with a stable uid), the menu's last removal and
    // each editor's message. The B2B logos: their list (null while untouched), the saved list's signature, the logos'
    // message and the upload under way.
    const rich = new Map(), removed = new Map(), richStatus = new Map(), openCards = new Set();
    let logos = null, logosBase = '[]', logoStatus = null, logoBusy = false, pendingLogo = '', sequence = 0;
    const uid = () => 'r'+(++sequence);
    // Unsaved values by field (page:key), the address of an image chosen since, and each image's upload message.
    const draft = new Map(), original = new Map(), previews = new Map(), imageStatus = new Map(), uploading = new Set();
    // The blocks open on each page outside a search; the first block opens on a page's first visit, as the classic page.
    const opened = new Map();

    host.innerHTML = '<div class="site-content-page"><div class="site-content" aria-busy="true">'
      +'<aside class="card site-content-nav" aria-label="Pages du site">'
      +'<div class="page-toolbar"><label class="search">'+icon('magnifying-glass')+'<span class="sr-only">Rechercher une page ou un texte</span><input type="search" placeholder="Rechercher…" autocomplete="off" data-site-content-search></label></div>'
      +'<p class="site-content-search-status" role="status" data-site-content-search-status hidden></p>'
      +'<label class="field site-content-picker"><span>Page à modifier</span><select data-site-content-picker data-skip-choice></select></label>'
      +'<nav class="site-content-pages" aria-label="Pages"><span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span></nav></aside>'
      +'<section class="site-content-editor" data-site-content-editor aria-labelledby="site-content-title"><div class="card"><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div></section>'
      +'</div></div>';
    const layout = host.querySelector('.site-content'), nav = host.querySelector('.site-content-pages'), picker = host.querySelector('[data-site-content-picker]');
    const searchInput = host.querySelector('[data-site-content-search]'), searchStatus = host.querySelector('[data-site-content-search-status]'), editor = host.querySelector('[data-site-content-editor]');

    const pages = () => data?.pages || [];
    const current = () => pages().find(page => page.key === pageKey) || null;
    const fields = page => page.sections.flatMap(section => section.fields);
    const value = field => draft.has(fid(field)) ? draft.get(fid(field)).value : field.value;
    const canEdit = () => data?.canEdit === true;
    const busy = () => saving || resetting || logoBusy || uploading.size > 0;

    // A rich field's list as the server sent it, and the JSON its classic hidden field posts.
    const choice = def => (def.options || []).some(option => option.value === 'support') ? 'support' : String(def.options?.[0]?.value ?? '');
    function build(field) {
      if (field.type === 'header_navigation') return (field.items || []).map(item => ({uid:uid(), label:String(item.label ?? ''), href:String(item.href ?? ''), new_tab:!!item.new_tab}));
      // An empty group shows « support », as the classic select.
      return (field.items || []).map((item, index) => ({uid:uid(), urls:{...(field.images?.[index] || {})},
        values:Object.fromEntries((field.schema || []).map(def => [def.key, def.type === 'select' && !item[def.key] ? choice(def) : String(item[def.key] ?? '')]))}));
    }
    const serialize = (field, list) => JSON.stringify(field.type === 'header_navigation'
      ? list.map(row => ({label:row.label, href:row.href, new_tab:!!row.new_tab}))
      : list.map(card => Object.fromEntries((field.schema || []).map(def => [def.key, card.values[def.key] ?? '']))));
    const working = field => { const id = fid(field); if (!rich.has(id)) rich.set(id, build(field)); return rich.get(id); };
    const commit = field => setDraft(field, serialize(field, working(field)));

    // The B2B logos, as the classic b2b_logos[] rows (value, title, description).
    const buildLogos = () => (data?.logos?.items || []).map(logo => ({uid:uid(), value:String(logo.value ?? ''), url:String(logo.url ?? ''),
      title:String(logo.title ?? ''), description:String(logo.description ?? ''), available:logo.available !== false}));
    const logoSig = list => JSON.stringify(list.map(logo => [logo.value, logo.title, logo.description]));
    const logoList = () => logos || (logos = buildLogos());
    const logosDirty = () => !!logos && logoSig(logos) !== logosBase;
    const logoLimit = () => Number(data?.logos?.limit) || 24;
    const changes = () => draft.size + (logosDirty() ? 1 : 0);
    const pageDirty = page => fields(page).some(field => draft.has(fid(field))) || (!!page.logos && logosDirty());

    // Search: the classic words (accents ignored, every word must appear) over labels, descriptions and current texts.
    const richText = field => field.type === 'header_navigation' ? MENU_WORDS+' '+working(field).map(row => row.label+' '+row.href).join(' ')
      : 'cartes '+working(field).map(card => Object.values(card.values).join(' ')).join(' ');
    const fieldText = field => normalize(field.label+' '+(field.type === 'image' ? 'image visuel photo' : RICH.has(field.type) ? richText(field) : value(field)));
    const logoText = () => LOGO_WORDS+' '+logoList().map(logo => logo.title+' '+logo.description).join(' ');
    const sectionText = (page, section) => normalize(page.label+' '+section.label+' '+section.description);
    const fieldShown = (page, section, field) => !term || matches(sectionText(page, section)+' '+fieldText(field), term);
    const logosShown = page => !!page.logos && !!data?.logos && (!term || matches(normalize(page.label+' '+logoText()), term));
    const pageShown = page => !term || matches([normalize(page.label), ...page.sections.flatMap(section => [sectionText(page, section), ...section.fields.map(fieldText)]),
      page.logos && data?.logos ? normalize(logoText()) : ''].join(' '), term);

    function apply(payload) {
      if (!payload || !Array.isArray(payload.pages)) throw Error('Contenu du site indisponible. Réessayez.');
      data = payload; original.clear();
      for (const page of pages()) for (const field of fields(page)) {
        const id = fid(field);
        if (!original.has(id)) original.set(id, RICH.has(field.type) ? serialize(field, build(field)) : String(field.value ?? ''));
      }
      // A draft equal to the value now saved is no longer a change; a list without a change is drawn again from the saved copy.
      for (const [id, entry] of draft) if (original.get(id) === entry.value || !original.has(id)) draft.delete(id);
      for (const id of [...rich.keys()]) if (!draft.has(id)) { rich.delete(id); removed.delete(id); richStatus.delete(id); }
      if (logos && logoSig(logos) === logosBase) logos = null;
      logosBase = logoSig(buildLogos());
      if (!current()) pageKey = pages()[0]?.key || '';
    }

    function setDraft(field, next) {
      const id = fid(field);
      if (next === original.get(id)) draft.delete(id); else draft.set(id, {page:field.page, key:field.key, value:next});
      renderStatus(); renderNav();
    }

    function select(key, {focus = false} = {}) {
      if (!pages().some(page => page.key === key)) return;
      const changed = key !== pageKey; pageKey = key;
      const url = new URL(location.href); url.searchParams.set('page_tab', key); history.replaceState(history.state, '', url);
      renderNav({focus}); renderEditor();
      if (changed) {
        editor.scrollTop = 0;
        const scroller = host.querySelector('.site-content-page');
        if (editor.getBoundingClientRect().top < scroller.getBoundingClientRect().top) editor.scrollIntoView({block:'start'});
      }
    }

    function renderNav({focus = false} = {}) {
      if (!data) return;
      const hadFocus = nav.contains(document.activeElement);
      let group = '', html = '', options = '';
      for (const page of pages()) {
        const shown = pageShown(page), count = fields(page).length, blocks = page.sections.length + (page.logos ? 1 : 0);
        if (page.group !== group) {
          if (group) { html += '</ul>'; options += '</optgroup>'; }
          group = page.group; html += '<p class="site-content-group" data-group="'+esc(group)+'">'+esc(group)+'</p><ul>'; options += '<optgroup label="'+esc(group)+'">';
        }
        html += '<li'+(shown ? '' : ' hidden')+'><button type="button" data-site-content-page="'+esc(page.key)+'"'+(page.key === pageKey ? ' aria-current="true"' : '')+'>'
          +'<i class="'+esc(page.icon || 'fa-solid fa-file-lines')+'" aria-hidden="true"></i><span><strong>'+esc(page.label)+'</strong><small>'+blocks+' bloc'+(blocks > 1 ? 's' : '')+' · '+count+' champ'+(count > 1 ? 's' : '')+(page.logos ? ' · logos' : '')+'</small></span>'
          +(pageDirty(page) ? '<span class="site-content-dirty" title="Modifications non enregistrées"><span class="sr-only">Modifications non enregistrées</span></span>' : '')+'</button></li>';
        options += '<option value="'+esc(page.key)+'"'+(page.key === pageKey ? ' selected' : '')+(shown ? '' : ' disabled')+'>'+esc(page.label)+(pageDirty(page) ? ' •' : '')+'</option>';
      }
      nav.innerHTML = html+(group ? '</ul>' : '');
      picker.innerHTML = options+(group ? '</optgroup>' : '');
      // A group without a matching page hides its heading.
      nav.querySelectorAll('.site-content-group').forEach(heading => { heading.hidden = !heading.nextElementSibling?.querySelector('li:not([hidden])'); });
      if (focus || hadFocus) nav.querySelector('[aria-current="true"]')?.focus();
    }

    function link(item) {
      const url = safe(item.url);
      if (!url) return '';
      const target = new URL(url);
      // The classic « Personnaliser le menu » link opens the menu's page here.
      if (target.origin === location.origin && /\/CRM\/website-content\/?$/.test(target.pathname) && target.searchParams.get('page_tab'))
        return '<button type="button" class="button compact" data-site-content-goto="'+esc(target.searchParams.get('page_tab'))+'">'+esc(item.label)+icon('arrow-right')+'</button>';
      return '<a class="button compact" href="'+esc(url)+'" target="_blank" rel="noopener">'+esc(item.label)+icon('arrow-up-right-from-square')+'</a>';
    }

    // An image: a field's own (id page:key) or a card's (page:key|card|field). Each has its upload's message.
    function imageTarget(imageId) {
      const [id, cardId, key] = String(imageId).split('|'), page = current(), field = page && fields(page).find(item => fid(item) === id);
      if (!field) return null;
      if (!cardId) return field.type === 'image' ? {field, imageId:id, label:field.label, url:previews.has(id) ? previews.get(id) : field.url} : null;
      const card = working(field).find(item => item.uid === cardId), def = (field.schema || []).find(item => item.key === key && item.type === 'image');
      return card && def ? {field, card, key, imageId, label:def.label, url:card.urls[key] || '', hint:(KINDS[field.kind] || KINDS.about).imageHint} : null;
    }

    function imageBlock(target, shown = true) {
      const id = target.imageId, url = safe(target.url), message = imageStatus.get(id), loading = uploading.has(id), edit = canEdit();
      return '<div class="site-content-field site-content-image" role="group" aria-labelledby="site-content-label-'+esc(id)+'" data-image-block="'+esc(id)+'"'
        +(target.card ? '' : ' data-field-id="'+esc(id)+'"')+(shown ? '' : ' hidden')+(loading ? ' aria-busy="true"' : '')+'>'
        +'<span class="site-content-label" id="site-content-label-'+esc(id)+'">'+esc(target.label)+'</span>'
        +'<div class="site-content-image-preview'+(url ? '' : ' is-empty')+'">'+(url ? '<img src="'+esc(url)+'" alt="" loading="lazy">' : '<span>'+icon('image', 'regular')+' Aucune image sélectionnée</span>')+'</div>'
        +(edit ? '<div class="site-content-image-actions"><button type="button" class="button compact" data-image-select="'+esc(id)+'"'+(loading || saving ? ' disabled' : '')+'>'+icon('upload')+(url ? 'Modifier l’image' : 'Ajouter une image')+'</button>'
          +(url ? '<button type="button" class="button compact quiet site-content-danger" data-image-clear="'+esc(id)+'"'+(loading || saving ? ' disabled' : '')+'>'+icon('trash-can')+'Retirer</button>' : '')
          +'<input class="sr-only" type="file" tabindex="-1" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" data-image-file="'+esc(id)+'"></div>' : '')
        +'<p class="site-content-image-status" role="status"'+(message ? ' data-tone="'+esc(message.tone)+'"' : ' hidden')+'>'+esc(message?.text || '')+'</p>'
        +(edit ? '<small>'+esc(target.hint || 'PNG, JPG ou WebP, 8 Mo max.')+'</small>' : '')+'</div>';
    }

    const iconButton = (attributes, name, label, disabled = false, danger = false) => '<button type="button" class="icon-button'+(danger ? ' site-content-danger' : '')+'" '+attributes
      +' aria-label="'+esc(label)+'" title="'+esc(label)+'"'+(disabled ? ' disabled' : '')+'>'+icon(name)+'</button>';

    // « Menu sur ordinateur » (header-navigation-editor.php): ordered links, suggested public pages, 20 at most.
    function menuHtml(field, shown) {
      const id = fid(field), list = working(field), edit = canEdit(), max = Number(field.max) || 20, readonly = edit ? '' : ' readonly';
      const rows = list.map((row, index) => {
        const name = row.label.trim() || 'cet élément', ref = esc(row.uid);
        return '<li class="site-content-row" data-row="'+ref+'"><span class="site-content-row-index" aria-hidden="true">'+(index + 1)+'</span>'
          +'<label class="field"><span>Libellé</span><input type="text" maxlength="80" autocomplete="off" data-menu-input="'+ref+'|label" value="'+esc(row.label)+'"'+readonly+'></label>'
          +'<label class="field"><span>Lien</span><input type="text" maxlength="2048" list="site-content-menu-pages" placeholder="Page du site ou https://…" autocomplete="off" spellcheck="false" data-menu-input="'+ref+'|href" value="'+esc(row.href)+'"'+readonly+'></label>'
          +'<label class="site-content-check"><input type="checkbox" data-menu-input="'+ref+'|new_tab"'+(row.new_tab ? ' checked' : '')+(edit ? '' : ' disabled')+'><span>Nouvel onglet</span></label>'
          +(edit ? '<div class="site-content-row-actions">'+iconButton('data-rich-action="up" data-rich-uid="'+ref+'"', 'arrow-up', 'Monter '+name, index === 0)
            +iconButton('data-rich-action="down" data-rich-uid="'+ref+'"', 'arrow-down', 'Descendre '+name, index === list.length - 1)
            +iconButton('data-rich-action="remove" data-rich-uid="'+ref+'"', 'trash-can', 'Supprimer '+name, false, true)+'</div>' : '')+'</li>';
      }).join('');
      return '<div class="site-content-field is-wide site-content-menu" role="group" aria-labelledby="site-content-label-'+esc(id)+'" data-field-id="'+esc(id)+'"'+(shown ? '' : ' hidden')+'>'
        +'<span class="site-content-label" id="site-content-label-'+esc(id)+'">'+esc(field.label)+'</span>'
        +(edit ? '<p class="site-content-hint">Choisissez une page suggérée ou collez un lien. Enregistrez pour publier le menu sur ordinateur.</p>' : '')
        +'<datalist id="site-content-menu-pages">'+(data.menuPages || []).map(item => '<option value="'+esc(item.href)+'" label="'+esc(item.label)+'"></option>').join('')+'</datalist>'
        +(list.length ? '<ol class="site-content-rows">'+rows+'</ol>' : '<p class="site-content-empty-note">Aucun lien dans le menu. Ajoutez un élément pour commencer.</p>')
        +'<div class="site-content-collection-foot">'+(edit ? '<button type="button" class="button compact" data-rich-action="add"'+(list.length >= max ? ' disabled' : '')+'>'+icon('plus')+'Ajouter un élément</button>'
          +(removed.has(id) ? '<button type="button" class="button compact quiet" data-rich-action="undo"'+(list.length >= max ? ' disabled' : '')+'>'+icon('rotate-left')+'Annuler la suppression</button>' : '') : '')
        +'<span class="site-content-count">'+list.length+' / '+max+'</span></div>'
        +'<p class="site-content-rich-status" role="status">'+esc(richStatus.get(id) || '')+'</p></div>';
    }

    const heading = (card, index, kind) => (index + 1)+' · '+(card.values.title || card.values.name || kind.fresh);
    function cardInput(card, def, edit) {
      const attribute = ' data-card-field="'+esc(card.uid+'|'+def.key)+'"', text = card.values[def.key] ?? '';
      const control = def.type === 'textarea' ? '<textarea rows="3"'+attribute+(edit ? '' : ' readonly')+'>'+esc(text)+'</textarea>'
        : def.type === 'select' ? '<select'+attribute+' data-skip-choice'+(edit ? '' : ' disabled')+'>'+(def.options || []).map(option => '<option value="'+esc(option.value)+'"'+(option.value === text ? ' selected' : '')+'>'+esc(option.label)+'</option>').join('')+'</select>'
        : '<input type="text"'+attribute+' value="'+esc(text)+'"'+(edit ? '' : ' readonly')+'>';
      return '<label class="field'+(def.type === 'textarea' ? ' is-wide' : '')+'"><span>'+esc(def.label)+'</span>'+control+(def.type === 'icon' ? '<small>Par exemple : fa-solid fa-compass</small>' : '')+'</label>';
    }

    // « À propos » cards and Business activities (about-collection-editor.php, business-activities-editor.php).
    function cardsHtml(field, shown) {
      const id = fid(field), list = working(field), edit = canEdit(), kind = KINDS[field.kind] || KINDS.about;
      const cards = list.map((card, index) => '<details class="site-content-card" data-card="'+esc(card.uid)+'"'+(openCards.has(card.uid) ? ' open' : '')+'>'
        +'<summary><span data-card-heading>'+esc(heading(card, index, kind))+'</span></summary><div class="site-content-card-fields">'
        +(field.schema || []).map(def => def.type === 'image' ? imageBlock(imageTarget(id+'|'+card.uid+'|'+def.key)) : cardInput(card, def, edit)).join('')
        +(edit ? '<div class="site-content-card-actions"><button type="button" class="button compact quiet" data-rich-action="up" data-rich-uid="'+esc(card.uid)+'"'+(index === 0 ? ' disabled' : '')+'>'+icon('arrow-up')+'Monter</button>'
          +'<button type="button" class="button compact quiet" data-rich-action="down" data-rich-uid="'+esc(card.uid)+'"'+(index === list.length - 1 ? ' disabled' : '')+'>'+icon('arrow-down')+'Descendre</button>'
          +'<button type="button" class="button compact quiet site-content-danger" data-rich-action="remove" data-rich-uid="'+esc(card.uid)+'">'+icon('trash-can')+esc(kind.remove)+'</button></div>' : '')
        +'</div></details>').join('');
      return '<div class="site-content-field is-wide site-content-cards" role="group" aria-labelledby="site-content-label-'+esc(id)+'" data-field-id="'+esc(id)+'"'+(shown ? '' : ' hidden')+'>'
        +'<span class="site-content-label" id="site-content-label-'+esc(id)+'">'+esc(field.label)+'</span>'
        +(edit ? '<p class="site-content-hint">'+esc(kind.intro)+'</p>' : '')
        +(list.length ? '<div class="site-content-card-list">'+cards+'</div>' : '<p class="site-content-empty-note">'+esc(kind.empty)+'</p>')
        +(edit ? '<div class="site-content-collection-foot"><button type="button" class="button compact" data-rich-action="add">'+icon('plus')+esc(kind.add)+'</button></div>' : '')
        +'<p class="site-content-rich-status" role="status">'+esc(richStatus.get(id) || '')+'</p></div>';
    }

    function fieldHtml(page, section, field) {
      const shown = fieldShown(page, section, field), hidden = shown ? '' : ' hidden', id = fid(field);
      if (field.type === 'image') return imageBlock(imageTarget(id), shown);
      if (field.type === 'header_navigation') return menuHtml(field, shown);
      if (RICH.has(field.type)) return cardsHtml(field, shown);
      const attributes = ' data-content-field="'+esc(id)+'"'+(canEdit() ? '' : ' readonly');
      const control = field.type === 'textarea' ? '<textarea rows="3"'+attributes+'>'+esc(value(field))+'</textarea>' : '<input type="text"'+attributes+' value="'+esc(value(field))+'">';
      return '<label class="field site-content-field'+(field.type === 'textarea' ? ' is-wide' : '')+'"'+hidden+' data-field-id="'+esc(id)+'"><span>'+esc(field.label)+'</span>'+control
        +(HINTS[field.type] ? '<small>'+esc(HINTS[field.type])+'</small>' : '')+'</label>';
    }

    function sectionHtml(page, section, index, open) {
      const visible = section.fields.filter(field => fieldShown(page, section, field)).length;
      const show = !term || visible > 0;
      return '<details class="card site-content-section" id="site-content-'+esc(page.key+'-'+section.key)+'" data-section="'+esc(section.key)+'"'+(show ? '' : ' hidden')+(open ? ' open' : '')+'>'
        +'<summary><span class="site-content-index" aria-hidden="true">'+String(index + 1).padStart(2, '0')+'</span><span class="site-content-summary"><strong>'+esc(section.label)+'</strong>'
        +(section.description ? '<small>'+esc(section.description)+'</small>' : '')+'</span><span class="site-content-count">'+section.fields.length+' champ'+(section.fields.length > 1 ? 's' : '')+'</span></summary>'
        +'<div class="site-content-fields">'+(section.links.length ? '<div class="site-content-links is-wide">'+section.links.map(link).join('')+'</div>' : '')
        +section.fields.map(field => fieldHtml(page, section, field)).join('')+'</div></details>';
    }

    // « Logos clients B2B » (website-content.php): shared by the homepage and Business, 24 at most.
    function logoHtml(logo, index, count, edit) {
      const name = logo.title.trim() || 'ce logo', ref = esc(logo.uid), url = logo.available ? safe(logo.url) : '';
      const picture = url ? '<img src="'+esc(url)+'" alt="'+esc(logo.title.trim() || 'Logo client')+'" loading="lazy">'
        : '<span class="site-content-logo-missing">'+icon('triangle-exclamation')+'Image absente de cet environnement</span>';
      return '<li class="site-content-logo" data-logo="'+ref+'">'
        +(edit ? '<button type="button" class="site-content-logo-preview'+(url ? '' : ' is-missing')+'" data-logo-edit="'+ref+'" aria-label="Modifier l’image de '+esc(name)+'"'+(busy() ? ' disabled' : '')+'>'
          +picture+'<span class="site-content-logo-change">'+icon('pen')+'Modifier l’image</span></button>' : '<div class="site-content-logo-preview'+(url ? '' : ' is-missing')+'">'+picture+'</div>')
        +'<label class="field"><span>Titre</span><input type="text" maxlength="120" data-logo-input="'+ref+'|title" value="'+esc(logo.title)+'"'+(edit ? '' : ' readonly')+'></label>'
        +'<label class="field"><span>Description</span><textarea rows="3" maxlength="400" data-logo-input="'+ref+'|description"'+(edit ? '' : ' readonly')+'>'+esc(logo.description)+'</textarea></label>'
        +(edit ? '<div class="site-content-row-actions">'+iconButton('data-logo-action="previous" data-logo-uid="'+ref+'"', 'arrow-left', 'Déplacer '+name+' vers le début', index === 0)
          +iconButton('data-logo-action="next" data-logo-uid="'+ref+'"', 'arrow-right', 'Déplacer '+name+' vers la fin', index === count - 1)
          +iconButton('data-logo-action="remove" data-logo-uid="'+ref+'"', 'trash-can', 'Retirer '+name, false, true)+'</div>' : '')+'</li>';
    }

    function logosHtml(page, open) {
      const list = logoList(), edit = canEdit(), limit = logoLimit(), full = list.length >= limit;
      return '<details class="card site-content-section site-content-logos" id="site-content-'+esc(page.key)+'-logos" data-section="b2b-logos"'+(logosShown(page) ? '' : ' hidden')+(open ? ' open' : '')+'>'
        +'<summary><span class="site-content-index" aria-hidden="true">'+icon('images', 'regular')+'</span><span class="site-content-summary"><strong>Logos clients B2B</strong>'
        +'<small>Ces logos sont affichés dans « Ils nous font confiance » sur la page Business et dans le bloc B2B de l’accueil.</small></span>'
        +'<span class="site-content-count">'+list.length+' logo'+(list.length > 1 ? 's' : '')+'</span></summary>'
        +'<div class="site-content-logos-body"><div class="site-content-logos-toolbar"><p><strong>'+list.length+' / '+limit+' logos</strong>'
        +'<small>PNG, JPG ou WebP, 2 Mo maximum. Le fichier est enregistré dans l’environnement actuel.</small></p>'
        +(edit ? '<button type="button" class="button compact primary" data-logo-add'+(full || busy() ? ' disabled' : '')+' title="'
          +esc(full ? 'La limite de '+limit+' logos est atteinte. Retirez un logo pour en ajouter un autre.' : 'Téléverser des logos dans cet environnement')+'">'+icon('plus')+'Ajouter des logos</button>'
          +'<input class="sr-only" type="file" tabindex="-1" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" data-logo-file>' : '')+'</div>'
        +(list.length ? '<ol class="site-content-logo-grid">'+list.map((logo, index) => logoHtml(logo, index, list.length, edit)).join('')+'</ol>'
          : '<div class="site-content-logos-empty">'+icon('image', 'regular')+'<strong>Aucun logo sélectionné</strong><span>Ajoutez les entreprises à mettre en avant dans les sections B2B.</span></div>')
        +'<p class="site-content-rich-status" role="status"'+(logoStatus ? ' data-tone="'+esc(logoStatus.tone)+'"' : '')+'>'+esc(logoStatus?.text || '')+'</p></div></details>';
    }

    // The editor is drawn again from the state; the field being typed in keeps its focus and caret.
    function renderEditor() {
      const page = current();
      if (!page) { editor.innerHTML = '<div class="card site-content-empty">Aucune page à modifier.</div>'; return; }
      // The control that had the focus gets it back: a field (with its caret), « Enregistrer » or « Réinitialiser ».
      const active = editor.contains(document.activeElement) ? document.activeElement : null, kept = active && Object.keys(KEEP).find(name => active.dataset[name]);
      const focused = kept ? '[data-'+KEEP[kept]+'="'+sel(active.dataset[kept])+'"]' : active?.matches('[data-site-content-save],[data-site-content-reset]') ? (active.hasAttribute('data-site-content-save') ? '[data-site-content-save]' : '[data-site-content-reset]') : '';
      let caret = null;
      try { if (kept && typeof active.selectionStart === 'number') caret = [active.selectionStart, active.selectionEnd]; } catch { /* Not a text control. */ }
      if (!opened.has(page.key)) opened.set(page.key, new Set(page.sections[0] ? [page.sections[0].key] : []));
      const open = opened.get(page.key), edit = canEdit();
      let body = '';
      page.sections.forEach((section, index) => {
        const visible = section.fields.some(field => fieldShown(page, section, field));
        body += sectionHtml(page, section, index, term ? visible : open.has(section.key));
        if (page.logos === section.key && data.logos) body += logosHtml(page, term ? logosShown(page) : open.has('b2b-logos'));
      });
      const anyShown = !term || page.sections.some(section => section.fields.some(field => fieldShown(page, section, field))) || logosShown(page);
      editor.innerHTML = '<header class="card site-content-head"><div><p class="site-content-eyebrow">'+esc(page.group)+'</p><h2 id="site-content-title" tabindex="-1">'+esc(page.label)+'</h2>'
        +(page.description ? '<p>'+esc(page.description)+'</p>' : '')+'</div><div class="site-content-actions page-toolbar">'
        +(safe(page.preview) ? '<a class="button compact" href="'+esc(safe(page.preview))+'" target="_blank" rel="noopener">'+icon('eye', 'regular')+'Prévisualiser</a>' : '')
        +(edit ? '<button type="button" class="button compact site-content-danger" data-site-content-reset'+(busy() ? ' disabled' : '')+'>'+icon('rotate-left')+'Réinitialiser</button>' : '')+'</div></header>'
        +(edit ? '' : '<p class="site-content-readonly" role="note">'+icon('lock')+'Lecture seule : seuls les administrateurs enregistrent le contenu du site.</p>')
        +'<div class="site-content-tools"><label class="field site-content-jump"><span>Aller à un bloc</span><select data-site-content-jump data-skip-choice><option value="">Choisir un bloc…</option>'
        +page.sections.map(section => '<option value="'+esc(section.key)+'">'+esc(section.label)+'</option>'+(page.logos === section.key && data.logos ? '<option value="b2b-logos">Logos clients B2B</option>' : '')).join('')+'</select></label>'
        +'<button type="button" class="button compact quiet" data-site-content-expand>Tout ouvrir</button><button type="button" class="button compact quiet" data-site-content-collapse>Tout fermer</button></div>'
        +'<div class="site-content-sections">'+body+'<p class="card site-content-no-match"'+(anyShown ? ' hidden' : '')+'>'+icon('magnifying-glass')
        +'<span><strong>Aucun texte ne correspond à cette recherche.</strong><small>Essayez un mot du libellé ou du contenu actuel.</small></span></p></div>'
        +(edit ? '<footer class="site-content-savebar" data-site-content-savebar><p role="status" tabindex="-1" data-site-content-status></p>'
          +'<button type="button" class="button primary" data-site-content-save>'+icon('floppy-disk')+'<span>Enregistrer les modifications</span></button></footer>' : '');
      renderStatus();
      if (focused) {
        const target = editor.querySelector(focused);
        // « Enregistrer » is off once everything is saved: the save's message takes the focus.
        if (target && !target.disabled) { target.focus({preventScroll:true}); if (caret) try { target.setSelectionRange(caret[0], caret[1]); } catch { /* Not a text control. */ } }
        else editor.querySelector('[data-site-content-status]')?.focus({preventScroll:true});
      }
    }

    function renderStatus() {
      const bar = editor.querySelector('[data-site-content-savebar]');
      if (!bar) return;
      const count = draft.size, logosChanged = logosDirty(), status = bar.querySelector('[data-site-content-status]'), button = bar.querySelector('[data-site-content-save]');
      bar.classList.toggle('is-dirty', count > 0 || logosChanged);
      bar.classList.toggle('is-error', !!failure);
      const pending = count ? count+' champ'+(count > 1 ? 's' : '')+(logosChanged ? ' et les logos modifiés' : ' modifié'+(count > 1 ? 's' : '')) : logosChanged ? 'Logos modifiés' : '';
      status.textContent = failure || (saving ? 'Enregistrement en cours…' : uploading.size || logoBusy ? 'Téléversement en cours…'
        : pending ? pending+' · à enregistrer' : 'Aucune modification en attente.');
      button.disabled = !changes() || busy();
      editor.querySelectorAll('[data-logo-edit]').forEach(item => { item.disabled = busy(); });
      const add = editor.querySelector('[data-logo-add]');
      if (add) add.disabled = busy() || logoList().length >= logoLimit();
      button.querySelector('span').textContent = saving ? 'Enregistrement…' : 'Enregistrer les modifications';
      if (saving) button.setAttribute('aria-busy', 'true'); else button.removeAttribute('aria-busy');
      editor.querySelector('[data-site-content-reset]')?.toggleAttribute('disabled', busy());
    }

    // A rich field drawn again after a row or a card was added, moved or removed; the caller places the focus.
    function refreshField(id) {
      const page = current(), section = page?.sections.find(item => item.fields.some(field => fid(field) === id)), field = section?.fields.find(item => fid(item) === id);
      const node = editor.querySelector('[data-field-id="'+sel(id)+'"]');
      if (field && node) node.outerHTML = fieldHtml(page, section, field);
    }

    function refreshImage(imageId) {
      const node = editor.querySelector('[data-image-block="'+sel(imageId)+'"]'), target = imageTarget(imageId);
      if (!node || !target) return;
      // « Retirer » leaves with the image: the focus goes back to the image's main button.
      const restore = node.contains(document.activeElement);
      node.outerHTML = imageBlock(target, !node.hidden);
      if (restore) editor.querySelector('[data-image-select="'+sel(imageId)+'"]')?.focus();
    }

    // The logos drawn again; the control that had the focus (or the one given) gets it back.
    function refreshLogos(focus = '') {
      const node = editor.querySelector('[data-section="b2b-logos"]'), page = current();
      if (!node || !page) return;
      const active = node.contains(document.activeElement) ? document.activeElement : null;
      const keep = focus || (active?.dataset.logoInput ? '[data-logo-input="'+sel(active.dataset.logoInput)+'"]' : active?.dataset.logoEdit ? '[data-logo-edit="'+sel(active.dataset.logoEdit)+'"]'
        : active?.hasAttribute('data-logo-add') ? '[data-logo-add]' : '');
      let caret = null;
      try { if (active?.dataset.logoInput) caret = [active.selectionStart, active.selectionEnd]; } catch { /* Not a text control. */ }
      node.outerHTML = logosHtml(page, node.open);
      if (!keep || (!active && !focus)) return;
      const target = editor.querySelector('[data-section="b2b-logos"] '+keep);
      if (target && !target.disabled) { target.focus(); if (caret) try { target.setSelectionRange(caret[0], caret[1]); } catch { /* Not a text control. */ } }
    }

    function search(text) {
      const next = normalize(text).trim();
      if (next === term) return;
      term = next;
      // The open page leaves the results: the first page that matches opens, as the classic search.
      const page = current();
      if (term && page && !pageShown(page)) { const first = pages().find(pageShown); if (first) pageKey = first.key; }
      const count = pages().filter(pageShown).length;
      searchStatus.hidden = !term;
      searchStatus.textContent = count ? count+' page'+(count > 1 ? 's' : '')+' correspondante'+(count > 1 ? 's' : '') : 'Aucun résultat. Essayez un autre mot.';
      const url = new URL(location.href); url.searchParams.set('page_tab', pageKey); history.replaceState(history.state, '', url);
      renderNav(); renderEditor();
    }

    // The first menu link the server would refuse, as the classic form checks it before sending.
    function invalidMenu() {
      for (const page of pages()) for (const field of fields(page)) {
        if (field.type !== 'header_navigation' || !draft.has(fid(field))) continue;
        for (const row of working(field)) {
          if (!row.label.trim()) return {page, field, row, part:'label', message:'Renseignez le libellé du lien.'};
          if (!validLink(row.href.trim())) return {page, field, row, part:'href', message:MENU_LINK};
        }
      }
      return null;
    }

    function showInvalid({page, field, row, part, message}) {
      const section = page.sections.find(item => item.fields.includes(field));
      if (term) { searchInput.value = ''; search(''); }
      if (!opened.has(page.key)) opened.set(page.key, new Set());
      if (section) opened.get(page.key).add(section.key);
      failure = 'Complétez le menu avant d’enregistrer.';
      richStatus.set(fid(field), failure);
      if (pageKey !== page.key) select(page.key); else renderEditor();
      const input = editor.querySelector('[data-menu-input="'+sel(row.uid+'|'+part)+'"]');
      if (!input) return;
      input.setAttribute('aria-invalid', 'true');
      input.setCustomValidity?.(message);
      input.focus();
      input.reportValidity?.();
    }

    async function save() {
      if (!canEdit() || !changes() || busy()) return;
      const invalid = invalidMenu();
      if (invalid) { showInvalid(invalid); return; }
      const sent = new Map(draft), fieldsSent = {}, sentLogos = logosDirty() ? logoSig(logos) : '';
      for (const entry of sent.values()) fieldsSent['content['+entry.page+']['+entry.key+']'] = entry.value;
      // The logos go only when they changed, as the classic form: every row, in order, then the marker.
      if (sentLogos) {
        logos.forEach((logo, index) => { Object.assign(fieldsSent, {['b2b_logos['+index+'][value]']:logo.value, ['b2b_logos['+index+'][title]']:logo.title, ['b2b_logos['+index+'][description]']:logo.description}); });
        fieldsSent.b2b_logos_present = '1';
      }
      saving = true; failure = ''; renderStatus();
      editor.querySelectorAll('[data-image-select],[data-image-clear]').forEach(button => { button.disabled = true; });
      try {
        const result = await request('save', fieldsSent, signal);
        // A field typed into during the save keeps its new value as a change.
        for (const [id, entry] of sent) if (draft.get(id)?.value === entry.value) draft.delete(id);
        for (const id of sent.keys()) previews.delete(id);
        for (const id of [...imageStatus.keys()]) if (sent.has(id.split('|')[0])) imageStatus.delete(id);
        if (sentLogos && logos && logoSig(logos) === sentLogos) { logos = null; logoStatus = null; }
        apply(result);
        notice(result.message || 'Le contenu du site a été enregistré.');
      } catch (error) {
        if (error.name === 'AbortError') return;
        failure = 'Enregistrement impossible : '+error.message+' Vos modifications sont conservées.';
      } finally {
        saving = false;
      }
      renderNav(); renderEditor();
    }

    async function reset() {
      const page = current();
      if (!page || !canEdit() || busy()) return;
      const lost = fields(page).some(field => field.page === page.key && draft.has(fid(field)));
      const ok = await confirm({title:'Réinitialiser « '+page.label+' » ?', message:'Rétablir les textes et images par défaut de cette page ?'+(lost ? ' Ses modifications non enregistrées seront abandonnées.' : ''), confirmLabel:'Réinitialiser', danger:true});
      if (!ok || signal.aborted || current() !== page || busy()) return;
      resetting = true; failure = ''; renderStatus();
      try {
        const result = await request('reset', {page:page.key}, signal);
        for (const [id, entry] of draft) if (entry.page === page.key) { draft.delete(id); previews.delete(id); rich.delete(id); removed.delete(id); richStatus.delete(id); }
        for (const id of [...imageStatus.keys()]) if (id.split('|')[0].startsWith(page.key+':')) imageStatus.delete(id);
        apply(result);
        notice(result.message || 'Cette page utilise de nouveau les textes par défaut.');
      } catch (error) {
        if (error.name === 'AbortError') return;
        failure = 'Réinitialisation impossible : '+error.message;
      } finally {
        resetting = false;
      }
      renderNav(); renderEditor();
    }

    // A field's image becomes its draft; a card's image becomes part of its card, saved with the collection.
    function setImage(target, value, url) {
      if (!target.card) { previews.set(target.imageId, url); setDraft(target.field, value); return; }
      if (!working(target.field).includes(target.card)) return;
      target.card.urls[target.key] = url; target.card.values[target.key] = value;
      commit(target.field);
    }

    async function chooseImage(input) {
      const id = input.dataset.imageFile, target = imageTarget(id), file = input.files?.[0];
      if (!target || !file || !canEdit()) return;
      if (!IMAGE_TYPES.includes(file.type)) { imageStatus.set(id, {text:'Format non accepté. Utilisez une image PNG, JPG ou WebP.', tone:'danger'}); refreshImage(id); return; }
      if (file.size <= 0 || file.size > (Number(data.imageMax) || 8388608)) { imageStatus.set(id, {text:'L’image doit peser moins de 8 Mo.', tone:'danger'}); refreshImage(id); return; }
      uploading.add(id); imageStatus.set(id, {text:'Téléversement de l’image…', tone:'loading'}); refreshImage(id); renderStatus();
      try {
        const attachment = await send(file, data.imageNonce, signal);
        imageStatus.set(id, {text:'Image téléversée. Enregistrez le contenu pour publier le changement.', tone:'success'});
        setImage(target, String(attachment.id || attachment.url || ''), String(attachment.url || ''));
      } catch (error) {
        if (error.name === 'AbortError') return;
        imageStatus.set(id, {text:error.message || 'Le téléversement a échoué. Réessayez.', tone:'danger'});
      } finally {
        uploading.delete(id);
      }
      refreshImage(id); renderStatus();
    }

    function clearImage(id) {
      const target = imageTarget(id);
      if (!target || !canEdit() || busy()) return;
      imageStatus.set(id, {text:'L’image a été retirée. Enregistrez le contenu pour publier le changement.', tone:'success'});
      setImage(target, '', '');
      refreshImage(id);
    }

    // Rows of the menu and cards of a collection: added, restored, moved and removed, then saved with the page.
    function richAction(button) {
      const page = current(), node = button.closest('[data-field-id]'), field = page && node && fields(page).find(item => fid(item) === node.dataset.fieldId);
      if (!field || !RICH.has(field.type) || !canEdit()) return;
      const id = fid(field), list = working(field), action = button.dataset.richAction, at = list.findIndex(item => item.uid === button.dataset.richUid);
      const menu = field.type === 'header_navigation', kind = KINDS[field.kind] || KINDS.about, max = Number(field.max) || 20, owner = menu ? 'data-row' : 'data-card';
      let focus = '', message = '';
      if (action === 'add') {
        if (menu && list.length >= max) return;
        const item = menu ? {uid:uid(), label:'', href:'', new_tab:false}
          : {uid:uid(), urls:{}, values:Object.fromEntries((field.schema || []).map(def => [def.key, def.type === 'select' ? choice(def) : '']))};
        list.push(item);
        if (menu) { focus = '[data-menu-input="'+item.uid+'|label"]'; message = 'Élément ajouté. Renseignez son libellé et son lien.'; }
        else {
          openCards.add(item.uid);
          const first = (field.schema || []).find(def => def.key === 'title' || def.key === 'name');
          focus = first ? '[data-card-field="'+item.uid+'|'+first.key+'"]' : '[data-card="'+item.uid+'"] summary'; message = kind.added;
        }
      } else if (action === 'undo') {
        const gone = removed.get(id);
        if (!gone || list.length >= max) return;
        list.splice(Math.min(gone.index, list.length), 0, gone.item); removed.delete(id);
        focus = '[data-menu-input="'+gone.item.uid+'|label"]'; message = 'Suppression annulée.';
      } else if (at < 0) {
        return;
      } else if (action === 'remove') {
        const [item] = list.splice(at, 1), next = list[at] || list[at - 1];
        if (menu) { removed.set(id, {item, index:at}); message = 'Élément supprimé. Enregistrez pour publier ce changement.'; focus = next ? '[data-menu-input="'+next.uid+'|label"]' : '[data-rich-action="add"]'; }
        else { openCards.delete(item.uid); message = kind.removed; focus = next ? '[data-card="'+next.uid+'"] summary' : '[data-rich-action="add"]'; }
      } else {
        const to = action === 'up' ? at - 1 : at + 1;
        if (to < 0 || to >= list.length) return;
        [list[at], list[to]] = [list[to], list[at]];
        focus = '['+owner+'="'+list[to].uid+'"] [data-rich-action="'+action+'"]';
        message = menu ? 'Ordre du menu modifié.' : kind.moved;
      }
      richStatus.set(id, message); failure = '';
      commit(field); refreshField(id);
      const fresh = editor.querySelector('[data-field-id="'+sel(id)+'"]');
      let target = focus ? fresh?.querySelector(focus) : null;
      // A row moved to an end keeps the focus on itself.
      if (target?.disabled) target = target.closest('['+owner+']')?.querySelector(menu ? '[data-menu-input$="|label"]' : 'summary');
      target?.focus();
    }

    function chooseLogos(editing) {
      const input = editor.querySelector('[data-logo-file]');
      if (!input || !canEdit() || busy()) return;
      pendingLogo = editing; input.multiple = !editing; input.value = ''; input.click();
    }

    function logoMessage(text, tone, focus = '') { logoStatus = {text, tone}; refreshLogos(focus); renderStatus(); }

    // The classic sequence: every file checked first, then uploaded one after the other within the free places.
    async function addLogos(files, editing) {
      let list = [...(files || [])];
      if (!list.length || !canEdit()) return;
      if (editing) list = list.slice(0, 1);
      const max = Number(data.logos?.max) || 2097152, limit = logoLimit();
      if (list.some(file => !IMAGE_TYPES.includes(file.type))) { logoMessage('Format non accepté. Utilisez un fichier PNG, JPG ou WebP.', 'danger'); return; }
      if (list.some(file => file.size <= 0 || file.size > max)) { logoMessage('Chaque fichier doit peser moins de 2 Mo.', 'danger'); return; }
      const free = Math.max(0, limit - logoList().length);
      if (!editing && !free) { logoMessage('La limite de '+limit+' logos est atteinte.', 'danger'); return; }
      if (!editing) list = list.slice(0, free);
      // The button is off while the files upload; the focus comes back to it, or to the replaced logo, afterwards.
      const back = editing ? '[data-logo-edit="'+sel(editing)+'"]' : '[data-logo-add]';
      logoBusy = true;
      let uploaded = 0;
      try {
        for (const [index, file] of list.entries()) {
          logoMessage('Téléversement '+(index + 1)+' / '+list.length+'…', 'loading');
          const attachment = await sendLogo(file, data.logos?.nonce, signal), value = String(attachment.id || attachment.url || ''), url = String(attachment.url || '');
          const logo = editing && logoList().find(item => item.uid === editing);
          if (logo) Object.assign(logo, {value, url, available:true});
          else if (!editing) logoList().push({uid:uid(), value, url, title:String(attachment.title || 'Logo client'), description:'', available:true});
          uploaded++;
        }
        logoBusy = false;
        logoMessage(editing ? 'L’image a été remplacée dans l’environnement actuel. Enregistrez le contenu pour publier le changement.'
          : uploaded+(uploaded > 1 ? ' logos téléversés' : ' logo téléversé')+'. Enregistrez le contenu pour publier le changement.', 'success', back);
      } catch (error) {
        logoBusy = false;
        if (error.name === 'AbortError') return;
        logoMessage(error.message || 'Le téléversement a échoué. Réessayez.', 'danger', back);
      }
      renderNav();
    }

    function logoAction(button) {
      const list = logoList(), at = list.findIndex(item => item.uid === button.dataset.logoUid), action = button.dataset.logoAction;
      if (at < 0 || !canEdit()) return;
      let focus;
      if (action === 'remove') {
        const [logo] = list.splice(at, 1), next = list[at] || list[at - 1];
        logoStatus = {text:(logo.title.trim() || 'Le logo')+' a été retiré. Enregistrez le contenu pour publier le changement.', tone:'success'};
        focus = next ? '[data-logo-edit="'+next.uid+'"]' : '[data-logo-add]';
      } else {
        const to = action === 'previous' ? at - 1 : at + 1;
        if (to < 0 || to >= list.length) return;
        [list[at], list[to]] = [list[to], list[at]];
        logoStatus = {text:'Ordre des logos mis à jour. Enregistrez le contenu pour publier le changement.', tone:'success'};
        focus = '[data-logo="'+list[to].uid+'"] [data-logo-action="'+action+'"]';
        // At an end, the moved logo keeps the focus on its image.
        if ((action === 'previous' && to === 0) || (action === 'next' && to === list.length - 1)) focus = '[data-logo-edit="'+list[to].uid+'"]';
      }
      failure = '';
      refreshLogos(focus); renderStatus(); renderNav();
    }

    // Text typed into a menu row, a card or a logo: its list changes in place, without drawing the editor again.
    function edited(input) {
      const page = current();
      if (!page || !canEdit()) return;
      if (input.dataset.contentField) {
        const field = fields(page).find(item => fid(item) === input.dataset.contentField);
        if (field) { failure = ''; setDraft(field, input.value); }
        return;
      }
      if (input.dataset.logoInput) {
        const [ref, key] = input.dataset.logoInput.split('|'), logo = logoList().find(item => item.uid === ref);
        if (!logo || !['title', 'description'].includes(key)) return;
        logo[key] = input.value;
        if (key === 'title') {
          const item = input.closest('[data-logo]'), name = logo.title.trim() || 'ce logo';
          item?.querySelector('img')?.setAttribute('alt', logo.title.trim() || 'Logo client');
          item?.querySelector('[data-logo-edit]')?.setAttribute('aria-label', 'Modifier l’image de '+name);
          for (const [action, label] of [['previous', 'Déplacer '+name+' vers le début'], ['next', 'Déplacer '+name+' vers la fin'], ['remove', 'Retirer '+name]]) {
            const control = item?.querySelector('[data-logo-action="'+action+'"]');
            control?.setAttribute('aria-label', label); control?.setAttribute('title', label);
          }
        }
        failure = ''; renderStatus(); renderNav();
        return;
      }
      const node = input.closest('[data-field-id]'), field = node && fields(page).find(item => fid(item) === node.dataset.fieldId);
      if (!field) return;
      if (input.dataset.menuInput) {
        const [ref, part] = input.dataset.menuInput.split('|'), row = working(field).find(item => item.uid === ref);
        if (!row) return;
        input.setCustomValidity?.(''); input.removeAttribute('aria-invalid');
        if (part === 'new_tab') row.new_tab = input.checked; else if (part === 'label' || part === 'href') row[part] = input.value;
        // A suggested page fills an empty label, as the classic editor.
        if (part === 'href' && !row.label) {
          const match = (data.menuPages || []).find(item => item.href === input.value);
          if (match) { row.label = match.label; const label = node.querySelector('[data-menu-input="'+sel(ref)+'|label"]'); if (label) label.value = match.label; }
        }
        const name = row.label.trim() || 'cet élément', item = input.closest('[data-row]');
        for (const [action, label] of [['up', 'Monter '+name], ['down', 'Descendre '+name], ['remove', 'Supprimer '+name]]) {
          const control = item?.querySelector('[data-rich-action="'+action+'"]');
          control?.setAttribute('aria-label', label); control?.setAttribute('title', label);
        }
      } else if (input.dataset.cardField) {
        const [ref, key] = input.dataset.cardField.split('|'), list = working(field), card = list.find(item => item.uid === ref);
        if (!card || !(field.schema || []).some(def => def.key === key && def.type !== 'image')) return;
        card.values[key] = input.value;
        const title = input.closest('[data-card]')?.querySelector('[data-card-heading]');
        if (title) title.textContent = heading(card, list.indexOf(card), KINDS[field.kind] || KINDS.about);
      } else {
        return;
      }
      failure = ''; commit(field);
    }

    function jump(key) {
      const page = current();
      if (!page || !key) return;
      if (term) { searchInput.value = ''; search(''); }
      opened.get(page.key)?.add(key);
      const section = editor.querySelector('[data-section="'+sel(key)+'"]');
      if (!section) return;
      section.open = true;
      section.scrollIntoView({block:'start'});
      section.querySelector('summary')?.focus({preventScroll:true});
    }

    searchInput.addEventListener('input', () => search(searchInput.value), {signal});
    picker.addEventListener('change', () => select(picker.value), {signal});
    nav.addEventListener('click', event => { const button = event.target.closest('[data-site-content-page]'); if (button) select(button.dataset.siteContentPage); }, {signal});
    // The classic keyboard path through the pages: arrows, Home and End.
    nav.addEventListener('keydown', event => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || !event.target.closest('[data-site-content-page]')) return;
      event.preventDefault();
      const buttons = [...nav.querySelectorAll('li:not([hidden]) [data-site-content-page]')];
      if (!buttons.length) return;
      let index = Math.max(0, buttons.indexOf(event.target.closest('[data-site-content-page]')));
      index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : event.key === 'ArrowUp' ? (index - 1 + buttons.length) % buttons.length : (index + 1) % buttons.length;
      select(buttons[index].dataset.siteContentPage, {focus:true});
    }, {signal});
    editor.addEventListener('input', event => { if (event.target.matches?.('[data-content-field],[data-menu-input],[data-card-field],[data-logo-input]')) edited(event.target); }, {signal});
    editor.addEventListener('change', event => {
      if (event.target.matches('[data-image-file]')) { void chooseImage(event.target); return; }
      if (event.target.matches('[data-logo-file]')) { const editing = pendingLogo; pendingLogo = ''; void addLogos(event.target.files, editing); return; }
      if (event.target.matches('[data-site-content-jump]')) { const key = event.target.value; event.target.value = ''; jump(key); return; }
      // A checkbox or a select changes without an input event in some browsers.
      if (event.target.matches('[data-menu-input],select[data-card-field]')) edited(event.target);
    }, {signal});
    // A block opened or closed by hand stays so on this page; the search opens its own results without changing them.
    // A card stays open or closed across redraws.
    editor.addEventListener('toggle', event => {
      const target = event.target, page = current();
      // A block of a page drawn before is no longer in the editor.
      if (!target?.matches?.('details') || !editor.contains(target)) return;
      if (target.dataset.card) { if (target.open) openCards.add(target.dataset.card); else openCards.delete(target.dataset.card); return; }
      if (!target.dataset.section || !page || term) return;
      const open = opened.get(page.key);
      if (target.open) open?.add(target.dataset.section); else open?.delete(target.dataset.section);
    }, {signal, capture:true});
    // A logo whose file is missing here shows it, as the classic manager.
    editor.addEventListener('error', event => {
      const image = event.target, preview = image?.closest?.('.site-content-logo-preview');
      if (!preview || image.tagName !== 'IMG') return;
      const logo = logoList().find(item => item.uid === image.closest('[data-logo]')?.dataset.logo);
      if (logo) logo.available = false;
      preview.classList.add('is-missing');
      image.insertAdjacentHTML('afterend', '<span class="site-content-logo-missing">'+icon('triangle-exclamation')+'Image absente de cet environnement</span>');
      image.remove();
    }, {signal, capture:true});
    editor.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target || target.disabled) return;
      if (target.hasAttribute('data-site-content-save')) { void save(); return; }
      if (target.hasAttribute('data-site-content-reset')) { void reset(); return; }
      if (target.dataset.siteContentGoto) { select(target.dataset.siteContentGoto); editor.querySelector('#site-content-title')?.focus(); return; }
      if (target.dataset.imageSelect) { const input = editor.querySelector('[data-image-file="'+sel(target.dataset.imageSelect)+'"]'); if (input) { input.value = ''; input.click(); } return; }
      if (target.dataset.imageClear) { clearImage(target.dataset.imageClear); return; }
      if (target.dataset.richAction) { richAction(target); return; }
      if (target.dataset.logoAction) { logoAction(target); return; }
      if (target.hasAttribute('data-logo-add')) { chooseLogos(''); return; }
      if (target.dataset.logoEdit) { chooseLogos(target.dataset.logoEdit); return; }
      const expand = target.hasAttribute('data-site-content-expand');
      if (expand || target.hasAttribute('data-site-content-collapse')) {
        const page = current(), open = opened.get(page.key);
        editor.querySelectorAll('details[data-section]:not([hidden])').forEach(section => { section.open = expand; if (!term) { if (expand) open.add(section.dataset.section); else open.delete(section.dataset.section); } });
      }
    }, {signal});
    window.addEventListener('beforeunload', event => { if (changes() || busy()) { event.preventDefault(); event.returnValue = ''; } }, {signal});

    const ready = (async () => {
      apply(await request('read', {}, signal));
      if (!pages().some(page => page.key === pageKey)) pageKey = pages()[0]?.key || '';
      layout.removeAttribute('aria-busy');
      select(pageKey);
    })();
    return {ready, dirty:() => changes() > 0, busy, destroy() { events.abort(); }};
  }

  window.TriplanNextWebsiteContent = {mount};
})();
