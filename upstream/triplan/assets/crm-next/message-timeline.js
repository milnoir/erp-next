/* A message of the unified journal (#962) and its steps: the row of the lead's and the contact's « Messages » cards,
   and under it, on click, the full text, the address, the error and every step with its time (sent, delivered, read,
   replied…), read through `triplan_message_events` for the record whose card is open. Open rows and loaded steps are
   remembered for the page, so a record re-read redraws them as they were. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = (name, family='solid') => '<i class="fa-'+family+' fa-'+name+'" aria-hidden="true"></i>';
  const open = new Set(), details = new Map(), loading = new Map();
  const key = (recordId, messageId) => Number(recordId)+':'+Number(messageId);
  const stamp = value => {
    const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(value || ''));
    return match ? match[3]+'/'+match[2]+'/'+match[1]+' '+match[4]+':'+match[5] : '';
  };
  // The lead card's own date format (format.js), with a plain fallback where it is not loaded.
  const day = value => window.TriplanNextFormat ? window.TriplanNextFormat.date(value)
    : (value && !Number.isNaN(new Date(String(value).replace(' ', 'T')).getTime()) ? new Date(String(value).replace(' ', 'T')).toLocaleDateString('fr-FR', {day:'2-digit', month:'long', year:'numeric'}) : '');
  const address = (channel, value) => channel === 'whatsapp' && /^\d+$/.test(String(value || '')) ? '+'+value : String(value || '');

  function panel(item, data, options) {
    if (data === 'loading') return '<p class="message-detail-state" role="status">Chargement des étapes…</p>';
    if (!data || data === 'error') return '<p class="message-detail-state is-error" role="status">'+icon('triangle-exclamation')+'Étapes indisponibles. Cliquez de nouveau pour réessayer.</p>';
    const message = data.message || {}, events = Array.isArray(data.events) ? data.events : [];
    const incoming = message.direction === 'in';
    const text = String(message.text || '');
    const lead = Number(message.lead_id) > 0 && options.leadLinks ? '<button type="button" class="message-detail-lead" data-message-lead="'+Number(message.lead_id)+'">'+icon('arrow-up-right-from-square')+'Réservation #'+Number(message.lead_id)+'</button>' : '';
    // Its inbox conversation (#980), for those who may open the inbox.
    const conversation = /^\/|^https?:\/\//.test(String(data.conversation_url || '')) ? '<a class="message-detail-lead" href="'+esc(data.conversation_url)+'">'+icon('comments', 'regular')+'Ouvrir la conversation</a>' : '';
    // A received message's row already shows its text, except an email's, which shows its subject (#978).
    return (text && (!incoming || message.channel === 'email') ? '<p class="message-detail-text">'+esc(text)+'</p>' : '')
      +(message.address ? '<p class="message-detail-meta">'+(incoming ? 'De' : 'À')+' : '+esc(address(message.channel, message.address))+'</p>' : '')
      +(message.error ? '<p class="message-detail-error">'+icon('circle-exclamation')+'<span>'+esc(message.error)+'</span></p>' : '')
      +(events.length ? '<ol class="message-steps">'+events.map(event => '<li><time datetime="'+esc(event.at)+'">'+esc(stamp(event.at))+'</time><span>'+esc(event.label)
        +(event.detail ? '<small>'+esc(event.detail)+'</small>' : '')+'</span></li>').join('')+'</ol>' : '<p class="message-detail-state">Aucune étape enregistrée.</p>')
      +lead+conversation;
  }

  /**
   * A row: item {messageId, channel ('Email'|'WhatsApp'|'Instagram'|'Messenger'), incoming, title, date, source, status}; options {recordId,
   * leadLinks}. leadLinks (the contact's card) adds a link to the message's reservation under its steps. Without
   * messageId (the old logs, before the takeover) the row is plain, as before.
   */
  function row(item, options = {}) {
    const whatsapp = item.channel === 'WhatsApp', brand = {WhatsApp:'whatsapp', Instagram:'instagram', Messenger:'facebook-messenger'}[item.channel];
    const inner = '<span class="message-symbol '+(whatsapp ? 'wa' : '')+'">'+(brand ? icon(brand, 'brands') : icon('envelope'))+'</span><span><span class="message-title">'+esc(item.title)
      +'</span><span class="message-meta">'+esc([day(item.date), item.source].filter(Boolean).join(' · '))+'</span></span><span class="message-state">'+esc(item.status)+'</span>';
    const css = 'message'+(item.incoming ? ' is-incoming' : '');
    if (!item.messageId || !options.recordId) return '<div class="'+css+'">'+inner+'</div>';
    const id = key(options.recordId, item.messageId), panelId = 'message-detail-'+Number(options.recordId)+'-'+Number(item.messageId), expanded = open.has(id);
    return '<button type="button" class="'+css+' is-expandable" data-message-toggle="'+Number(item.messageId)+'" data-message-record="'+Number(options.recordId)+'"'+(options.leadLinks ? ' data-message-links' : '')+' aria-expanded="'+expanded+'" aria-controls="'+panelId+'">'+inner+'</button>'
      +'<div class="message-detail" id="'+panelId+'"'+(expanded ? '' : ' hidden')+'>'+(expanded ? panel(item, details.get(id) ?? 'loading', options) : '')+'</div>';
  }

  async function load(recordId, messageId) {
    const id = key(recordId, messageId);
    if (loading.has(id)) return loading.get(id);
    const request = window.CrmNextTransport.read('triplan_message_events', {message_id:Number(messageId), record_id:Number(recordId)})
      .then(data => { details.set(id, data); return data; }, () => { details.set(id, 'error'); return 'error'; })
      .finally(() => loading.delete(id));
    loading.set(id, request);
    return request;
  }

  /** Open or close a row's steps (the click on a [data-message-toggle] row, handled by app.js). */
  async function toggle(button) {
    const options = {leadLinks:button.hasAttribute('data-message-links')};
    const recordId = Number(button.dataset.messageRecord), messageId = Number(button.dataset.messageToggle), id = key(recordId, messageId);
    const target = document.getElementById(button.getAttribute('aria-controls'));
    if (!target) return;
    if (open.has(id)) {
      open.delete(id); button.setAttribute('aria-expanded', 'false'); target.hidden = true; target.innerHTML = '';
      return;
    }
    open.add(id); button.setAttribute('aria-expanded', 'true'); target.hidden = false;
    // A failed read is tried again on the next opening.
    if (details.get(id) === 'error') details.delete(id);
    target.innerHTML = panel(null, details.get(id) ?? 'loading', options);
    if (details.has(id)) return;
    const data = await load(recordId, messageId);
    const current = document.getElementById(button.getAttribute('aria-controls'));
    if (current && open.has(id)) current.innerHTML = panel(null, data, options);
  }

  window.TriplanNextMessageTimeline = {row, toggle, stamp};
})();
