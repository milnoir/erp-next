/* « Paie des salariés › Réglages » (#1375): the payroll settings as the accountant gives them, each version with its start
   date (a month uses the one in force on its last day). Everything ships empty: no value, example or default is suggested
   here, and what is missing is named. A version an approved month uses is read only. Choices and labels come from the
   server (PayrollSettings::context()), which validates every value; the whole version is saved against the settings' version.
   An administrator records here the accountant's sign-off on a version and its test month (#1376), which opens the payslips. */
(() => {
  'use strict';
  const ACTION = 'triplan_next_payroll';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const copy = value => JSON.parse(JSON.stringify(value));
  const fullDay = value => value ? new Date(value+'T12:00:00').toLocaleDateString('fr-FR', {day:'numeric', month:'long', year:'numeric'}) : '';
  const monthLabel = value => new Date(value+'-15T12:00:00').toLocaleDateString('fr-FR', {month:'long', year:'numeric'});
  const messages = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Connexion impossible. Réessayez.',
    invalid:'Réponse invalide ou session expirée. Rechargez la page.', denied:'Accès à la paie des salariés refusé.', failed:'Réglages indisponibles. Réessayez.'};
  const saveMessages = {...messages, failed:'Enregistrement impossible.', uncertain:'Enregistrement non confirmé. Rechargez les réglages avant de réessayer.'};
  const YES_NO = {oui:'Oui', non:'Non'};
  const PARTS = ['cotisations', 'assiettes', 'deductions', 'bareme', 'arrondis'];
  const DEDUCTION = {libelle:'', taux:'', base:'', plafond_type:'', plafond:''}, BRACKET = {jusqua:'', taux:'', somme:''};

  function mount(host, options = {}) {
    const transport = () => options.transport || window.CrmNextTransport;
    const events = new AbortController(), on = (type, handler) => host.addEventListener(type, handler, {signal:events.signal});
    const q = selector => host.querySelector(selector);
    let data = null, failure = '', draft = null, sign = null, busy = '', error = '', dead = false;

    const field = path => path.split('.').reduce((value, key) => value[key], draft.values);
    const set = (path, value) => { const keys = path.split('.'), last = keys.pop(); keys.reduce((item, key) => item[key], draft.values)[last] = value; };

    const input = (label, path, attributes = 'inputmode="decimal"') => '<label class="field">'+esc(label)+'<input data-prs="'+path+'" autocomplete="off" '+attributes+' value="'+esc(field(path))+'"></label>';
    const options_ = (choices, value) => '<option value="">À renseigner</option>'+Object.entries(choices).map(([key, label]) => '<option value="'+key+'"'+(key === value ? ' selected' : '')+'>'+esc(label)+'</option>').join('');
    const select = (label, path, choices, wide = false) => '<label class="field'+(wide ? ' is-wide' : '')+'">'+esc(label)+'<select data-prs="'+path+'">'+options_(choices, field(path))+'</select></label>';
    const ceiling = path => select('Plafond', path+'.plafond_type', data.choix.plafonds)+(['assiette', 'montant'].includes(field(path+'.plafond_type')) ? input('Montant du plafond (MAD)', path+'.plafond') : '');
    const block = (title, body, note = '') => '<fieldset class="prs-block"><legend>'+esc(title)+'</legend>'+(note ? '<p class="tpp-muted">'+esc(note)+'</p>' : '')+body+'</fieldset>';

    function contributions() {
      return Object.entries(data.choix.cotisations).map(([code, label]) => block(label+', part salariale', '<div class="prs-fields">'
        +input('Taux (%)', 'cotisations.'+code+'.taux')+ceiling('cotisations.'+code)+select('Retirée avant l’impôt', 'cotisations.'+code+'.deductible', YES_NO)+'</div>')).join('');
    }

    function bases() {
      const levies = Object.entries(data.choix.prelevements);
      return block('Ce qui compte dans chaque calcul', '<div class="tpp-table-wrap"><table class="prs-bases"><thead><tr><th scope="col">Élément du brut</th>'+levies.map(([, label]) => '<th scope="col">'+esc(label)+'</th>').join('')+'</tr></thead><tbody>'
        +Object.entries(data.choix.elements).map(([item, label]) => '<tr><th scope="row">'+esc(label)+'</th>'+levies.map(([levy, name]) => '<td><label class="field"><span class="prs-cell-label">'+esc(name)+'</span><select data-prs="assiettes.'+item+'.'+levy+'" aria-label="'+esc(label+' : compte pour '+name)+'">'
          +options_(YES_NO, field('assiettes.'+item+'.'+levy))+'</select></label></td>').join('')+'</tr>').join('')+'</tbody></table></div>');
    }

    function deductions() {
      const rows = draft.values.deductions.mode === 'liste' ? draft.values.deductions.lignes : [];
      return block('Déductions avant impôt', '<div class="prs-fields">'+select('Déductions', 'deductions.mode', {aucune:'Aucune', liste:'Oui, à détailler'})+'</div>'
        +rows.map((row, index) => { const path = 'deductions.lignes.'+index; return '<div class="prs-row" role="group" aria-label="Déduction '+(index + 1)+'"><div class="prs-fields">'+input('Nom', path+'.libelle', 'maxlength="80"')+input('Taux (%)', path+'.taux')
          +select('Calculée sur', path+'.base', data.choix.bases, true)+ceiling(path)+'</div>'+remove('deduction', index, 'Retirer la déduction '+(index + 1))+'</div>'; }).join('')
        +(draft.values.deductions.mode === 'liste' ? add('deduction', 'Ajouter une déduction') : ''));
    }

    function scale() {
      const rows = draft.values.bareme.tranches, sum = draft.values.bareme.methode === 'somme';
      return block('Barème de l’impôt, par mois', '<div class="prs-fields">'+select('Méthode', 'bareme.methode', data.choix.methodes, true)+'</div>'
        +rows.map((row, index) => { const path = 'bareme.tranches.'+index, last = index === rows.length - 1; return '<div class="prs-row" role="group" aria-label="Tranche '+(index + 1)+'"><div class="prs-fields">'
          +(last ? '<p class="prs-last"><span>Tranche '+(index + 1)+'</span>Au-delà, sans maximum</p>' : input('Tranche '+(index + 1)+' : jusqu’à (MAD)', path+'.jusqua'))+input('Taux (%)', path+'.taux')+(sum ? input('Somme à déduire (MAD)', path+'.somme') : '')+'</div>'
          +remove('bracket', index, 'Retirer la tranche '+(index + 1))+'</div>'; }).join('')+add('bracket', 'Ajouter une tranche'));
    }

    const remove = (kind, index, label) => '<button type="button" class="button icon-only compact" data-prs-remove="'+kind+'" data-index="'+index+'" aria-label="'+esc(label)+'">'+icon('xmark')+'</button>';
    const add = (kind, label) => '<button type="button" class="button" data-prs-add="'+kind+'">'+icon('plus')+'<span>'+label+'</span></button>';

    function form() {
      const current = data.versions.find(row => row.id === draft.id), locked = !!current?.mois_valides.length, missing = current?.manquants || [];
      return '<form class="prs-form" data-prs-form novalidate><h3>'+(draft.id ? 'Réglages à partir du '+esc(fullDay(current?.debut || draft.start)) : 'Nouveaux réglages')+'</h3>'
        +(draft.from ? '<p class="tpp-muted">Valeurs reprises des réglages du '+esc(fullDay(draft.from))+' : corrigez ce qui change.</p>' : '')
        +(locked ? '<p class="al-notice">'+icon('lock')+' Utilisés par une paie validée ('+esc(current.mois_valides.map(monthLabel).join(', '))+') : ils ne changent plus. Créez de nouveaux réglages pour la suite.</p>' : '')
        +(missing.length ? '<details class="prs-missing"><summary>'+missing.length+(missing.length > 1 ? ' valeurs manquantes' : ' valeur manquante')+'</summary><ul>'+missing.map(name => '<li>'+esc(name)+'</li>').join('')+'</ul></details>' : '')
        +'<fieldset class="prs-all"'+(locked || busy ? ' disabled' : '')+'><legend class="visually-hidden">Valeurs</legend>'
        +block('Début', '<div class="prs-fields"><label class="field">En vigueur à partir du<input type="date" data-prs-start value="'+esc(draft.start)+'"></label></div>', 'Un mois utilise les réglages en vigueur son dernier jour.')
        +contributions()+bases()+deductions()+scale()
        +block('Arrondis', '<div class="prs-fields is-long">'+Object.entries(data.choix.arrondis).map(([step, label]) => select(label, 'arrondis.'+step, data.choix.modes)).join('')+'</div>')
        +'</fieldset>'+(error ? '<p class="al-notice is-error" role="alert">'+esc(error)+'</p>' : '')
        +'<div class="al-actions">'+(locked ? '' : '<button type="submit" class="button primary"'+(busy ? ' disabled' : '')+'>'+icon('check')+'<span>'+(busy === 'save' ? 'Enregistrement…' : 'Enregistrer les réglages')+'</span></button>')
        +'<button type="button" class="button" data-prs-cancel'+(busy ? ' disabled' : '')+'>'+(locked ? 'Retour' : 'Annuler')+'</button></div></form>';
    }

    // The accountant's sign-off (RH-17): said to finance, recorded and withdrawn by an administrator.
    function signOff(row) {
      if (row.manquants.length) return '';
      if (row.accord) return '<p class="prs-accord is-given">'+icon('circle-check')+'<span>Approuvés par '+esc(row.accord.comptable)+' le '+esc(fullDay(row.accord.date))+', mois de test : '+esc(monthLabel(row.accord.mois_test))+'. Les bulletins de paie sont ouverts.</span>'
        +(data.peut_noter_accord ? '<button type="button" class="button compact" data-prs-withdraw="'+esc(row.id)+'"'+(busy ? ' disabled' : '')+'>Retirer l’accord</button>' : '')+'</p>';
      if (sign?.id !== row.id) return '<p class="prs-accord">'+icon('flask')+'<span>Sans accord du comptable : mois de test, aucun bulletin de paie.</span>'
        +(data.peut_noter_accord ? '<button type="button" class="button compact" data-prs-sign="'+esc(row.id)+'">Noter l’accord</button>' : '<small>Un administrateur note l’accord.</small>')+'</p>';
      const off = busy ? ' disabled' : '';
      return '<form class="prs-sign" data-prs-sign-form novalidate aria-label="Accord du comptable"><div class="prs-fields"><label class="field">Nom du comptable<input name="accountant" maxlength="80" autocomplete="off" value="'+esc(sign.accountant)+'"'+off+'></label>'
        +'<label class="field">Date de l’accord<input type="date" name="date" value="'+esc(sign.date)+'"'+off+'></label><label class="field">Mois de test vérifié<select name="month"'+off+'><option value="">À choisir</option>'
        +row.mois_test.map(month => '<option value="'+month+'"'+(month === sign.month ? ' selected' : '')+'>'+esc(monthLabel(month))+'</option>').join('')+'</select></label></div>'
        +(error ? '<p class="al-notice is-error" role="alert">'+esc(error)+'</p>' : '')
        +'<div class="al-actions"><button type="submit" class="button primary"'+off+'>'+icon('check')+'<span>'+(busy === 'sign' ? 'Enregistrement…' : 'Enregistrer l’accord')+'</span></button><button type="button" class="button" data-prs-sign-cancel'+off+'>Annuler</button></div></form>';
    }

    function versions() {
      const rows = [...data.versions].reverse().map(row => {
        const locked = row.mois_valides.length, count = row.manquants.length;
        const state = count ? '<span class="badge psp-badge is-blocked">'+icon('triangle-exclamation')+count+(count > 1 ? ' valeurs manquantes' : ' valeur manquante')+'</span>' : '<span class="badge psp-badge is-paid">'+icon('circle-check')+'Complets</span>';
        return '<li><div class="prs-version"><strong>À partir du '+esc(fullDay(row.debut))+'</strong><small>'+(locked ? icon('lock')+' Utilisés en '+esc(row.mois_valides.map(monthLabel).join(', ')) : row.modifie_par ? 'Modifiés par '+esc(row.modifie_par) : '')+'</small></div>'+state
          +'<div class="al-actions"><button type="button" class="button compact" data-prs-edit="'+esc(row.id)+'">'+(locked ? 'Voir' : 'Modifier')+'</button>'
          +(locked ? '' : '<button type="button" class="button icon-only compact" data-prs-delete="'+esc(row.id)+'" aria-label="Supprimer les réglages du '+esc(fullDay(row.debut))+'"'+(busy ? ' disabled' : '')+'>'+icon('trash')+'</button>')+'</div>'+signOff(row)+'</li>';
      }).join('');
      return (rows ? '<ul class="prs-versions">'+rows+'</ul>' : '<p class="tpp-muted psp-empty">Aucun réglage. Les taux et les règles viennent du comptable.</p>')
        +(error && !sign ? '<p class="al-notice is-error" role="alert">'+esc(error)+' <button type="button" class="button compact" data-prs-reload>Recharger</button></p>' : '')
        +'<div class="al-actions"><button type="button" class="button" data-prs-new>'+icon('plus')+'<span>Nouveaux réglages</span></button></div>';
    }

    function paint(focus = '') {
      if (dead) return;
      const active = document.activeElement, key = focus || (host.contains(active) && active.dataset.prs ? '[data-prs="'+active.dataset.prs+'"]' : '');
      host.innerHTML = '<section class="card al-card prs-card" aria-labelledby="prs-title"'+(!data && !failure ? ' aria-busy="true"' : '')+'><div class="al-card-head"><h2 id="prs-title">Réglages de paie</h2>'
        +'<button type="button" class="button icon-only" data-prs-close aria-label="Fermer les réglages">'+icon('xmark')+'</button></div>'
        +(failure ? '<p class="al-notice is-error" role="alert">'+esc(failure)+' <button type="button" class="button compact" data-prs-reload>Réessayer</button></p>' : !data ? '<p class="al-loading">Chargement des réglages…</p>' : draft ? form() : versions())+'</section>';
      if (key) q(key)?.focus({preventScroll:!focus});
    }

    const valid = next => { if (!Array.isArray(next.versions) || !next.choix || typeof next.version !== 'string') throw Error('Réponse incomplète.'); return next; };

    async function load() {
      data = null; failure = ''; error = ''; sign = null; paint();
      try { const next = valid(await transport().read(ACTION, {operation:'settings'}, undefined, 'POST', {object:true, messages, timeout:30000})); if (dead) return; data = next; }
      catch (reason) { if (dead) return; failure = reason.message || messages.failed; }
      paint();
    }

    async function write(operation, values, success) {
      busy = {save_settings:'save', sign_off:'sign'}[operation] || operation; error = ''; paint();
      try {
        const next = valid(await transport().read(ACTION, {operation, version:data.version, ...values}, undefined, 'POST', {write:true, object:true, messages:saveMessages, timeout:30000}));
        if (dead) return;
        data = next; draft = null; sign = null; options.notice?.(success); options.saved?.();
      } catch (reason) { if (dead) return; error = reason.message || saveMessages.failed; }
      busy = ''; paint(draft ? '' : sign ? '[data-prs-sign-form] [name="accountant"]' : '[data-prs-new]');
      if (error) q('[role="alert"]')?.scrollIntoView?.({block:'nearest'});
    }

    // New settings start from the latest version's values, or empty; only their date is left to fill.
    function edit(id) {
      const from = id ? data.versions.find(row => row.id === id) : data.versions.at(-1);
      draft = {id:id || '', start:id ? from.debut : '', from:!id && from ? from.debut : '', values:copy(Object.fromEntries(PARTS.map(part => [part, (from || data.vide)[part]])))};
      if (!draft.values.bareme.tranches.length) draft.values.bareme.tranches.push({...BRACKET});
      error = ''; sign = null; paint('[data-prs-start]');
    }

    // The scale's last bracket has no maximum: what was typed there is dropped once it is last.
    function values() {
      const next = copy(draft.values), rows = next.bareme.tranches.filter((row, index, all) => all.length > 1 || row.taux !== '' || row.somme !== '');
      if (rows.length) rows.at(-1).jusqua = '';
      next.bareme.tranches = rows;
      return JSON.stringify(next);
    }

    on('click', event => {
      const control = event.target.closest('button');
      if (!control || control.disabled) return;
      if (control.matches('[data-prs-close]')) options.close?.();
      else if (control.matches('[data-prs-reload]')) void load();
      else if (control.matches('[data-prs-new]')) edit('');
      else if (control.matches('[data-prs-edit]')) edit(control.dataset.prsEdit);
      else if (control.matches('[data-prs-cancel]')) { draft = null; error = ''; paint('[data-prs-new]'); }
      else if (control.matches('[data-prs-sign]')) { sign = {id:control.dataset.prsSign, accountant:'', date:'', month:''}; error = ''; paint('[data-prs-sign-form] [name="accountant"]'); }
      else if (control.matches('[data-prs-sign-cancel]')) { const id = sign.id; sign = null; error = ''; paint('[data-prs-sign="'+id+'"]'); }
      else if (control.matches('[data-prs-withdraw]')) {
        const row = data.versions.find(item => item.id === control.dataset.prsWithdraw);
        void Promise.resolve(options.confirm({title:'Retirer l’accord du comptable', message:'Les bulletins de paie des mois validés avec ces réglages ne seront plus accessibles, ni aux employés ni à la finance.', confirmLabel:'Retirer l’accord', danger:true,
          details:[{label:'En vigueur à partir du', value:fullDay(row.debut)}, {label:'Comptable', value:row.accord.comptable}]})).then(accepted => { if (accepted) void write('withdraw_sign_off', {id:row.id}, 'Accord retiré.'); });
      } else if (control.matches('[data-prs-add]')) {
        const rows = control.dataset.prsAdd === 'bracket' ? draft.values.bareme.tranches : draft.values.deductions.lignes;
        rows.push({...(control.dataset.prsAdd === 'bracket' ? BRACKET : DEDUCTION)});
        paint(control.dataset.prsAdd === 'bracket' ? '[data-prs="bareme.tranches.'+Math.max(0, rows.length - 2)+'.jusqua"]' : '[data-prs="deductions.lignes.'+(rows.length - 1)+'.libelle"]');
      } else if (control.matches('[data-prs-remove]')) {
        const bracket = control.dataset.prsRemove === 'bracket';
        (bracket ? draft.values.bareme.tranches : draft.values.deductions.lignes).splice(Number(control.dataset.index), 1);
        paint('[data-prs-add="'+control.dataset.prsRemove+'"]');
      } else if (control.matches('[data-prs-delete]')) {
        const row = data.versions.find(item => item.id === control.dataset.prsDelete);
        void Promise.resolve(options.confirm({title:'Supprimer ces réglages', message:'Les paies non validées utiliseront les réglages précédents, s’il y en a.', confirmLabel:'Supprimer', danger:true, details:[{label:'En vigueur à partir du', value:fullDay(row.debut)}]}))
          .then(accepted => { if (accepted) void write('delete_settings', {id:row.id}, 'Réglages supprimés.'); });
      }
    });
    on('input', event => {
      const control = event.target;
      if (control.closest('[data-prs-sign-form]')) sign[control.name] = control.value;
      else if (control.matches('[data-prs-start]')) draft.start = control.value;
      else if (control.dataset.prs) set(control.dataset.prs, control.value);
    });
    on('change', event => {
      if (event.target.closest('[data-prs-sign-form]')) { sign[event.target.name] = event.target.value; return; }
      const path = event.target.dataset.prs || '';
      if (event.target.tagName !== 'SELECT' || !path) return;
      set(path, event.target.value);
      // These choices add or remove fields.
      if (/(\.plafond_type|^deductions\.mode|^bareme\.methode)$/.test(path)) {
        if (path === 'deductions.mode' && event.target.value === 'liste' && !draft.values.deductions.lignes.length) draft.values.deductions.lignes.push({...DEDUCTION});
        paint();
      }
    });
    on('submit', event => {
      event.preventDefault();
      if (busy) return;
      if (event.target.matches('[data-prs-sign-form]')) void write('sign_off', {...sign}, 'Accord du comptable enregistré.');
      else void write('save_settings', {id:draft.id, start:draft.start, values:values()}, 'Réglages enregistrés.');
    });

    void load();
    return {destroy() { dead = true; events.abort(); }};
  }

  window.TriplanNextPayrollSettings = {mount};
})();
