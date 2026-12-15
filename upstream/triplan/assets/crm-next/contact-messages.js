/* Contact record « Messages » (#962, part 2): every email, WhatsApp, Instagram and Messenger message of the contact, whatever the
   reservation, newest first, from the unified journal (get_single_contact_tables, `messages`). A row opens its
   steps and, when it belongs to a reservation, a link to it (message-timeline.js; app.js handles those clicks).
   Read-only; hidden until the journal has taken over the old logs. */
(() => {
  'use strict';
  const CHANNELS = [['', 'Tout'], ['WhatsApp', 'WhatsApp'], ['Instagram', 'Instagram'], ['Messenger', 'Messenger'], ['Email', 'Email']];

  function mount(host, initial) {
    let record = initial, channel = '', markup = '';
    host.classList.add('contact-messages-card');

    function render() {
      const data = record.messageJournal;
      host.hidden = !data || typeof data !== 'object' || data.ready !== true;
      if (host.hidden) { markup = ''; return; }
      const rows = Array.isArray(data.rows) ? data.rows : [], total = Number(data.total) || rows.length;
      // The channel chips only when two channels or more are there (WhatsApp, Instagram and Messenger stay reserved to
      // administrators and sales), each channel present.
      const present = CHANNELS.filter(([value]) => !value || rows.some(item => item.channel === value)), both = present.length > 2;
      if (!both) channel = '';
      const shown = rows.filter(item => !channel || item.channel === channel);
      const next = '<div class="card-heading"><h3>Messages <span class="count">'+total+'</span></h3></div>'
        +(both ? '<div class="message-filters">'+present.map(([value, label]) => '<button type="button" class="chip" data-contact-message-channel="'+value+'" aria-pressed="'+(channel === value)+'">'
          +label+' · '+rows.filter(item => !value || item.channel === value).length+'</button>').join('')+'</div>' : '')
        +(shown.length ? '<div class="contact-messages-list">'+shown.map(item => window.TriplanNextMessageTimeline.row(item, {recordId:record.id, leadLinks:true})).join('')+'</div>'
          : '<p class="field-hint">Aucun message envoyé ni reçu.</p>')
        +(total > rows.length ? '<p class="field-hint">Les '+rows.length+' messages les plus récents sont affichés.</p>' : '');
      // Each history read answers again: redraw only when something changed, and keep the focused row focused.
      if (next === markup) return;
      const focused = host.contains(document.activeElement) ? document.activeElement.getAttribute('data-message-toggle') ?? document.activeElement.getAttribute('data-contact-message-channel') : null;
      const list = host.querySelector('.contact-messages-list'), scroll = list ? list.scrollTop : 0;
      markup = next; host.innerHTML = next;
      // The record layout keeps both when it moves the redrawn card into its block (responsive-workspace.js).
      const fresh = host.querySelector('.contact-messages-list');
      if (fresh && scroll) fresh.scrollTop = scroll;
      if (focused !== null) [...host.querySelectorAll('[data-message-toggle],[data-contact-message-channel]')]
        .find(button => (button.getAttribute('data-message-toggle') ?? button.getAttribute('data-contact-message-channel')) === focused)?.focus();
    }

    host.addEventListener('click', event => {
      const chip = event.target.closest('[data-contact-message-channel]');
      if (!chip) return;
      channel = chip.dataset.contactMessageChannel;
      render();
    });
    render();
    return {
      // A record re-read after a save carries no messages: keep the last ones until the history answers.
      sync(next) { record = next.messageJournal === undefined ? {...next, messageJournal:record.messageJournal} : next; render(); },
      busy: () => false,
      hasDraft: () => false,
      destroy() { return true; },
    };
  }
  window.TriplanNextContactMessages = {mount};
})();
