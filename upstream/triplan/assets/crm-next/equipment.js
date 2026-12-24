/* Triplan's equipment (#1587): what « RH › Matériel » (equipment-page.js, equipment-record.js), « Mon matériel »
   (my-equipment-page.js) and the « Matériel » card of an employee file (card() below) share: the calls to
   triplan_next_equipment, an object's state and the forms in the shared dialog. The server decides everything: who may do
   what with each object (`can`), when it changes hands and what is late. Every change names the version it read; when someone
   else changed the object first, the server says who (409). */
(() => {
  'use strict';
  const ACTION = 'triplan_next_equipment';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const day = value => value ? new Date(value.slice(0, 10)+'T12:00:00').toLocaleDateString('fr-FR', {day:'numeric', month:'short', year:'numeric'}) : '';
  const messages = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Connexion impossible. Réessayez.',
    invalid:'Réponse invalide ou session expirée. Rechargez la page.', denied:'Accès au matériel refusé.', failed:'Matériel indisponible. Réessayez.', incomplete:'Réponse incomplète. Réessayez.'};
  const writeMessages = {...messages, failed:'Enregistrement impossible.', uncertain:'Enregistrement non confirmé. Vérifiez l’objet avant de réessayer.'};

  /** call(operation, values, {write, file, signal}): the details of an object travel as one JSON text. */
  function client(transport) {
    return async (operation, values = {}, {write = false, file = null, signal} = {}) => {
      const input = {operation, ...values};
      if (input.values && typeof input.values === 'object') input.values = JSON.stringify(input.values);
      let body = input;
      if (file) { body = new FormData(); Object.entries(input).forEach(([key, value]) => body.set(key, String(value))); body.set('file', file, file.name); }
      return (transport || window.CrmNextTransport).read(ACTION, body, signal, 'POST', {write, object:true, messages:write ? writeMessages : messages, timeout:60000});
    };
  }
  const problem = error => error.name === 'AbortError' ? 'Délai dépassé. Réessayez.' : (error.message || messages.failed);
  const uuid = () => crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');

  // ── what an object says ──────────────────────────────────────────────────
  const TONES = {remis:'confirmed', a_confirmer:'pending', en_retard:'canceled', panne:'canceled', perdu:'canceled'};
  /** Its state; a late return is also said beside another state. */
  const states = row => [{label:row.status_label, tone:TONES[row.status] || ''}, ...(row.late && row.status !== 'en_retard' ? [{label:'En retard', tone:'canceled'}] : [])];
  const badges = row => states(row).map(({label, tone}) => '<span class="status-cell '+tone+'">'+esc(label)+'</span>').join(' ');
  const about = row => [row.brand, row.serial ? 'N° de série '+row.serial : ''].filter(Boolean).join(' · ');
  const dueText = row => row.due ? 'À rendre le '+day(row.due) : 'Sans date de retour';

  // ── the forms, in the shared dialog ──────────────────────────────────────
  /** The shared picker chooses a date but cannot take one away: the cross does. */
  const dateField = (name, label, value, more = '') => '<div class="eq-date"><label class="field">'+label+'<input type="date" name="'+name+'" value="'+esc(value)+'"'+more+'></label><button type="button" class="icon-button" data-eq-clear="'+name+'" aria-label="Effacer la date" title="Effacer la date">'+icon('xmark')+'</button></div>';
  /**
   * A form in the shared dialog. submit(values) saves; the dialog closes on its answer and resolves with it, or with null when
   * closed without saving. A form with something typed asks before it closes. `once`: after an unclear answer the values stay
   * locked, so a retry can only repeat the same entry (its uuid makes it safe). failed() runs after a refusal, behind the form,
   * and answers with the object read again: when it had changed, moved(it) lets the next try start from it, or says why not.
   */
  function dialog({title, body, action, modal, confirm, check = () => '', submit, failed, version = '', moved, once = false}) {
    return new Promise(resolve => {
      const shell = document.getElementById('modal'), form = document.createElement('form'), listeners = new AbortController();
      let busy = false, locked = false, saved = null, sent = null;
      form.className = 'eq-form'; form.noValidate = true;
      form.innerHTML = body+'<p class="form-error" role="alert" hidden></p><div class="dialog-actions"><button type="button" class="button" data-eq-dismiss>Annuler</button><button type="submit" class="button primary" data-eq-save></button></div>';
      const alert = form.querySelector('[role="alert"]'), save = form.querySelector('[data-eq-save]'), fields = [...form.querySelectorAll('input,select,textarea')];
      const values = () => Object.fromEntries(fields.map(field => [field.name, field.value.trim()])), before = JSON.stringify(values());
      const say = message => { alert.hidden = !message; alert.textContent = message; };
      function paint() {
        fields.forEach(field => { field.disabled = busy || locked; });
        form.querySelectorAll('[data-eq-clear]').forEach(button => { button.hidden = !form.elements[button.dataset.eqClear].value; button.disabled = busy || locked; });
        save.disabled = busy; save.setAttribute('aria-busy', String(busy)); save.textContent = busy ? 'Enregistrement…' : locked ? 'Réessayer' : action;
        window.PrototypeControls?.enhance(form);
      }
      async function close(force) {
        if (busy) return;
        if (!force && JSON.stringify(values()) !== before && !await confirm?.({title:'Abandonner la saisie ?', message:'Les valeurs saisies seront perdues.', cancelLabel:'Continuer la saisie', confirmLabel:'Abandonner', danger:true})) return;
        listeners.abort(); if (shell.open) shell.close(); resolve(saved);
      }
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (busy) return;
        sent = locked ? sent : values();
        const wrong = check(sent); say(wrong);
        if (wrong) return;
        busy = true; paint();
        try { saved = await submit(sent, version); busy = false; await close(true); }
        catch (error) {
          busy = false; locked = once && !!error.uncertain; paint(); say(problem(error)); alert.scrollIntoView?.({block:'nearest'});
          const next = await failed?.(error);
          if (busy || saved || !next || !version || next.version === version) return;
          const more = moved?.(next);
          if (more) say(problem(error)+' '+more); else version = next.version;
        }
      });
      form.addEventListener('change', event => { if (event.target.type === 'date') paint(); });
      form.addEventListener('click', event => {
        const button = event.target.closest('[data-eq-clear]'), field = button && form.elements[button.dataset.eqClear];
        if (field) { field.value = ''; field.dispatchEvent(new Event('change', {bubbles:true})); (field.parentElement.querySelector('.date-trigger') || field).focus({preventScroll:true}); }
      });
      form.querySelector('[data-eq-dismiss]').addEventListener('click', () => void close(false));
      shell.addEventListener('cancel', event => { event.preventDefault(); void close(false); }, {signal:listeners.signal});
      shell.addEventListener('click', event => { if (event.target.closest('[data-action="close-modal"]')) { event.preventDefault(); event.stopImmediatePropagation(); void close(false); } }, {capture:true, signal:listeners.signal});
      shell.addEventListener('close', () => { if (!listeners.signal.aborted) { listeners.abort(); resolve(saved); } }, {signal:listeners.signal});
      modal(title, form); paint();
      (form.querySelector('.choice-control button:not(:disabled)') || fields[0])?.focus({preventScroll:true});
    });
  }

  /** Adds an object (row = null) or corrects its details. The purchase is there for administrators only. */
  function details({row = null, types = [], administrator = false, call, ...shell}) {
    const id = uuid(), purchase = row?.purchase || {};
    const field = (name, label, value, more = '') => '<label class="field">'+label+'<input name="'+name+'" autocomplete="off" value="'+esc(value)+'"'+more+'></label>';
    return dialog({...shell, once:!row, version:row?.version,
      // Saved over the change just read, these details would erase it: the form must be opened again.
      moved:() => 'Fermez cette fenêtre et rouvrez-la pour partir des détails à jour.', title:row ? 'Modifier '+row.label : 'Ajouter un objet', action:row ? 'Enregistrer' : 'Ajouter',
      body:'<div class="field-grid">'+field('type', 'Type d’objet', row?.type || '', ' list="eq-types" maxlength="60" required')+field('number', 'Numéro', row ? row.number : '', ' inputmode="numeric" maxlength="4" placeholder="Le suivant"')
        +field('brand', 'Marque', row?.brand || '', ' maxlength="100"')+field('serial', 'Numéro de série', row?.serial || '', ' maxlength="100"')
        +(administrator ? dateField('bought_on', 'Acheté le', purchase.date || '')+field('price', 'Prix d’achat (MAD)', purchase.price == null ? '' : String(purchase.price).replace('.', ','), ' inputmode="decimal" maxlength="12"') : '')
        +'</div><datalist id="eq-types">'+types.map(type => '<option value="'+esc(type)+'"></option>').join('')+'</datalist><label class="field">Note<textarea name="note" rows="2" maxlength="500">'+esc(row?.note || '')+'</textarea></label>'
        +(administrator ? '<p class="field-hint">Seuls les administrateurs voient la date et le prix d’achat.</p>' : ''),
      check:values => !values.type ? 'Indiquez le type d’objet.' : values.number && !/^\d{1,4}$/.test(values.number) ? 'Numéro : un nombre de 1 à 9999.' : '',
      // Another type without another number: the server gives the next number of that type.
      submit:(values, version) => call(row ? 'edit' : 'create', {...(row ? {equipment_id:row.id, version} : {uuid:id}), values:row && values.type !== row.type && values.number === String(row.number) ? {...values, number:''} : values}, {write:true})});
  }

  const choices = (people, me) => '<option value="">Choisir…</option>'+people.map(person => '<option value="'+esc(person.id)+'">'+esc(person.name)+(Number(person.id) === Number(me) ? ' (moi)' : '')+'</option>').join('');
  const dueField = (value, today) => dateField('due', 'Retour prévu le (facultatif)', value, ' min="'+esc(today)+'"');

  /** An organiser or an administrator hands the object to someone. */
  function give({row, people, today, me, call, ...shell}) {
    const others = people.filter(person => person.id !== row.holder?.id);
    return dialog({...shell, version:row.version, title:'Remettre '+row.label, action:'Remettre', body:'<div class="field-grid"><label class="field">À qui<select name="to" required>'+choices(others, me)+'</select></label>'+dueField('', today)+'</div><p class="field-hint">L’objet passe à son nom quand la personne confirme l’avoir reçu.</p>',
      check:values => values.to ? '' : 'Choisissez une personne.', submit:(values, version) => call('offer', {equipment_id:row.id, version, ...values}, {write:true})});
  }
  /** The holder passes the object to a colleague. */
  function pass({row, people, call, ...shell}) {
    return dialog({...shell, version:row.version, title:'Passer '+row.label, action:'Passer', body:'<label class="field">À quel collègue<select name="to" required>'+choices(people)+'</select></label><p class="field-hint">L’objet reste à votre nom jusqu’à ce que votre collègue confirme.'+(row.due ? ' Il est toujours à rendre le '+esc(day(row.due))+'.' : '')+'</p>',
      check:values => values.to ? '' : 'Choisissez un collègue.', submit:(values, version) => call('pass', {equipment_id:row.id, version, ...values}, {write:true})});
  }
  function due({row, today, call, ...shell}) {
    return dialog({...shell, version:row.version, title:'Date de retour de '+row.label, action:'Enregistrer', body:dueField(row.due >= today ? row.due : '', today)+'<p class="field-hint">Vide : la personne garde l’objet. Après la date, elle reçoit un seul rappel.</p>', submit:(values, version) => call('due', {equipment_id:row.id, version, ...values}, {write:true})});
  }
  const STATES = {panne:['Noter une panne', row => row.holder ? row.holder.name+' garde l’objet jusqu’à son retour au bureau.' : ''], perdu:['Noter une perte', row => row.holder ? 'L’objet n’est plus au nom de '+row.holder.name+'. L’historique garde qui l’avait.' : ''], retire:['Retirer de l’inventaire', () => 'L’objet garde son numéro et son historique.']};
  /** Broken, lost or removed: always with the reason. */
  function state({row, value, call, ...shell}) {
    const [title, hint] = STATES[value], text = hint(row);
    return dialog({...shell, version:row.version, title:title+' : '+row.label, action:'Enregistrer', body:'<label class="field">Motif<textarea name="reason" rows="2" maxlength="300" required></textarea></label>'+(text ? '<p class="field-hint">'+esc(text)+'</p>' : ''),
      check:values => values.reason ? '' : 'Indiquez le motif.', submit:(values, version) => call('state', {equipment_id:row.id, version, state:value, ...values}, {write:true})});
  }

  // ── the « Matériel » card of an employee file ────────────────────────────
  /** What the person holds, read only; `url` opens an object for who may open the inventory. */
  const card = {
    render:() => '<section class="card eq-card" data-equipment-card><div class="card-heading"><h3>Matériel</h3></div><div data-equipment-body></div></section>',
    mount(host, {id, url = '', transport} = {}) {
      const body = host.querySelector('[data-equipment-body]'), call = client(transport);
      let current = String(id), reading = null, dead = false;
      async function read(quiet = false) {
        reading?.abort();
        const request = reading = new AbortController();
        if (!quiet) body.innerHTML = skeleton('Chargement du matériel…', 2);
        try {
          const next = await call('person', {user_id:current}, {signal:request.signal});
          if (dead || reading !== request) return;
          if (!Array.isArray(next.items)) throw Error(messages.incomplete);
          body.innerHTML = next.items.length ? '<ul class="eq-lines">'+next.items.map(row => '<li><div><strong>'+(url ? '<a href="'+esc(url+row.id)+'">'+esc(row.label)+'</a>' : esc(row.label))+'</strong><span>'+esc([about(row), dueText(row)].filter(Boolean).join(' · '))+'</span></div><div>'+badges(row)+'</div></li>').join('')+'</ul>' : '<p class="eq-none">Aucun objet.</p>';
        } catch (error) { if (!dead && reading === request && !quiet) body.innerHTML = failure(problem(error)); }
      }
      body.addEventListener('click', event => { if (event.target.closest('[data-eq-retry]')) void read(); });
      void read();
      return {sync(record) { if (record && String(record.id) !== current) { current = String(record.id); void read(); } }, heartbeat:() => read(true), hasDraft:() => false, busy:() => false, destroy() { dead = true; reading?.abort(); return true; }};
    },
  };
  const skeleton = (label, rows = 3) => '<div class="eq-loading" role="status"><span class="visually-hidden">'+esc(label)+'</span>'+Array.from({length:rows}, () => '<span class="skeleton-bar"></span>').join('')+'</div>';
  const failure = message => '<div class="eq-failed" role="alert"><p>'+esc(message)+'</p><button type="button" class="button" data-eq-retry>Réessayer</button></div>';

  window.TriplanNextEquipment = {client, problem, dialogs:{details, give, pass, due, state}, card, view:{esc, icon, day, states, badges, about, dueText, skeleton, failure}};
})();
