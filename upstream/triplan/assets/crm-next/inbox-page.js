/* « Marketing › Boîte de réception » (#977 part 1): the WhatsApp conversations beside the open one. The list filters by
   status (Ouvertes, En attente, Résolues, Toutes) and searches a name or a number; the conversation shows its messages
   both ways with their media and delivery status, its contact and lead, WhatsApp's 24-hour reply window and its
   status. Opening it clears its unread count for the team. The page reads again every 20 seconds while it is visible,
   adding new messages without redrawing the others. All over triplan_marketing_inbox. A narrow page shows the list or
   the conversation, with a way back (?conversation= keeps the open one).
   Part 2: the composer under the conversation. Inside the window, a text (Entrée sends on a computer, Maj+Entrée goes
   to the line) or a file with its caption; at any time, an approved template from a dialog, its variables prefilled
   where the CRM knows them, with a preview. Off production the page says replies stay « Non envoyé » except to the
   test numbers. A draft stays with its conversation while the page is open.
   Several WhatsApp numbers (#1242): each conversation shows the number the person wrote to, and replies leave from it;
   a conversation whose number left the CRM can be read, not answered.
   #979: Instagram and Messenger conversations sit beside WhatsApp's, each marked by its channel. They take a text or a
   file inside the 24-hour window, then up to 7 days with Meta's « agent humain » tag; they have no templates. */
