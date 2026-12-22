/* The « Congés » card of an employee file (#1377), administrators only: the person's counted weekdays, own yearly
   allowance and starting balance, then for the last, current and next year the allowance (computed, or fixed by hand) and
   the days carried from the year before. Kept apart from the file's own data: triplan_next_leave reads and saves it with
   its own version. The card stays hidden for someone without leave (accompagnateur only). */
(() => {
  'use strict';
  function mount(host, {id, transport, notice, onChange} = {}) {
    const leave = window.TriplanNextLeave, {esc, icon, number, days, shortDay, skeleton, failed} = leave.view, call = leave.client(transport);
    const WEEKDAYS = {1:'Lundi', 2:'Mardi', 3:'Mercredi', 4:'Jeudi', 5:'Vendredi', 6:'Samedi', 7:'Dimanche'};
    const events = new AbortController(), body = host.querySelector('[data-leave-body]'), pen = host.querySelector('[data-leave-edit]');
    let current = String(id), data = null, reading = null, draft = null, cell = null, busy = false, error = '', dead = false;
    const names = list => list.map(value => WEEKDAYS[value].slice(0, 3).toLocaleLowerCase('fr')+'.').join(', ');
    const q = selector => body.querySelector(selector), editable = () => data?.canEdit === true && !busy;

    function facts() {
      const rows = [['Jours décomptés', data.weekdays.length ? names(data.weekdays) : data.general_weekdays.length ? names(data.general_weekdays)+' (réglage général)' : 'À régler'],
        ['Jours par an', data.allowance !== null ? days(data.allowance) : data.freelance ? days(0)+' (contrat Freelance)' : data.general_allowance !== null ? days(data.general_allowance)+' (réglage général)' : 'À régler'],
        ['Solde de départ', data.start ? days(data.start.days)+' au '+shortDay(data.start.date) : 'Non saisi']];
      return '<dl class="identity-read workspace-facts">'+rows.map(([label, value]) => '<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>';
    }
    function settingsForm() {
      const off = busy ? ' disabled' : '';
      return '<form class="employee-edit-form" data-leave-form="person" novalidate><fieldset class="lv-days employee-wide"><legend>Jours décomptés</legend><div>'+Object.entries(WEEKDAYS).map(([value, label]) => '<label class="al-check"><input type="checkbox" name="weekday" value="'+value+'"'+(draft.weekdays.includes(Number(value)) ? ' checked' : '')+off+'>'+label+'</label>').join('')+'</div><p class="employee-hint">Aucun jour coché : réglage général'+(data.general_weekdays.length ? ' ('+esc(names(data.general_weekdays))+')' : '')+'.</p></fieldset>'
        +'<label class="employee-field"><span>Jours par an</span><input name="allowance" inputmode="decimal" autocomplete="off" maxlength="6" value="'+esc(draft.allowance)+'" placeholder="'+(data.freelance ? '0' : data.general_allowance === null ? 'Réglage général' : esc(number(data.general_allowance)))+'"'+off+'></label>'
        +'<label class="employee-field"><span>Solde de départ (jours restants)</span><input name="start_days" inputmode="text" autocomplete="off" maxlength="7" value="'+esc(draft.start_days)+'"'+off+'></label>'
        +'<label class="employee-field"><span>Solde de départ : à la date du</span><input type="date" name="start_date" value="'+esc(draft.start_date)+'"'+off+'></label>'
        +'<p class="employee-hint employee-wide">Le solde de départ compte les congés à partir de cette date et remplace le droit de cette année-là.</p>'
        +(error ? '<p class="employee-error employee-wide" role="alert">'+esc(error)+'</p>' : '')+buttons()+'</form>';
    }
    const buttons = () => '<div class="lv-actions employee-wide"><button type="button" class="button" data-leave-cancel'+(busy ? ' disabled' : '')+'>Annuler</button><button type="submit" class="button primary"'+(busy ? ' disabled' : '')+'>'+icon('check')+(busy ? 'Enregistrement…' : 'Enregistrer')+'</button></div>';

    function years() {
      const change = (row, field, label) => editable() && !draft && !cell ? '<button type="button" class="icon-button" data-leave-cell="'+field+'" data-leave-year="'+row.year+'" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+icon('pen')+'</button>' : '';
      return '<ul class="lv-years">'+data.years.map(row => {
        const a = row.allowance, right = row.start ? 'Solde de départ : '+days(row.start.days) : a.days === null ? 'Droit à régler' : 'Droit : '+days(a.days)+(a.source === 'manual' ? ' (fixé à la main)' : a.source === 'freelance' ? ' (contrat Freelance)' : a.months < 12 ? ' ('+a.months+' mois sur 12)' : '');
        const carry = row.start ? '' : row.carry !== null ? 'Reportés de '+(row.year - 1)+' : '+days(row.carry)+(row.carry !== row.carry_chosen ? ' ('+number(row.carry_chosen)+' choisis, mais des congés les ont pris depuis)' : '') : row.carry_open && (row.carry_range[0] || row.carry_range[1]) ? 'Report de '+(row.year - 1)+' à choisir' : '';
        const editing = cell?.year === row.year;
        return '<li><div class="lv-line"><strong>'+row.year+'</strong><span class="lv-balance">'+(row.balance === null ? 'Solde à régler' : 'Solde : '+esc(days(row.balance)))+'</span></div>'
          +'<p class="lv-fact">'+esc(right)+(row.start ? '' : change(row, 'allowance', 'Fixer le droit '+row.year))+'</p>'+(carry || row.carry_open ? '<p class="lv-fact">'+esc(carry || 'Rien à reporter de '+(row.year - 1))+(row.carry_open && (carry || row.carry_range[0] || row.carry_range[1]) ? change(row, 'carry', 'Choisir le report de '+(row.year - 1)) : '')+'</p>' : '')
          +'<p class="lv-fact">Pris ou approuvés : '+esc(days(row.used))+(row.pending ? ' · en attente : '+esc(days(row.pending)) : '')+'</p>'
          +(editing ? '<form class="lv-cell" data-leave-form="cell" novalidate><label class="employee-field"><span>'+(cell.field === 'carry' ? 'Jours reportés de '+(row.year - 1)+' (de '+esc(number(row.carry_range[0]))+' à '+esc(number(row.carry_range[1]))+')' : 'Droit '+row.year+' (vide : calcul automatique)')+'</span><input name="days" inputmode="'+(cell.field === 'carry' && row.carry_range[0] < 0 ? 'text' : 'decimal')+'" autocomplete="off" maxlength="7" value="'+esc(cell.days)+'"'+(busy ? ' disabled' : '')+'></label>'+(error ? '<p class="employee-error" role="alert">'+esc(error)+'</p>' : '')+buttons()+'</form>' : '')+'</li>'; }).join('')+'</ul>';
    }

    function paint() {
      if (dead) return;
      host.hidden = data?.office === false;
      pen.hidden = !data || !!draft || data.canEdit !== true; pen.disabled = busy || !!cell;
      if (!data) return;
      const focus = body.contains(document.activeElement) ? document.activeElement.name : '';
      body.innerHTML = (draft ? settingsForm() : facts()+years())+(data.updated_label && !draft ? '<p class="employee-hint">Modifié le '+esc(data.updated_label)+'</p>' : '');
      if (focus) q('[name="'+focus+'"]')?.focus({preventScroll:true});
      onChange?.();
    }
    async function read(quiet = false) {
      reading?.abort();
      const request = reading = new AbortController();
      if (!quiet) { data = null; host.hidden = false; pen.hidden = true; body.innerHTML = skeleton('Chargement des congés…'); }
      try { const next = await call('person', {user_id:current}, {signal:request.signal}); if (dead || reading !== request) return; if (!Array.isArray(next.years)) throw Error('Réponse incomplète. Réessayez.'); reading = null; if (draft || cell || busy) return; data = next; paint(); }
      catch (failure) { if (dead || reading !== request) return; reading = null; if (!quiet) body.innerHTML = failed(leave.problem(failure)); }
    }
    async function save(operation, values, message) {
      if (busy) return;
      busy = true; error = ''; paint();
      try { const next = await call(operation, {user_id:current, version:data.version, ...values}, {write:true}); if (dead) return; data = next; draft = cell = null; busy = false; paint(); notice?.(message); pen.focus({preventScroll:true}); }
      catch (failure) { if (dead) return; busy = false; error = leave.problem(failure); paint(); }
    }

    pen.addEventListener('click', () => { if (!editable() || cell) return; error = ''; draft = {weekdays:[...data.weekdays], allowance:data.allowance === null ? '' : number(data.allowance), start_days:data.start ? number(data.start.days) : '', start_date:data.start?.date || ''}; paint(); q('input')?.focus(); }, {signal:events.signal});
    body.addEventListener('click', event => {
      const control = event.target.closest('button');
      if (!control || control.disabled) return;
      if (control.matches('[data-lv-retry]')) void read();
      else if (control.matches('[data-leave-cancel]')) { const was = cell; draft = cell = null; error = ''; paint(); (was ? q('[data-leave-cell="'+was.field+'"][data-leave-year="'+was.year+'"]') : pen)?.focus(); }
      else if (control.matches('[data-leave-cell]')) { const row = data.years.find(item => item.year === Number(control.dataset.leaveYear)), field = control.dataset.leaveCell, value = field === 'carry' ? row.carry_chosen : row.allowance.source === 'manual' ? row.allowance.days : null;
        error = ''; cell = {year:row.year, field, days:value === null ? '' : number(value)}; paint(); q('[name="days"]')?.focus(); }
    }, {signal:events.signal});
    body.addEventListener('input', event => { const input = event.target; if (cell && input.name === 'days') cell.days = input.value; else if (draft && input.name === 'weekday') draft.weekdays = [...body.querySelectorAll('[name="weekday"]:checked')].map(node => Number(node.value)); else if (draft && input.name in draft) draft[input.name] = input.value; }, {signal:events.signal});
    body.addEventListener('submit', event => {
      event.preventDefault();
      if (draft) void save('save_person', {values:{...draft}}, 'Congés de la fiche enregistrés.');
      else if (cell) void save(cell.field === 'carry' ? 'save_carry' : 'save_allowance', {year:cell.year, days:cell.days}, cell.field === 'carry' ? 'Report enregistré.' : 'Droit enregistré.');
    }, {signal:events.signal});
    void read();
    return {sync(record) { if (record && String(record.id) !== current) { current = String(record.id); draft = cell = null; void read(); } }, heartbeat:() => read(true), hasDraft:() => !!draft || !!cell, busy:() => busy, destroy() { if (busy) return false; dead = true; reading?.abort(); events.abort(); return true; }};
  }
  const render = () => '<section class="card lv-card" data-leave-card><div class="card-heading"><h3>Congés</h3><button type="button" class="icon-button" data-leave-edit aria-label="Modifier les congés" title="Modifier les congés" hidden><i class="fa-solid fa-pen" aria-hidden="true"></i></button></div><div data-leave-body></div></section>';
  window.TriplanNextLeaveCard = {render, mount};
})();
