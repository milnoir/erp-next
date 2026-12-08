/* Edition « Activités terrain » in CRM Next (#834): the activities the accompagnateur noted for each
   client, with their price, provider, who and when; cancelled ones with their reason. Read-only for the
   office; the price changes no total. Field entries move the edition's revision, so the block reloads
   with the workspace heartbeat, never a timer of its own. Styles are the field cash block's (#833). */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const SHOWN = 8;
  const money = value => Number(value || 0).toLocaleString('fr-FR', {maximumFractionDigits:2})+' MAD';
  const stamp = value => { const date = new Date(value); return value && !Number.isNaN(date.getTime()) ? date.toLocaleString('fr-FR', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'}) : ''; };
  const available = record => Number(record?.id) > 0 && !record.trashed && window.TriplanNextConfig?.fieldProgramme === true;

  function mount(host, initial, options={}) {
    let record = initial, data = null, error = '', loading = available(initial), destroyed = false, generation = 0, showAll = false;
    const api = () => options.data || window.TriplanNextEditions;
    const id = () => Number(record.id);
    const stampOf = value => JSON.stringify(value?.revisions?.[value?.id] ?? null);
    let seen = stampOf(initial);
    host.classList.add('edition-cash', 'edition-activities');
    host.innerHTML = '<div class="card-heading"><h3 id="edition-activities-'+id()+'">Activités terrain</h3></div><div data-eac-body></div>';
    host.setAttribute('aria-labelledby', 'edition-activities-'+id());
    host.hidden = !available(record);
    const body = host.querySelector('[data-eac-body]');

    function line(row) {
      // What Triplan pays for it (2026-12-08), when the destination or the accompagnateur gave it.
      const text = [row.activite+' · '+money(row.prix)+(row.prix_achat != null ? ' (achat '+money(row.prix_achat)+')' : ''), row.prestataire, row.par, stamp(row.recorded_at)].filter(Boolean).join(' · ');
      if (!row.annule) return '<small>'+esc(text)+'</small>';
      const cancelled = [row.raison, row.annule_par, stamp(row.annule_at)].filter(Boolean).join(' · ');
      return '<small class="edition-cash-void edition-activity-void">'+icon('ban')+'<span><span class="sr-only">Annulée : </span><s>'+esc(row.activite+' · '+money(row.prix))+'</s> annulée'+(cancelled ? ' : '+esc(cancelled) : '')+'</span></small>';
    }
    function client(row) {
      return '<li class="edition-cash-entry"><div class="edition-cash-line"><strong>'+esc(row.nom)+'</strong><span class="edition-cash-amount">'+esc(money(row.total))+'</span></div>'+(row.activites || []).map(line).join('')+'</li>';
    }
    function view() {
      const totals = data.totaux || {}, clients = data.clients || [], summary = data.resume || [];
      if (!clients.length) return '<p class="edition-section-state">Aucune activité notée sur le terrain.</p>';
      const facts = '<dl class="workspace-facts edition-cash-facts"><div><dt>Activités notées</dt><dd>'+Number(totals.activites || 0)+'</dd></div>'
        +'<div><dt>Clients</dt><dd>'+Number(totals.clients || 0)+'</dd></div>'
        +'<div><dt>Montant des activités</dt><dd>'+esc(money(totals.montant))+'</dd></div></dl>';
      const kinds = summary.length
        ? '<h4 class="edition-cash-title">Par activité</h4><ul class="edition-cash-owing">'+summary.map(row => '<li><span>'+esc(row.activite)+'</span><span class="edition-cash-amount">'+Number(row.nombre || 0)+' · '+esc(money(row.montant))+'</span></li>').join('')+'</ul>'
        : '';
      const shown = showAll ? clients : clients.slice(0, SHOWN);
      const people = '<h4 class="edition-cash-title">Par client <span class="count">'+clients.length+'</span></h4><ul class="edition-cash-entries" id="edition-activities-clients-'+id()+'">'+shown.map(client).join('')+'</ul>'
        +(clients.length > SHOWN ? '<button type="button" class="text-button" data-eac-action="more" aria-expanded="'+showAll+'" aria-controls="edition-activities-clients-'+id()+'">'+(showAll ? 'Réduire' : 'Voir les '+clients.length+' clients')+'</button>' : '');
      return facts+kinds+people;
    }
    function render() {
      const active = host.contains(document.activeElement) ? document.activeElement.dataset.eacAction : '';
      if (!data && loading) body.innerHTML = '<p class="edition-section-state" role="status">Chargement des activités…</p>';
      else if (!data && error) body.innerHTML = '<p class="edition-section-state">'+esc(error)+'</p><button type="button" class="button soft compact" data-eac-action="retry">Réessayer</button>';
      else if (data) body.innerHTML = view();
      else body.innerHTML = '';
      if (active) host.querySelector('[data-eac-action="'+active+'"]')?.focus({preventScroll:true});
    }
    async function load({quiet=false}={}) {
      if (!available(record)) return;
      const run = ++generation; loading = true; if (!quiet) render();
      try { const result = await api().fieldActivities(id()); if (destroyed || run !== generation) return; data = result || {}; error = ''; }
      catch (failure) { if (destroyed || run !== generation) return; error = failure.message || 'Activités indisponibles.'; }
      finally { if (!destroyed && run === generation) { loading = false; render(); } }
    }
    host.addEventListener('click', event => {
      const target = event.target.closest('[data-eac-action]'); if (!target || !host.contains(target)) return;
      if (target.dataset.eacAction === 'retry') void load();
      else if (target.dataset.eacAction === 'more') { showAll = !showAll; render(); }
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
  window.TriplanNextEditionActivities = {mount};
})();