(() => {
  'use strict';
  const ACTION = 'triplan_marketing_inbox';
  const POLL = 20000, SEARCH_DELAY = 300;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = (name, family = 'solid') => '<i class="fa-'+family+' fa-'+name+'" aria-hidden="true"></i>';
  const FILTERS = [['open', 'Ouvertes'], ['pending', 'En attente'], ['resolved', 'Résolues'], ['all', 'Toutes']];
  const STATUSES = {open:'Ouverte', pending:'En attente', resolved:'Résolue'};
  // What Triplan sent, as WhatsApp marks it.
  const TICKS = {accepted:['check', 'Envoyé'], sent:['check', 'Envoyé'], delivered:['check-double', 'Remis'], read:['check-double', 'Lu'], replied:['check-double', 'Lu'],
    failed:['circle-exclamation', 'Échec'], rejected:['circle-exclamation', 'Refusé'], queued:['clock', 'Programmé'], skipped:['ban', 'Non envoyé']};
  const MEDIA_ICONS = {image:'image', video:'video', audio:'microphone', document:'file-lines', sticker:'face-smile'};
  const CHANNEL_ICONS = {whatsapp:'whatsapp', instagram:'instagram', messenger:'facebook-messenger'};
  const CHANNEL_NAMES = {whatsapp:'WhatsApp', instagram:'Instagram', messenger:'Messenger'};
  // The person's initials when a contact is known, else the channel; a badge always names the channel.
  const avatar = row => '<span class="inbox-avatar" aria-hidden="true">'+(row.contact && initials(row.name) ? esc(initials(row.name)) : icon(CHANNEL_ICONS[row.channel] || 'whatsapp', 'brands'))
    +(row.contact && initials(row.name) ? '<span class="inbox-channel is-'+esc(row.channel)+'">'+icon(CHANNEL_ICONS[row.channel] || 'whatsapp', 'brands')+'</span>' : '')+'</span>';

  async function call(operation, signal, fields = {}) {
    const config = window.TriplanNextConfig || {}, url = new URL(config.ajaxUrl || '', location.href);
    if (!config.ajaxUrl || !config.nonce || url.origin !== location.origin) throw Error('Session indisponible. Reconnectez-vous.');
    const all = {...fields, action:ACTION, nonce:config.nonce, operation};
    // A file goes as a multipart form; everything else as a plain form.
    let body = new URLSearchParams();
    if (Object.values(all).some(value => value instanceof Blob)) body = new FormData();
    Object.entries(all).forEach(([key, value]) => { if (value instanceof File) body.append(key, value, value.name); else if (value != null) body.append(key, String(value)); });
    let response, result;
    try {
      response = await fetch(url.href, {method:'POST', credentials:'same-origin', cache:'no-store', signal, body});
      result = await response.json();
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw Error('Boîte de réception indisponible. Réessayez.');
    }
    if (!response.ok || result?.success !== true || !result.data || typeof result.data !== 'object') throw Error(result?.data?.message || 'Action impossible. Réessayez.');
    return result.data;
  }

  // Dates arrive in site time (« Y-m-d H:i:s »), shown as they are.
  const parse = value => { const date = new Date(String(value || '').replace(' ', 'T')); return Number.isNaN(date.getTime()) ? null : date; };
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const clock = date => date.toLocaleTimeString('fr-FR', {hour:'2-digit', minute:'2-digit'});
  function shortTime(value, now) {
    const date = parse(value), today = parse(now) || new Date();
    if (!date) return '';
    if (sameDay(date, today)) return clock(date);
    const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
    if (sameDay(date, yesterday)) return 'Hier';
    return date.toLocaleDateString('fr-FR', date.getFullYear() === today.getFullYear() ? {day:'numeric', month:'short'} : {day:'2-digit', month:'2-digit', year:'numeric'});
  }
  function dayLabel(date, now) {
    const today = parse(now) || new Date(), yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
    if (sameDay(date, today)) return 'Aujourd’hui';
    if (sameDay(date, yesterday)) return 'Hier';
    return date.toLocaleDateString('fr-FR', {weekday:'long', day:'numeric', month:'long', year:date.getFullYear() === today.getFullYear() ? undefined : 'numeric'});
  }
  // UTF-8 length of a text: Instagram's limit is in bytes.
  const utf8 = value => [...String(value)].reduce((total, char) => { const code = char.codePointAt(0); return total + (code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4); }, 0);
  const size = bytes => bytes >= 1048576 ? (Math.round(bytes / 104857.6) / 10).toLocaleString('fr-FR')+' Mo' : Math.max(1, Math.round(bytes / 1024))+' Ko';
  const initials = name => (String(name).match(/\p{L}/gu) ? String(name).split(/\s+/).filter(part => /\p{L}/u.test(part)).slice(0, 2).map(part => part.match(/\p{L}/u)[0]).join('').toUpperCase() : '');

  // WhatsApp's formatting (*gras*, _italique_, ~barré~, ```code```) and web addresses, on escaped text.
  function formatted(text) {
    let html = esc(text);
    html = html.replace(/```([\s\S]+?)```/g, '<code>$1</code>').replace(/(^|[\s>])\*(?!\s)([^*\n]+?)\*(?=$|[\s<.,!?;:])/g, '$1<strong>$2</strong>')
      .replace(/(^|[\s>])_(?!\s)([^_\n]+?)_(?=$|[\s<.,!?;:])/g, '$1<em>$2</em>').replace(/(^|[\s>])~(?!\s)([^~\n]+?)~(?=$|[\s<.,!?;:])/g, '$1<s>$2</s>');
    html = html.replace(/\bhttps?:\/\/[^\s<]+[^\s<.,!?;:)]/g, url => '<a href="'+url+'" target="_blank" rel="noopener noreferrer nofollow">'+url+'</a>');
    return html.replace(/\n/g, '<br>');
  }

  function mount(host, options = {}) {
    const notice = options.notice || (() => {});
    const request = options.request || call;
    const events = new AbortController(), signal = events.signal;
    let filter = 'open', search = '', conversations = [], counts = {}, next = '', now = '', listError = '', loadingMore = false, numbers = 1;
    let current = 0, thread = null, threadError = '', threadLoading = false, olderLoading = false, timer = 0, poll = 0, polling = false, destroyed = false;
    let listRequest = null, threadRequest = null, attachment = null, sending = false;
    // Drafts by conversation, while the page is open.
    const drafts = new Map();
    const initial = Number(options.conversation || new URLSearchParams(location.search).get('conversation')) || 0;

    host.innerHTML = '<div class="inbox-page"><div class="inbox" data-pane="list">'
      +'<aside class="card inbox-list" aria-label="Conversations"><div class="inbox-toolbar"><div class="inbox-filters" role="group" aria-label="Statut des conversations">'
      +FILTERS.map(([key, label]) => '<button type="button" class="chip" data-inbox-filter="'+key+'" aria-pressed="'+(key === filter)+'">'+label+' <span class="count" data-inbox-count="'+key+'">·</span></button>').join('')
      +'</div><label class="search">'+icon('magnifying-glass')+'<input type="search" data-inbox-search placeholder="Nom, numéro ou @compte…" aria-label="Rechercher une conversation" maxlength="80" autocomplete="off"></label></div>'
      +'<div class="inbox-items" data-inbox-items aria-busy="true"><span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div></aside>'
      +'<section class="card inbox-thread" data-inbox-thread aria-label="Conversation"></section></div></div>';
    const page = host.querySelector('.inbox'), items = page.querySelector('[data-inbox-items]'), pane = page.querySelector('[data-inbox-thread]');

    const remember = id => {
      const url = new URL(location.href);
      if (id) url.searchParams.set('conversation', String(id)); else url.searchParams.delete('conversation');
      history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    };

    // The list.
    function renderCounts() {
      FILTERS.forEach(([key]) => { const node = page.querySelector('[data-inbox-count="'+key+'"]'); if (node) node.textContent = counts[key] ?? '·'; });
      page.querySelectorAll('[data-inbox-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.inboxFilter === filter)));
    }
    // With one number the page does not repeat it; a number that left the CRM always shows.
    const showLine = line => !!line && (numbers > 1 || line.known === false);
    function itemHtml(row) {
      const preview = row.preview, media = preview && !preview.text ? preview.title : '';
      const text = preview ? (preview.text || media || '—') : 'Aucun message';
      const unread = row.unread > 0 && row.status !== 'resolved';
      return '<li><button type="button" class="inbox-item'+(unread ? ' is-unread' : '')+'" data-inbox-open="'+row.id+'" aria-current="'+(row.id === current)+'">'
        +avatar(row)
        +'<span class="inbox-item-main"><span class="inbox-item-top"><span class="inbox-name" dir="auto">'+esc(row.name)+'</span><span class="sr-only">'+esc(CHANNEL_NAMES[row.channel] || row.channel)+'</span><time datetime="'+esc(row.last_at)+'">'+esc(shortTime(row.last_at, now))+'</time></span>'
        +'<span class="inbox-item-bottom"><span class="inbox-preview" dir="auto">'+(preview?.direction === 'out' ? icon('reply')+'<span class="sr-only">Vous : </span>' : '')+esc(text)+'</span>'
        +(unread ? '<span class="inbox-unread">'+row.unread+'<span class="sr-only"> non lu'+(row.unread > 1 ? 's' : '')+'</span></span>' : '')
        +(row.status !== 'open' && filter === 'all' ? '<span class="inbox-tag">'+esc(row.status_label)+'</span>' : '')
        +(showLine(row.line) ? '<span class="inbox-tag inbox-line" title="Écrit à '+esc(row.line.label)+'"><span class="sr-only">Numéro : </span>'+esc(row.line.name)+'</span>' : '')+'</span></span></button></li>';
    }
    function renderList() {
      items.removeAttribute('aria-busy');
      if (listError && !conversations.length) {
        items.innerHTML = '<div class="inbox-empty"><p>'+esc(listError)+'</p><button type="button" class="button" data-inbox-reload>'+icon('rotate-right')+'<span>Réessayer</span></button></div>';
        return;
      }
      if (!conversations.length) {
        items.innerHTML = '<div class="inbox-empty">'+icon('inbox')+'<p>'+(search ? 'Aucune conversation ne correspond à « '+esc(search)+' ».' : filter === 'open' ? 'Aucune conversation ouverte.' : 'Aucune conversation.')+'</p></div>';
        return;
      }
      const scroll = items.scrollTop;
      items.innerHTML = '<ul class="inbox-entries">'+conversations.map(itemHtml).join('')+'</ul>'
        +(next ? '<button type="button" class="button inbox-more" data-inbox-more'+(loadingMore ? ' disabled aria-busy="true"' : '')+'>'+(loadingMore ? 'Chargement…' : 'Conversations plus anciennes')+'</button>' : '');
      items.scrollTop = scroll;
    }
    async function loadList({more = false, quiet = false} = {}) {
      listRequest?.abort();
      const controller = listRequest = new AbortController();
      const abort = () => controller.abort();
      signal.addEventListener('abort', abort, {once:true});
      if (more) { loadingMore = true; renderList(); }
      else if (!quiet) items.setAttribute('aria-busy', 'true');
      try {
        const data = await request('list', controller.signal, {filter, search, after:more ? next : ''});
        if (destroyed || controller !== listRequest) return;
        conversations = more ? [...conversations, ...data.conversations.filter(row => !conversations.some(known => known.id === row.id))] : data.conversations;
        counts = data.counts || {}; next = data.next || ''; now = data.now || now; listError = ''; numbers = Number(data.numbers) || 1;
        renderCounts(); renderList();
      } catch (error) {
        if (error.name === 'AbortError') return;
        listError = error.message;
        if (!quiet) { renderList(); if (conversations.length) notice(error.message); }
      } finally {
        if (controller === listRequest) { loadingMore = false; listRequest = null; }
        signal.removeEventListener('abort', abort);
      }
    }

    // The conversation.
    function mediaHtml(media, out = false) {
      if (!media) return '';
      const kind = MEDIA_ICONS[media.kind] || 'paperclip';
      if (media.state === 'stored' && media.inline && (media.kind === 'image' || media.kind === 'sticker')) {
        const alt = media.kind_label+(out ? ' envoyé' : ' reçu')+(media.kind === 'sticker' ? '' : 'e');
        return '<a class="inbox-media inbox-media-'+media.kind+'" href="'+esc(media.url)+'" target="_blank" rel="noopener"><img src="'+esc(media.url)+'" alt="'+esc(alt)+'" loading="lazy"></a>';
      }
      if (media.state === 'stored' && media.inline && media.kind === 'video') return '<video class="inbox-media inbox-media-video" controls preload="metadata" src="'+esc(media.url)+'"></video>';
      if (media.state === 'stored' && media.inline && media.kind === 'audio') {
        return '<div class="inbox-media inbox-media-audio"><span>'+icon('microphone')+esc(media.voice ? 'Message vocal' : media.name)+'</span><audio controls preload="none" src="'+esc(media.url)+'"></audio></div>';
      }
      if (media.state === 'stored') return '<a class="inbox-file" href="'+esc(media.url)+'" download="'+esc(media.name)+'">'+icon(kind)+'<span><span class="inbox-file-name" dir="auto">'+esc(media.name)+'</span><small>'+esc(size(media.size))+'</small></span></a>';
      const retry = media.state === 'failed' || media.state === 'pending';
      return '<div class="inbox-file is-missing" data-inbox-media="'+media.id+'">'+icon(kind)+'<span><span class="inbox-file-name">'+esc(media.kind_label)+'</span><small>'+esc(media.error || media.state_label)+'</small></span>'
        +(retry ? '<button type="button" class="button" data-inbox-retry="'+media.id+'">'+(media.state === 'pending' ? 'Afficher' : 'Réessayer')+'</button>' : '')+'</div>';
    }
    function metaHtml(message) {
      const tick = message.direction === 'out' ? TICKS[message.status] : null;
      const date = parse(message.created_at);
      return (date ? '<time datetime="'+esc(message.created_at)+'">'+esc(clock(date))+'</time>' : '')
        +(tick ? '<span class="inbox-tick is-'+esc(message.status)+'" title="'+esc(message.status_label || tick[1])+'">'+icon(tick[0])+'<span class="sr-only">'+esc(message.status_label || tick[1])+'</span></span>' : '');
    }
    function messageHtml(message) {
      const out = message.direction === 'out', text = String(message.text || '');
      // A WhatsApp message sent without its text is a template; Instagram and Messenger have none.
      const whatsapp = !message.channel || message.channel === 'whatsapp';
      const label = !text && !message.media ? (out ? (message.title ? (whatsapp ? 'Modèle « '+message.title+' »' : message.title) : 'Message') : message.title || 'Message') : '';
      const heading = out && whatsapp && message.template && text ? '<span class="inbox-template">'+icon('file-lines', 'regular')+'Modèle « '+esc(message.template)+' »</span>' : '';
      return '<div class="inbox-message '+(out ? 'is-out' : 'is-in')+'" data-message="'+message.id+'"><div class="inbox-bubble">'
        +(out && message.source_label ? '<span class="inbox-source">'+esc(message.source_label)+'</span>' : '')+heading+mediaHtml(message.media, out)
        +(text ? '<p class="inbox-text" dir="auto">'+formatted(text)+'</p>' : label ? '<p class="inbox-text is-label" dir="auto">'+esc(label)+'</p>' : '')
        +'<span class="inbox-meta" data-message-meta>'+metaHtml(message)+'</span></div>'
        +(out && message.error && ['failed', 'rejected'].includes(message.status) ? '<p class="inbox-error">'+icon('triangle-exclamation')+esc(message.error)+'</p>' : '')+'</div>';
    }
    function messagesHtml(list, previous = null) {
      let html = '', day = previous ? parse(previous.created_at) : null;
      list.forEach(message => {
        const date = parse(message.created_at);
        if (date && (!day || !sameDay(date, day))) html += '<p class="inbox-day"><span>'+esc(dayLabel(date, now))+'</span></p>';
        day = date || day;
        html += messageHtml(message);
      });
      return html;
    }
    // The window lasts 24 hours: it ends today or tomorrow. Instagram and Messenger then allow 7 days with the
    // « agent humain » tag; WhatsApp, a template.
    function windowHtml(conversation) {
      const state = conversation.window || {}, ends = parse(state.ends_at), tagged = parse(state.human_agent_ends_at);
      const channel = CHANNEL_NAMES[conversation.channel] || 'WhatsApp';
      if (state.open) return '<span class="inbox-window is-open" data-inbox-window>'+icon('clock', 'regular')+'Fenêtre ouverte jusqu’à '+esc(ends ? (sameDay(ends, parse(now) || new Date()) ? '' : 'demain ')+clock(ends) : '')+'</span>';
      if (state.human_agent) {
        return '<span class="inbox-window is-tagged" data-inbox-window>'+icon('user-clock')+'Après 24 heures : réponse avec l’étiquette « agent humain » jusqu’au '
          +esc(tagged ? tagged.toLocaleDateString('fr-FR', {weekday:'long', day:'numeric', month:'long'})+' à '+clock(tagged) : '')+'</span>';
      }
      return '<span class="inbox-window" data-inbox-window>'+icon('lock')+(conversation.channel === 'whatsapp' || !conversation.channel
        ? 'Fenêtre fermée : seul un modèle approuvé peut être envoyé' : 'Fenêtre fermée : '+esc(channel)+' n’accepte plus de réponse 7 jours après le dernier message de la personne')+'</span>';
    }
    const writable = conversation => Boolean(conversation.window?.open || conversation.window?.human_agent);
    /* Under an Instagram or Messenger title: the @username when the title is the name Meta gave (a long title is cut, the
     username stays whole), else what the server gives (the name Meta gave, below a contact's name). */
  const handle = conversation => conversation.phone !== conversation.name ? conversation.phone : (/\((@[^()]+)\)$/.exec(conversation.name || '')?.[1] || '');
  const templated = conversation => !conversation.channel || conversation.channel === 'whatsapp';

    // The composer: a text or a file inside the window, a template at any time.
    const coarse = () => window.matchMedia?.('(pointer:coarse)').matches;
    function composerHtml() {
      const conversation = thread.conversation, composer = thread.composer || {}, files = Object.values(composer.files || {});
      const note = composer.live === false ? '<p class="inbox-simulated">'+icon('flask')+'<span>'+esc(composer.simulated_note || 'Mode simulé : les réponses restent « Non envoyé ».')+'</span></p>' : '';
      if (composer.blocked) return '<p class="inbox-simulated">'+icon('link-slash')+'<span>'+esc(composer.blocked)+'</span></p>';
      if (!writable(conversation)) {
        return note+(templated(conversation) ? '<div class="inbox-compose is-closed"><button type="button" class="button primary" data-inbox-templates>'+icon('file-lines', 'regular')+'<span>Envoyer un modèle</span></button></div>' : '');
      }
      return note+'<form class="inbox-compose" data-inbox-compose novalidate><div class="inbox-attachment" data-inbox-attachment hidden></div>'
        +'<div class="inbox-compose-row"><button type="button" class="icon-button" data-inbox-attach aria-label="Joindre un fichier" title="Joindre un fichier">'+icon('paperclip')+'</button>'
        +'<input type="file" data-inbox-file hidden accept="'+esc(files.flatMap(file => file.types).join(','))+'">'
        +'<label class="inbox-compose-text"><span class="sr-only">Message</span><textarea data-inbox-text rows="1" maxlength="'+(composer.text_max || 4096)+'" placeholder="Message…" dir="auto" enterkeyhint="'+(coarse() ? 'enter' : 'send')+'"></textarea></label>'
        +(templated(conversation) ? '<button type="button" class="icon-button" data-inbox-templates aria-label="Envoyer un modèle" title="Envoyer un modèle">'+icon('file-lines', 'regular')+'</button>' : '')
        +'<button type="submit" class="button primary inbox-send" aria-label="Envoyer" title="Envoyer">'+icon('paper-plane')+'</button></div>'
        +'<p class="inbox-compose-hint" data-inbox-hint aria-live="polite"></p></form>';
    }
    function renderComposer() {
      const host = pane.querySelector('[data-inbox-composer]');
      if (!host || !thread) return;
      host.innerHTML = composerHtml();
      const text = host.querySelector('[data-inbox-text]');
      if (text) { text.value = drafts.get(current) || ''; grow(text); }
      renderAttachment();
    }
    function grow(text) { text.style.height = 'auto'; text.style.height = Math.min(text.scrollHeight + 2, 160)+'px'; }
    function hint(message = '', error = false) {
      const node = pane.querySelector('[data-inbox-hint]');
      if (node) { node.textContent = message; node.classList.toggle('is-error', error); }
    }
    // Under the limits, a count only near the end.
    // Instagram counts bytes (an accent takes two, an emoji four).
    function count(text) {
      const bytes = thread.composer?.text_unit === 'bytes', max = attachment ? thread.composer?.caption_max || 1024 : thread.composer?.text_max || 4096;
      const used = bytes ? utf8(text.value) : text.value.length;
      if (used > max) hint((attachment ? 'Légende trop longue : ' : 'Message trop long : ')+used.toLocaleString('fr-FR')+' / '+max.toLocaleString('fr-FR')+(bytes ? ' octets.' : ' caractères.'), true);
      else hint(used > max - 200 ? used.toLocaleString('fr-FR')+' / '+max.toLocaleString('fr-FR') : '');
      return used <= max;
    }
    function renderAttachment() {
      const node = pane.querySelector('[data-inbox-attachment]');
      if (!node) return;
      node.hidden = !attachment;
      node.innerHTML = attachment ? icon(MEDIA_ICONS[kindOf(attachment)] || 'paperclip')+'<span class="inbox-file-name" dir="auto">'+esc(attachment.name)+'</span><small>'+esc(size(attachment.size))+'</small>'
        +'<button type="button" class="icon-button" data-inbox-detach aria-label="Retirer le fichier" title="Retirer le fichier">'+icon('xmark')+'</button>' : '';
      const text = pane.querySelector('[data-inbox-text]');
      if (text) { text.placeholder = attachment ? (thread.composer?.templates === false ? 'Message, envoyé après le fichier…' : 'Légende…') : 'Message…'; count(text); }
    }
    function kindOf(file) {
      const entry = Object.entries(thread?.composer?.files || {}).find(([, value]) => value.types.includes(file.type));
      return entry ? entry[0] : '';
    }
    // The channel's kinds and sizes, checked before the upload; the server checks the file itself again.
    function attach(file) {
      if (!file) return;
      const composer = thread?.composer || {}, kind = kindOf(file), limit = kind ? composer.files[kind].megabytes * 1048576 : 0;
      const channel = CHANNEL_NAMES[thread?.conversation?.channel] || 'WhatsApp';
      if (file.type && !kind) { notice(composer.file_refused || 'WhatsApp n’accepte pas ce fichier : photo JPEG ou PNG, vidéo MP4, audio, PDF, Word, Excel, PowerPoint ou texte.'); return; }
      if (limit && file.size > limit) { notice('Fichier trop lourd : '+composer.files[kind].megabytes+' Mo au plus pour '+channel+'.'); return; }
      if (composer.upload_max && file.size > composer.upload_max) { notice('Fichier trop lourd pour le serveur : '+size(composer.upload_max)+' au plus.'); return; }
      attachment = file;
      renderAttachment();
      pane.querySelector('[data-inbox-text]')?.focus();
    }
    // A message sent from here joins the conversation at once.
    function append(message) {
      const list = pane.querySelector('[data-inbox-list]'), box = pane.querySelector('[data-inbox-messages]');
      if (!message || !list || !thread || thread.messages.some(known => known.id === message.id)) return;
      list.insertAdjacentHTML('beforeend', messagesHtml([message], thread.messages[thread.messages.length - 1]));
      thread.messages.push(message);
      box.scrollTop = box.scrollHeight;
    }
    async function send(form) {
      const text = form.querySelector('[data-inbox-text]'), id = current;
      if (sending || !text) return;
      if (!text.value.trim() && !attachment) { hint('Écrivez un message ou joignez un fichier.', true); text.focus(); return; }
      if (!count(text)) { text.focus(); return; }
      sending = true;
      form.setAttribute('aria-busy', 'true');
      text.readOnly = true;
      form.querySelectorAll('button').forEach(button => { button.disabled = true; });
      if (attachment) hint('Envoi du fichier…');
      try {
        const data = await request('reply', signal, {id:String(id), text:text.value, ...(attachment ? {file:attachment} : {})});
        if (destroyed) return;
        drafts.delete(id);
        // Instagram and Messenger send a file and its text as two messages.
        if (id === current) { text.value = ''; attachment = null; renderAttachment(); grow(text); (data.messages?.length ? data.messages : [data.message]).forEach(append); }
        notice(data.notice);
        void loadList({quiet:true});
      } catch (error) {
        if (error.name === 'AbortError') return;
        notice(error.message);
        if (id === current) hint(error.message, true);
        // The window may have closed meanwhile: the composer follows.
        void loadThread(id, {quiet:true});
      } finally {
        sending = false;
        if (form.isConnected) {
          form.removeAttribute('aria-busy');
          text.readOnly = false;
          form.querySelectorAll('button').forEach(button => { button.disabled = false; });
          if (id === current) text.focus();
        }
      }
    }

    // Templates: a dialog listing the approved ones, their variables and a preview.
    function templateText(template, values) {
      const fill = (text, slot) => String(text || '').replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (all, name) => values[slot+':'+name] || all);
      return [template.header ? '*'+fill(template.header, 'header')+'*' : '', fill(template.body, 'body'), template.footer ? '_'+template.footer+'_' : ''].filter(Boolean).join('\n\n');
    }
    function templateFields(template) {
      if (!template) return '';
      return (template.blocked ? '<p class="inbox-template-blocked" role="status">'+icon('ban')+'<span>'+esc(template.blocked)+'</span></p>' : '')
        +template.variables.map(variable => '<label class="field"><span>'+esc(variable.label)+'</span><input type="text" data-template-variable="'+esc(variable.key)+'" value="'+esc(variable.value)+'"'
          +' maxlength="'+variable.max+'"'+(variable.example ? ' placeholder="'+esc('Ex. '+variable.example)+'"' : '')+' autocomplete="off" required dir="auto"></label>').join('')
        +'<div class="inbox-template-preview"><span>Aperçu</span><div class="inbox-bubble"><p class="inbox-text" dir="auto" data-template-preview></p>'
        +(template.buttons.length ? '<span class="inbox-template-buttons">'+template.buttons.map(button => '<span>'+esc(button.text)+'</span>').join('')+'</span>' : '')+'</div></div>';
    }
    function openTemplates(trigger) {
      const id = current, controller = new AbortController(), abort = () => controller.abort();
      let data = null, template = null, busy = false;
      const dialog = document.createElement('dialog');
      dialog.className = 'inbox-template-dialog';
      dialog.setAttribute('aria-labelledby', 'inbox-template-title');
      dialog.innerHTML = '<header class="dialog-header"><h2 id="inbox-template-title">Envoyer un modèle</h2><button type="button" class="icon-button" data-template-close aria-label="Fermer">'+icon('xmark')+'</button></header>'
        +'<div data-template-body aria-busy="true"><span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div>';
      document.body.append(dialog);
      dialog.showModal();
      signal.addEventListener('abort', abort, {once:true});
      const body = dialog.querySelector('[data-template-body]');
      const close = () => { if (!busy) dialog.close(); };
      const values = () => Object.fromEntries([...dialog.querySelectorAll('[data-template-variable]')].map(input => [input.dataset.templateVariable, input.value.trim()]));
      const preview = () => { const node = dialog.querySelector('[data-template-preview]'); if (node && template) node.innerHTML = formatted(templateText(template, values())); };
      const error = message => { const node = dialog.querySelector('[data-template-error]'); if (node) { node.textContent = message; node.hidden = !message; } };
      function choose(templateId) {
        template = data.templates.find(row => row.id === templateId) || null;
        dialog.querySelector('[data-template-fields]').innerHTML = templateFields(template);
        dialog.querySelector('[data-template-send]').disabled = !template || Boolean(template.blocked);
        error('');
        preview();
      }
      function render() {
        body.removeAttribute('aria-busy');
        if (!data.templates.length) {
          body.innerHTML = '<div class="inbox-empty">'+icon('file-lines', 'regular')+'<p>Aucun modèle approuvé à envoyer. Synchronisez les modèles dans « Modèles WhatsApp ».</p>'
            +(data.note ? '<p>'+esc(data.note)+'</p>' : '')+'</div>';
          return;
        }
        const groups = [['UTILITY', 'Utilitaires'], ['MARKETING', 'Marketing']].map(([category, label]) => {
          const rows = data.templates.filter(row => row.category === category);
          // The shared dropdown shows options without their group: each names its category.
          return rows.length ? '<optgroup label="'+label+'">'+rows.map(row => '<option value="'+esc(row.id)+'">'+esc(row.label)+(row.label !== row.name ? ' ('+esc(row.name)+')' : '')+' · '+esc(row.category_label)+'</option>').join('')+'</optgroup>' : '';
        }).join('');
        body.innerHTML = '<form class="inbox-template-form" data-template-form novalidate><label class="field"><span>Modèle</span><select data-template-pick>'+groups+'</select></label>'
          +'<div class="inbox-template-fields" data-template-fields></div>'
          +(data.note ? '<p class="field-hint">'+esc(data.note)+'</p>' : '')
          +(data.live === false ? '<p class="inbox-simulated">'+icon('flask')+'<span>'+esc(thread?.composer?.simulated_note || 'Mode simulé.')+'</span></p>' : '')
          +'<p class="inbox-template-error" role="alert" data-template-error hidden></p>'
          +'<div class="modal-actions"><button type="button" class="button" data-template-close>Annuler</button><button type="submit" class="button primary" data-template-send>'+icon('paper-plane')+'<span>Envoyer</span></button></div></form>';
        window.PrototypeControls?.enhance?.(body);
        choose(data.templates[0].id);
        // The first visible control: the shared dropdown hides the native select behind its own button.
        [...body.querySelectorAll('button,select,input')].find(node => !node.disabled && getComputedStyle(node).display !== 'none')?.focus();
      }
      async function load() {
        body.setAttribute('aria-busy', 'true');
        try {
          data = await request('templates', controller.signal, {id:String(id)});
          if (dialog.open) render();
        } catch (failure) {
          if (failure.name === 'AbortError') return;
          body.removeAttribute('aria-busy');
          body.innerHTML = '<div class="inbox-empty"><p>'+esc(failure.message)+'</p><button type="button" class="button" data-template-reload>'+icon('rotate-right')+'<span>Réessayer</span></button></div>';
        }
      }
      async function submit() {
        if (!template || busy) return;
        const filled = values(), missing = [...dialog.querySelectorAll('[data-template-variable]')].find(input => !input.value.trim());
        dialog.querySelectorAll('[data-template-variable]').forEach(input => input.setAttribute('aria-invalid', String(!input.value.trim())));
        if (missing) { error('Remplissez chaque variable du modèle.'); missing.focus(); return; }
        busy = true;
        dialog.setAttribute('aria-busy', 'true');
        dialog.querySelectorAll('button,input,select').forEach(node => { node.disabled = true; });
        error('');
        try {
          const fields = {id:String(id), template:template.id};
          Object.entries(filled).forEach(([key, value]) => { fields['values['+key+']'] = value; });
          const result = await request('template', controller.signal, fields);
          busy = false;
          dialog.close();
          if (id === current) append(result.message);
          notice(result.notice);
          void loadList({quiet:true});
        } catch (failure) {
          if (failure.name === 'AbortError') return;
          busy = false;
          dialog.removeAttribute('aria-busy');
          dialog.querySelectorAll('button,input,select').forEach(node => { node.disabled = false; });
          dialog.querySelector('[data-template-send]').disabled = Boolean(template.blocked);
          error(failure.message);
        }
      }
      dialog.addEventListener('click', event => {
        if (event.target === dialog) { close(); return; }
        const target = event.target.closest('button');
        if (target?.matches('[data-template-close]')) close();
        else if (target?.matches('[data-template-reload]')) void load();
      });
      dialog.addEventListener('change', event => { if (event.target.matches('[data-template-pick]')) choose(event.target.value); });
      dialog.addEventListener('input', event => { if (event.target.matches('[data-template-variable]')) { event.target.removeAttribute('aria-invalid'); preview(); } });
      dialog.addEventListener('submit', event => { event.preventDefault(); void submit(); });
      dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
      dialog.addEventListener('close', () => {
        controller.abort();
        signal.removeEventListener('abort', abort);
        window.PrototypeControls?.release?.(dialog);
        dialog.remove();
        // The conversation may have been drawn again meanwhile: its own template button takes the focus back.
        (trigger?.isConnected ? trigger : id === current ? pane.querySelector('[data-inbox-templates]') : null)?.focus();
      }, {once:true});
      void load();
    }
    // « Associer »: a contact found by name, e-mail or phone, then one of its leads or none. « Détacher » takes them off
    // until the team ties the conversation again (#980); the history says who did what, and when.
    function openAssociate(trigger) {
      const id = current, conversation = thread?.conversation, controller = new AbortController(), abort = () => controller.abort();
      if (!conversation) return;
      let contact = conversation.contact ? {id:conversation.contact.id, label:conversation.contact.name, detail:''} : null;
      // lead: '0', a lead's id, or 'new:<pipeline>' for « Nouveau lead » (#980). creating: « Nouveau contact » is chosen.
      let lead = String(conversation.lead?.id || 0), busy = false, timer = 0, searching = null, leadsLoading = null;
      let creating = false, options = null, found = [], leadItems = null, suggested = false;
      // One id for the dialog: a retry after a lost answer creates nothing twice.
      const requestId = (window.crypto?.randomUUID?.() || Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2)).slice(0, 60);
      const dialog = document.createElement('dialog');
      dialog.className = 'inbox-template-dialog inbox-link-dialog';
      dialog.setAttribute('aria-labelledby', 'inbox-link-title');
      // The number, or the name Instagram or Messenger gave: the likely contacts show at once.
      const start = conversation.search_hint ?? (conversation.channel === 'whatsapp' ? conversation.phone : '');
      let searched = !start;
      dialog.innerHTML = '<header class="dialog-header"><h2 id="inbox-link-title">Associer la conversation</h2><button type="button" class="icon-button" data-link-close aria-label="Fermer">'+icon('xmark')+'</button></header>'
        +'<form class="inbox-link-form" data-link-form novalidate>'
        +'<fieldset class="inbox-link-group"><legend>Contact</legend><label class="search">'+icon('magnifying-glass')+'<input type="search" data-link-search value="'+esc(start)+'" placeholder="Nom, e-mail ou téléphone" aria-label="Rechercher un contact" autocomplete="off"></label>'
        +'<div class="inbox-link-options" data-link-contacts aria-live="polite"></div>'
        +'<div class="inbox-link-new" data-link-new hidden><div class="inbox-link-names">'
        +'<label class="field"><span>Prénom</span><input type="text" data-new-first maxlength="80" autocomplete="off" required></label>'
        +'<label class="field"><span>Nom</span><input type="text" data-new-last maxlength="80" autocomplete="off"></label></div>'
        +'<label class="field"><span>E-mail (facultatif)</span><input type="email" data-new-email maxlength="254" autocomplete="off"></label>'
        +'<p class="inbox-link-detail" data-new-meta></p>'
        +'<label class="inbox-link-confirm" data-new-known hidden><input type="checkbox" data-new-confirm><span data-new-known-text></span></label></div></fieldset>'
        +'<div class="inbox-link-lead" data-link-leads aria-live="polite"></div>'
        +'<details class="inbox-link-history" data-link-history hidden><summary>Historique</summary><ol data-link-steps></ol></details>'
        +'<p class="inbox-template-error" role="alert" data-link-error hidden></p>'
        +'<div class="modal-actions">'+(conversation.contact ? '<button type="button" class="button inbox-link-detach" data-link-detach>'+icon('link-slash')+'<span>Détacher</span></button>' : '')
        +'<button type="button" class="button" data-link-close>Annuler</button><button type="submit" class="button primary" data-link-save>'+icon('check')+'<span>Enregistrer</span></button></div></form>';
      document.body.append(dialog);
      dialog.showModal();
      signal.addEventListener('abort', abort, {once:true});
      const contactsBox = dialog.querySelector('[data-link-contacts]'), leadsBox = dialog.querySelector('[data-link-leads]'), input = dialog.querySelector('[data-link-search]');
      const error = message => { const node = dialog.querySelector('[data-link-error]'); node.textContent = message; node.hidden = !message; };
      const message = (box, text) => { box.innerHTML = '<p class="inbox-link-empty">'+esc(text)+'</p>'; };
      const option = (name, item, checked) => '<label class="inbox-link-option"><input type="radio" name="'+name+'" value="'+item.id+'"'+(checked ? ' checked' : '')+'>'
        +'<span><span class="inbox-link-label">'+esc(item.label)+'</span>'+(item.detail ? '<span class="inbox-link-detail">'+esc(item.detail)+'</span>' : '')+'</span></label>';
      const newBox = dialog.querySelector('[data-link-new]'), value = name => newBox.querySelector('[data-new-'+name+']').value.trim();
      const save = () => {
        const ready = creating ? value('first') !== '' && (!options?.known || newBox.querySelector('[data-new-confirm]').checked) : !!contact;
        const button = dialog.querySelector('[data-link-save]');
        button.disabled = busy || !ready;
        button.querySelector('span').textContent = creating || lead.startsWith('new:') ? 'Créer' : 'Enregistrer';
      };
      // « Nouveau contact »: the last choice of the list, for those who may create contacts.
      const fresh = () => options?.allowed ? '<label class="inbox-link-option inbox-link-new-option"><input type="radio" name="contact" value="new"'+(creating ? ' checked' : '')+'>'
        +'<span><span class="inbox-link-label">'+icon('user-plus')+'Nouveau contact</span><span class="inbox-link-detail">'
        +esc([options.first_name, options.last_name].filter(Boolean).join(' ') || 'Créer la fiche de cette personne')+'</span></span></label>' : '';
      // The lead: the shared dropdown, drawn again for each contact; « Aucun lead » first.
      function leadField(items, placeholder = '') {
        leadsBox.innerHTML = '<label class="field"><span>Lead</span><select data-link-lead'+(placeholder ? ' disabled' : '')+'>'
          +(placeholder ? '<option value="0">'+esc(placeholder)+'</option>' : '<option value="0"'+(lead === '0' ? ' selected' : '')+'>Aucun lead</option>'+items.map(item => '<option value="'+item.id+'"'+(String(item.id) === lead ? ' selected' : '')+'>'
            +esc(item.label)+(item.detail ? ' · '+esc(item.detail) : '')+'</option>').join('')
            +(options?.kinds || []).map(kind => '<option value="new:'+esc(kind.value)+'"'+('new:'+kind.value === lead ? ' selected' : '')+'>Nouveau lead · '+esc(kind.label)+'</option>').join(''))+'</select></label>'
          +(!placeholder && !creating && !items.length ? '<p class="field-hint">Ce contact n’a pas de lead.</p>' : '');
        window.PrototypeControls?.enhance?.(leadsBox);
      }
      function renderContacts(items) {
        found = items;
        // The chosen contact stays first, even when the search no longer finds it.
        const rows = contact && !items.some(item => item.id === contact.id) ? [contact, ...items] : items;
        contactsBox.innerHTML = (rows.length ? rows.map(item => option('contact', item, !creating && item.id === contact?.id)).join('')
          : '<p class="inbox-link-empty">'+esc(input.value.trim().length < 2 ? 'Tapez au moins 2 caractères.' : 'Aucun contact trouvé.')+'</p>')+fresh();
      }
      // The new contact's fields: the name the person gave, their number and where they came from.
      function showNew() {
        newBox.hidden = !creating;
        if (!creating || !options) return;
        const first = newBox.querySelector('[data-new-first]'), last = newBox.querySelector('[data-new-last]');
        if (!first.value && !last.value) { first.value = options.first_name || ''; last.value = options.last_name || ''; }
        const url = /^https?:\/\//i.test(String(options.origin?.url || '')) ? options.origin.url : '';
        newBox.querySelector('[data-new-meta]').innerHTML = [options.phone, options.origin?.label ? 'Origine : '+options.origin.label : ''].filter(Boolean).map(esc).join(' · ')
          +(url ? ' · <a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Voir</a>' : '');
        const known = Number(options.known) || 0;
        newBox.querySelector('[data-new-known]').hidden = !known;
        newBox.querySelector('[data-new-known-text]').textContent = (conversation.channel === 'whatsapp' ? 'Ce numéro' : 'Cette personne')+' est déjà sur '+known+' fiche'+(known > 1 ? 's' : '')+'. Créer quand même une nouvelle fiche';
      }
      function pickNew() {
        creating = true;
        lead = options?.kinds?.length ? 'new:'+options.kinds[0].value : '0';
        leadsLoading?.abort();
        leadItems = [];
        renderContacts(found);
        showNew();
        leadField([]);
        error('');
        save();
      }
      // A person no contact matches when the dialog opens: « Nouveau contact » is chosen at once, the lead of the first
      // pipeline with it. Never after the team has typed a search of its own.
      function suggestNew() {
        if (suggested || !searched || !options?.allowed || conversation.contact || contact || creating || found.length) return;
        suggested = true;
        pickNew();
        newBox.querySelector('[data-new-first]').focus();
      }
      async function loadOptions() {
        try {
          options = await request('creation', controller.signal, {id:String(id)});
          if (!dialog.open) return;
          renderContacts(found);
          if (leadItems !== null) leadField(leadItems);
          suggestNew();
        } catch (failure) { /* Without them the dialog still associates. */ }
      }
      async function searchContacts() {
        searching?.abort();
        const query = input.value.trim(), ask = searching = new AbortController();
        if (query.length < 2) { renderContacts([]); return; }
        contactsBox.setAttribute('aria-busy', 'true');
        try {
          const data = await request('contacts', ask.signal, {search:query});
          if (ask === searching && dialog.open) {
            renderContacts(data.items || []);
            if (query === start.trim()) { searched = true; suggestNew(); }
          }
        } catch (failure) {
          if (failure.name !== 'AbortError') message(contactsBox, failure.message);
        } finally { if (ask === searching) contactsBox.removeAttribute('aria-busy'); }
      }
      async function loadLeads() {
        leadsLoading?.abort();
        if (creating) { leadItems = []; leadField([]); return; }
        leadItems = null;
        if (!contact) { leadField([], 'Choisissez d’abord un contact'); return; }
        const ask = leadsLoading = new AbortController(), contactId = contact.id;
        leadsBox.setAttribute('aria-busy', 'true');
        leadField([], 'Chargement des leads…');
        try {
          const data = await request('leads', ask.signal, {contact_id:String(contactId)});
          if (ask !== leadsLoading || !dialog.open) return;
          const items = leadItems = data.items || [];
          if (!lead.startsWith('new:') && !items.some(item => String(item.id) === lead)) lead = '0';
          leadField(items);
        } catch (failure) {
          if (failure.name !== 'AbortError') message(leadsBox, failure.message);
        } finally { if (ask === leadsLoading) leadsBox.removeAttribute('aria-busy'); }
      }
      // Who tied the conversation to what, or detached it, and when: shown only when there is something to show.
      async function loadHistory() {
        try {
          const items = (await request('history', controller.signal, {id:String(id)})).items || [];
          if (!items.length || !dialog.open) return;
          const when = value => { const date = parse(value); return date ? date.toLocaleDateString('fr-FR', {day:'2-digit', month:'2-digit', year:'numeric'})+' à '+clock(date) : ''; };
          dialog.querySelector('[data-link-steps]').innerHTML = items.map(item => '<li><span>'
            +esc(item.action === 'detach' ? 'Détachée'+(item.contact ? ' de '+item.contact : '')
              : item.action === 'new_contact' ? 'Contact créé : '+item.contact+(item.lead ? ' · lead '+item.lead : '')
              : item.action === 'new_lead' ? 'Lead '+item.lead+' créé pour '+item.contact
              : 'Associée à '+item.contact+(item.lead ? ' · lead '+item.lead : ', sans lead'))
            +'</span><small>'+esc([item.by, when(item.at)].filter(Boolean).join(' · '))+'</small></li>').join('');
          dialog.querySelector('[data-link-history]').hidden = false;
        } catch (failure) { /* The history only informs: the dialog works without it. */ }
      }
      // « Enregistrer » or « Détacher »: the conversation as the server now has it, or the reason it refused.
      async function change(operation, fields, done) {
        if (busy) return;
        busy = true;
        dialog.setAttribute('aria-busy', 'true');
        dialog.querySelectorAll('button,input,select').forEach(node => { node.disabled = true; });
        error('');
        try {
          const data = await request(operation, controller.signal, {id:String(id), ...fields});
          busy = false;
          dialog.close();
          if (id === current && thread) { thread.conversation = data.conversation; renderHead(); }
          notice(done(data.conversation, data.created || {}));
          void loadList({quiet:true});
        } catch (failure) {
          if (failure.name === 'AbortError') return;
          busy = false;
          dialog.removeAttribute('aria-busy');
          dialog.querySelectorAll('button,input,select').forEach(node => { node.disabled = false; });
          save();
          error(failure.message);
        }
      }
      function submit() {
        const kind = lead.startsWith('new:') ? lead.slice(4) : '';
        if (creating) {
          void change('create', {request:requestId, kind, first_name:value('first'), last_name:value('last'), email:value('email'),
            confirm:newBox.querySelector('[data-new-confirm]').checked ? '1' : ''},
            (linked, made) => made.lead_error ? 'Contact créé et associé. Lead non créé : '+made.lead_error
              : made.lead_id ? 'Contact et lead créés ; la conversation leur est associée.' : 'Contact créé ; la conversation lui est associée.');
          return;
        }
        if (!contact) return;
        if (kind) { void change('create', {request:requestId, kind, contact_id:String(contact.id)}, linked => 'Lead créé pour '+linked.contact.name+' ; la conversation lui est associée.'); return; }
        void change('link', {contact_id:String(contact.id), lead_id:lead},
          linked => linked.lead ? 'Conversation associée à '+linked.contact.name+' et à son lead.' : 'Conversation associée à '+linked.contact.name+'.');
      }
      dialog.addEventListener('input', event => {
        if (event.target.closest('[data-link-new]')) { save(); return; }
        if (!event.target.matches('[data-link-search]')) return;
        suggested = true;
        clearTimeout(timer);
        timer = setTimeout(() => void searchContacts(), SEARCH_DELAY);
      });
      dialog.addEventListener('change', event => {
        const target = event.target;
        if (target.name === 'contact' && target.value === 'new') pickNew();
        else if (target.name === 'contact') {
          creating = false;
          showNew();
          const row = target.closest('.inbox-link-option');
          contact = {id:Number(target.value), label:row.querySelector('.inbox-link-label').textContent, detail:row.querySelector('.inbox-link-detail')?.textContent || ''};
          lead = String(contact.id === conversation.contact?.id ? conversation.lead?.id || 0 : 0);
          error('');
          save();
          void loadLeads();
        } else if (target.matches('[data-link-lead]')) { lead = target.value; save(); }
        else if (target.matches('[data-new-confirm]')) save();
      });
      dialog.addEventListener('submit', event => { event.preventDefault(); void submit(); });
      dialog.addEventListener('click', event => {
        if (event.target === dialog) { if (!busy) dialog.close(); return; }
        if (event.target.closest('[data-link-close]') && !busy) dialog.close();
        else if (event.target.closest('[data-link-detach]')) void change('detach', {}, () => 'Conversation détachée : ses prochains messages ne seront associés à aucun contact.');
      });
      dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
      dialog.addEventListener('close', () => {
        clearTimeout(timer);
        controller.abort(); searching?.abort(); leadsLoading?.abort();
        signal.removeEventListener('abort', abort);
        window.PrototypeControls?.release?.(dialog);
        dialog.remove();
        (trigger?.isConnected ? trigger : id === current ? pane.querySelector('[data-inbox-associate]') : null)?.focus();
      }, {once:true});
      renderContacts([]);
      save();
      void loadLeads();
      void loadHistory();
      void loadOptions();
      if (start) void searchContacts();
      input.focus();
      input.select();
    }
    // The head again, after « Associer » or when someone else changed the contact or the lead; the status keeps its place.
    function renderHead() {
      const head = pane.querySelector('.inbox-head');
      if (!head || !thread) return;
      const refocus = document.activeElement?.matches?.('[data-inbox-associate]');
      head.outerHTML = headHtml(thread.conversation);
      window.PrototypeControls?.enhance?.(pane.querySelector('.inbox-head'));
      if (refocus) pane.querySelector('[data-inbox-associate]')?.focus();
    }
    function headHtml(conversation) {
      // The name is the title: the contact link says where it goes, the lead link gets the room for its label.
      const links = [conversation.contact ? '<a href="'+esc(conversation.contact.url)+'" title="'+esc(conversation.contact.name)+'">'+icon('address-card', 'regular')+'<span>Fiche contact</span></a>'
          : '<span class="inbox-unlinked">'+(conversation.detached ? 'Détachée, sans contact' : 'Contact non identifié')+'</span>',
        conversation.lead ? '<a href="'+esc(conversation.lead.url)+'" title="'+esc(conversation.lead.label)+'">'+icon('suitcase')+'<span>'+esc(conversation.lead.label)+'</span></a>' : '',
        // « Associer »: the team ties the chat to a contact and one of its leads (#977).
        conversation.contact ? '<button type="button" class="icon-button inbox-associate" data-inbox-associate aria-label="Changer le contact ou le lead" title="Changer le contact ou le lead">'+icon('pen')+'</button>'
          : '<button type="button" class="inbox-associate is-text" data-inbox-associate>'+icon('link')+'<span>Associer</span></button>'].filter(Boolean).join('');
      return '<header class="inbox-head"><button type="button" class="icon-button inbox-back" data-inbox-back aria-label="Retour aux conversations">'+icon('arrow-left')+'</button>'
        +avatar(conversation)
        +'<div class="inbox-who"><h2 dir="auto" tabindex="-1" data-inbox-title>'+esc(conversation.name)+'</h2><span class="inbox-phone" dir="auto">'
        +esc(templated(conversation) ? conversation.phone : [conversation.channel_label, handle(conversation)].filter((part, index, all) => part && all.indexOf(part) === index).join(' · '))
        +(showLine(conversation.line) ? '<span class="inbox-line-to"> · écrit à '+esc(conversation.line.label)+'</span>' : '')+'</span><span class="inbox-links">'+links+'</span></div>'
        +'<label class="field inbox-status"><span class="sr-only">Statut de la conversation</span><select data-inbox-status>'
        +Object.entries(STATUSES).map(([key, label]) => '<option value="'+key+'"'+(key === conversation.status ? ' selected' : '')+'>'+label+'</option>').join('')+'</select></label></header>';
    }
    function renderThread() {
      if (!current) {
        pane.innerHTML = '<div class="inbox-empty inbox-none">'+icon('comments', 'regular')+'<p>Choisissez une conversation.</p></div>';
        return;
      }
      if (!thread) {
        pane.innerHTML = threadError
          ? '<div class="inbox-empty"><p>'+esc(threadError)+'</p><button type="button" class="button" data-inbox-thread-reload>'+icon('rotate-right')+'<span>Réessayer</span></button></div>'
          : '<div class="inbox-thread-loading" aria-busy="true"><span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div>';
        return;
      }
      const conversation = thread.conversation;
      pane.innerHTML = headHtml(conversation)
        +'<div class="inbox-messages" data-inbox-messages role="log" aria-live="polite" aria-relevant="additions" aria-label="Messages">'
        +(thread.before ? '<button type="button" class="button inbox-older" data-inbox-older>'+icon('arrow-up')+'<span>Messages précédents</span></button>' : '')
        +'<div data-inbox-list>'+messagesHtml(thread.messages)+'</div></div>'
        +'<footer class="inbox-foot">'+windowHtml(conversation)+'<div class="inbox-composer" data-inbox-composer></div></footer>';
      window.PrototypeControls?.enhance?.(pane.querySelector('.inbox-head'));
      renderComposer();
      const box = pane.querySelector('[data-inbox-messages]');
      box.scrollTop = box.scrollHeight;
      // Pictures take their height when they load: the newest message stays in view unless the reader scrolled up.
      let bottom = true;
      box.addEventListener('scroll', () => { bottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40; }, {passive:true});
      box.addEventListener('load', () => { if (bottom) box.scrollTop = box.scrollHeight; }, true);
    }
    // New messages are added at the end; known ones only update their status, so a screen reader hears what is new.
    function mergeThread(data) {
      const list = pane.querySelector('[data-inbox-list]'), box = pane.querySelector('[data-inbox-messages]');
      if (!list || !thread) { thread = data; renderThread(); return; }
      const known = new Map(thread.messages.map(message => [message.id, message]));
      const fresh = data.messages.filter(message => !known.has(message.id));
      const last = thread.messages[thread.messages.length - 1];
      if (fresh.some(message => last && (message.created_at < last.created_at))) { thread = {...data, before:thread.before}; renderThread(); return; }
      const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
      data.messages.forEach(message => {
        const before = known.get(message.id);
        if (before && (before.status !== message.status || JSON.stringify(before.media) !== JSON.stringify(message.media))) {
          const node = list.querySelector('[data-message="'+message.id+'"]');
          if (node && JSON.stringify(before.media) !== JSON.stringify(message.media)) node.outerHTML = messageHtml(message);
          else { const meta = node?.querySelector('[data-message-meta]'); if (meta) meta.innerHTML = metaHtml(message); }
          Object.assign(before, message);
        }
      });
      if (fresh.length) {
        list.insertAdjacentHTML('beforeend', messagesHtml(fresh, last));
        thread.messages.push(...fresh);
        if (atEnd) box.scrollTop = box.scrollHeight;
      }
      const conversation = data.conversation;
      const statusChanged = conversation.status !== thread.conversation.status;
      const linksChanged = conversation.contact?.id !== thread.conversation.contact?.id || conversation.lead?.id !== thread.conversation.lead?.id || conversation.name !== thread.conversation.name
        || Boolean(conversation.detached) !== Boolean(thread.conversation.detached);
      const composerChanged = conversation.window?.open !== thread.conversation.window?.open || conversation.window?.human_agent !== thread.conversation.window?.human_agent
        || data.composer?.live !== thread.composer?.live || (data.composer?.blocked || '') !== (thread.composer?.blocked || '');
      thread.conversation = conversation;
      thread.composer = data.composer || thread.composer;
      pane.querySelector('[data-inbox-window]').outerHTML = windowHtml(conversation);
      // The window opened or closed: text or template. A draft and a file being sent stay.
      if (composerChanged && !sending) renderComposer();
      if (linksChanged && !pane.querySelector('.inbox-head')?.contains(document.activeElement)) renderHead();
      else if (statusChanged) { const select = pane.querySelector('[data-inbox-status]'); if (select && document.activeElement !== select) select.value = conversation.status; }
    }
    async function loadThread(id, {quiet = false, older = false} = {}) {
      threadRequest?.abort();
      const controller = threadRequest = new AbortController();
      const abort = () => controller.abort();
      signal.addEventListener('abort', abort, {once:true});
      if (older) { olderLoading = true; const button = pane.querySelector('[data-inbox-older]'); if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); } }
      else if (!quiet) { thread = null; threadError = ''; threadLoading = true; renderThread(); }
      try {
        const data = await request('thread', controller.signal, {id:String(id), before:older ? thread?.before || '' : '', read:document.visibilityState === 'visible' ? '1' : '0'});
        if (destroyed || controller !== threadRequest || id !== current) return;
        now = data.now || now;
        if (older && thread) {
          const box = pane.querySelector('[data-inbox-messages]'), height = box.scrollHeight;
          thread.messages = [...data.messages, ...thread.messages]; thread.before = data.before || '';
          pane.querySelector('[data-inbox-list]').innerHTML = messagesHtml(thread.messages);
          const button = pane.querySelector('[data-inbox-older]');
          if (!thread.before) button?.remove(); else if (button) { button.disabled = false; button.removeAttribute('aria-busy'); }
          box.scrollTop = box.scrollHeight - height;
        } else if (quiet && thread) mergeThread(data);
        else { thread = data; renderThread(); }
        // The list shows it read.
        const row = conversations.find(item => item.id === id);
        if (row && row.unread !== data.conversation.unread) { Object.assign(row, {unread:data.conversation.unread}); renderList(); }
      } catch (error) {
        if (error.name === 'AbortError') return;
        if (older) { olderLoading = false; notice(error.message); const button = pane.querySelector('[data-inbox-older]'); if (button) { button.disabled = false; button.removeAttribute('aria-busy'); } return; }
        if (!quiet) { threadError = error.message; renderThread(); }
      } finally {
        if (controller === threadRequest) { threadLoading = false; olderLoading = false; threadRequest = null; }
        signal.removeEventListener('abort', abort);
      }
    }
    // On a narrow page the conversation replaces the list: focus follows it there.
    function open(id, {focus = false} = {}) {
      if (Number(id) !== current) attachment = null;
      current = Number(id) || 0;
      page.dataset.pane = current ? 'thread' : 'list';
      remember(current);
      items.querySelectorAll('[data-inbox-open]').forEach(button => button.setAttribute('aria-current', String(Number(button.dataset.inboxOpen) === current)));
      if (!current) { threadRequest?.abort(); thread = null; renderThread(); return Promise.resolve(); }
      const narrow = getComputedStyle(page.querySelector('.inbox-list')).display === 'none';
      return loadThread(current).then(() => { if (focus && narrow) pane.querySelector('[data-inbox-title]')?.focus(); });
    }
    function back() {
      const id = current;
      open(0);
      items.querySelector('[data-inbox-open="'+id+'"]')?.focus();
    }

    async function setStatus(select) {
      const id = current, previous = thread?.conversation.status;
      select.disabled = true;
      try {
        const data = await request('status', signal, {id:String(id), status:select.value});
        if (destroyed || id !== current) return;
        thread.conversation = data.conversation;
        notice('Conversation '+data.conversation.status_label.toLowerCase()+'.');
        void loadList({quiet:true});
      } catch (error) {
        if (error.name === 'AbortError') return;
        select.value = previous;
        notice(error.message);
      } finally { select.disabled = false; }
    }
    async function retry(button) {
      const id = Number(button.dataset.inboxRetry);
      button.disabled = true; button.setAttribute('aria-busy', 'true'); button.textContent = 'Téléchargement…';
      try {
        const data = await request('media', signal, {media_id:String(id)});
        const message = thread?.messages.find(item => item.media?.id === id);
        if (!message || destroyed) return;
        message.media = data.media;
        pane.querySelector('[data-message="'+message.id+'"]').outerHTML = messageHtml(message);
        if (data.media.state !== 'stored') notice(data.media.error || data.media.state_label);
      } catch (error) {
        if (error.name === 'AbortError') return;
        notice(error.message);
        button.disabled = false; button.removeAttribute('aria-busy'); button.textContent = 'Réessayer';
      }
    }

    // While visible, read again: the list, and the open conversation when it changed.
    async function refresh() {
      if (polling || destroyed || document.visibilityState !== 'visible') return;
      polling = true;
      try {
        const lastId = conversations.find(row => row.id === current)?.last_message_id;
        await loadList({quiet:true});
        const row = conversations.find(item => item.id === current);
        if (current && thread && !threadLoading && !olderLoading && (!row || row.last_message_id !== lastId || row.unread > 0)) await loadThread(current, {quiet:true});
      } finally { polling = false; }
    }

    host.addEventListener('click', event => {
      const target = event.target.closest('button,a');
      if (!target || !host.contains(target)) return;
      if (target.matches('[data-inbox-filter]')) { if (target.dataset.inboxFilter === filter) return; filter = target.dataset.inboxFilter; next = ''; renderCounts(); void loadList(); return; }
      if (target.matches('[data-inbox-open]')) { const id = Number(target.dataset.inboxOpen); if (id !== current || !thread) void open(id, {focus:true}); return; }
      if (target.matches('[data-inbox-more]')) { void loadList({more:true}); return; }
      if (target.matches('[data-inbox-reload]')) { void loadList(); return; }
      if (target.matches('[data-inbox-thread-reload]')) { void loadThread(current); return; }
      if (target.matches('[data-inbox-older]')) { void loadThread(current, {older:true}); return; }
      if (target.matches('[data-inbox-back]')) { back(); return; }
      if (target.matches('[data-inbox-attach]')) { pane.querySelector('[data-inbox-file]')?.click(); return; }
      if (target.matches('[data-inbox-detach]')) { attachment = null; renderAttachment(); pane.querySelector('[data-inbox-text]')?.focus(); return; }
      if (target.matches('[data-inbox-templates]')) { openTemplates(target); return; }
      if (target.matches('[data-inbox-associate]')) { openAssociate(target); return; }
      if (target.matches('[data-inbox-retry]')) void retry(target);
    }, {signal});
    host.addEventListener('submit', event => { if (event.target.matches('[data-inbox-compose]')) { event.preventDefault(); void send(event.target); } }, {signal});
    host.addEventListener('input', event => {
      if (event.target.matches('[data-inbox-text]')) { drafts.set(current, event.target.value); grow(event.target); count(event.target); return; }
      if (!event.target.matches('[data-inbox-search]')) return;
      clearTimeout(timer);
      timer = setTimeout(() => { search = event.target.value.trim(); next = ''; void loadList(); }, SEARCH_DELAY);
    }, {signal});
    host.addEventListener('change', event => {
      if (event.target.matches('[data-inbox-status]')) void setStatus(event.target);
      if (event.target.matches('[data-inbox-file]')) { attach(event.target.files?.[0]); event.target.value = ''; }
    }, {signal});
    host.addEventListener('keydown', event => {
      // On a computer Entrée sends and Maj+Entrée goes to the line; a phone's key goes to the line.
      if (event.key === 'Enter' && event.target.matches('[data-inbox-text]') && !event.shiftKey && !event.isComposing && !coarse()) {
        event.preventDefault();
        event.target.form?.requestSubmit();
        return;
      }
      if (event.key === 'Escape' && page.dataset.pane === 'thread' && pane.contains(event.target) && !event.target.matches('select,textarea')) back();
    }, {signal});
    // A file dropped on the conversation joins the reply.
    pane.addEventListener('dragover', event => { if (pane.querySelector('[data-inbox-compose]') && event.dataTransfer?.types?.includes('Files')) event.preventDefault(); }, {signal});
    pane.addEventListener('drop', event => {
      if (!pane.querySelector('[data-inbox-compose]') || !event.dataTransfer?.files?.length) return;
      event.preventDefault();
      attach(event.dataTransfer.files[0]);
    }, {signal});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void refresh(); }, {signal});
    poll = setInterval(() => void refresh(), POLL);

    renderThread();
    const ready = (async () => {
      await loadList();
      if (initial && !destroyed) await open(initial);
    })();
    return {
      ready,
      open:id => open(id),
      refresh,
      destroy() { destroyed = true; clearInterval(poll); clearTimeout(timer); events.abort(); host.innerHTML = ''; },
    };
  }

  window.TriplanNextInbox = {mount, formatted};
})();
