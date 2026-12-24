/* « Mes congés » (#1377): the signed-in office colleague's balance, request form and leaves of a year, through
   triplan_next_leave, which serves only their own. leave.js holds the form and the list. */
(() => {
  'use strict';
  function mount(host, options = {}) {
    const leave = window.TriplanNextLeave, {esc, icon, years, skeleton, failed, wantedYear} = leave.view, call = leave.client(options.transport);
    const events = new AbortController(), q = selector => host.querySelector(selector);
    let year = wantedYear(options.year), data = null, reading = null, dead = false, form = null, target = Number(options.leaveId) || 0;

    host.innerHTML = '<div class="al-page tpp-page lv-page"><header class="al-head tpp-head"><div><p class="al-eyebrow">'+icon('umbrella-beach')+'Personnel</p><h1>Mes congés</h1></div><div class="tpp-tools page-toolbar" data-lv-years></div></header>'
      +'<section class="card al-card" aria-labelledby="lv-balance"><div class="al-card-head"><h2 id="lv-balance" tabindex="-1">Mon solde</h2></div><div data-lv-balance></div></section>'
      +'<section class="card al-card" aria-labelledby="lv-ask"><div class="al-card-head"><h2 id="lv-ask" tabindex="-1">Demander un congé</h2></div><div data-lv-ask></div></section>'
      +'<section class="card al-card" aria-labelledby="lv-mine"><div class="al-card-head"><h2 id="lv-mine" tabindex="-1">Mes demandes</h2></div><div data-lv-mine></div></section></div>';
    const rows = leave.list(q('[data-lv-mine]'), {call, notice:options.notice, confirm:options.confirm, highlight:target, empty:'Aucun congé cette année.', changed:() => void load(true)});

    function address() { const next = new URL(location.href); next.searchParams.set('annee', String(year)); next.searchParams.delete('leave_id'); history.replaceState(history.state, '', next); }
    const paintYears = () => { q('[data-lv-years]').innerHTML = years(year, new Date().getFullYear()); };

    async function load(quiet = false) {
      if (dead) return;
      reading?.abort();
      const request = reading = new AbortController();
      if (!quiet) { q('[data-lv-balance]').innerHTML = skeleton('Chargement de vos congés…'); q('[data-lv-mine]').innerHTML = skeleton('Chargement de vos demandes…'); }
      try {
        const next = await call('mine', {year}, {signal:request.signal});
        if (dead || reading !== request) return;
        if (!Array.isArray(next.leaves) || !next.balance) throw Error('Réponse incomplète. Réessayez.');
        data = next;
      } catch (error) {
        if (dead || reading !== request) return;
        reading = null;
        if (quiet) return;
        q('[data-lv-balance]').innerHTML = failed(leave.problem(error)); q('[data-lv-mine]').innerHTML = '';
        return;
      }
      reading = null;
      q('[data-lv-balance]').innerHTML = leave.metrics(data.balance)+(data.balance.balance === null ? '<p class="al-note">Votre solde '+esc(year)+' n’est pas encore réglé par un administrateur.</p>' : '');
      rows.show(data.leaves);
      if (form) form.refresh(); else form = leave.form(q('[data-lv-ask]'), {call, notice:options.notice, data:() => data, changed:() => void load(true), saved:row => { const wanted = Number(row.from.slice(0, 4)); if (wanted !== year) { year = wanted; address(); paintYears(); } void load(true).then(() => rows.reveal(row.id)); }});
      if (target) { rows.reveal(target); target = 0; }
    }

    host.addEventListener('click', event => {
      const step = event.target.closest('[data-lv-year]');
      if (step && !step.disabled) { year += Number(step.dataset.lvYear); address(); paintYears(); (q('[data-lv-year="'+step.dataset.lvYear+'"]:not(:disabled)') || q('[data-lv-year]:not(:disabled)'))?.focus(); void load(); }
      else if (event.target.closest('[data-lv-retry]')) void load();
    }, {signal:events.signal});
    paintYears();
    const ready = load();
    return {ready, reload:() => { if (!rows.busy() && !rows.dirty() && !form?.busy()) return load(true); }, hasDraft:() => !!form?.dirty() || rows.dirty(), destroy() { dead = true; events.abort(); reading?.abort(); rows.destroy(); form?.destroy(); }};
  }
  window.TriplanNextMyLeave = {mount};
})();
