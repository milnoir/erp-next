/* Edition « Encaissements terrain » in CRM Next (#833): the cash the accompagnateur collected from
   each client, cancelled entries with their reason, and the reste dû the server computes. Read-only
   for the office. Field entries move the edition's revision, so the block reloads with the workspace
   heartbeat, never a timer of its own. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const TYPES = {reliquat:'Reste du voyage', acompte:'Acompte', activite:'Activité', extra:'Extra', ecom:'Paiement en ligne', virement:'Virement'};
  const MODES = {espece:'Espèces', virement:'Virement', carte:'Carte', payzone:'En ligne', autre:'Autre'};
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
    host.classList.add('edition-cash');
    host.innerHTML = '<div class="card-heading"><h3 id="edition-cash-'+id()+'">Encaissements terrain</h3></div><div data-ecs-body></div>';
    host.setAttribute('aria-labelledby', 'edition-cash-'+id());
    host.hidden = !available(record);
    const body = host.querySelector('[data-ecs-body]');

    function entry(row) {
      // A transfer says where it went (2026-12-08).
      const mode = (MODES[row.mode] || row.mode) + (row.mode === 'virement' && row.compte ? ' → '+(row.compte_nom || row.compte) : '');
      const meta = [TYPES[row.type] || row.type, mode, row.par, stamp(row.recorded_at)].filter(Boolean).join(' · ');
      const cancelled = [row.raison, row.annule_par, stamp(row.annule_at)].filter(Boolean).join(' · ');
      return '<li class="edition-cash-entry'+(row.annule ? ' is-void' : '')+'"><div class="edition-cash-line"><strong>'+esc(row.nom)+'</strong><span class="edition-cash-amount">'+(row.annule ? '<span class="sr-only">Annulé : </span>' : '')+esc(money(row.montant))+'</span></div>'
        +'<small>'+esc(meta)+(row.note ? ' · '+esc(row.note) : '')+'</small>'
        +(row.annule ? '<small class="edition-cash-void">'+icon('ban')+' Annulé'+(cancelled ? ' : '+esc(cancelled) : '')+'</small>' : '')+'</li>';
    }
    function view() {
      const totals = data.totaux || {}, clients = data.clients || [], entries = data.encaissements || [], owing = clients.filter(row => Number(row.reste_du) > 0);
      if (!clients.length && !entries.length) return '<p class="edition-section-state">Aucun client sur ce voyage.</p>';
      const facts = '<dl class="workspace-facts edition-cash-facts"><div><dt>Encaissé sur le terrain</dt><dd>'+esc(money(totals.encaisse_terrain))+'</dd></div>'
        +'<div><dt>Reste à encaisser</dt><dd'+(Number(totals.reste_a_encaisser) > 0 ? ' class="is-due"' : '')+'>'+esc(money(totals.reste_a_encaisser))+'</dd></div>'
        +'<div><dt>Clients qui doivent encore</dt><dd>'+Number(totals.clients_a_encaisser || 0)+' / '+clients.length+'</dd></div></dl>';
      const shown = showAll ? owing : owing.slice(0, SHOWN);
      const due = owing.length
        ? '<h4 class="edition-cash-title">Reste à encaisser</h4><ul class="edition-cash-owing" id="edition-cash-owing-'+id()+'">'+shown.map(row => '<li><span>'+esc(row.nom)+'</span><span class="edition-cash-amount">Payé '+esc(money(row.paye))+' · <b>Reste '+esc(money(row.reste_du))+'</b></span></li>').join('')+'</ul>'
          +(owing.length > SHOWN ? '<button type="button" class="text-button" data-ecs-action="more" aria-expanded="'+showAll+'" aria-controls="edition-cash-owing-'+id()+'">'+(showAll ? 'Réduire' : 'Voir les '+owing.length+' clients')+'</button>' : '')
        : '<p class="edition-cash-done">'+icon('circle-check')+' Tous les clients ont payé le voyage.</p>';
      const list = entries.length
        ? '<h4 class="edition-cash-title">Saisies du terrain <span class="count">'+entries.length+'</span></h4><ul class="edition-cash-entries">'+entries.map(entry).join('')+'</ul>'
        : '<p class="edition-section-state">Aucun encaissement saisi sur le terrain.</p>';
      return facts+due+list;
    }
    function render() {
      const active = host.contains(document.activeElement) ? document.activeElement.dataset.ecsAction : '';
      if (!data && loading) body.innerHTML = '<p class="edition-section-state" role="status">Chargement des encaissements…</p>';
      else if (!data && error) body.innerHTML = '<p class="edition-section-state">'+esc(error)+'</p><button type="button" class="button soft compact" data-ecs-action="retry">Réessayer</button>';
      else if (data) body.innerHTML = view();
      else body.innerHTML = '';
      if (active) host.querySelector('[data-ecs-action="'+active+'"]')?.focus({preventScroll:true});
    }
    async function load({quiet=false}={}) {
      if (!available(record)) return;
      const run = ++generation; loading = true; if (!quiet) render();
      try { const result = await api().fieldPayments(id()); if (destroyed || run !== generation) return; data = result || {}; error = ''; }
      catch (failure) { if (destroyed || run !== generation) return; error = failure.message || 'Encaissements indisponibles.'; }
      finally { if (!destroyed && run === generation) { loading = false; render(); } }
    }
    host.addEventListener('click', event => {
      const target = event.target.closest('[data-ecs-action]'); if (!target || !host.contains(target)) return;
      if (target.dataset.ecsAction === 'retry') void load();
      else if (target.dataset.ecsAction === 'more') { showAll = !showAll; render(); }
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
  window.TriplanNextEditionPayments = {mount};
})();
