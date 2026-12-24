/* « RH › Congés » (#1377), administrators only: what waits for an answer, the entry of a leave for someone, everyone's
   balance, the year's leaves and the general settings, through triplan_next_leave. leave.js holds the form and the list; a
   person's own settings, starting balance and carried days are on the « Congés » card of their employee file. */
(() => {
  'use strict';
  function mount(host, options = {}) {
    const leave = window.TriplanNextLeave, {esc, icon, number, days, years, skeleton, failed, wantedYear} = leave.view, call = leave.client(options.transport);
    const events = new AbortController(), q = selector => host.querySelector(selector);
    let year = wantedYear(options.year), data = null, reading = null, dead = false, form = null, target = Number(options.leaveId) || 0, person = '', status = '';
    let settings = null, saving = false, settingsError = '';

    const card = (id, title, body, extra = '') => '<section class="card al-card" aria-labelledby="lv-'+id+'"><div class="al-card-head lv-head"><h2 id="lv-'+id+'" tabindex="-1">'+title+'</h2>'+extra+'</div>'+body+'</section>';
    host.innerHTML = '<div class="al-page tpp-page lv-page"><header class="al-head tpp-head"><div><p class="al-eyebrow">'+icon('id-card')+'RH</p><h1>Congés</h1></div><div class="tpp-tools page-toolbar"><span data-lv-years></span>'
      +'<button type="button" class="button primary" data-lv-new aria-expanded="false" aria-controls="lv-entry-card">'+icon('plus')+'Enregistrer un congé</button></div></header>'
      +'<div id="lv-entry-card" hidden>'+card('entry', 'Enregistrer un congé', '<p class="al-note">Pour une autre personne. Le congé est approuvé tout de suite.</p><div data-lv-ask></div>')+'</div>'
      +card('waiting', 'À traiter<span data-lv-count></span>', '<div data-lv-waiting></div>')
      +card('people', 'Soldes <span data-lv-title></span>', '<div data-lv-people></div>')
      +card('leaves', 'Congés <span data-lv-title></span>', '<div data-lv-leaves></div>', '<div class="lv-filters" data-lv-filters hidden></div>')
      +card('settings', 'Réglages', '<div data-lv-settings></div>')+'</div>';
    const shared = {call, notice:options.notice, confirm:options.confirm, who:true, highlight:target, changed:() => void load(true)};
    const waiting = leave.list(q('[data-lv-waiting]'), {...shared, empty:'Aucune demande en attente.'}), rows = leave.list(q('[data-lv-leaves]'), {...shared, empty:'Aucun congé à afficher.'});

    function address() { const next = new URL(location.href); next.searchParams.set('annee', String(year)); next.searchParams.delete('leave_id'); history.replaceState(history.state, '', next); }
    function paintYears() { q('[data-lv-years]').innerHTML = years(year, new Date().getFullYear()); host.querySelectorAll('[data-lv-title]').forEach(node => { node.textContent = String(year); }); }

    function people() {
      if (!data.people.length) return '<p class="al-note">Aucun compte de bureau.</p>';
      const cell = (label, value, extra = '') => '<td class="is-number'+extra+'" data-label="'+label+'">'+value+'</td>';
      return '<div class="tpp-table-wrap"><table class="tpp-table lv-people"><thead><tr><th scope="col">Personne</th><th scope="col" class="is-number">Droit</th><th scope="col" class="is-number">Reportés</th><th scope="col" class="is-number">Pris</th><th scope="col" class="is-number">En attente</th><th scope="col" class="is-number">Solde</th></tr></thead><tbody>'
        +data.people.map(row => { const b = row.balance, flags = [...(row.ready ? [] : ['Jours décomptés à régler']), ...(row.carry_due ? ['Report de '+(year - 1)+' à choisir'] : [])];
          return '<tr><th scope="row"><a href="'+esc(options.employeeUrl+encodeURIComponent(row.id))+'">'+esc(row.name)+'</a>'+flags.map(text => '<span class="tpp-flag">'+icon('triangle-exclamation')+esc(text)+'</span>').join('')+'</th>'
            +cell(b.start ? 'Solde de départ' : 'Droit', b.start ? esc(number(b.start.days))+'<small>départ</small>' : b.allowance.days === null ? '—' : esc(number(b.allowance.days))+(b.allowance.source === 'freelance' ? '<small>Freelance</small>' : ''))+cell('Reportés', b.carry === null ? '—' : esc(number(b.carry)))
            +cell('Pris', esc(number(b.used)))+cell('En attente', esc(number(b.pending)))+cell('Solde', b.balance === null ? 'À régler' : '<strong>'+esc(days(b.balance))+'</strong>', b.balance !== null && b.balance < 0 ? ' is-negative' : '')+'</tr>'; }).join('')+'</tbody></table></div>';
    }

    function filters() {
      const node = q('[data-lv-filters]'), option = (value, label, current) => '<option value="'+esc(value)+'"'+(String(value) === current ? ' selected' : '')+'>'+esc(label)+'</option>';
      node.hidden = !data.leaves.length;
      if (node.hidden || node.contains(document.activeElement)) return;
      const names = [...new Map(data.leaves.map(row => [row.user.id, row.user.name]))].sort((a, b) => a[1].localeCompare(b[1], 'fr'));
      const states = [...new Map(data.leaves.map(row => [row.status, row.status_label]))];
      if (!names.some(([id]) => String(id) === person)) person = '';
      if (!states.some(([id]) => id === status)) status = '';
      node.innerHTML = '<label class="field"><span class="visually-hidden">Personne</span><select name="person">'+option('', 'Toutes les personnes', person)+names.map(([id, name]) => option(id, name, person)).join('')+'</select></label>'
        +'<label class="field"><span class="visually-hidden">Statut</span><select name="answer">'+option('', 'Tous les statuts', status)+states.map(([id, name]) => option(id, name, status)).join('')+'</select></label>';
    }
    const show = () => rows.show(data.leaves.filter(row => (!person || String(row.user.id) === person) && (!status || row.status === status)));

    // ── settings ──
    const stored = () => ({allowance:data.settings.allowance === null ? '' : number(data.settings.allowance), weekdays:[...data.settings.weekdays], events:data.settings.events.map(row => ({id:row.id, label:row.label, days:number(row.days)}))});
    const changed = () => !!settings && JSON.stringify({...settings, version:0}) !== JSON.stringify({...stored(), version:0});
    function paintSettings() {
      if (dead) return;
      const off = saving ? ' disabled' : '', place = q('[data-lv-settings]');
      const focus = place.contains(document.activeElement) ? document.activeElement : null, key = focus?.name ? '[name="'+focus.name+'"]'+(focus.type === 'checkbox' ? '[value="'+focus.value+'"]' : '') : '';
      place.innerHTML = '<form class="al-form" data-lv-setup novalidate><div class="al-grid"><label class="field">Jours de congé payé par an<input name="allowance" inputmode="decimal" autocomplete="off" maxlength="6" value="'+esc(settings.allowance)+'"'+off+'><span class="field-hint">S’applique à partir de cette année. Une fiche employé peut avoir un autre nombre.</span></label>'
        +'<fieldset class="lv-days"><legend>Jours décomptés</legend><div>'+Object.entries(data.weekdays).map(([value, label]) => '<label class="al-check"><input type="checkbox" name="weekday" value="'+value+'"'+(settings.weekdays.includes(Number(value)) ? ' checked' : '')+off+'>'+esc(label)+'</label>').join('')+'</div>'
        +'<p class="field-hint">Pour les personnes sans réglage propre. Les jours fériés ne sont jamais décomptés.</p></fieldset></div>'
        +'<fieldset class="lv-events"><legend>Congés spéciaux</legend>'+(settings.events.length ? '<ul>'+settings.events.map((row, index) => '<li><label class="field"><span class="visually-hidden">Événement '+(index + 1)+'</span><input name="label-'+index+'" maxlength="100" autocomplete="off" placeholder="Événement" value="'+esc(row.label)+'"'+off+'></label>'
          +'<label class="field"><span class="visually-hidden">Jours pour l’événement '+(index + 1)+'</span><input name="days-'+index+'" inputmode="decimal" maxlength="6" autocomplete="off" placeholder="Jours" value="'+esc(row.days)+'"'+off+'></label>'
          +'<button type="button" class="icon-button" data-lv-remove="'+index+'" aria-label="Retirer '+esc(row.label || 'cet événement')+'" title="Retirer"'+off+'>'+icon('trash')+'</button></li>').join('')+'</ul>' : '<p class="al-note">Aucun événement. Ajoutez-les avec leur nombre de jours.</p>')
        +'<button type="button" class="button" data-lv-add'+off+'>'+icon('plus')+'Ajouter un événement</button></fieldset>'
        +(settingsError ? '<p class="al-notice is-error" role="alert">'+esc(settingsError)+'</p>' : '')+'<div class="al-actions"><button type="submit" class="button primary"'+off+'>'+icon('floppy-disk')+(saving ? 'Enregistrement…' : 'Enregistrer les réglages')+'</button></div></form>';
      if (key) q('[data-lv-settings] '+key)?.focus({preventScroll:true});
    }
    async function saveSettings() {
      if (saving) return;
      saving = true; settingsError = ''; paintSettings();
      try { data.settings = await call('settings', {version:settings.version, values:{allowance:settings.allowance, weekdays:settings.weekdays, events:settings.events}}, {write:true}); if (dead) return; saving = false; settings = {...stored(), version:data.settings.version}; paintSettings(); options.notice?.('Réglages enregistrés.'); void load(true); }
      catch (error) { if (dead) return; saving = false; settingsError = leave.problem(error); paintSettings(); }
    }

    async function load(quiet = false) {
      if (dead) return;
      reading?.abort();
      const request = reading = new AbortController(), places = ['waiting', 'people', 'leaves', 'settings'];
      if (!quiet) { q('[data-lv-filters]').hidden = true; places.forEach(name => { if (name !== 'settings' || !settings) q('[data-lv-'+name+']').innerHTML = skeleton('Chargement des congés…'); }); }
      try {
        const next = await call('board', {year}, {signal:request.signal});
        if (dead || reading !== request) return;
        if (!Array.isArray(next.leaves) || !Array.isArray(next.to_answer) || !next.settings) throw Error('Réponse incomplète. Réessayez.');
        const kept = changed();
        data = next;
        if (!kept && !saving) settings = {...stored(), version:data.settings.version};
      } catch (error) {
        if (dead || reading !== request) return;
        reading = null;
        if (!quiet) places.forEach((name, index) => { if (name !== 'settings' || !settings) q('[data-lv-'+name+']').innerHTML = index ? '' : failed(leave.problem(error)); });
        return;
      }
      reading = null;
      const count = data.to_answer.length;
      q('[data-lv-count]').innerHTML = count ? ' <span class="badge amber">'+count+'</span>' : '';
      waiting.show(data.to_answer); filters(); show();
      q('[data-lv-people]').innerHTML = people();
      if (!saving && !q('[data-lv-settings]').contains(document.activeElement)) paintSettings();
      if (form) form.refresh();
      if (target) { waiting.reveal(target) || rows.reveal(target); target = 0; }
    }

    function entry(open) {
      const place = q('#lv-entry-card'), button = q('[data-lv-new]');
      place.hidden = !open; button.setAttribute('aria-expanded', String(open));
      if (!open) { form?.destroy(); form = null; q('[data-lv-ask]').innerHTML = ''; button.focus(); return; }
      form ||= leave.form(q('[data-lv-ask]'), {call, notice:options.notice, data:() => data, people:() => data.people.filter(row => row.id !== data.me), cancel:() => void leaveEntry(), changed:() => void load(true),
        saved:row => { const wanted = Number(row.from.slice(0, 4)); entry(false); if (wanted !== year) { year = wanted; address(); paintYears(); } person = status = ''; void load(true).then(() => rows.reveal(row.id)); }});
      form.focus();
    }

    /** Closes the entry, never while it is sent, and asks before dropping what was typed. */
    async function leaveEntry() {
      if (form?.busy()) return;
      if (form?.dirty() && !await (options.confirm || (spec => window.CrmConfirm.open(spec)))({title:'Abandonner cette saisie ?', message:'Ce congé n’est pas enregistré.', confirmLabel:'Abandonner', danger:true})) return;
      if (!dead && form && !form.busy()) entry(false);
    }

    host.addEventListener('click', event => {
      const control = event.target.closest('button');
      if (!control || control.disabled) return;
      if (control.matches('[data-lv-year]')) { year += Number(control.dataset.lvYear); address(); paintYears(); (q('[data-lv-year="'+control.dataset.lvYear+'"]:not(:disabled)') || q('[data-lv-year]:not(:disabled)'))?.focus(); void load(); }
      else if (control.matches('[data-lv-retry]')) void load();
      else if (control.matches('[data-lv-new]')) { if (!q('#lv-entry-card').hidden) void leaveEntry(); else if (data) entry(true); }
      else if (control.matches('[data-lv-add]')) { settings.events.push({id:'', label:'', days:''}); paintSettings(); q('[name="label-'+(settings.events.length - 1)+'"]')?.focus(); }
      else if (control.matches('[data-lv-remove]')) { settings.events.splice(Number(control.dataset.lvRemove), 1); paintSettings(); q('[data-lv-add]')?.focus(); }
    }, {signal:events.signal});
    host.addEventListener('input', event => {
      const input = event.target, event_ = input.closest('[data-lv-setup]') && /^(label|days)-(\d+)$/.exec(input.name);
      if (event_) settings.events[Number(event_[2])][event_[1]] = input.value;
      else if (input.name === 'allowance' && input.closest('[data-lv-setup]')) settings.allowance = input.value;
    }, {signal:events.signal});
    host.addEventListener('change', event => {
      const input = event.target;
      if (input.name === 'weekday') settings.weekdays = [...host.querySelectorAll('[data-lv-setup] [name="weekday"]:checked')].map(node => Number(node.value));
      else if (input.closest('[data-lv-filters]')) { if (input.name === 'person') person = input.value; else status = input.value; show(); }
    }, {signal:events.signal});
    host.addEventListener('submit', event => { if (event.target.matches('[data-lv-setup]')) { event.preventDefault(); void saveSettings(); } }, {signal:events.signal});
    paintYears();
    const ready = load();
    return {ready, reload:() => { if (![waiting, rows].some(view => view.busy() || view.dirty()) && !form?.busy() && !saving) return load(true); }, hasDraft:() => !!form?.dirty() || waiting.dirty() || rows.dirty() || changed(), destroy() { dead = true; events.abort(); reading?.abort(); waiting.destroy(); rows.destroy(); form?.destroy(); }};
  }
  window.TriplanNextLeavePage = {mount};
})();
