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
   file inside the 24-hour window, then up to 7 days with Meta's « agent humain » tag; they have no templates.
   #981: « Attribuer » gives a conversation to a commercial, with a note; the list shows everyone's conversations,
   « À moi » or « Non attribuées » (the choice stays in this browser), each with its assignee's initials.
   #982 part 1: one channel at a time (the choice lasts the visit, so no channel is forgotten the next day); « Sélectionner »
   resolves, reopens or assigns several conversations at once; « Réponses rapides » puts one of the team's texts into the
   reply, its variables filled by the server, and lets everyone add, change or delete them.
   #978: the emails sent to the shared address, one conversation per person: subject, text, files, the quoted messages
   folded. « Emails filtrés » shows what was set aside and puts it back. A reply is an email: the box shows its subject,
   its sender and its signature, Entrée goes to the line and Ctrl (or ⌘) + Entrée sends. */
(() => {
  'use strict';
  const ACTION = 'triplan_marketing_inbox';
  // « … est en train de répondre » (#981 part 3): read and renewed every REPLYING ms while a conversation is open; a
  // keystroke older than TYPING ms no longer counts as writing.
  const POLL = 20000, SEARCH_DELAY = 300, REPLYING = 5000, TYPING = 10000, NOTE_MAX = 2000, PAGE = 40, BULK_MAX = 200;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = (name, family = 'solid') => '<i class="fa-'+family+' fa-'+name+'" aria-hidden="true"></i>';
  let mounts = 0;
  const FILTERS = [['open', 'Ouvertes'], ['pending', 'En attente'], ['resolved', 'Résolues'], ['all', 'Toutes']];
  const SCOPES = [['all', 'Toute l’équipe'], ['mine', 'À moi'], ['unassigned', 'Non attribuées'], ['late', 'En retard']], SCOPE_KEY = 'triplan.inbox.scope';
  const stored = () => { try { const value = localStorage.getItem(SCOPE_KEY); return SCOPES.some(([key]) => key === value) ? value : 'all'; } catch (error) { return 'all'; } };
  const STATUSES = {open:'Ouverte', pending:'En attente', resolved:'Résolue'};
  // What Triplan sent, as WhatsApp marks it.
  const TICKS = {accepted:['check', 'Envoyé'], sent:['check', 'Envoyé'], delivered:['check-double', 'Remis'], read:['check-double', 'Lu'], replied:['check-double', 'Lu'],
    failed:['circle-exclamation', 'Échec'], rejected:['circle-exclamation', 'Refusé'], queued:['clock', 'Programmé'], skipped:['ban', 'Non envoyé'],
    delayed:['clock', 'Remise retardée'], soft_bounce:['clock', 'Rebond temporaire'], bounced:['circle-exclamation', 'Rebond'], complaint:['circle-exclamation', 'Plainte (spam)']};
  const MEDIA_ICONS = {image:'image', video:'video', audio:'microphone', document:'file-lines', sticker:'face-smile'};
  const CHANNEL_ICONS = {whatsapp:'whatsapp', instagram:'instagram', messenger:'facebook-messenger'};
  const CHANNEL_NAMES = {whatsapp:'WhatsApp', instagram:'Instagram', messenger:'Messenger', email:'Email'};
  const channelIcon = channel => channel === 'email' ? icon('envelope') : icon(CHANNEL_ICONS[channel] || 'whatsapp', 'brands');
  // The person's initials when a contact is known, else the channel; a badge always names the channel.
  const avatar = row => '<span class="inbox-avatar" aria-hidden="true">'+(row.contact && initials(row.name) ? esc(initials(row.name)) : channelIcon(row.channel))
    +(row.contact && initials(row.name) ? '<span class="inbox-channel is-'+esc(row.channel)+'">'+channelIcon(row.channel)+'</span>' : '')+'</span>';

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
    if (!response.ok || result?.success !== true || !result.data || typeof result.data !== 'object') {
      const failure = Error(result?.data?.message || 'Action impossible. Réessayez.');
      // A colleague replied meanwhile (#981 part 3): the reply was held, not lost.
      failure.conflict = result?.data?.conflict || null;
      throw failure;
    }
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
  // A waiting time (#982): « 17 min », « 1 h 05 », « 2 jours ».
  const lasting = seconds => {
    const minutes = Math.max(1, Math.floor(seconds / 60));
    if (minutes < 60) return minutes+' min';
    if (minutes < 2880) return Math.floor(minutes / 60)+' h'+(minutes % 60 ? ' '+String(minutes % 60).padStart(2, '0') : '');
    return Math.floor(minutes / 1440)+' jours';
  };
  // UTF-8 length of a text: Instagram's limit is in bytes.
  const utf8 = value => [...String(value)].reduce((total, char) => { const code = char.codePointAt(0); return total + (code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4); }, 0);
  const size = bytes => bytes >= 1048576 ? (Math.round(bytes / 104857.6) / 10).toLocaleString('fr-FR')+' Mo' : Math.max(1, Math.round(bytes / 1024))+' Ko';
  const initials = name => (String(name).match(/\p{L}/gu) ? String(name).split(/\s+/).filter(part => /\p{L}/u.test(part)).slice(0, 2).map(part => part.match(/\p{L}/u)[0]).join('').toUpperCase() : '');

  // WhatsApp's formatting (*gras*, _italique_, ~barré~, ```code```) and web addresses, on escaped text.
  function formatted(text) {
    let html = esc(text);
    html = html.replace(/```([\s\S]+?)```/g, '<code>$1</code>').replace(/(^|[\s>])\*(?!\s)([^*\n]+?)\*(?=$|[\s<.,!?;:])/g, '$1<strong>$2</strong>')
      .replace(/(^|[\s>])_(?!\s)([^_\n]+?)_(?=$|[\s<.,!?;:])/g, '$1<em>$2</em>').replace(/(^|[\s>])~(?!\s)([^~\n]+?)~(?=$|[\s<.,!?;:])/g, '$1<s>$2</s>');
    return linked(html);
  }
  // Web addresses and line breaks, on escaped text: all an email's text needs, its * and _ are the person's own.
  const linked = html => html.replace(/\bhttps?:\/\/[^\s<]+[^\s<.,!?;:)]/g, url => '<a href="'+url+'" target="_blank" rel="noopener noreferrer nofollow">'+url+'</a>').replace(/\n/g, '<br>');

  function mount(host, options = {}) {
    const notice = options.notice || (() => {});
    const request = options.request || call;
    const events = new AbortController(), signal = events.signal;
    let filter = 'open', search = '', conversations = [], counts = {}, next = '', now = '', listError = '', loadingMore = false, numbers = 1;
    // A notice of several conversations opens « À moi » (?scope=mine) or « En retard » (?scope=late), without changing the kept choice.
    const asked = new URLSearchParams(location.search).get('scope'), sent = SCOPES.some(([key]) => key === asked);
    let scope = sent ? asked : stored(), queues = {}, me = 0, channel = '', channels = [];
    // The conversations selected for one action (#982), while « Sélectionner » is on.
    const chosen = new Set();
    let selecting = false, bulking = false;
    let current = 0, thread = null, threadError = '', threadLoading = false, olderLoading = false, timer = 0, poll = 0, polling = false, destroyed = false;
    let held = null, replying = {id:0, names:[]}, replyingTimer = 0, replyingBusy = false, typedAt = 0, marked = 0, soon = 0;
    let listRequest = null, threadRequest = null, attachment = null, sending = false;
    // Drafts by conversation, while the page is open.
    const drafts = new Map();
    // Internal notes (#981 part 3): each conversation's composer mode, its note draft and the colleagues it picked. A note
    // has its own form, draft and request: it never goes through send().
    const modes = new Map(), noteDrafts = new Map(), picked = new Map(), listId = 'inbox-mentions-'+(++mounts);
    let people = null, peopleRequest = null, picker = null, noting = false, unmountModes = null;
    // The latest message the page showed when a draft began (#981 part 3): a colleague's reply read in meanwhile, by the
    // 20-second reading, must still hold the send.
    const basis = new Map();
    const begin = () => { if (current && !basis.has(current)) basis.set(current, seen()); };
    const initial = Number(options.conversation || new URLSearchParams(location.search).get('conversation')) || 0;

    host.innerHTML = '<div class="inbox-page"><div class="inbox" data-pane="list">'
      +'<aside class="card inbox-list" aria-label="Conversations"><div class="inbox-toolbar"><div class="inbox-filters" role="group" aria-label="Statut des conversations">'
      +FILTERS.map(([key, label]) => '<button type="button" class="chip" data-inbox-filter="'+key+'" aria-pressed="'+(key === filter)+'">'+label+' <span class="count" data-inbox-count="'+key+'">·</span></button>').join('')
      +'</div><div class="inbox-toolbar-row page-toolbar"><label class="search">'+icon('magnifying-glass')+'<input type="search" data-inbox-search placeholder="Chercher…" aria-label="Rechercher une conversation" maxlength="80" autocomplete="off"></label>'
      +'<button type="button" class="icon-button inbox-select-mode" data-inbox-select-mode aria-pressed="false" aria-label="Sélectionner plusieurs conversations" title="Sélectionner plusieurs conversations">'+icon('list-check')+'</button>'
      +'<button type="button" class="icon-button inbox-select-mode" data-inbox-delays aria-haspopup="dialog" aria-label="Délais de réponse" title="Délais de réponse">'+icon('stopwatch')+'</button>'
      +'<button type="button" class="icon-button inbox-select-mode" data-inbox-filtered aria-haspopup="dialog" aria-label="Emails filtrés" title="Emails filtrés" hidden>'+icon('shield-halved')+'</button></div>'
      +'<div class="inbox-toolbar-row page-toolbar"><label class="field inbox-scope"><span class="sr-only">Conversations de</span><select data-inbox-scope>'
      +SCOPES.map(([key, label]) => '<option value="'+key+'"'+(key === scope ? ' selected' : '')+'>'+label+'</option>').join('')+'</select></label>'
      +'<label class="field inbox-by-channel" hidden><span class="sr-only">Canal</span><select data-inbox-channel></select></label>'
      +'</div></div>'
      +'<div class="inbox-items" data-inbox-items aria-busy="true"><span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div>'
      +'<div class="selection-bar inbox-selection" data-inbox-selection role="group" aria-label="Actions sur la sélection" hidden><label class="inbox-select-all"><input type="checkbox" data-inbox-select-all><span data-inbox-selected aria-live="polite"></span></label>'
      +'<button type="button" class="selection-action" data-inbox-bulk="status"></button><button type="button" class="selection-action" data-inbox-bulk="assign" aria-haspopup="dialog">Attribuer</button></div></aside>'
      +'<section class="card inbox-thread" data-inbox-thread aria-label="Conversation"></section></div></div>';
    const page = host.querySelector('.inbox'), items = page.querySelector('[data-inbox-items]'), pane = page.querySelector('[data-inbox-thread]');
    window.PrototypeControls?.enhance?.(page.querySelector('.inbox-scope'));

    const remember = id => {
      const url = new URL(location.href);
      if (id) url.searchParams.set('conversation', String(id)); else url.searchParams.delete('conversation');
      url.searchParams.delete('scope');
      history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    };

    // The list.
    function renderCounts() {
      FILTERS.forEach(([key]) => { const node = page.querySelector('[data-inbox-count="'+key+'"]'); if (node) node.textContent = counts[key] ?? '·'; });
      page.querySelectorAll('[data-inbox-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.inboxFilter === filter)));
      // « À moi », « Non attribuées » and « En retard » count what is still to answer; not redrawn while the person is choosing.
      const field = page.querySelector('.inbox-scope'), select = field.querySelector('[data-inbox-scope]');
      if (field.contains(document.activeElement)) return;
      select.value = scope;
      [...select.options].forEach(option => { if (option.value !== 'all') option.dataset.count = queues[option.value] ?? 0; });
      window.PrototypeControls?.enhance?.(field);
    }
    // The channels this person reads, offered when there are several.
    function renderChannels(list) {
      if (!Array.isArray(list) || list.map(item => item.id).join() === channels.map(item => item.id).join()) return;
      channels = list;
      const field = page.querySelector('.inbox-by-channel');
      field.hidden = channels.length < 2;
      field.querySelector('select').innerHTML = [{id:'', label:'Canal : tous'}, ...channels].map(item => '<option value="'+esc(item.id)+'"'+(item.id === channel ? ' selected' : '')+'>'+esc(item.label)+'</option>').join('');
      if (!field.hidden) window.PrototypeControls?.enhance?.(field);
    }
    // Several conversations at once (#982): the shown ones only, those that left the list are no longer selected.
    function renderSelection() {
      const bar = page.querySelector('[data-inbox-selection]'), all = bar.querySelector('[data-inbox-select-all]'), count = chosen.size;
      bar.hidden = !selecting;
      page.querySelector('[data-inbox-select-mode]').setAttribute('aria-pressed', String(selecting));
      bar.toggleAttribute('aria-busy', bulking);
      all.checked = count > 0 && count >= Math.min(conversations.length, BULK_MAX);
      all.indeterminate = count > 0 && !all.checked;
      all.disabled = bulking || !conversations.length;
      bar.querySelector('[data-inbox-selected]').innerHTML = count ? count+'<span class="inbox-selected-word"> sélectionnée'+(count > 1 ? 's' : '')+'</span>' : 'Tout sélectionner';
      bar.querySelector('[data-inbox-bulk="status"]').textContent = filter === 'resolved' ? 'Rouvrir' : 'Résoudre';
      bar.querySelectorAll('[data-inbox-bulk]').forEach(button => { button.disabled = bulking || !count; });
      items.querySelectorAll('[data-inbox-select]').forEach(input => { input.checked = chosen.has(Number(input.dataset.inboxSelect)); input.disabled = bulking; });
    }
    function select(on) {
      selecting = on;
      chosen.clear();
      renderList();
      if (!on) page.querySelector('[data-inbox-select-mode]').focus();
    }
    // « id:what the page showed » of each: its latest message for a status, its assignee for an assignment.
    const pairs = (rows, value) => rows.map(row => row.id+':'+value(row)).join(',');
    const selected = () => conversations.filter(row => chosen.has(row.id));
    // The server left alone what changed meanwhile: those stay selected, the others leave the selection.
    function bulkDone(data) {
      const keep = new Set((data.keep || []).map(Number));
      [...chosen].forEach(id => { if (!keep.has(id)) chosen.delete(id); });
      if (!chosen.size) selecting = false;
      notice(data.notice);
      renderList();
      void loadList({quiet:true});
      if (current && (data.done || []).map(Number).includes(current)) void loadThread(current, {quiet:true});
    }
    async function bulkStatus() {
      const rows = selected();
      if (bulking || !rows.length) return;
      bulking = true;
      renderSelection();
      try {
        const data = await request('bulk', signal, {change:'status', status:filter === 'resolved' ? 'open' : 'resolved', items:pairs(rows, row => row.last_message_id)});
        bulking = false;
        if (destroyed) return;
        bulkDone(data);
        page.querySelector(selecting ? '[data-inbox-bulk="status"]' : '[data-inbox-select-mode]').focus();
      } catch (error) {
        bulking = false;
        if (error.name === 'AbortError') return;
        notice(error.message);
        renderSelection();
      }
    }
    // The person a conversation is assigned to: their initials, their name for screen readers and on hover.
    const assigneeHtml = person => person ? '<span class="inbox-assignee" title="Attribuée à '+esc(person.name)+'"><span aria-hidden="true">'+esc(initials(person.name) || '?')+'</span>'
      +'<span class="sr-only">Attribuée à '+esc(person.id === me ? 'vous' : person.name)+'</span></span>' : '';
    // Only a wait past the target shows (#982): the others are in time.
    const lateHtml = waiting => {
      const since = waiting?.late && parse(waiting.since), read = parse(now);
      return since && read ? '<span class="inbox-tag inbox-late" title="Attend une réponse depuis plus longtemps que l’objectif"><span class="sr-only">En retard, attend depuis </span>'+icon('clock')+esc(lasting((read - since) / 1000))+'</span>' : '';
    };
    // With one number the page does not repeat it; a number that left the CRM always shows.
    const showLine = line => !!line && (numbers > 1 || line.known === false);
    function itemHtml(row) {
      const preview = row.preview, media = preview && !preview.text ? preview.title : '';
      const text = preview ? (preview.text || media || '—') : 'Aucun message';
      const unread = row.unread > 0 && row.status !== 'resolved';
      return '<li'+(selecting ? ' class="is-selecting"' : '')+'>'+(selecting ? '<label class="inbox-select"><input type="checkbox" data-inbox-select="'+row.id+'"'+(chosen.has(row.id) ? ' checked' : '')
        +' aria-label="Sélectionner '+esc(row.name)+'"></label>' : '')+'<button type="button" class="inbox-item'+(unread ? ' is-unread' : '')+'" data-inbox-open="'+row.id+'" aria-current="'+(row.id === current)+'">'
        +avatar(row)
        +'<span class="inbox-item-main"><span class="inbox-item-top"><span class="inbox-name" dir="auto">'+esc(row.name)+'</span><span class="sr-only">'+esc(CHANNEL_NAMES[row.channel] || row.channel)+'</span><time datetime="'+esc(row.last_at)+'">'+esc(shortTime(row.last_at, now))+'</time></span>'
        +'<span class="inbox-item-bottom"><span class="inbox-preview" dir="auto">'+(preview?.direction === 'out' ? icon('reply')+'<span class="sr-only">Vous : </span>' : '')+esc(text)+'</span>'
        +lateHtml(row.waiting)+(scope !== 'mine' ? assigneeHtml(row.assignee) : '')
        +(unread ? '<span class="inbox-unread">'+row.unread+'<span class="sr-only"> non lu'+(row.unread > 1 ? 's' : '')+'</span></span>' : '')
        +(row.status !== 'open' && filter === 'all' ? '<span class="inbox-tag">'+esc(row.status_label)+'</span>' : '')
        +(showLine(row.line) ? '<span class="inbox-tag inbox-line" title="Écrit à '+esc(row.line.label)+'"><span class="sr-only">Numéro : </span>'+esc(row.line.name)+'</span>' : '')+'</span></span></button></li>';
    }
    function renderList() {
      items.removeAttribute('aria-busy');
      chosen.forEach(id => { if (!conversations.some(row => row.id === id)) chosen.delete(id); });
      renderSelection();
      if (listError && !conversations.length) {
        items.innerHTML = '<div class="inbox-empty"><p>'+esc(listError)+'</p><button type="button" class="button" data-inbox-reload>'+icon('rotate-right')+'<span>Réessayer</span></button></div>';
        return;
      }
      if (!conversations.length) {
        const which = filter === 'open' ? ' ouverte' : '', on = channel ? ' sur '+esc(channels.find(item => item.id === channel)?.label || channel) : '';
        // A search stays within « À moi » or « Non attribuées »: the message says so.
        items.innerHTML = '<div class="inbox-empty">'+icon('inbox')+'<p>'+(search ? 'Aucune conversation'+(scope === 'mine' ? ' à vous' : scope === 'unassigned' ? ' non attribuée' : scope === 'late' ? ' en retard' : '')+on+' ne correspond à « '+esc(search)+' ».'
          : scope === 'mine' ? 'Aucune conversation'+which+on+' ne vous est attribuée.' : scope === 'unassigned' ? 'Aucune conversation'+which+' non attribuée'+on+'.' : scope === 'late' ? 'Aucune conversation'+which+' en retard'+on+'.'
          : 'Aucune conversation'+which+on+'.')+'</p></div>';
        return;
      }
      // Read again every 20 seconds: the row or the box that has the focus keeps it.
      const scroll = items.scrollTop, focused = items.contains(document.activeElement) ? document.activeElement : null;
      const refocus = focused?.dataset.inboxSelect ? '[data-inbox-select="'+focused.dataset.inboxSelect+'"]' : focused?.dataset.inboxOpen ? '[data-inbox-open="'+focused.dataset.inboxOpen+'"]' : '';
      items.innerHTML = '<ul class="inbox-entries">'+conversations.map(itemHtml).join('')+'</ul>'
        +(next ? '<button type="button" class="button inbox-more" data-inbox-more'+(loadingMore ? ' disabled aria-busy="true"' : '')+'>'+(loadingMore ? 'Chargement…' : 'Conversations plus anciennes')+'</button>' : '');
      items.scrollTop = scroll;
      if (refocus) items.querySelector(refocus)?.focus({preventScroll:true});
    }
    async function loadList({more = false, quiet = false} = {}) {
      listRequest?.abort();
      const controller = listRequest = new AbortController();
      const abort = () => controller.abort();
      signal.addEventListener('abort', abort, {once:true});
      if (more) { loadingMore = true; renderList(); }
      else if (!quiet) items.setAttribute('aria-busy', 'true');
      try {
        const data = await request('list', controller.signal, {filter, search, scope, after:more ? next : '', ...(channel ? {channel} : {}),
          // Reading again keeps the older conversations the person loaded.
          ...(quiet && conversations.length > PAGE ? {size:String(conversations.length)} : {})});
        if (destroyed || controller !== listRequest) return;
        conversations = more ? [...conversations, ...data.conversations.filter(row => !conversations.some(known => known.id === row.id))] : data.conversations;
        counts = data.counts || {}; next = data.next || ''; now = data.now || now; listError = ''; numbers = Number(data.numbers) || 1;
        queues = data.queues || {}; me = Number(data.me) || me;
        renderChannels(data.channels); renderCounts(); renderList();
        page.querySelector('[data-inbox-filtered]').hidden = !data.filtered;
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
      return '<div class="inbox-file is-missing" data-inbox-media="'+media.id+'">'+icon(kind)+'<span><span class="inbox-file-name" dir="auto">'+esc(media.state === 'blocked' ? media.name : media.kind_label)+'</span><small>'+esc(media.error || media.state_label)+'</small></span>'
        +(retry ? '<button type="button" class="button" data-inbox-retry="'+media.id+'">'+(media.state === 'pending' ? 'Afficher' : 'Réessayer')+'</button>' : '')+'</div>';
    }
    function metaHtml(message) {
      const tick = message.direction === 'out' ? TICKS[message.status] : null;
      const date = parse(message.created_at);
      // Who sent a reply from the inbox (#981 part 3).
      return (message.direction === 'out' && message.by ? '<span class="inbox-by">'+esc(message.by)+'</span>' : '')+(date ? '<time datetime="'+esc(message.created_at)+'">'+esc(clock(date))+'</time>' : '')
        +(tick ? '<span class="inbox-tick is-'+esc(message.status)+'" title="'+esc(message.status_label || tick[1])+'">'+icon(tick[0])+'<span class="sr-only">'+esc(message.status_label || tick[1])+'</span></span>' : '');
    }
    // An email (#978): its subject, its text, its files, then the messages it quotes, folded.
    function emailHtml(message) {
      const text = String(message.text || ''), files = [message.media, ...(message.files || [])].filter(Boolean);
      return '<p class="inbox-subject" dir="auto">'+esc(message.title || 'Sans objet')+'</p>'
        +(text ? '<p class="inbox-text" dir="auto">'+linked(esc(text))+'</p>' : files.length ? '' : '<p class="inbox-text is-label">Message sans texte</p>')
        +files.map(file => mediaHtml(file, message.direction === 'out')).join('')
        +(message.quoted ? '<details class="inbox-quoted"><summary>Message cité</summary><p class="inbox-text" dir="auto">'+linked(esc(message.quoted))+'</p></details>' : '');
    }
    // The score given by email to a satisfaction question, on its page (#995), with its comment. On WhatsApp both are messages.
    function surveyHtml(survey) {
      return survey ? '<p class="inbox-score'+(survey.score <= 2 ? ' is-low' : '')+'">'+icon('star')+'<span><strong>Note : '+esc(survey.label)+'</strong>'
        +(survey.comment ? '<span dir="auto">'+esc(survey.comment).replace(/\n/g, '<br>')+'</span>' : '')+'</span></p>' : '';
    }
    function messageHtml(message) {
      const out = message.direction === 'out', text = String(message.text || '');
      // A WhatsApp message sent without its text is a template; Instagram and Messenger have none.
      const whatsapp = !message.channel || message.channel === 'whatsapp';
      const label = !text && !message.media ? (out ? (message.title ? (whatsapp ? 'Modèle « '+message.title+' »' : message.title) : 'Message') : message.title || 'Message') : '';
      const heading = out && whatsapp && message.template && text ? '<span class="inbox-template">'+icon('file-lines', 'regular')+'Modèle « '+esc(message.template)+' »</span>' : '';
      return '<div class="inbox-message '+(out ? 'is-out' : 'is-in')+'" data-message="'+message.id+'"><div class="inbox-bubble">'
        +((out || message.source === 'contact_form') && message.source_label ? '<span class="inbox-source">'+esc(message.source_label)+'</span>' : '')
        +(message.channel === 'email' ? emailHtml(message) : heading+mediaHtml(message.media, out)
          +(text ? '<p class="inbox-text" dir="auto">'+formatted(text)+'</p>' : label ? '<p class="inbox-text is-label" dir="auto">'+esc(label)+'</p>' : ''))
        +'<span class="inbox-meta" data-message-meta>'+metaHtml(message)+'</span></div>'
        +surveyHtml(message.survey)
        +(out && message.error && ['failed', 'rejected'].includes(message.status) ? '<p class="inbox-error">'+icon('triangle-exclamation')+esc(message.error)+'</p>'
          : out && message.status === 'bounced' ? '<p class="inbox-error" title="'+esc(message.error || '')+'">'+icon('triangle-exclamation')+'Email non remis : la messagerie du client l’a refusé.</p>' : '')+'</div>';
    }
    // A note sits between the messages by its time (a message first at the same second); it is plain text, its
    // mentions stressed.
    function noteHtml(note) {
      const date = parse(note.created_at), text = String(note.text || '');
      const names = (note.mentions || []).map(person => '@'+person.name).sort((a, b) => b.length - a.length);
      const parts = names.length ? text.split(new RegExp('('+names.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')+')')) : [text];
      return '<div class="inbox-note" data-note="'+note.id+'"><div class="inbox-note-card"><p class="inbox-note-head">'+icon('note-sticky')+'<span>Note interne</span> '
        +'<span class="inbox-by">'+esc(note.by || '')+'</span>'+(date ? ' <time datetime="'+esc(note.created_at)+'">'+esc(clock(date))+'</time>' : '')+'</p>'
        +'<p class="inbox-text" dir="auto">'+parts.map((part, index) => (index % 2 ? '<span class="inbox-mention">'+esc(part)+'</span>' : esc(part)).replace(/\n/g, '<br>')).join('')+'</p></div></div>';
    }
    const order = (a, b) => a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : (a.kind === 'note') - (b.kind === 'note') || a.id - b.id;
    const timeline = (messages, notes = []) => [...messages, ...(notes || [])].sort(order);
    const lastItem = () => { const items = timeline(thread?.messages || [], thread?.notes); return items[items.length - 1] || null; };
    function messagesHtml(list, previous = null) {
      let html = '', day = previous ? parse(previous.created_at) : null;
      list.forEach(message => {
        const date = parse(message.created_at);
        if (date && (!day || !sameDay(date, day))) html += '<p class="inbox-day"><span>'+esc(dayLabel(date, now))+'</span></p>';
        day = date || day;
        html += message.kind === 'note' ? noteHtml(message) : messageHtml(message);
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
    // Beside the window, what the next message costs, as the server worked it out (WhatsApp only).
    const costHtml = text => text ? '<span class="inbox-cost">'+icon('coins')+'<span>'+esc(text)+'</span></span>' : '';
    // An email has neither: it can be answered at any time.
    const stateHtml = data => '<div class="inbox-state" data-inbox-state'+(data.conversation.channel === 'email' ? ' hidden></div>' : '>'+windowHtml(data.conversation)+costHtml(data.composer?.cost)+'</div>');
    const writable = conversation => Boolean(conversation.window?.open || conversation.window?.human_agent);
    /* Under an Instagram or Messenger title: the @username when the title is the name Meta gave (a long title is cut, the
     username stays whole), else what the server gives (the name Meta gave, below a contact's name). */
  const handle = conversation => conversation.phone !== conversation.name ? conversation.phone : (/\((@[^()]+)\)$/.exec(conversation.name || '')?.[1] || '');
  const templated = conversation => !conversation.channel || conversation.channel === 'whatsapp';
  const mailed = conversation => conversation?.channel === 'email';

    // The composer: a text or a file inside the window, a template at any time.
    const coarse = () => window.matchMedia?.('(pointer:coarse)').matches;
    // « Répondre » writes to the person, « Note » to the team only: each mode has its own draft.
    function composerHtml() {
      const note = modes.get(current) === 'note';
      const modesHtml = '<div class="crm-segments inbox-modes" role="group" aria-label="Type de message" data-segment-controlled><span class="crm-segment-indicator" aria-hidden="true"></span>'
        +[['reply', 'Répondre', 'reply'], ['note', 'Note interne', 'note-sticky']].map(([key, label, glyph]) => {
          const on = (key === 'note') === note;
          return '<button type="button" data-segment-value="'+key+'" data-inbox-mode="'+key+'" aria-pressed="'+on+'" tabindex="'+(on ? 0 : -1)+'">'+icon(glyph)+'<span>'+label+'</span></button>';
        }).join('')+'</div>';
      return '<div class="inbox-composer-top">'+modesHtml+(note || thread.composer?.blocked || !writable(thread.conversation) ? '' : toolsHtml())+'</div>'+(note ? noteFormHtml() : replyHtml());
    }
    // What fills the reply: one of the team's quick replies (#982), or a WhatsApp template.
    const toolsHtml = () => '<div class="inbox-tools"><button type="button" class="button inbox-tool" data-inbox-quick aria-haspopup="dialog" aria-label="Réponses rapides" title="Réponses rapides">'+icon('bolt')+'<span>Réponses rapides</span></button>'
      +(templated(thread.conversation) ? '<button type="button" class="button inbox-tool" data-inbox-templates aria-haspopup="dialog" aria-label="Envoyer un modèle" title="Envoyer un modèle">'+icon('file-lines', 'regular')+'<span>Modèles</span></button>' : '')+'</div>';
    function noteFormHtml() {
      return '<form class="inbox-compose is-note" data-inbox-note-form novalidate><ul class="inbox-mentions" id="'+listId+'" data-inbox-mentions role="listbox" aria-label="Collègues à mentionner" hidden></ul>'
        +'<p class="inbox-note-info">'+icon('lock')+'<span>Visible par l’équipe seulement : le client ne la reçoit pas.</span></p>'
        +'<div class="inbox-compose-row"><button type="button" class="icon-button" data-inbox-mention aria-label="Mentionner un collègue" title="Mentionner un collègue">'+icon('at')+'</button>'
        +'<label class="inbox-compose-text"><span class="sr-only">Note interne</span><textarea data-inbox-note-text rows="1" maxlength="'+NOTE_MAX+'" placeholder="Note… « @ » prévient un collègue" dir="auto"'
        +' aria-autocomplete="list" aria-controls="'+listId+'" aria-expanded="false" enterkeyhint="'+(coarse() ? 'enter' : 'send')+'"></textarea></label>'
        +'<button type="submit" class="button primary inbox-send" aria-label="Ajouter la note" title="Ajouter la note">'+icon('check')+'</button></div>'
        +'<p class="inbox-compose-hint" data-inbox-hint aria-live="polite"></p></form>';
    }
    // How the email will read: the subject it answers, its sender and the agent's signature, as the server writes them.
    const mailHtml = email => email ? icon('envelope', 'regular')+'<span class="inbox-mail-subject" dir="auto" title="'+esc(email.subject)+'">'+esc(email.subject)+'</span>'
      +'<span>De '+esc(email.from)+' · Signé : '+esc(email.signature)+'</span>' : '';
    function replyHtml() {
      const conversation = thread.conversation, composer = thread.composer || {}, files = Object.values(composer.files || {});
      const note = composer.live === false ? '<p class="inbox-simulated">'+icon('flask')+'<span>'+esc(composer.simulated_note || 'Mode simulé : les réponses restent « Non envoyé ».')+'</span></p>' : '';
      if (composer.blocked) return '<p class="inbox-simulated">'+icon(conversation.channel === 'email' ? 'envelope' : 'link-slash')+'<span>'+esc(composer.blocked)+'</span></p>';
      if (!writable(conversation)) {
        return note+(templated(conversation) ? '<div class="inbox-compose is-closed"><button type="button" class="button primary" data-inbox-templates>'+icon('file-lines', 'regular')+'<span>Envoyer un modèle</span></button></div>' : '');
      }
      const email = mailed(conversation);
      return note+'<form class="inbox-compose'+(email ? ' is-email' : '')+'" data-inbox-compose novalidate><div class="inbox-held" data-inbox-held role="alert" hidden></div>'+(email ? '<p class="inbox-mail" data-inbox-mail>'+mailHtml(composer.email)+'</p>' : '')+'<div class="inbox-attachment" data-inbox-attachment hidden></div>'
        +'<div class="inbox-compose-row"><button type="button" class="icon-button" data-inbox-attach aria-label="Joindre un fichier" title="Joindre un fichier">'+icon('paperclip')+'</button>'
        +'<input type="file" data-inbox-file hidden accept="'+esc(files.flatMap(file => file.types).join(','))+'">'
        +'<label class="inbox-compose-text"><span class="sr-only">Message</span><textarea data-inbox-text rows="'+(email ? 4 : 1)+'" maxlength="'+(composer.text_max || 4096)+'" placeholder="Message…" dir="auto" enterkeyhint="'+(email || coarse() ? 'enter' : 'send')+'"></textarea></label>'
        +'<button type="submit" class="button primary inbox-send" aria-label="Envoyer"'+(email ? ' aria-keyshortcuts="Control+Enter Meta+Enter" title="Envoyer (Ctrl ou ⌘ + Entrée)"' : ' title="Envoyer"')+'>'+icon('paper-plane')+'</button></div>'
        +'<p class="inbox-compose-hint" data-inbox-hint aria-live="polite"></p></form>';
    }
    function renderComposer() {
      const host = pane.querySelector('[data-inbox-composer]');
      if (!host || !thread) return;
      unmountModes?.();
      picker = null;
      host.innerHTML = composerHtml();
      unmountModes = window.CrmNextUiSegments?.mount?.(host) || null;
      const text = host.querySelector('[data-inbox-text]');
      if (text) { text.value = drafts.get(current) || ''; grow(text); }
      const note = host.querySelector('[data-inbox-note-text]');
      if (note) { note.value = noteDrafts.get(current) || ''; grow(note); }
      renderAttachment();
      renderHeld();
    }
    // A reply held because a colleague replied meanwhile: theirs shows above, this one can still go.
    function renderHeld() {
      const node = pane.querySelector('[data-inbox-held]');
      if (!node) return;
      const shown = held?.id === current ? held : null;
      node.hidden = !shown;
      node.innerHTML = shown ? icon('user-pen')+'<p>'+esc(shown.message)+'</p><button type="button" class="button" data-inbox-force>Envoyer quand même</button>' : '';
    }
    // The last message the page shows: the server holds a reply if a colleague's came after it.
    const seen = () => String((thread?.messages || []).reduce((last, message) => Math.max(last, Number(message.id) || 0), 0));
    function renderReplying() {
      const node = pane.querySelector('[data-inbox-replying]'), names = replying.id === current ? replying.names : [];
      if (!node) return;
      node.hidden = !names.length;
      node.innerHTML = names.length ? icon('pen')+'<span>'+esc(names.length === 1 ? names[0]+' est en train de répondre…'
        : names.length === 2 ? names[0]+' et '+names[1]+' sont en train de répondre…' : names.length+' collègues sont en train de répondre…')+'</span>' : '';
    }
    async function pingReplying() {
      if (replyingBusy || destroyed || document.visibilityState !== 'visible') return;
      replyingBusy = true;
      try {
        // Leaving a conversation while writing takes the mark off at once rather than at its expiry.
        if (marked && marked !== current) { const left = marked; marked = 0; await request('replying', signal, {id:String(left), typing:'0'}).catch(() => {}); }
        if (!current || !thread?.conversation) return;
        const id = current, text = pane.querySelector('[data-inbox-text]'), typing = Boolean(text?.value.trim()) && Date.now() - typedAt < TYPING;
        // A page that only reads writes nothing: '1' renews this person's mark, '0' takes the mark it set off.
        const data = await request('replying', signal, {id:String(id), ...(typing ? {typing:'1'} : marked === id ? {typing:'0'} : {})});
        marked = typing ? id : 0;
        if (id === current) { replying = {id, names:Array.isArray(data.replying) ? data.replying : []}; renderReplying(); }
      } catch (failure) { /* The signal only informs: the reply guard protects the send. */ }
      finally { replyingBusy = false; }
    }
    // An email has more room; the stylesheet keeps it within the screen.
    function grow(text) { text.style.height = 'auto'; text.style.height = Math.min(text.scrollHeight + 2, text.matches('[data-inbox-text]') && mailed(thread?.conversation) ? 280 : 160)+'px'; }
    function hint(message = '', error = false) {
      const node = pane.querySelector('[data-inbox-hint]');
      if (node) { node.textContent = message; node.classList.toggle('is-error', error); }
    }
    // Under the limits, a count only near the end.
    // Instagram counts bytes (an accent takes two, an emoji four).
    function count(text) {
      const bytes = thread.composer?.text_unit === 'bytes', max = attachment ? thread.composer?.caption_max || 1024 : thread.composer?.text_max || 4096;
      const used = bytes ? utf8(text.value) : text.value.length;
      if (used > max) hint((attachment && !mailed(thread.conversation) ? 'Légende trop longue : ' : 'Message trop long : ')+used.toLocaleString('fr-FR')+' / '+max.toLocaleString('fr-FR')+(bytes ? ' octets.' : ' caractères.'), true);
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
      if (text) { text.placeholder = attachment && !mailed(thread.conversation) ? (thread.composer?.templates === false ? 'Message, envoyé après le fichier…' : 'Légende…') : 'Message…'; count(text); }
    }
    function kindOf(file) {
      const entry = Object.entries(thread?.composer?.files || {}).find(([, value]) => value.types.includes(file.type));
      return entry ? entry[0] : '';
    }
    // The channel's kinds and sizes, checked before the upload; the server checks the file itself again.
    function attach(file) {
      if (!file) return;
      const composer = thread?.composer || {}, kind = kindOf(file), limit = kind ? composer.files[kind].megabytes * 1048576 : 0;
      const channel = mailed(thread?.conversation) ? 'un email' : CHANNEL_NAMES[thread?.conversation?.channel] || 'WhatsApp';
      if (file.type && !kind) { notice(composer.file_refused || 'WhatsApp n’accepte pas ce fichier : photo JPEG ou PNG, vidéo MP4, audio, PDF, Word, Excel, PowerPoint ou texte.'); return; }
      if (limit && file.size > limit) { notice('Fichier trop lourd : '+composer.files[kind].megabytes+' Mo au plus pour '+channel+'.'); return; }
      if (composer.upload_max && file.size > composer.upload_max) { notice('Fichier trop lourd pour le serveur : '+size(composer.upload_max)+' au plus.'); return; }
      attachment = file;
      begin();
      renderAttachment();
      pane.querySelector('[data-inbox-text]')?.focus();
    }
    // A message sent from here joins the conversation at once.
    function append(message) {
      const list = pane.querySelector('[data-inbox-list]'), box = pane.querySelector('[data-inbox-messages]');
      if (!message || !list || !thread || thread.messages.some(known => known.id === message.id)) return;
      list.insertAdjacentHTML('beforeend', messagesHtml([message], lastItem()));
      thread.messages.push(message);
      box.scrollTop = box.scrollHeight;
    }
    function appendNote(note) {
      const list = pane.querySelector('[data-inbox-list]'), box = pane.querySelector('[data-inbox-messages]');
      if (!note || !list || !thread || (thread.notes || []).some(known => known.id === note.id)) return;
      list.insertAdjacentHTML('beforeend', messagesHtml([note], lastItem()));
      thread.notes = [...(thread.notes || []), note];
      box.scrollTop = box.scrollHeight;
    }
    async function send(form, force = false) {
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
        const data = await request('reply', signal, {id:String(id), text:text.value, seen:basis.get(id) ?? seen(), ...(force ? {force:'1'} : {}), ...(attachment ? {file:attachment} : {})});
        if (destroyed) return;
        drafts.delete(id);
        basis.delete(id);
        if (held?.id === id) { held = null; renderHeld(); }
        // Instagram and Messenger send a file and its text as two messages.
        if (id === current) { text.value = ''; attachment = null; renderAttachment(); grow(text); (data.messages?.length ? data.messages : [data.message]).forEach(append); }
        notice(data.notice);
        void loadList({quiet:true});
      } catch (error) {
        if (error.name === 'AbortError') return;
        // The colleague's reply is now seen: a later send is held only by another one.
        if (error.conflict) { held = {id, message:error.message}; basis.set(id, String(error.conflict.message_id || seen())); renderHeld(); }
        else { notice(error.message); if (id === current) hint(error.message, true); }
        // The window may have closed meanwhile, or a colleague's reply came: the thread and the composer follow.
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

    async function sendNote(form) {
      const text = form.querySelector('[data-inbox-note-text]'), id = current;
      if (noting || !text) return;
      if (!text.value.trim()) { hint('Écrivez la note.', true); text.focus(); return; }
      noting = true;
      closePicker();
      form.setAttribute('aria-busy', 'true');
      text.readOnly = true;
      form.querySelectorAll('button').forEach(button => { button.disabled = true; });
      try {
        // A colleague picked then taken out of the text is not told.
        const mentions = [...(picked.get(id) || new Map())].filter(([, name]) => text.value.includes('@'+name)).map(([person]) => person);
        const data = await request('note', signal, {id:String(id), text:text.value, mentions:mentions.join(',')});
        if (destroyed) return;
        noteDrafts.delete(id);
        picked.delete(id);
        if (id === current) { text.value = ''; grow(text); hint('Note ajoutée.'); appendNote(data.note); }
      } catch (error) {
        if (error.name === 'AbortError') return;
        if (id === current) hint(error.message, true); else notice(error.message);
      } finally {
        noting = false;
        if (form.isConnected) {
          form.removeAttribute('aria-busy');
          text.readOnly = false;
          form.querySelectorAll('button').forEach(button => { button.disabled = false; });
          if (id === current) text.focus();
        }
      }
    }
    // Mentions: « @ » and the first letters suggest the colleagues who read the inbox, loaded once.
    function loadPeople() {
      if (people || peopleRequest) return peopleRequest || Promise.resolve();
      peopleRequest = request('mentions', signal, {}).then(data => { people = Array.isArray(data.people) ? data.people : []; })
        .catch(() => {}).finally(() => { peopleRequest = null; });
      return peopleRequest;
    }
    const fold = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    function updatePicker(text) {
      const match = text.selectionStart === text.selectionEnd ? /(?:^|\s)@([^\n@]{0,40})$/.exec(text.value.slice(0, text.selectionStart)) : null;
      if (!match) { closePicker(); return; }
      if (!people) { void loadPeople().then(() => { if (people && document.activeElement === text) updatePicker(text); }); return; }
      const query = fold(match[1]), items = people.filter(person => fold(person.name).split(/\s+/).some((word, index, words) => words.slice(index).join(' ').startsWith(query))).slice(0, 6);
      if (!items.length) { closePicker(); return; }
      const keep = picker?.items[picker.active]?.id;
      picker = {start:text.selectionStart - match[1].length - 1, items, active:Math.max(0, items.findIndex(person => person.id === keep))};
      renderPicker(text);
    }
    function renderPicker(text) {
      const list = pane.querySelector('[data-inbox-mentions]');
      if (!list) return;
      list.hidden = !picker;
      list.innerHTML = picker ? picker.items.map((person, index) => '<li role="option" class="inbox-mention-option" id="'+listId+'-'+person.id+'" data-inbox-mention-pick="'+index+'" aria-selected="'+(index === picker.active)+'">'
        +icon('user')+'<span>'+esc(person.name)+'</span></li>').join('') : '';
      text.setAttribute('aria-expanded', String(Boolean(picker)));
      if (picker) { text.setAttribute('aria-activedescendant', listId+'-'+picker.items[picker.active].id); list.querySelector('[aria-selected="true"]')?.scrollIntoView?.({block:'nearest'}); }
      else text.removeAttribute('aria-activedescendant');
    }
    function closePicker() {
      if (!picker) return;
      picker = null;
      const text = pane.querySelector('[data-inbox-note-text]');
      if (text) renderPicker(text);
    }
    function pick(index) {
      const text = pane.querySelector('[data-inbox-note-text]'), person = picker?.items[index];
      if (!text || !person) return;
      const insert = '@'+person.name+' ', end = text.selectionStart;
      text.value = text.value.slice(0, picker.start)+insert+text.value.slice(end);
      const caret = picker.start + insert.length;
      if (!picked.has(current)) picked.set(current, new Map());
      picked.get(current).set(person.id, person.name);
      noteDrafts.set(current, text.value);
      closePicker();
      grow(text);
      text.focus();
      text.setSelectionRange(caret, caret);
    }
    function mention() {
      const text = pane.querySelector('[data-inbox-note-text]');
      if (!text) return;
      const at = text.selectionStart, before = text.value.slice(0, at), insert = (before && !/\s$/.test(before) ? ' ' : '')+'@';
      text.value = before+insert+text.value.slice(text.selectionEnd);
      noteDrafts.set(current, text.value);
      text.focus();
      text.setSelectionRange(at + insert.length, at + insert.length);
      grow(text);
      void loadPeople().then(() => {
        if (people && !people.length) hint('Aucun collègue à mentionner.');
        else if (document.activeElement === text) updatePicker(text);
      });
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
        +(template.buttons.length ? '<span class="inbox-template-buttons">'+template.buttons.map(button => '<span>'+esc(button.text)+'</span>').join('')+'</span>' : '')+'</div></div>'
        +(template.blocked ? '' : costHtml(template.cost));
    }
    function openTemplates(trigger) {
      const id = current, controller = new AbortController(), abort = () => controller.abort();
      // The latest message shown when the dialog opened: a colleague's reply read in while filling it still holds it.
      let data = null, template = null, busy = false, force = false, shown = id === current ? seen() : '0';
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
          const fields = {id:String(id), template:template.id, seen:shown, ...(force ? {force:'1'} : {})};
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
          // A colleague replied meanwhile: their reply shows behind the dialog, and this template can still go.
          if (failure.conflict) {
            force = true;
            shown = String(failure.conflict.message_id || shown);
            dialog.querySelector('[data-template-send] span').textContent = 'Envoyer quand même';
            if (id === current) void loadThread(id, {quiet:true});
          }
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
    // The conversation's history in a dialog: who tied it, detached it or assigned it (#981, with the note), and when.
    async function steps(dialog, id, abort) {
      try {
        const items = (await request('history', abort, {id:String(id)})).items || [];
        if (!items.length || !dialog.open) return;
        const when = value => { const date = parse(value); return date ? date.toLocaleDateString('fr-FR', {day:'2-digit', month:'2-digit', year:'numeric'})+' à '+clock(date) : ''; };
        dialog.querySelector('[data-link-steps]').innerHTML = items.map(item => '<li><span>'
          +esc(item.action === 'detach' ? 'Détachée'+(item.contact ? ' de '+item.contact : '')
            : item.action === 'new_contact' ? 'Contact créé : '+item.contact+(item.lead ? ' · lead '+item.lead : '')
            : item.action === 'new_lead' ? 'Lead '+item.lead+' créé pour '+item.contact
            : item.action === 'assign' ? (item.assignee ? 'Attribuée à '+item.assignee : 'Attribution retirée')
            : 'Associée à '+item.contact+(item.lead ? ' · lead '+item.lead : ', sans lead'))
          +'</span>'+(item.note ? '<span class="inbox-history-note" dir="auto">'+esc(item.note)+'</span>' : '')
          // An assignment by the rules (#981 part 2) has no author: it names its rule.
          +'<small>'+esc([item.rule ? 'Automatique ('+item.rule+')' : item.by, when(item.at)].filter(Boolean).join(' · '))+'</small></li>').join('');
        dialog.querySelector('[data-link-history]').hidden = false;
      } catch (failure) { /* The history only informs: the dialog works without it. */ }
    }
    // « Attribuer » (#981): a commercial, or no one, with a note for them. The server checks the assignee the dialog
    // showed: if someone changed it meanwhile, the dialog says so and shows the new one. $rows (#982): the selected
    // conversations, assigned together; those someone else changed stay selected.
    function openAssign(trigger, rows = null) {
      const id = rows ? 0 : current, controller = new AbortController(), abort = () => controller.abort();
      if (rows ? !rows.length : !thread?.conversation) return;
      let options = null, busy = false;
      const dialog = document.createElement('dialog');
      dialog.className = 'inbox-template-dialog inbox-assign-dialog';
      dialog.setAttribute('aria-labelledby', 'inbox-assign-title');
      dialog.innerHTML = '<header class="dialog-header"><h2 id="inbox-assign-title">'+(rows && rows.length > 1 ? 'Attribuer '+rows.length+' conversations' : 'Attribuer la conversation')+'</h2><button type="button" class="icon-button" data-assign-close aria-label="Fermer">'+icon('xmark')+'</button></header>'
        +'<form class="inbox-link-form" data-assign-form novalidate>'
        +'<label class="field"><span>Attribuer à</span><select data-assign-person disabled><option value="">Chargement…</option></select></label>'
        +'<label class="field"><span>Note (facultatif)</span><textarea data-assign-note rows="3" maxlength="500" dir="auto"></textarea></label>'
        +'<details class="inbox-link-history" data-link-history hidden><summary>Historique</summary><ol data-link-steps></ol></details>'
        +'<p class="inbox-template-error" role="alert" data-assign-error hidden></p>'
        +'<div class="modal-actions"><button type="button" class="button" data-assign-close>Annuler</button>'
        +'<button type="submit" class="button primary" data-assign-save disabled>'+icon('check')+'<span>Attribuer</span></button></div></form>';
      document.body.append(dialog);
      dialog.showModal();
      signal.addEventListener('abort', abort, {once:true});
      const select = dialog.querySelector('[data-assign-person]'), note = dialog.querySelector('[data-assign-note]');
      const error = message => { const node = dialog.querySelector('[data-assign-error]'); node.textContent = message; node.hidden = !message; };
      // The one all of them have now; -1 when several conversations have not the same.
      const assigned = () => rows ? (rows.every(row => (row.assignee?.id || 0) === (rows[0].assignee?.id || 0)) ? rows[0].assignee?.id || 0 : -1) : options?.assignee?.id || 0;
      const save = () => {
        const button = dialog.querySelector('[data-assign-save]'), person = Number(select.value || -1);
        button.disabled = busy || !options || person < 0 || person === assigned();
        button.querySelector('span').textContent = person === 0 && assigned() ? 'Retirer l’attribution' : 'Attribuer';
      };
      // The people, the current assignee first chosen; when no one has it, this person if they can take it.
      function render(keep = '') {
        const people = options.people || [], mine = people.some(person => person.id === options.me);
        const known = options.assignee && !people.some(person => person.id === options.assignee.id) ? [options.assignee] : [];
        const pickedId = keep !== '' ? keep : rows ? '' : String(assigned() || (mine ? options.me : ''));
        select.innerHTML = (pickedId === '' ? '<option value="" selected disabled>Choisir…</option>' : '')
          +'<option value="0"'+(pickedId === '0' ? ' selected' : '')+'>Personne</option>'
          +[...people, ...known].map(person => '<option value="'+person.id+'"'+(String(person.id) === pickedId ? ' selected' : '')+(known.includes(person) ? ' disabled' : '')+'>'
            +esc(person.name)+(person.id === options.me ? ' (moi)' : '')+(known.includes(person) ? ' (inactif)' : person.away ? ' ('+esc(person.away)+')' : '')+'</option>').join('');
        select.disabled = busy;
        window.PrototypeControls?.enhance?.(dialog.querySelector('[data-assign-form]'));
        save();
      }
      async function load(keep = '') {
        try {
          options = await request('assignees', controller.signal, rows ? {} : {id:String(id)});
          if (!dialog.open) return;
          render(keep);
          if (!options.people?.length) error('Aucun commercial actif n’a accès à la boîte de réception.');
        } catch (failure) {
          if (failure.name !== 'AbortError') error(failure.message);
        }
      }
      async function submit() {
        if (busy || !options) return;
        const person = Number(select.value || -1);
        if (person < 0 || person === assigned()) return;
        busy = true;
        dialog.setAttribute('aria-busy', 'true');
        dialog.querySelectorAll('button,select,textarea').forEach(node => { node.disabled = true; });
        error('');
        try {
          const data = await (rows ? request('bulk', controller.signal, {change:'assign', user_id:String(person), note:note.value.trim(), items:pairs(rows, row => row.assignee?.id || 0)})
            : request('assign', controller.signal, {id:String(id), user_id:String(person), expected:String(assigned()), note:note.value.trim()}));
          busy = false;
          if (rows) { bulkDone(data); dialog.close(); return; }
          dialog.close();
          if (id === current && thread) { thread.conversation = data.conversation; renderHead(); }
          const owner = data.conversation.assignee;
          notice(!owner ? 'Attribution retirée.' : owner.id === options.me ? 'La conversation vous est attribuée.' : 'Conversation attribuée à '+owner.name+'.');
          void loadList({quiet:true});
        } catch (failure) {
          if (failure.name === 'AbortError') return;
          busy = false;
          dialog.removeAttribute('aria-busy');
          dialog.querySelectorAll('button,select,textarea').forEach(node => { node.disabled = false; });
          save();
          error(failure.message);
          // Someone else changed it: the dialog shows who has it now, the choice and the note stay.
          await load(String(person));
          if (id && id === current) void loadThread(id, {quiet:true});
        }
      }
      dialog.addEventListener('change', event => { if (event.target === select) { error(''); save(); } });
      dialog.addEventListener('submit', event => { event.preventDefault(); void submit(); });
      dialog.addEventListener('click', event => {
        if (event.target === dialog || event.target.closest('[data-assign-close]')) { if (!busy) dialog.close(); }
      });
      dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
      dialog.addEventListener('close', () => {
        controller.abort();
        signal.removeEventListener('abort', abort);
        window.PrototypeControls?.release?.(dialog);
        dialog.remove();
        (trigger?.isConnected && !trigger.closest('[hidden]') ? trigger : rows ? page.querySelector('[data-inbox-select-mode]') : id === current ? pane.querySelector('[data-inbox-assign]') : null)?.focus();
      }, {once:true});
      void load();
      if (!rows) void steps(dialog, id, controller.signal);
      select.focus();
    }
    // « Réponses rapides » (#982): the team's texts, one filled for this conversation and put into the reply for the person
    // to read and send; the same dialog adds, changes and deletes them.
    function openQuick(trigger) {
      const id = current, controller = new AbortController(), abort = () => controller.abort();
      if (!thread?.conversation || sending) return;
      let data = null, edited = null, query = '', busy = false, confirming = false, inserted = false;
      const dialog = document.createElement('dialog');
      dialog.className = 'inbox-template-dialog inbox-quick-dialog';
      dialog.setAttribute('aria-labelledby', 'inbox-quick-title');
      dialog.innerHTML = '<header class="dialog-header"><h2 id="inbox-quick-title">Réponses rapides</h2><button type="button" class="icon-button" data-quick-close aria-label="Fermer">'+icon('xmark')+'</button></header>'
        +'<div class="inbox-quick" data-quick-body aria-busy="true"><span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div>';
      document.body.append(dialog);
      dialog.showModal();
      signal.addEventListener('abort', abort, {once:true});
      const body = dialog.querySelector('[data-quick-body]');
      const error = message => { const node = dialog.querySelector('[data-quick-error]'); if (node) { node.textContent = message; node.hidden = !message; } };
      const errorHtml = '<p class="inbox-template-error" role="alert" data-quick-error hidden></p>';
      const lock = on => { busy = on; dialog.toggleAttribute('aria-busy', on); dialog.querySelectorAll('button,input,textarea').forEach(node => { node.disabled = on; }); };
      const typed = () => ({title:body.querySelector('[data-quick-title]').value, text:body.querySelector('[data-quick-text]').value});
      // A text being written leaves only by « Annuler » or « Enregistrer ».
      const writing = () => { const now = edited && typed(), dirty = Boolean(now) && (now.title !== edited.title || now.text !== edited.text); if (dirty) error('Enregistrez la réponse ou choisissez « Annuler ».'); return dirty; };
      const signed = reply => { const date = parse(reply.at); return 'Modifiée par '+(reply.by || 'un collègue')+(date ? ' le '+date.toLocaleDateString('fr-FR', {day:'2-digit', month:'2-digit', year:'numeric'}) : ''); };
      function rowsHtml() {
        const rows = data.replies.filter(reply => fold(reply.title+' '+reply.text).includes(fold(query)));
        if (!rows.length) return '<div class="inbox-empty">'+icon('bolt')+'<p>'+(query ? 'Aucune réponse ne correspond à « '+esc(query)+' ».' : 'Aucune réponse rapide. Ajoutez la première : toute l’équipe pourra l’utiliser.')+'</p></div>';
        return '<ul class="inbox-quick-list">'+rows.map(reply => '<li><button type="button" class="inbox-quick-pick" data-quick-pick="'+reply.id+'"><span class="inbox-quick-name" dir="auto">'+esc(reply.title)+'</span>'
          +'<span class="inbox-quick-text" dir="auto">'+esc(reply.text)+'</span></button>'
          +'<button type="button" class="icon-button" data-quick-edit="'+reply.id+'" aria-label="Modifier « '+esc(reply.title)+' »" title="Modifier. '+esc(signed(reply))+'">'+icon('pen')+'</button></li>').join('')+'</ul>';
      }
      function renderReplies(focus = '') {
        edited = null;
        dialog.querySelector('#inbox-quick-title').textContent = 'Réponses rapides';
        body.removeAttribute('aria-busy');
        body.innerHTML = '<div class="inbox-quick-tools">'+(data.replies.length > 5 ? '<label class="search">'+icon('magnifying-glass')+'<input type="search" data-quick-search value="'+esc(query)+'" placeholder="Rechercher…" aria-label="Rechercher une réponse" maxlength="60" autocomplete="off"></label>' : '')
          +'<button type="button" class="button" data-quick-new>'+icon('plus')+'<span>Nouvelle réponse</span></button></div>'+errorHtml+'<div data-quick-rows>'+rowsHtml()+'</div>';
        (body.querySelector(focus || (window.matchMedia?.('(pointer: coarse)').matches ? '[data-quick-pick]' : '[data-quick-search]')) || body.querySelector('[data-quick-pick]') || body.querySelector('[data-quick-new]')).focus();
      }
      function renderForm(reply) {
        edited = reply || {id:0, title:'', text:'', revision:0};
        confirming = false;
        dialog.querySelector('#inbox-quick-title').textContent = edited.id ? 'Modifier la réponse' : 'Nouvelle réponse';
        body.innerHTML = '<form class="inbox-template-form" data-quick-form novalidate><label class="field"><span>Titre</span><input type="text" data-quick-title maxlength="'+data.title_max+'" autocomplete="off" dir="auto"></label>'
          +'<label class="field"><span>Texte</span><textarea data-quick-text rows="6" maxlength="'+data.text_max+'" dir="auto"></textarea></label>'
          +'<div class="inbox-quick-variables" role="group" aria-label="Ajouter une variable">'+data.variables.map(variable => '<button type="button" class="chip" data-quick-variable="'+esc(variable.token)+'">'+icon('plus')+esc(variable.label)+'</button>').join('')+'</div>'
          +'<p class="field-hint">Chaque variable est remplacée pour le client de la conversation. Toute l’équipe voit cette réponse.'+(edited.id ? ' '+esc(signed(edited))+'.' : '')+'</p>'+errorHtml
          +'<div class="modal-actions">'+(edited.id ? '<button type="button" class="button inbox-quick-delete" data-quick-delete>'+icon('trash-can')+'<span>Supprimer</span></button>' : '')
          +'<button type="button" class="button" data-quick-back>Annuler</button><button type="submit" class="button primary" data-quick-save>'+icon('check')+'<span>Enregistrer</span></button></div></form>';
        body.querySelector('[data-quick-title]').value = edited.title;
        body.querySelector('[data-quick-text]').value = edited.text;
        body.querySelector('[data-quick-title]').focus();
      }
      const back = () => renderReplies(edited.id ? '[data-quick-edit="'+edited.id+'"]' : '[data-quick-new]');
      async function load() {
        body.setAttribute('aria-busy', 'true');
        try {
          data = await request('quick_replies', controller.signal, {});
          if (dialog.open) renderReplies();
        } catch (failure) {
          if (failure.name === 'AbortError') return;
          body.removeAttribute('aria-busy');
          body.innerHTML = '<div class="inbox-empty"><p>'+esc(failure.message)+'</p><button type="button" class="button" data-quick-reload>'+icon('rotate-right')+'<span>Réessayer</span></button></div>';
        }
      }
      // A refusal keeps what was typed. When a colleague changed the reply meanwhile, the message shows their text: saving
      // again replaces it.
      async function change(operation, fields, done) {
        if (busy) return;
        lock(true);
        error('');
        try {
          data = {...data, ...await request(operation, controller.signal, fields)};
          lock(false);
          if (!dialog.open) return;
          notice(done);
          renderReplies(data.saved ? '[data-quick-pick="'+data.saved+'"]' : '');
        } catch (failure) {
          if (failure.name === 'AbortError') return;
          const fresh = await request('quick_replies', controller.signal, {}).catch(() => null);
          lock(false);
          if (!dialog.open) return;
          if (fresh) { data = {...data, ...fresh}; const now = data.replies.find(reply => reply.id === edited?.id); if (edited?.id && now) edited = {...edited, revision:now.revision}; }
          error(failure.message);
        }
      }
      async function pickReply(reply) {
        if (busy) return;
        lock(true);
        error('');
        try {
          const filled = await request('quick_reply', controller.signal, {id:String(id), reply_id:String(reply)});
          lock(false);
          const text = id === current ? pane.querySelector('[data-inbox-text]') : null;
          if (!text) { error('Cette conversation n’accepte plus de réponse.'); return; }
          inserted = true;
          dialog.close();
          insertReply(text, filled);
        } catch (failure) {
          if (failure.name === 'AbortError') return;
          lock(false);
          error(failure.message);
        }
      }
      dialog.addEventListener('click', event => {
        if (event.target === dialog) { if (!busy && !writing()) dialog.close(); return; }
        const target = event.target.closest('button');
        if (!target || busy) return;
        if (target.matches('[data-quick-close]')) { if (!writing()) dialog.close(); }
        else if (target.matches('[data-quick-reload]')) void load();
        else if (target.matches('[data-quick-new]')) renderForm(null);
        else if (target.matches('[data-quick-edit]')) renderForm(data.replies.find(reply => reply.id === Number(target.dataset.quickEdit)));
        else if (target.matches('[data-quick-back]')) back();
        else if (target.matches('[data-quick-pick]')) void pickReply(Number(target.dataset.quickPick));
        else if (target.matches('[data-quick-variable]')) { const text = body.querySelector('[data-quick-text]'); text.setRangeText(target.dataset.quickVariable, text.selectionStart, text.selectionEnd, 'end'); text.focus(); }
        else if (target.matches('[data-quick-delete]')) {
          // The whole team loses it: a second press confirms.
          if (!confirming) { confirming = true; target.querySelector('span').textContent = 'Supprimer pour toute l’équipe ?'; return; }
          void change('quick_reply_delete', {reply_id:String(edited.id), revision:String(edited.revision)}, 'Réponse supprimée.');
        }
      });
      dialog.addEventListener('input', event => { if (event.target.matches('[data-quick-search]')) { query = event.target.value.trim(); body.querySelector('[data-quick-rows]').innerHTML = rowsHtml(); } });
      dialog.addEventListener('submit', event => {
        event.preventDefault();
        void change('quick_reply_save', {reply_id:String(edited.id), revision:String(edited.revision), ...typed()}, 'Réponse enregistrée.');
      });
      // Échap goes back from the form to the list, then closes.
      dialog.addEventListener('cancel', event => { if (busy || edited) event.preventDefault(); if (!busy && edited && !writing()) back(); });
      dialog.addEventListener('close', () => {
        controller.abort();
        signal.removeEventListener('abort', abort);
        dialog.remove();
        if (!inserted) (trigger?.isConnected ? trigger : id === current ? pane.querySelector('[data-inbox-quick]') : null)?.focus();
      }, {once:true});
      void load();
    }
    // « Délais » (#982 part 2): how long people waited for a reply in a week, by agent and by channel. Read when opened.
    function openDelays(trigger) {
      const controller = new AbortController(), abort = () => controller.abort();
      let data = null, ticket = 0;
      const dialog = document.createElement('dialog');
      dialog.className = 'inbox-template-dialog inbox-delays-dialog';
      dialog.setAttribute('aria-labelledby', 'inbox-delays-title');
      dialog.innerHTML = '<header class="dialog-header"><h2 id="inbox-delays-title">Délais de réponse</h2><button type="button" class="icon-button" data-delays-close aria-label="Fermer">'+icon('xmark')+'</button></header>'
        +'<div class="inbox-delays" data-delays-body aria-busy="true"><span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div>';
      document.body.append(dialog);
      dialog.showModal();
      signal.addEventListener('abort', abort, {once:true});
      const body = dialog.querySelector('[data-delays-body]');
      const time = seconds => seconds === null || seconds === undefined ? '—' : lasting(seconds), rate = value => value === null || value === undefined ? '—' : value+' %';
      // On a phone each line becomes a block: every figure then carries its column's name.
      const score = row => row.scores ? Number(row.score).toLocaleString('fr-FR', {minimumFractionDigits:1})+' / 5 ('+row.scores+')' : '—';
      const heads = () => ['Réponses', '1re réponse', 'Dans l’objectif', 'Sans réponse', 'Résolues', 'Résolution', ...(data.survey ? ['Satisfaction'] : [])];
      const figures = row => [row.replies, time(row.first), rate(row.on_target), row.waiting, row.resolved, time(row.resolution), ...(data.survey ? [score(row)] : [])];
      const table = (title, head, rows) => '<section class="inbox-delays-part"><h3>'+esc(title)+'</h3><div class="inbox-delays-scroll" tabindex="0" role="region" aria-label="'+esc(title)+'"><table><thead><tr><th scope="col">'+esc(head)+'</th>'
        +heads().map(label => '<th scope="col">'+esc(label)+'</th>').join('')+'</tr></thead><tbody>'
        +rows.map(row => '<tr><th scope="row" dir="auto">'+esc(row.name)+'</th>'+figures(row).map((value, index) => '<td data-label="'+esc(heads()[index])+'"'+(index === 3 && row.waiting ? ' class="is-late"' : '')+'>'+esc(value)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></section>';
      function render(focus = '') {
        const at = data.weeks.findIndex(week => week.value === data.week), total = data.total, since = parse(data.since);
        const step = (to, label, name) => '<button type="button" class="icon-button" data-delays-week="'+esc(data.weeks[to]?.value || '')+'" aria-label="'+label+'" title="'+label+'"'+(data.weeks[to] ? '' : ' disabled')+'>'+icon(name)+'</button>';
        const facts = [['1re réponse', time(total.first)], ['Dans l’objectif', rate(total.on_target)], ['Réponses', total.replies], ['Résolues', total.resolved], ['Résolution', time(total.resolution)], ...(data.survey ? [['Satisfaction', score(total)]] : [])];
        const targets = data.targets.map(target => target.name+' '+(target.seconds ? lasting(target.seconds) : 'aucun')).join(', ');
        const late = data.late ? ' dont '+data.late+' en retard' : '';
        window.PrototypeControls?.release?.(body);
        body.removeAttribute('aria-busy');
        body.innerHTML = '<div class="inbox-delays-weeks">'+step(at + 1, 'Semaine précédente', 'chevron-left')
          +'<label class="field"><span class="sr-only">Semaine</span><select data-delays-select>'+data.weeks.map(week => '<option value="'+esc(week.value)+'"'+(week.value === data.week ? ' selected' : '')+'>'+esc(week.label)+'</option>').join('')+'</select></label>'
          +step(at - 1, 'Semaine suivante', 'chevron-right')+'</div>'
          +'<section class="inbox-delays-part"><h3>Toute l’équipe</h3><dl class="workspace-facts inbox-delays-facts">'+facts.map(([label, value]) => '<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl></section>'
          +(data.agents.length ? table(data.everyone ? 'Par agent' : 'Vous', data.everyone ? 'Agent' : 'Nom', data.agents)+table(data.everyone ? 'Par canal' : 'Vos réponses par canal', 'Canal', data.channels)
            : '<div class="inbox-empty">'+icon('stopwatch')+'<p>'+(data.everyone ? 'Aucune réponse à mesurer cette semaine-là.' : 'Rien à votre nom cette semaine-là.')+'</p></div>')
          +'<div class="inbox-delays-notes">'+(data.waiting ? '<p class="is-strong">En ce moment, '+(data.waiting > 1 ? data.waiting+' clients attendent' : '1 client attend')+(data.everyone ? ' une réponse' : ' votre réponse')+(late ? ','+late : '')+'.</p>' : '')
          +(data.closed ? '<p>'+(data.closed > 1 ? data.closed+' attentes closes' : '1 attente close')+' sans réponse dans l’équipe (conversation résolue, un « merci » par exemple).</p>' : '')
          +(data.survey ? '<p>Satisfaction : note moyenne sur 5 et nombre de notes de la semaine, au nom du dernier collègue qui a répondu. '+(data.asked > 1 ? data.asked+' questions envoyées' : data.asked ? '1 question envoyée' : 'Aucune question envoyée')+' par l’équipe cette semaine-là.</p>' : '')
          +'<p>Temps réel, jour et nuit. Valeur du milieu : la moitié des clients a attendu moins. Objectifs : '+esc(targets)+'.'+(since ? ' Mesuré depuis le '+esc(since.toLocaleDateString('fr-FR', {day:'numeric', month:'long', year:'numeric'}))+'.' : '')+'</p></div>';
        window.PrototypeControls?.enhance?.(body);
        // The arrow just pressed can now be at its end: the week's choice takes the focus.
        if (focus) { const node = body.querySelector(focus); (node && !node.disabled ? node : body.querySelector('.inbox-delays-weeks .dropdown-toggle') || body.querySelector('[data-delays-select]')).focus(); }
      }
      async function load(week = '', focus = '') {
        const mine = ++ticket;
        body.setAttribute('aria-busy', 'true');
        try {
          const fresh = await request('delays', controller.signal, week ? {week} : {});
          if (mine !== ticket || !dialog.open) return;
          data = fresh;
          render(focus);
        } catch (failure) {
          if (failure.name === 'AbortError' || mine !== ticket) return;
          body.removeAttribute('aria-busy');
          if (data) { render(focus); notice(failure.message); return; }
          body.innerHTML = '<div class="inbox-empty"><p>'+esc(failure.message)+'</p><button type="button" class="button" data-delays-reload>'+icon('rotate-right')+'<span>Réessayer</span></button></div>';
        }
      }
      dialog.addEventListener('click', event => {
        const target = event.target === dialog ? dialog : event.target.closest('button');
        if (target === dialog || target?.matches('[data-delays-close]')) dialog.close();
        else if (target?.matches('[data-delays-reload]')) void load();
        else if (target?.matches('[data-delays-week]') && target.dataset.delaysWeek) void load(target.dataset.delaysWeek, '[aria-label="'+target.getAttribute('aria-label')+'"]');
      });
      dialog.addEventListener('change', event => { if (event.target.matches('[data-delays-select]')) void load(event.target.value, '.inbox-delays-weeks .dropdown-toggle'); });
      dialog.addEventListener('close', () => {
        controller.abort();
        signal.removeEventListener('abort', abort);
        window.PrototypeControls?.release?.(dialog);
        dialog.remove();
        if (trigger?.isConnected) trigger.focus();
      }, {once:true});
      void load();
    }
    // « Emails filtrés » (#978): junk and automatic emails set aside. Anyone in the inbox puts a real client's email back.
    function openFiltered(trigger) {
      const controller = new AbortController(), abort = () => controller.abort();
      let rows = [], more = '', health = null, days = 30, releasing = 0;
      const dialog = document.createElement('dialog');
      dialog.className = 'inbox-template-dialog inbox-filtered-dialog';
      dialog.setAttribute('aria-labelledby', 'inbox-filtered-title');
      dialog.innerHTML = '<header class="dialog-header"><h2 id="inbox-filtered-title">Emails filtrés</h2><button type="button" class="icon-button" data-filtered-close aria-label="Fermer">'+icon('xmark')+'</button></header>'
        +'<div class="inbox-filtered" data-filtered-body aria-busy="true"><span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div>';
      document.body.append(dialog);
      dialog.showModal();
      signal.addEventListener('abort', abort, {once:true});
      const body = dialog.querySelector('[data-filtered-body]');
      // Whether receiving works, for an administrator.
      const healthHtml = () => !health ? '' : !health.configured ? '<p class="inbox-filtered-alert">'+icon('triangle-exclamation')+'<span>Réception des emails non configurée : « Clés API », Amazon SES.</span></p>'
        : health.error ? '<p class="inbox-filtered-alert">'+icon('triangle-exclamation')+'<span>'+esc(health.error)+(parse(health.error_at) ? ' Depuis le '+esc(when(health.error_at))+'.' : '')+'</span></p>' : '';
      const when = value => { const date = parse(value); return date ? date.toLocaleDateString('fr-FR', {day:'numeric', month:'short'})+' à '+clock(date) : ''; };
      const row = item => '<li class="inbox-filtered-item" data-filtered-item="'+item.id+'"><div class="inbox-filtered-head"><strong dir="auto">'+esc(item.name || item.address || 'Expéditeur inconnu')+'</strong><time datetime="'+esc(item.at)+'">'+esc(when(item.at))+'</time></div>'
        +(item.name && item.address ? '<span class="inbox-filtered-address" dir="auto">'+esc(item.address)+'</span>' : '')
        +(item.subject ? '<p class="inbox-subject" dir="auto">'+esc(item.subject)+'</p>' : '')+(item.text ? '<p class="inbox-filtered-text" dir="auto">'+esc(item.text)+'</p>' : '')
        +'<div class="inbox-filtered-foot"><span class="inbox-filtered-reason'+(item.reason === 'virus' ? ' is-danger' : '')+'">'+esc(item.reason_label)+'</span>'
        +(item.conversation ? '<button type="button" class="button" data-filtered-open="'+item.conversation+'">'+icon('check')+'<span>Dans la boîte : ouvrir</span></button>'
          : item.releasable ? '<button type="button" class="button" data-filtered-release="'+item.id+'"'+(releasing ? ' disabled' : '')+'>'+(releasing === item.id ? icon('spinner fa-spin') : '')+'<span>Remettre dans la boîte</span></button>' : '')+'</div></li>';
      function render(focus = '') {
        body.removeAttribute('aria-busy');
        body.innerHTML = healthHtml()+(rows.length ? '<ul class="inbox-filtered-list">'+rows.map(row).join('')+'</ul>'+(more ? '<button type="button" class="button inbox-filtered-more" data-filtered-more>Afficher plus</button>' : '')
            : '<div class="inbox-empty">'+icon('shield-halved')+'<p>Aucun email filtré.</p></div>')
          +'<p class="inbox-filtered-note">Indésirables et envois automatiques, supprimés après '+esc(days)+' jours.</p>';
        if (focus) body.querySelector(focus)?.focus();
      }
      async function load(before = '') {
        body.setAttribute('aria-busy', 'true');
        try {
          const data = await request('filtered', controller.signal, before ? {before} : {});
          if (!dialog.open) return;
          const first = (data.items || [])[0];
          rows = before ? [...rows, ...(data.items || []).filter(item => !rows.some(known => known.id === item.id))] : data.items || [];
          more = data.next || '';
          days = data.keep_days || days;
          if (!before) health = data.health || null;
          render(before && first ? '[data-filtered-item="'+first.id+'"] button' : '');
        } catch (failure) {
          if (failure.name === 'AbortError') return;
          body.removeAttribute('aria-busy');
          if (rows.length) { notice(failure.message); return; }
          body.innerHTML = '<div class="inbox-empty"><p>'+esc(failure.message)+'</p><button type="button" class="button" data-filtered-reload>'+icon('rotate-right')+'<span>Réessayer</span></button></div>';
        }
      }
      async function release(item) {
        releasing = item.id;
        render();
        let done = false;
        try {
          const data = await request('release', controller.signal, {id:String(item.id)});
          item.conversation = Number(data.conversation_id) || 0;
          item.releasable = false;
          done = true;
          notice(data.notice);
          void loadList({quiet:true});
        } catch (failure) {
          if (failure.name === 'AbortError') return;
          notice(failure.message);
        } finally {
          releasing = 0;
          if (dialog.open) render(done ? '[data-filtered-open="'+item.conversation+'"]' : '[data-filtered-release="'+item.id+'"]');
        }
      }
      dialog.addEventListener('click', event => {
        const target = event.target === dialog ? dialog : event.target.closest('button');
        if (target === dialog || target?.matches('[data-filtered-close]')) dialog.close();
        else if (target?.matches('[data-filtered-reload]')) void load();
        else if (target?.matches('[data-filtered-more]')) { target.disabled = true; void load(more); }
        else if (target?.matches('[data-filtered-release]') && !releasing) { const item = rows.find(entry => entry.id === Number(target.dataset.filteredRelease)); if (item) void release(item); }
        else if (target?.matches('[data-filtered-open]')) { const id = Number(target.dataset.filteredOpen); dialog.close(); void open(id, {focus:true}); }
      });
      dialog.addEventListener('close', () => {
        controller.abort();
        signal.removeEventListener('abort', abort);
        dialog.remove();
        if (trigger?.isConnected) trigger.focus();
      }, {once:true});
      void load();
    }
    // The text goes in at the caret, as if typed: the draft, the count, the reply guard and « … est en train de répondre » follow.
    function insertReply(text, filled) {
      const before = text.value.slice(0, text.selectionStart);
      text.focus();
      text.setRangeText((before && !/\s$/.test(before) ? '\n' : '')+filled.text, text.selectionStart, text.selectionEnd, 'end');
      text.dispatchEvent(new Event('input', {bubbles:true}));
      const missing = filled.missing || [], left = missing.filter(item => !item.removed);
      if (missing.length && count(text)) {
        hint(missing.map(item => item.removed ? 'Prénom inconnu : le texte est sans prénom.' : item.label+' : '+item.reason).join(' ')
          +(left.length ? ' Remplacez ou retirez '+left.map(item => item.token).join(' et ')+' avant d’envoyer.' : ''), left.length > 0);
      }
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
        const address = newBox.querySelector('[data-new-email]');
        if (!address.value) address.value = options.email || '';
        const url = /^https?:\/\//i.test(String(options.origin?.url || '')) ? options.origin.url : '';
        newBox.querySelector('[data-new-meta]').innerHTML = [options.phone, options.origin?.label ? 'Origine : '+options.origin.label : ''].filter(Boolean).map(esc).join(' · ')
          +(url ? ' · <a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Voir</a>' : '');
        const known = Number(options.known) || 0;
        newBox.querySelector('[data-new-known]').hidden = !known;
        newBox.querySelector('[data-new-known-text]').textContent = ({whatsapp:'Ce numéro', email:'Cette adresse'}[conversation.channel] || 'Cette personne')+' est déjà sur '+known+' fiche'+(known > 1 ? 's' : '')+'. Créer quand même une nouvelle fiche';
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
      const loadHistory = () => steps(dialog, id, controller.signal);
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
    // The head again, after « Associer » or « Attribuer », or when someone else changed the contact, the lead or the
    // assignee; its buttons keep the focus, and the head waits while the status or a link has it.
    const REFOCUS = ['[data-inbox-associate]', '[data-inbox-assign]', '[data-inbox-back]'];
    function renderHead() {
      const head = pane.querySelector('.inbox-head');
      if (!head || !thread) return;
      const refocus = REFOCUS.find(selector => document.activeElement?.matches?.(selector));
      head.outerHTML = headHtml(thread.conversation);
      window.PrototypeControls?.enhance?.(pane.querySelector('.inbox-head'));
      if (refocus) pane.querySelector(refocus)?.focus();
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
        +'<div class="inbox-head-actions">'+assignHtml(conversation.assignee)
        +'<label class="field inbox-status"><span class="sr-only">Statut de la conversation</span><select data-inbox-status>'
        +Object.entries(STATUSES).map(([key, label]) => '<option value="'+key+'"'+(key === conversation.status ? ' selected' : '')+'>'+label+'</option>').join('')+'</select></label></div></header>';
    }
    // Who the conversation is assigned to; the button opens « Attribuer » (#981).
    function assignHtml(person) {
      const label = person ? (person.id === me ? 'Moi' : person.name) : 'Attribuer';
      return '<button type="button" class="button inbox-assign'+(person ? '' : ' is-free')+'" data-inbox-assign aria-haspopup="dialog" title="'+esc(person ? 'Attribuée à '+person.name : 'Non attribuée')+'"'
        +' aria-label="'+esc(person ? 'Attribuée à '+(person.id === me ? 'vous' : person.name)+'. Changer l’attribution' : 'Non attribuée. Attribuer la conversation')+'">'
        +icon(person ? 'user-check' : 'user-plus')+'<span>'+esc(label)+'</span></button>';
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
        +'<div data-inbox-list>'+messagesHtml(timeline(thread.messages, thread.notes))+'</div></div>'
        +'<footer class="inbox-foot">'+stateHtml(thread)+'<p class="inbox-replying" data-inbox-replying role="status" hidden></p><div class="inbox-composer" data-inbox-composer></div></footer>';
      window.PrototypeControls?.enhance?.(pane.querySelector('.inbox-head'));
      renderComposer();
      renderReplying();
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
      const noted = new Set((thread.notes || []).map(note => note.id)), notes = (data.notes || []).filter(note => !noted.has(note.id));
      const last = lastItem(), added = timeline(fresh, notes);
      if (added.some(item => last && (item.created_at < last.created_at))) { thread = {...data, before:thread.before}; renderThread(); return; }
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
      if (added.length) {
        list.insertAdjacentHTML('beforeend', messagesHtml(added, last));
        thread.messages.push(...fresh);
        thread.notes = [...(thread.notes || []), ...notes];
        if (atEnd) box.scrollTop = box.scrollHeight;
      }
      const conversation = data.conversation;
      const statusChanged = conversation.status !== thread.conversation.status;
      const linksChanged = conversation.contact?.id !== thread.conversation.contact?.id || conversation.lead?.id !== thread.conversation.lead?.id || conversation.name !== thread.conversation.name
        || Boolean(conversation.detached) !== Boolean(thread.conversation.detached) || (conversation.assignee?.id || 0) !== (thread.conversation.assignee?.id || 0);
      const composerChanged = conversation.window?.open !== thread.conversation.window?.open || conversation.window?.human_agent !== thread.conversation.window?.human_agent
        || data.composer?.live !== thread.composer?.live || (data.composer?.blocked || '') !== (thread.composer?.blocked || '');
      thread.conversation = conversation;
      thread.composer = data.composer || thread.composer;
      // A new email from the person changes the subject the reply will have; what is being written stays.
      const mail = pane.querySelector('[data-inbox-mail]');
      if (mail) mail.innerHTML = mailHtml(thread.composer.email);
      pane.querySelector('[data-inbox-state]').outerHTML = stateHtml(thread);
      // The window opened or closed: text or template. A draft and a file being sent stay.
      // A note being written does not depend on the window: its form stays, focus and caret with it.
      if (composerChanged && !sending && modes.get(current) !== 'note') renderComposer();
      const focused = document.activeElement, head = pane.querySelector('.inbox-head');
      if (linksChanged && (!head?.contains(focused) || REFOCUS.some(selector => focused.matches(selector)))) renderHead();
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
          thread.messages = [...data.messages, ...thread.messages]; thread.notes = [...(data.notes || []), ...(thread.notes || [])]; thread.before = data.before || '';
          pane.querySelector('[data-inbox-list]').innerHTML = messagesHtml(timeline(thread.messages, thread.notes));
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
        notice('Conversation '+data.conversation.status_label.toLowerCase()+'.'+(data.survey_minutes ? ' Le client pourra noter l’échange dans '+data.survey_minutes+' minutes, sauf si vous la rouvrez.' : ''));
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
        // A colleague's reassignment shows too (#981).
        const reassigned = row && (row.assignee?.id || 0) !== (thread?.conversation.assignee?.id || 0);
        if (current && thread && !threadLoading && !olderLoading && (!row || row.last_message_id !== lastId || row.unread > 0 || reassigned)) await loadThread(current, {quiet:true});
      } finally { polling = false; }
    }

    host.addEventListener('click', event => {
      if (event.target.matches?.('[data-inbox-note-text]')) { updatePicker(event.target); return; }
      const target = event.target.closest('button,a,[data-inbox-mention-pick]');
      if (!target || !host.contains(target)) return;
      if (target.matches('[data-inbox-mention-pick]')) { pick(Number(target.dataset.inboxMentionPick)); return; }
      if (target.matches('[data-inbox-mode]')) {
        const note = target.dataset.inboxMode === 'note';
        // While a reply or a note leaves, the composer stays: rebuilt, it would refill the text being sent.
        if (sending || noting || note === (modes.get(current) === 'note')) return;
        if (note) { modes.set(current, 'note'); void loadPeople(); } else modes.delete(current);
        renderComposer();
        (pane.querySelector(note ? '[data-inbox-note-text]' : '[data-inbox-text]') || pane.querySelector('[data-inbox-mode="'+target.dataset.inboxMode+'"]'))?.focus();
        return;
      }
      if (target.matches('[data-inbox-mention]')) { mention(); return; }
      if (target.matches('[data-inbox-filter]')) { if (target.dataset.inboxFilter === filter) return; filter = target.dataset.inboxFilter; next = ''; chosen.clear(); renderCounts(); renderSelection(); void loadList(); return; }
      if (target.matches('[data-inbox-select-mode]')) { select(!selecting); return; }
      if (target.matches('[data-inbox-bulk="status"]')) { void bulkStatus(); return; }
      if (target.matches('[data-inbox-bulk="assign"]')) { openAssign(target, selected()); return; }
      if (target.matches('[data-inbox-quick]')) { openQuick(target); return; }
      if (target.matches('[data-inbox-delays]')) { openDelays(target); return; }
      if (target.matches('[data-inbox-filtered]')) { openFiltered(target); return; }
      if (target.matches('[data-inbox-open]')) { const id = Number(target.dataset.inboxOpen); if (id !== current || !thread) void open(id, {focus:true}); return; }
      if (target.matches('[data-inbox-more]')) { void loadList({more:true}); return; }
      if (target.matches('[data-inbox-reload]')) { void loadList(); return; }
      if (target.matches('[data-inbox-thread-reload]')) { void loadThread(current); return; }
      if (target.matches('[data-inbox-older]')) { void loadThread(current, {older:true}); return; }
      if (target.matches('[data-inbox-back]')) { back(); return; }
      if (target.matches('[data-inbox-attach]')) { pane.querySelector('[data-inbox-file]')?.click(); return; }
      if (target.matches('[data-inbox-detach]')) { attachment = null; renderAttachment(); pane.querySelector('[data-inbox-text]')?.focus(); return; }
      if (target.matches('[data-inbox-force]')) { const form = target.closest('[data-inbox-compose]'); if (form) void send(form, true); return; }
      if (target.matches('[data-inbox-templates]')) { if (!sending) openTemplates(target); return; }
      if (target.matches('[data-inbox-associate]')) { openAssociate(target); return; }
      if (target.matches('[data-inbox-assign]')) { openAssign(target); return; }
      if (target.matches('[data-inbox-retry]')) void retry(target);
    }, {signal});
    host.addEventListener('submit', event => {
      if (event.target.matches('[data-inbox-compose]')) { event.preventDefault(); void send(event.target); }
      if (event.target.matches('[data-inbox-note-form]')) { event.preventDefault(); void sendNote(event.target); }
    }, {signal});
    // Picking a colleague keeps the focus in the note.
    host.addEventListener('mousedown', event => { if (event.target.closest?.('[data-inbox-mention-pick]')) event.preventDefault(); }, {signal});
    host.addEventListener('keyup', event => { if (event.target.matches('[data-inbox-note-text]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) updatePicker(event.target); }, {signal});
    host.addEventListener('input', event => {
      if (event.target.matches('[data-inbox-note-text]')) { noteDrafts.set(current, event.target.value); grow(event.target); hint(''); updatePicker(event.target); return; }
      if (event.target.matches('[data-inbox-text]')) {
        drafts.set(current, event.target.value); grow(event.target); count(event.target);
        if (event.target.value.trim() || attachment) begin();
        else { basis.delete(current); if (held?.id === current) { held = null; renderHeld(); } }
        // Colleagues see « … est en train de répondre » within a few seconds of the first keystrokes.
        typedAt = Date.now();
        if (marked !== current && !soon) soon = setTimeout(() => { soon = 0; void pingReplying(); }, 400);
        return;
      }
      if (!event.target.matches('[data-inbox-search]')) return;
      clearTimeout(timer);
      timer = setTimeout(() => { search = event.target.value.trim(); next = ''; chosen.clear(); void loadList(); }, SEARCH_DELAY);
    }, {signal});
    host.addEventListener('change', event => {
      if (event.target.matches('[data-inbox-status]')) void setStatus(event.target);
      if (event.target.matches('[data-inbox-scope]')) {
        scope = event.target.value;
        try { localStorage.setItem(SCOPE_KEY, scope); } catch (error) { /* The choice lasts the visit. */ }
        next = '';
        chosen.clear();
        void loadList();
      }
      if (event.target.matches('[data-inbox-channel]')) { channel = event.target.value; next = ''; chosen.clear(); void loadList(); }
      if (event.target.matches('[data-inbox-select]')) {
        const id = Number(event.target.dataset.inboxSelect);
        if (event.target.checked && chosen.size >= BULK_MAX) notice(BULK_MAX+' conversations au plus à la fois.');
        else if (event.target.checked) chosen.add(id); else chosen.delete(id);
        renderSelection();
      }
      if (event.target.matches('[data-inbox-select-all]')) {
        const all = event.target.checked;
        chosen.clear();
        if (all) conversations.slice(0, BULK_MAX).forEach(row => chosen.add(row.id));
        renderSelection();
      }
      if (event.target.matches('[data-inbox-file]')) { attach(event.target.files?.[0]); event.target.value = ''; }
    }, {signal});
    host.addEventListener('keydown', event => {
      // In a note, the suggestions take the arrows, Entrée and Tab; Échap closes them.
      if (event.target.matches('[data-inbox-note-text]')) {
        if (picker && !event.isComposing) {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            picker.active = (picker.active + (event.key === 'ArrowDown' ? 1 : -1) + picker.items.length) % picker.items.length;
            renderPicker(event.target);
            return;
          }
          if (event.key === 'Enter' || event.key === 'Tab') { event.preventDefault(); pick(picker.active); return; }
          if (event.key === 'Escape') { event.preventDefault(); closePicker(); return; }
        }
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && !coarse()) { event.preventDefault(); event.target.form?.requestSubmit(); }
        return;
      }
      // On a computer Entrée sends and Maj+Entrée goes to the line; a phone's key goes to the line. In an email Entrée always
      // goes to the line: Ctrl or ⌘ + Entrée sends.
      if (event.key === 'Enter' && event.target.matches('[data-inbox-text]') && !event.shiftKey && !event.isComposing
        && (mailed(thread?.conversation) ? event.ctrlKey || event.metaKey : !coarse())) {
        event.preventDefault();
        event.target.form?.requestSubmit();
        return;
      }
      if (event.key === 'Escape' && selecting && !bulking && page.querySelector('.inbox-list').contains(event.target) && !event.target.matches('select,input[type="search"]')) { select(false); return; }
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
    replyingTimer = setInterval(() => void pingReplying(), REPLYING);

    if (sent) remember(initial);
    renderThread();
    const ready = (async () => {
      await loadList();
      if (initial && !destroyed) await open(initial);
    })();
    return {
      ready,
      open:id => open(id),
      refresh,
      destroy() { destroyed = true; unmountModes?.(); clearInterval(poll); clearInterval(replyingTimer); clearTimeout(timer); clearTimeout(soon); events.abort(); host.innerHTML = ''; },
    };
  }

  window.TriplanNextInbox = {mount, formatted};
})();
