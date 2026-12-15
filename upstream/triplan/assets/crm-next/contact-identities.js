/* Contact record « Identités » (#961): the contact's addresses that other contacts share, and the ones the team
   linked (Instagram, Messenger), with who receives their messages. A shared address finds no contact on its own: a
   message from it goes to the contact of the conversation, else to the contact chosen here (« Rattacher ici »), else
   to none. Data: the contact history read (get_single_contact_tables, `identities`); a choice: AJAX
   triplan_contact_identity, for administrators and sales. Hidden when the contact shares nothing. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = (name, family='solid') => '<i class="fa-'+family+' fa-'+name+'" aria-hidden="true"></i>';
  const day = value => { const date = new Date(value); return value && !Number.isNaN(date.getTime()) ? date.toLocaleDateString('fr-FR', {day:'2-digit', month:'2-digit', year:'numeric'}) : ''; };
  const CHANNEL = {email:icon('envelope'), whatsapp:icon('whatsapp', 'brands'), instagram:icon('instagram', 'brands'), messenger:icon('facebook-messenger', 'brands')};
  const notable = item => item.others_total > 0 || item.choice !== '' || !item.from_contact;
  const keyOf = item => item.channel+'|'+item.address;

  function mount(host, initial, options={}) {
    let record = initial, markup = '', busy = '', error = '', status = '';
    host.classList.add('identity-card');

    function row(item, canChoose) {
      const key = esc(keyOf(item)), hidden = item.others_total - item.others.length;
      const others = item.others.map(other => '<button type="button" class="identity-contact" data-identity-contact="'+Number(other.id)+'">'+esc(other.name)+'</button>').join(', ')
        +(hidden > 0 ? ' et '+hidden+' autre'+(hidden > 1 ? 's' : '') : '');
      const badge = item.choice === 'here' ? '<span class="badge">Rattaché ici</span>'
        : item.choice === 'elsewhere' ? '<span class="badge neutral">Rattaché à '+esc(item.chosen?.name)+'</span>'
        : item.others_total > 0 ? '<span class="badge is-warning">Partagé</span>' : '';
      const chosenBy = item.choice === 'here' && (item.linked_by || item.linked_at) ? 'Choisi'+(item.linked_by ? ' par '+esc(item.linked_by) : '')+(item.linked_at ? ' le '+esc(day(item.linked_at)) : '') : '';
      const action = !canChoose || record.readOnly ? ''
        : item.choice === 'here' ? '<button type="button" class="text-button" data-identity-unlink="'+key+'"'+(busy ? ' disabled' : '')+'>Annuler le rattachement</button>'
        : item.others_total > 0 ? '<button type="button" class="text-button" data-identity-link="'+key+'"'+(busy ? ' disabled' : '')+'>'+icon('link')+'Rattacher ici</button>' : '';
      return '<li class="identity-row"><div class="identity-head"><span class="consent-channel">'+(CHANNEL[item.channel] || '')
        +'<span><strong>'+esc(item.channel_label)+'</strong><small>'+esc(item.display)+'</small></span></span>'+badge+'</div>'
        +(item.others_total > 0 ? '<p class="identity-meta">Aussi sur : '+others+'</p>' : '')
        +(chosenBy ? '<p class="identity-meta">'+chosenBy+'</p>' : '')
        +(action ? '<div class="identity-actions">'+action+'</div>' : '')+'</li>';
    }

    function render() {
      const data = record.identities && typeof record.identities === 'object' ? record.identities : null;
      const items = data && Array.isArray(data.identities) ? data.identities.filter(notable) : [];
      host.hidden = !items.length;
      if (host.hidden) { markup = ''; return; }
      const next = '<div class="card-heading"><h3>Identités <span class="count">'+items.length+'</span></h3></div>'
        +'<p class="field-hint">Un message venant d’une adresse partagée va au contact de la conversation, sinon au contact rattaché.</p>'
        +(error ? '<p class="identity-error" role="alert">'+icon('triangle-exclamation')+'<span>'+esc(error)+'</span></p>' : '')
        +'<ul class="identity-list">'+items.map(item => row(item, data.can_choose === true)).join('')+'</ul>'
        +'<p class="sr-only" role="status">'+esc(status)+'</p>';
      // Each history read answers again: redraw only when something changed.
      if (next === markup) return;
      markup = next; host.innerHTML = next;
    }

    async function choose(operation, key) {
      if (busy) return;
      const [channel, ...rest] = key.split('|'), address = rest.join('|');
      busy = key; error = ''; status = ''; render();
      try {
        const data = await window.CrmNextTransport.read('triplan_contact_identity', {operation, contact_id:Number(record.id), channel, address}, undefined, 'POST', {write:true});
        record = {...record, identities:data};
        // The record's next redraw carries the new state until the history is read again.
        const session = options.getSession?.();
        if (session?.draft) session.draft.identities = data;
        status = operation === 'link' ? 'Rattaché à ce contact.' : 'Rattachement annulé.';
      } catch (failure) {
        error = failure?.message || 'Choix non enregistré. Réessayez.';
      }
      busy = ''; render();
      // The record layout keeps it focused when it moves the redrawn card into its block (responsive-workspace.js).
      [...host.querySelectorAll('[data-identity-link],[data-identity-unlink]')].find(button => (button.dataset.identityLink ?? button.dataset.identityUnlink) === key)?.focus();
    }

    host.addEventListener('click', event => {
      const contact = event.target.closest('[data-identity-contact]');
      if (contact) { options.openContact?.(Number(contact.dataset.identityContact)); return; }
      const link = event.target.closest('[data-identity-link]'), unlink = event.target.closest('[data-identity-unlink]');
      if (link) void choose('link', link.dataset.identityLink);
      else if (unlink) void choose('unlink', unlink.dataset.identityUnlink);
    });
    render();
    return {
      // A record re-read after a save carries no identities: keep the last ones until the history answers.
      sync(next) { record = next.identities === undefined ? {...next, identities:record.identities} : next; render(); },
      busy: () => busy !== '',
      hasDraft: () => false,
      destroy() { return true; },
    };
  }
  window.TriplanNextContactIdentities = {mount};
})();
