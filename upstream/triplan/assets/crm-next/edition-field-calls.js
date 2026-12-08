/* Edition « Appels avant le départ » in CRM Next (#836): how the accompagnateur's calls before the trip
   are going. Each provider called or not, with who ticked it and when, and the clients still to call.
   Read-only for the office. Field ticks move the edition's revision, so the block reloads with the
   workspace heartbeat, never a timer of its own. Styles are the field cash block's (#833). */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const SHOWN = 8;
  const ROLES = {transport:'Transport', hebergement:'Hébergement', guide:'Guide', activite:'Activités'};
  const stamp = value => { const date = new Date(value); return value && !Number.isNaN(date.getTime()) ? date.toLocaleString('fr-FR', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'}) : ''; };
  const count = value => Number(value || 0);
  const available = record => Number(record?.id) > 0 && !record.trashed && window.TriplanNextConfig?.fieldProgramme === true;

  function mount(host, initial, options={}) {
    let record = initial, data = null, error = '', loading = available(initial), destroyed = false, generation = 0, showAll = false;
    const api = () => options.data || window.TriplanNextEditions;
    const id = () => Number(record.id);
    const stampOf = value => JSON.stringify(value?.revisions?.[value?.id] ?? null);
    let seen = stampOf(initial);
    host.classList.add('edition-cash', 'edition-calls');
    host.innerHTML = '<div class="card-heading"><h3 id="edition-calls-'+id()+'">Appels avant le départ</h3></div><div data-eap-body></div>';
    host.setAttribute('aria-labelledby', 'edition-calls-'+id());
    host.hidden = !available(record);
    const body = host.querySelector('[data-eap-body]');

    function provider(row) {
      const state = row.appele ? '<span class="edition-calls-done">'+icon('circle-check')+' Appelé</span>' : '<span class="edition-calls-todo">À appeler</span>';
      return '<li class="edition-cash-entry"><div class="edition-cash-line"><strong>'+esc(row.nom)+'</strong>'+state+'</div><small>'+esc([ROLES[row.role] || row.role, row.appele ? row.par : '', row.appele ? stamp(row.recorded_at) : ''].filter(Boolean).join(' · '))+'</small></li>';
    }
    function view() {
      const totals = data.totaux || {}, clients = data.clients || [], providers = data.prestataires || [];
      if (!clients.length && !providers.length) return '<p class="edition-section-state">Aucun client ni prestataire à appeler.</p>';
      const facts = '<dl class="workspace-facts edition-cash-facts"><div><dt>Clients appelés</dt><dd>'+count(totals.clients_appeles)+' / '+count(totals.clients)+'</dd></div>'
        +'<div><dt>Prestataires appelés</dt><dd>'+count(totals.prestataires_appeles)+' / '+count(totals.prestataires)+'</dd></div></dl>';
      const firms = providers.length ? '<h4 class="edition-cash-title">Prestataires <span class="count">'+providers.length+'</span></h4><ul class="edition-cash-entries">'+providers.map(provider).join('')+'</ul>' : '';
      const todo = clients.filter(row => !row.appele), shown = showAll ? todo : todo.slice(0, SHOWN), list = 'edition-calls-clients-'+id();
      const people = !clients.length ? ''
        : !todo.length ? '<p class="edition-cash-done">'+icon('circle-check')+' Tous les clients ont été appelés.</p>'
        : '<h4 class="edition-cash-title">Clients à appeler <span class="count">'+todo.length+'</span></h4><ul class="edition-cash-owing" id="'+list+'">'+shown.map(row => '<li><span>'+esc(row.nom)+'</span></li>').join('')+'</ul>'
          +(todo.length > SHOWN ? '<button type="button" class="text-button" data-eap-action="more" aria-expanded="'+showAll+'" aria-controls="'+list+'">'+(showAll ? 'Réduire' : 'Voir les '+todo.length+' clients')+'</button>' : '');
      return facts+firms+people;
    }
    function render() {
      const active = host.contains(document.activeElement) ? document.activeElement.dataset.eapAction : '';
      if (!data && loading) body.innerHTML = '<p class="edition-section-state" role="status">Chargement des appels…</p>';
      else if (!data && error) body.innerHTML = '<p class="edition-section-state">'+esc(error)+'</p><button type="button" class="button soft compact" data-eap-action="retry">Réessayer</button>';
      else if (data) body.innerHTML = view();
      else body.innerHTML = '';
      if (active) host.querySelector('[data-eap-action="'+active+'"]')?.focus({preventScroll:true});
    }
    async function load({quiet=false}={}) {
      if (!available(record)) return;
      const run = ++generation; loading = true; if (!quiet) render();
      try { const result = await api().fieldCalls(id()); if (destroyed || run !== generation) return; data = result || {}; error = ''; }
      catch (failure) { if (destroyed || run !== generation) return; error = failure.message || 'Appels indisponibles.'; }
      finally { if (!destroyed && run === generation) { loading = false; render(); } }
    }
    host.addEventListener('click', event => {
      const target = event.target.closest('[data-eap-action]'); if (!target || !host.contains(target)) return;
      if (target.dataset.eapAction === 'retry') void load();
      else if (target.dataset.eapAction === 'more') { showAll = !showAll; render(); }
    });
    render(); void load();
    return {
      sync(next) {
        record = next; host.hidden = !available(record);
        const changed = stampOf(next) !== seen; seen = stampOf(next);
        if (available(record) && (!data && !loading && !error || changed && data)) void load({quiet:!!data}); else render();
      },
      refresh: () => load({quiet:true}),
      busy: () => false,
      hasDraft: () => false,
      destroy() { destroyed = true; ++generation; return true; },
    };
  }
  window.TriplanNextEditionCalls = {mount};
})();
