(() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const matches = (name, query) => String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').includes(query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr'));
  let sequence = 0;
  const teamRoles = () => window.triplanEditionTeamRoles || {
    accompagnateur:{role:'accompagnateur',label:'Accompagnateur',shortLabel:'Accomp.',enabled:true,color:'#16803d',fieldTeam:true},
    accompagnateurReperage:{role:'accompagnateur',label:'Repérage',shortLabel:'Repérage',enabled:true,color:'#2563eb',fieldTeam:true},
    contentCreators:{role:'content_creator',label:'Créateur de contenu',shortLabel:'Contenu',enabled:true,color:'#7c3aed',fieldTeam:false}
  };
  const roleStyle = role => /^#[0-9a-f]{6}$/i.test(role?.color || '') ? `--team-role-color:${role.color}` : '';

  const score = value => value == null ? '' : `<span class="crm-provider-score"><i class="fa-solid fa-star" aria-hidden="true"></i> ${esc(Number(value).toLocaleString('fr-FR'))}<small>/10</small></span>`;

  // Native popovers stay above a modal dialog. Bootstrap's delegated dropdown
  // handling and body-level layers are not reliable inside the edition dialog.
  function disclosure(wrapper, button, menu, compact = false) {
    menu.id = `provider-menu-${++sequence}`;
    menu.setAttribute('popover', 'auto');
    button.setAttribute('aria-controls', menu.id);
    button.setAttribute('aria-expanded', 'false');
    const opened = () => button.getAttribute('aria-expanded') === 'true';
    const close = (focus = false) => {
      if (!opened()) return;
      menu.hidePopover?.(); menu.classList.remove('show');
      button.setAttribute('aria-expanded', 'false');
      if (focus) button.focus();
    };
    const open = () => {
      if (button.disabled) return;
      const rect = button.getBoundingClientRect();
      const width = Math.min(compact ? 150 : Math.max(rect.width, 200), innerWidth - 24);
      menu.style.setProperty('width', `${width}px`, 'important');
      menu.style.setProperty('min-width','0','important');
      menu.style.setProperty('max-width',`${innerWidth - 24}px`,'important');
      menu.style.left = `${Math.max(12, Math.min(rect.left, innerWidth - width - 12))}px`;
      const below = innerHeight - rect.bottom - 16;
      const above = below < 180 && rect.top > below;
      menu.style.top = above ? 'auto' : `${rect.bottom + 4}px`;
      menu.style.bottom = above ? `${innerHeight - rect.top + 4}px` : 'auto';
      menu.style.maxHeight = `${Math.max(100, Math.min(300, above ? rect.top - 16 : below))}px`;
      menu.showPopover?.(); menu.classList.add('show');
      button.setAttribute('aria-expanded', 'true');
      menu.querySelector('input[type=search],input:checked,button,input')?.focus();
    };
    button.addEventListener('click', () => opened() ? close() : open());
    button.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown') { event.preventDefault(); open(); }
    });
    menu.addEventListener('toggle', event => {
      if (event.newState === 'closed') { menu.classList.remove('show'); button.setAttribute('aria-expanded', 'false'); }
    });
    wrapper.addEventListener('keydown', event => {
      if (event.key === 'Escape' && opened()) { event.preventDefault(); event.stopPropagation(); close(true); }
      if (event.key === 'Enter' && menu.contains(event.target)) event.stopPropagation();
    });
    return {close, open};
  }

  function status(select) {
    if (!select || select.dataset.enhanced) return;
    const wrapper = document.createElement('div'); wrapper.className = 'crm-provider-status';
    select.before(wrapper);wrapper.append(select);select.setAttribute('data-row-status','');
    for(const option of select.options)option.dataset.tone=/^trait[eé]$/i.test(option.value)?'confirmed':option.value==='En cours'?'pending':'canceled';
    window.PrototypeControls?.enhance(wrapper);
    return wrapper;
  }

  function mount(host, {providerId, type, teamOptions = [], providerCount = 1, values = {}, onChange = () => {}, onAddTeam, loadDrivers, createDriver, readOnly = false}) {
    let team = teamOptions.filter((p,i,all) => all.findIndex(x => Number(x.id) === Number(p.id)) === i);
    const state = {driverId:Number(values.driverId)||0, ...(type === 'transport' ? {shareDriver:values.shareDriver === true && !!Number(values.driverId)} : {}), teamIds:(values.teamIds||[]).map(Number).filter(id => team.some(p => Number(p.id) === id))};
    function applyTeamDefault() {
      if (type !== 'transport' || readOnly || state.teamIds.length || team.length !== 2) return;
      const guides = team.filter(p => p.accompagnateur), scouts = team.filter(p => p.reperage);
      if (guides.length === 1 && scouts.length === 1 && Number(guides[0].id) !== Number(scouts[0].id)) state.teamIds = [Number(guides[0].id)];
    }
    applyTeamDefault();
    const emit = () => onChange({...state, teamIds:[...state.teamIds]});
    host.classList.add('crm-provider-assignment');
    host.classList.toggle('crm-provider-assignment--transport', type === 'transport');
    host.replaceChildren();
    function picker(kind, label, multiple, add) {
      const section = document.createElement('section'); section.className = 'crm-provider-person-field';
      const key = `provider-person-${++sequence}`;
      section.innerHTML = `<div class="crm-provider-person-heading"><span id="${key}">${label}</span><button type="button" class="crm-provider-person-add" data-${kind}-create aria-label="${kind === 'driver' ? 'Créer et affecter un chauffeur' : 'Lier un membre à l’équipe'}"><i class="fa-solid fa-plus" aria-hidden="true"></i></button></div><button type="button" class="crm-provider-person-toggle" aria-labelledby="${key} ${key}-value"><span id="${key}-value" data-choice-value></span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i></button><div class="crm-provider-menu crm-provider-person-menu"><input type="search" placeholder="Rechercher…" aria-label="Rechercher dans ${label.toLocaleLowerCase('fr')}"><div data-choices></div></div><small data-choice-hint></small>`;
      host.append(section);
      const button = section.querySelector('.crm-provider-person-toggle'), menu = section.querySelector('.crm-provider-person-menu'), search = menu.querySelector('input');
      const popup = disclosure(section, button, menu);
      search.disabled = readOnly;
      const plus = section.querySelector('.crm-provider-person-add'); plus.disabled = readOnly || !add;
      plus.addEventListener('click', () => { popup.close(); add?.(plus); });
      let options = [], selected = [], automatic = false;
      const render = () => {
        const chosen = options.filter(p => selected.includes(Number(p.id)));
        section.querySelector('[data-choice-value]').innerHTML = chosen.length ? chosen.map(p => `<span>${esc(p.name)}${!multiple ? score(p.score) : ''}</span>`).join(', ') : multiple ? 'Toute l’équipe' : 'Choisir un chauffeur';
        const list = menu.querySelector('[data-choices]'); list.replaceChildren();
        const rows = [{id:0, name:multiple ? 'Toute l’équipe' : 'Aucun chauffeur'}, ...options].filter(p => !p.id || matches(p.name, search.value));
        rows.forEach(person => {
          const row = document.createElement('label'); row.className = 'crm-provider-person-option';
          const checked = person.id ? selected.includes(Number(person.id)) : !selected.length;
          row.innerHTML = `<input type="${multiple ? 'checkbox' : 'radio'}" name="${key}" value="${person.id}" ${kind === 'team' ? 'data-provider-team' : 'data-driver-choice'} ${checked ? 'checked' : ''}><span>${esc(person.name)}</span>${score(person.score)}`;
          const input = row.querySelector('input'); input.disabled = readOnly || automatic || person.disabled === true;
          input.addEventListener('change', () => {
            selected = !person.id ? [] : multiple ? (input.checked ? [...selected, Number(person.id)] : selected.filter(id => id !== Number(person.id))) : [Number(person.id)];
            // Persist an explicit whole-team choice so reopening does not apply the default again.
            if (multiple && type === 'transport' && !selected.length) selected = options.map(p => Number(p.id));
            if (multiple) state.teamIds = selected; else { state.driverId = selected[0] || 0; if (!state.driverId) state.shareDriver = false; paintSharing(); }
            emit(); render();
            if (!multiple) popup.close(true);
            else menu.querySelector(`input[value="${person.id}"]`)?.focus();
          });
          list.append(row);
        });
        if (rows.length === 1) list.insertAdjacentHTML('beforeend', '<p class="crm-provider-empty">Aucun résultat.</p>');
      };
      search.addEventListener('input', render);
      return {section, set(rows, ids, auto = false) {
        options = rows; selected = ids; automatic = auto; button.disabled = readOnly || auto;
        render();
      }};
    }
    let drivers = [];
    // CRM Next passes its contact wizard (#641); null means the creation was abandoned.
    const driverPicker = type === 'transport' ? picker('driver', 'Chauffeur', false, providerId && typeof createDriver === 'function' ? trigger => {
      const hint = driverPicker.section.querySelector('[data-choice-hint]');
      Promise.resolve().then(() => createDriver(providerId, trigger)).then(result => {
        if (!result || !host.isConnected) return;
        state.driverId = Number(result.contact?.id || result.id);
        // The shared creation service returns the atomically linked Chauffeur.
        drivers = result.drivers || [...drivers, {contact_id:state.driverId, name:result.contact?.label || 'Nouveau chauffeur'}];
        hint.textContent = ''; paintDrivers(); emit(); trigger.focus();
      }).catch(error => { if (host.isConnected) hint.textContent = error?.message || 'Création non confirmée.'; });
    } : null) : null;
    let sharingSwitch;
    if (driverPicker) {
      const control = document.createElement('div'); control.className = 'crm-provider-share';
      control.innerHTML = '<label><input type="checkbox" class="crm-toggle" role="switch" aria-label="Partager le chauffeur" data-share-driver><span>Partager le chauffeur</span></label><small>WhatsApp à l’équipe affectée après enregistrement.</small>';
      driverPicker.section.append(control); sharingSwitch = control.querySelector('input');
      sharingSwitch.addEventListener('change', () => { state.shareDriver = sharingSwitch.checked; paintSharing(); emit(); });
      const create=driverPicker.section.querySelector('.crm-provider-person-add');
      if(create.disabled&&!readOnly){create.title=providerId?'Création de contact non autorisée pour votre compte':'Choisissez d’abord le transporteur';create.setAttribute('aria-label',create.title);}
    }
    function paintSharing() {
      if (!sharingSwitch) return;
      sharingSwitch.disabled = readOnly || !state.driverId;
      sharingSwitch.checked = state.shareDriver;
    }
    function paintDrivers() {
      const rows = [...drivers].sort((a,b) => (b.driver_score?.value ?? -1) - (a.driver_score?.value ?? -1)).map(p => ({id:Number(p.contact_id), name:p.name, score:p.driver_score?.value}));
      if (state.driverId && !rows.some(p => p.id === state.driverId)) rows.push({id:state.driverId, name:'Chauffeur précédemment affecté · indisponible', disabled:true});
      driverPicker?.set(rows, state.driverId ? [state.driverId] : []);
      paintSharing();
    }
    const teamPicker = picker('team', 'Équipe affectée', true, onAddTeam ? async trigger => {
      try {
        const updated = await onAddTeam(trigger);
        if (updated && host.isConnected) { team = updated; state.teamIds = state.teamIds.filter(id => team.some(p => Number(p.id) === id)); applyTeamDefault(); paintTeam(); emit(); }
      } catch (error) { if (host.isConnected) teamPicker.section.querySelector('[data-choice-hint]').textContent = error.message; }
    } : null);
    function paintTeam() {
      const automatic = team.length <= 1 || (type !== 'transport' && providerCount <= 1);
      teamPicker.set(team, automatic ? team.map(p => Number(p.id)) : state.teamIds, automatic);
      teamPicker.section.querySelector('[data-choice-hint]').textContent = !team.length ? 'Liez un membre à cette édition avec +.' : automatic ? 'Affectation automatique à toute l’équipe.' : type === 'transport' ? 'Choisissez un ou plusieurs membres.' : 'Aucune sélection : toute l’équipe.';
    }
    paintTeam(); paintDrivers();
    if (driverPicker && providerId) {
      const hint = driverPicker.section.querySelector('[data-choice-hint]');
      const load = () => {
        hint.textContent = 'Chargement…';
        Promise.resolve().then(()=>{if(typeof loadDrivers!=='function')throw new Error('Liste des chauffeurs non raccordée.');return loadDrivers(providerId);}).then(result => { if (host.isConnected) { drivers = result.drivers; paintDrivers(); hint.textContent = ''; } }).catch(error => {
          if (!host.isConnected) return;
          hint.textContent = error.message + ' ';
          const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'Réessayer'; retry.addEventListener('click', load); hint.append(retry);
        });
      }; load();
    }
    return () => ({...state, teamIds:[...state.teamIds]});
  }

  // Experience (#1431): past trips to the group trip's destination beside each name, « Toubkal ×3 · repérage ×1 ».
  // The server sends the options most experienced first within each availability group; a private trip has none.
  function experience(person, context) {
    const destination = context?.experience?.destination, counts = person?.experience;
    if (!destination || !counts) return '';
    const text = `${destination} ×${Number(counts.trips) || 0}${Number(counts.reperage) > 0 ? ` · repérage ×${Number(counts.reperage)}` : ''}`;
    return `<span class="crm-edition-person-experience${Number(counts.trips) || Number(counts.reperage) ? '' : ' is-none'}">${esc(text)}</span>`;
  }

  // Availability (#1433) over the trip's days, from the server's team context: « Libre », « Sans réponse », or « Pas libre ·
  // 4 janv. », which cannot be picked (the save refuses it too). Someone already on another trip at these dates keeps the
  // move label; people who record no availability (other roles) keep « Disponible ». Words, never colour alone.
  const shortDate = day => new Date(`${day}T12:00:00`).toLocaleDateString('fr-FR', {day: 'numeric', month: 'short'});
  const blocked = person => person?.availability?.state === 'pas_libre';
  function notFree(person) {
    const days = person?.availability?.notFree || [];
    return days.length ? `${shortDate(days[0])}${days.length > 1 ? ` +${days.length - 1}` : ''}` : '';
  }
  function availability(person, assigned = false) {
    const state = person?.availability?.state, busy = person?.busy?.length || 0, parts = [];
    if (assigned) parts.push(['is-assigned', 'Déjà dans l’équipe']);
    if (state === 'pas_libre') parts.push(['is-blocked', `Pas libre · ${notFree(person)}`]);
    else if (!assigned) {
      if (state === 'libre') parts.push(['is-free', 'Libre']);
      else if (state === 'sans_reponse') parts.push(['is-unknown', 'Sans réponse']);
      if (busy) parts.push(['is-busy', `Sur ${busy} autre${busy > 1 ? 's' : ''} édition${busy > 1 ? 's' : ''}`]);
      else if (!state) parts.push(['is-free', 'Disponible']);
    }
    return parts.map(([tone, text]) => `<span class="crm-edition-person-status ${tone}">${esc(text)}</span>`);
  }

  // One team-link dialog, shared by the table and the edition draft. Each caller
  // supplies its existing save/assignment path, including availability checks.
  function linkTeam(trigger, {load, add, fieldOnly = false}) {
    return new Promise(resolve => {
      const dialog = document.createElement('dialog'); dialog.className = 'crm-edition-cell-popup is-dialog crm-provider-team-dialog';
      dialog.setAttribute('aria-label', 'Ajouter à l’équipe');
      dialog.innerHTML = '<header><strong>Ajouter à l’équipe</strong><button type="button" data-close aria-label="Fermer"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></header><div class="crm-edition-cell-popup__content"><input class="crm-edition-picker-search" type="search" placeholder="Rechercher un membre" aria-label="Rechercher un membre"><div class="crm-edition-picker-list">Chargement…</div><p role="alert" hidden></p></div>';
      document.body.append(dialog); dialog.showModal();
      let busy = false, result = null, context;
      const finish = () => { if (!busy) dialog.close(); };
      dialog.querySelector('[data-close]').addEventListener('click', finish);
      dialog.addEventListener('cancel', event => { event.preventDefault(); finish(); });
      dialog.addEventListener('keydown', event => { if (event.key === 'Escape') event.stopPropagation(); });
      dialog.addEventListener('close', () => { dialog.remove(); trigger?.focus(); resolve(result); });
      const search = dialog.querySelector('input'), list = dialog.querySelector('.crm-edition-picker-list'), error = dialog.querySelector('[role=alert]');
      const render = () => {
        list.replaceChildren();
        const roles = context.roles || teamRoles();
        const eligible = person => Object.keys(roles).filter(key=>roles[key].enabled && (!fieldOnly || roles[key].fieldTeam) && (person.roles || ['accompagnateur']).includes(roles[key].role));
        (context.options || []).filter(p => eligible(p).length && matches(p.name, search.value)).forEach(person => {
          // The server's order (free, no answer, already on a trip, not free last); a caller without availability sorts its own.
          const row = document.createElement('div'); row.className = `crm-edition-picker-row${blocked(person) ? ' is-blocked' : ''}`; row.dataset.personId = String(Number(person.id));
          const assigned = Object.values(context.value || {}).some(ids => Array.isArray(ids) && ids.map(Number).includes(Number(person.id)));
          row.innerHTML = `<div><strong>${esc(person.name)}</strong><small><span class="crm-edition-person-status">${person.status === 'freelance' ? 'Freelance' : 'Team'}</span> · ${availability(person, assigned).join(' · ')}${experience(person, context)}</small></div><div class="crm-edition-picker-row__actions"></div>`;
          eligible(person).forEach(role => {
            const button = document.createElement('button'); button.type = 'button'; button.className = 'crm-edition-picker-add crm-team-role-color'; button.style.cssText = roleStyle(roles[role]); button.textContent = '+ ' + roles[role].shortLabel;
            button.disabled = (context.value[role] || []).map(Number).includes(Number(person.id)) || (blocked(person) && !assigned);
            if (blocked(person) && !assigned) button.title = `${person.name} n’est pas libre sur ce voyage`;
            button.setAttribute('aria-label', `Ajouter ${person.name} · ${button.textContent.slice(2)}`);
            button.addEventListener('click', async () => {
              if (busy) return; busy = true; error.hidden = true; let refused = false;
              dialog.querySelectorAll('button,input').forEach(n => n.disabled = true);
              try { const saved = await add(person, role, context); if (saved !== false) { result = saved; busy = false; dialog.close(); } }
              catch (failure) {
                error.textContent = failure.message; error.hidden = false; refused = true;
                // #1464: a refusal can come from a change made meanwhile (someone now « Pas libre »): re-read the list,
                // still locked, so the row shows it at once. If the re-read fails, the list stays as it was.
                try { context = (await load()) || context; } catch (_) { /* The refusal message stays. */ }
              }
              finally {
                busy = false; dialog.querySelectorAll('button,input').forEach(n => n.disabled = false);
                if (dialog.isConnected) { const top = list.scrollTop; render(); list.scrollTop = top; }
                // The clicked button was replaced: give focus back where the dialog starts.
                if (dialog.open && !dialog.contains(document.activeElement)) search.focus();
                // A refused person can move (not free goes last): keep their row, with its new state, in view.
                if (refused && dialog.open) list.querySelector(`[data-person-id="${Number(person.id)}"]`)?.scrollIntoView?.({block: 'nearest'});
              }
            });
            row.lastElementChild.append(button);
          }); list.append(row);
        });
        if (!list.children.length) list.textContent = 'Aucun membre disponible dans cette recherche.';
      };
      search.addEventListener('input', () => { if (context) render(); }); search.focus();
      Promise.resolve().then(load).then(data => { if (dialog.isConnected) { context = data; render(); } }).catch(failure => { if (dialog.isConnected) { list.textContent = ''; error.textContent = failure.message; error.hidden = false; } });
    });
  }
  function defaults({header, capacityInput, provider, type, values = {}, onChange = () => {}}) {
    header.querySelector('[data-provider-default-control]')?.remove();
    capacityInput?.closest('.crm-provider-capacity-column')?.querySelector('[data-provider-capacity-controls]')?.remove();
    if (!provider) return () => ({});
    const initial = provider.defaultProvider === true;
    const control = document.createElement('label'); control.className = 'crm-provider-default'; control.dataset.providerDefaultControl = '';
    control.title = 'Prestataire par défaut pour cette destination';
    control.innerHTML = '<input type="checkbox" class="crm-toggle" role="switch" name="defaultProvider" aria-label="Par défaut pour cette destination"><span>Par défaut</span>';
    const toggle = control.querySelector('input'); toggle.checked = values.defaultProvider ?? initial;
    toggle.disabled = provider.canUpdateProvider === false;
    header.insertBefore(control,header.querySelector('[data-popup-close],.crm-edition-resource-row__remove'));
    let saveCapacity, updateMaximum, capacityChoice, maximumChoice;
    if (capacityInput) {
      let column = capacityInput.closest('.crm-provider-capacity-column');
      if (!column) {
        const label = capacityInput.closest('label'); column = document.createElement('div'); column.className='crm-provider-capacity-column';
        label.replaceWith(column); column.append(label);
      }
      const controls=document.createElement('div');controls.dataset.providerCapacityControls='';
      controls.innerHTML = `${type === 'hebergement' ? `<small class="crm-provider-maximum">Maximum : ${provider.maxCapacity === '' || provider.maxCapacity == null ? 'non renseignée' : `${esc(provider.maxCapacity)} places`}</small>` : ''}<label class="crm-price-update" data-default-capacity-choice><input type="checkbox" name="saveDefaultCapacity"><span>Capacité par défaut</span></label>${type === 'hebergement' ? '<label class="crm-price-update" data-maximum-capacity-choice hidden><input type="checkbox" name="updateMaxCapacity"><span>Mettre à jour le maximum</span></label>' : ''}`;
      column.append(controls);
      capacityChoice=controls.querySelector('[data-default-capacity-choice]');maximumChoice=controls.querySelector('[data-maximum-capacity-choice]');
      saveCapacity=controls.querySelector('[name=saveDefaultCapacity]');updateMaximum=controls.querySelector('[name=updateMaxCapacity]');
      saveCapacity.checked=values.saveDefaultCapacity===true;if(updateMaximum)updateMaximum.checked=values.updateMaxCapacity===true;
      for(const input of [saveCapacity,updateMaximum].filter(Boolean))input.disabled=provider.canUpdateProvider===false;
    }
    const read = () => ({...(toggle.checked !== initial || saveCapacity?.checked ? {defaultProvider:toggle.checked} : {}),
      ...(saveCapacity?.checked ? {saveDefaultCapacity:true} : {}),...(updateMaximum?.checked ? {updateMaxCapacity:true} : {})});
    const refresh = () => {
      if(capacityInput){
        const valid=/^[1-9][0-9]{0,5}$/.test(capacityInput.value);
        capacityChoice.hidden=!valid || (toggle.checked && String(provider.defaultCapacity)===capacityInput.value);
        if(capacityChoice.hidden)saveCapacity.checked=false;
        if(maximumChoice){maximumChoice.hidden=!valid || (provider.maxCapacity !== '' && provider.maxCapacity != null && Number(capacityInput.value)<=Number(provider.maxCapacity));if(maximumChoice.hidden)updateMaximum.checked=false;}
      }
    };
    toggle.addEventListener('change',()=>{if(!toggle.checked && saveCapacity)saveCapacity.checked=false;refresh();onChange(read());});
    saveCapacity?.addEventListener('change',()=>{if(saveCapacity.checked)toggle.checked=true;refresh();onChange(read());});
    updateMaximum?.addEventListener('change',()=>onChange(read()));
    for(const event of ['input','change'])capacityInput?.addEventListener(event,()=>{refresh();onChange(read());});
    refresh();return read;
  }
  const maximum = provider => `<small class="crm-provider-maximum" title="Capacité maximale"><i class="fa-solid fa-bed" aria-hidden="true"></i> Max. ${provider.maxCapacity === '' || provider.maxCapacity == null ? 'non renseignée' : `${esc(provider.maxCapacity)} places`}</small>`;
  window.TriplanProviderLinkControls = {mount, status, linkTeam, experience, availability, blocked, notFree, score, teamRoles, roleStyle, defaults, maximum};
})();
