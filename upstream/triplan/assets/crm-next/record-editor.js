/* Drafts and server-owned editing leases. No legacy controller or business writes. */
(() => {
  'use strict';
  const {t,tn}=window.CrmNextI18n;
  const fields = {
    lead: ['trip','date','departure','editionId','singleStatus','activityId','option','statusSlug','paymentSlug','note','blacklisted','blacklistReason','cancelationReason','additional'],
    // Edition sections use versioned scoped editors rather than a replacement form.
    edition: [],
    destination: [],
    activity: [],
    evaluation: [],
    provider: [],
    contact: ['firstName','lastName','contactPhones','contactEmails','email','phone_national','phone_country_code','genderCode','birthday','city','address','cin','zip','statusSlug','types','company','position','preferredNote','commercialNote','marketing','verified','blacklisted','blacklistReason','notes']
  };
  const copy = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const sessions = new Set(), leases = new Map(), leaseTasks = new Map(), watchers=new Set();
  const token = crypto.randomUUID();
  let timer, polling = false;
  const projection = (kind,record) => Object.fromEntries(fields[kind].map(key => [key, copy(record[key] ?? (['blacklisted','marketing','verified'].includes(key) ? false : ['types','contactPhones','contactEmails'].includes(key) ? [] : key === 'additional' ? {} : key === 'editionId' ? null : ''))]));
  function remember(id,session) {
    let lease = leases.get(id);
    if (!lease) { lease = {refs:new Set(),record:null,validUntil:0}; leases.set(id,lease); }
    lease.refs.add(session); return lease;
  }
  function accept(record) {
    const lease = leases.get(Number(record.id)); if (!lease) return;
    // Server revisions only grow. A poll read before this page's own save can be
    // answered after it: keep the newer revision so it does not look like a change.
    const known = Number(lease.record?.revision);
    lease.record = Number(record.revision) < known ? {...record,revision:known} : record;
    lease.validUntil = record.owned ? Date.now() + Math.max(0, Number(record.expires_in)-2)*1000 : 0;
  }
  const owned = id => !!leases.get(id)?.record?.owned && leases.get(id).validUntil > Date.now();
  function leaseRequest(api,operation,id,options={}) {
    // A close followed by an immediate reopen must not let an old release revoke
    // the new lease. Re-check references when the queued release actually runs.
    const task=(leaseTasks.get(id)||Promise.resolve()).catch(()=>{}).then(()=>{
      if (operation==='release' && leases.get(id)?.refs.size) return null;
      return api.presence(operation,{token,object_id:id},options);
    });
    leaseTasks.set(id,task);
    const clear=()=>{if(leaseTasks.get(id)===task)leaseTasks.delete(id);};task.then(clear,clear);
    return task;
  }
  function schedule() { if (!timer && (sessions.size||watchers.size)) timer = setInterval(() => void heartbeat(), 15000); }
  async function heartbeat() {
    if (polling || (!sessions.size&&!watchers.size)) return;
    const active = [...sessions].filter(session => !session.busy && session.state !== 'released');
    if (!active.length&&!watchers.size) return;
    polling = true;
    try {
      const ids = [...leases.keys()];
      if(ids.length&&active.length){const result = await active[0].api.presence('poll',{token,ids,renew:ids.filter(owned)});Object.values(result.records || {}).forEach(accept);}
      active.forEach(session => session.checkOwnership());
      // Optional data reads must never delay the next lease renewal.
      active.forEach(session => { void Promise.resolve().then(()=>session.onHeartbeat()).catch(()=>{}); });
      if(!document.hidden)watchers.forEach(callback=>void Promise.resolve().then(callback).catch(()=>{}));
    } catch (error) { active.forEach(session => session.connectionError(error)); }
    finally { polling = false; }
  }
  async function forget(id,session,keepalive=false) {
    const lease = leases.get(id); if (!lease) return;
    lease.refs.delete(session); if (lease.refs.size) return;
    leases.delete(id);
    await leaseRequest(session.api,'release',id,{keepalive}).catch(() => {});
  }
  function create(kind,initial,api,{onChange=()=>{},onHeartbeat=()=>{}}={}) {
    if (!fields[kind] || !Number.isSafeInteger(Number(initial.id)) || Number(initial.id)<1) throw Error(t('Fiche invalide.'));
    let record = copy(initial), baseline = projection(kind,record), draft = {...copy(record),...copy(baseline)};
    let state = 'loading', error = '', busy = false, options = {}, optionsLoading = false, optionsError = '', includeUnavailable = false;
    let revisions = {}, ids = [], conflicts = [], generation = 0, optionGeneration = 0, optionController, saveTask, loadTask, refreshTask, readEpoch = 0, lastOwnership = '';
    const emit = reason => {
      if (reason==='ownership') {
        const owner=ownership(),stamp=JSON.stringify([state,error,busy,session.readOnly,owner?.owner_id,owner?.owner_name,owner?.owned,owner?.revision]);
        if (stamp===lastOwnership) return;
        lastOwnership=stamp;
      }
      onChange(session,reason);
    };
    const changed = () => Object.fromEntries(fields[kind].filter(key => !same(draft[key],baseline[key])).map(key => [key,copy(draft[key])]));
    const wantedIds = source => [...new Set([Number(source.id),...(kind==='lead' && Number(source.contactId)>0 ? [Number(source.contactId)] : [])])].sort((a,b)=>a-b);
    const valid = () => ids.length>0 && ids.every(owned);
    function ownership() { return ids.map(id=>leases.get(id)?.record).find(row=>row && !row.owned && row.owner_id) || leases.get(Number(record.id))?.record || null; }
    function checkOwnership(notify=true) {
      if (busy || state==='released' || state==='forbidden' || state==='uncertain') return;
      if (!valid()) { state='blocked'; error=t('La modification est réservée à un autre éditeur ou votre session a expiré.'); }
      else if (ids.some(id=>revisions[id]!==undefined && Number(leases.get(id)?.record?.revision)!==revisions[id])) { state='stale'; error=t('Cette fiche a changé. Actualisez-la pour conserver et vérifier votre brouillon.'); }
      else if (conflicts.length) state='conflict';
      else if (!['stale','offline'].includes(state)) { state='owned'; error=''; }
      if(notify)emit('ownership');
    }
    async function loadOptions() {
      // Group trips load trips/departures; activities load activities and the chosen one's options (#626).
      const loader=kind!=='lead'?null:record.pipeline==='group'?api.reservationOptions:record.pipeline==='activity'?api.activityOptions:null;
      if (typeof loader!=='function' || state==='released') return options;
      const request=++optionGeneration; optionController?.abort(); optionController=new AbortController();
      optionsLoading=true; optionsError=''; emit('options');
      try {
        const next = await loader(record,{trip:draft.trip,activityId:draft.activityId,includeUnavailable,signal:optionController.signal});
        if (request!==optionGeneration || state==='released') return options;
        options=next; return options;
      } catch (failure) {
        if (request===optionGeneration && failure.name!=='AbortError' && state!=='released') optionsError=failure.message || t('Options indisponibles. Réessayez.');
        return options;
      } finally { if (request===optionGeneration && state!=='released') { optionsLoading=false;emit('options'); } }
    }
    function merge(fresh,keepDraft=true) {
      fresh={...fresh,detailsLoaded:true};
      const next=projection(kind,fresh), local=projection(kind,draft), merged=copy(next), previous=baseline, unresolved=new Map(conflicts.map(item=>[item.field,item]));
      conflicts=[];
      if (keepDraft) fields[kind].forEach(field=>{
        if (same(local[field],previous[field])) return;
        merged[field]=copy(local[field]);
        if (unresolved.has(field) && !same(next[field],local[field])) conflicts.push({...unresolved.get(field),local:copy(local[field]),server:copy(next[field])});
        else if (!same(next[field],previous[field]) && !same(next[field],local[field])) conflicts.push({field,base:copy(previous[field]),local:copy(local[field]),server:copy(next[field])});
      });
      record=copy(fresh); baseline=next; draft={...copy(fresh),...merged};
    }
    async function acquire(operation,request) {
      for (const id of ids) {
        remember(id,session);
        const result=await leaseRequest(api,operation,id);
        if (request!==generation || state==='released') { if (!leases.get(id)?.refs.size && result.record?.owned) await leaseRequest(api,'release',id).catch(()=>{}); return false; }
        accept(result.record);
      }
      return valid();
    }
    async function load({takeover=false}={}) {
      if (state==='released') throw Error(t('Cette fiche est fermée.'));
      if (saveTask) throw Error(t('Un enregistrement est en cours.'));
      if (loadTask) return loadTask;
      if(['edition','destination','activity','evaluation','provider'].includes(kind)&&record.canManage===false){state='forbidden';error=t('Consultation uniquement.');emit('ownership');return record;}
      loadTask=(async()=>{
        const request=++generation; busy=true;state='loading';error='';emit('ownership');
        ids=wantedIds(record); ids.forEach(id=>remember(id,session));
        try {
          if (!(await acquire(takeover?'takeover':'acquire',request))) { if(request!==generation||state==='released')return record;state='blocked';error=t('Cette fiche est en cours de modification par un autre utilisateur.');return record; }
          const fresh=await api[kind](Number(record.id));
          if (request!==generation || state==='released') return record;
          const required=wantedIds(fresh);
          for (const old of ids.filter(id=>!required.includes(id))) await forget(old,session);
          ids=required;
          if (!(await acquire(takeover?'takeover':'acquire',request))) { if(request!==generation||state==='released')return record;state='blocked';error=t('Le contact lié est en cours de modification.');return record; }
          const dependency=kind==='lead' && Number(fresh.contactId)>0 ? await api.contact(Number(fresh.contactId)) : null;
          if (request!==generation || state==='released') return record;
          revisions={...fresh.revisions,...dependency?.revisions};
          if (ids.some(id=>!Number.isInteger(Number(revisions[id])) || revisions[id]===null || revisions[id]===undefined)) throw Error(t('Version de la fiche indisponible. Rechargez avant de modifier.'));
          revisions=Object.fromEntries(ids.map(id=>[id,Number(revisions[id])]));
          if (dependency) {
            fresh.blacklisted=dependency.blacklisted;fresh.blacklistReason=dependency.blacklistReason;
            if (fresh.editData) { fresh.editData.blacklist=dependency.blacklisted;fresh.editData.blacklist_reason=dependency.blacklistReason; }
          }
          merge(fresh);state=conflicts.length?'conflict':'owned';
          return record;
        } catch (failure) {
          if (request===generation && state!=='released') { state=failure.status===403?'forbidden':'offline';error=failure.message||t('Chargement impossible.'); }
          return record;
        } finally {
          if (request===generation && state!=='released') { busy=false;emit(conflicts.length?'conflict':'ownership');void loadOptions(); }
          loadTask=null;
        }
      })();
      return loadTask;
    }
    function refresh() {
      if (refreshTask) return refreshTask;
      if (busy || ['released','uncertain','loading'].includes(state)||(state==='forbidden'&&!['edition','destination','activity','evaluation','provider'].includes(kind))) return Promise.resolve(false);
      const request=generation,epoch=readEpoch;
      refreshTask=(async()=>{
        const fresh=await api[kind](Number(record.id));
        const dependency=kind==='lead' && Number(fresh.contactId)>0 ? await api.contact(Number(fresh.contactId)) : null;
        if (request!==generation || epoch!==readEpoch || busy || ['released','uncertain'].includes(state)) return false;
        if(['edition','destination','activity','evaluation','provider'].includes(kind)&&state==='forbidden'){
          if(same(record,{...fresh,detailsLoaded:true}))return false;
          merge(fresh);emit('background');return true;
        }
        // A new relationship needs the normal lease acquisition path before editing.
        if (!same(wantedIds(fresh),ids)) { state='stale';error=t('Le contact lié a changé. Réconciliez la fiche avant de modifier.');emit('ownership');return false; }
        const nextRevisions={...fresh.revisions,...dependency?.revisions};
        if (ids.some(id=>!Number.isInteger(Number(nextRevisions[id])) || nextRevisions[id]==null)) return false;
        if (dependency) { fresh.blacklisted=dependency.blacklisted;fresh.blacklistReason=dependency.blacklistReason;if(fresh.editData){fresh.editData.blacklist=dependency.blacklisted;fresh.editData.blacklist_reason=dependency.blacklistReason;} }
        if(kind==='contact')for(const key of ['history','historyError','duplicates','duplicatesCount','leadCount','lastLeadDate'])if(!Object.hasOwn(fresh,key)&&Object.hasOwn(draft,key))fresh[key]=copy(draft[key]);
        fresh.detailsLoaded=true;
        if (same(record,fresh) && same(revisions,nextRevisions)) return false;
        revisions=Object.fromEntries(ids.map(id=>[id,Number(nextRevisions[id])]));
        const previousTrip=draft.trip;
        merge(fresh);state=valid()?(conflicts.length?'conflict':'owned'):'blocked';error='';
        checkOwnership(false);emit('background');if(previousTrip!==draft.trip)void loadOptions();return true;
      })().finally(()=>{refreshTask=null;});
      return refreshTask;
    }
    function validate(patch) {
      if ((Object.hasOwn(patch,'blacklisted')||Object.hasOwn(patch,'blacklistReason')) && draft.blacklisted && !String(draft.blacklistReason||'').trim()) throw Error(t('Le motif est obligatoire pour enregistrer cette mise sur liste noire.'));
      if (kind==='lead' && record.pipeline==='group' && ['trip','date','editionId'].some(key=>Object.hasOwn(patch,key))) {
        if (!draft.trip || !draft.date || !Number(draft.editionId)) throw Error(t('Choisissez un voyage et une date de départ.'));
        if (optionsLoading || optionsError) throw Error(optionsError||t('Les départs sont encore en cours de chargement.'));
        if (!options.editions?.some(edition=>Number(edition.id)===Number(draft.editionId) && edition.date===draft.date)) throw Error(t('Le départ sélectionné est indisponible. Actualisez les départs.'));
      }
      // Same rule as LeadPanelData::prepare, checked first so a refused save does not lock the record (#628).
      if (kind==='lead' && Object.hasOwn(patch,'additional') && ['date_start','date_end'].some(key=>Object.hasOwn(patch.additional||{},key))) {
        const start=String(draft.additional?.date_start||''),end=String(draft.additional?.date_end||'');
        if (start && end && end<start) throw Error(t('La date de retour doit suivre la date de départ.'));
      }
      if (kind==='lead' && record.pipeline==='activity' && ['activityId','date','option'].some(key=>Object.hasOwn(patch,key))) {
        if (!Number(draft.activityId) || !/^\d{4}-\d{2}-\d{2}$/.test(String(draft.date||''))) throw Error(t('Choisissez une activité et une date.'));
        if (optionsLoading || optionsError) throw Error(optionsError||t('Les options de l’activité sont encore en cours de chargement.'));
        const kept=Number(draft.activityId)===Number(baseline.activityId) && draft.option===baseline.option;
        if (options.activityOptions?.length && !kept && !options.activityOptions.some(choice=>choice.value===draft.option)) throw Error(t('Choisissez une option de cette activité.'));
      }
      if (kind==='contact' && ['phone_national','phone_country_code'].some(key=>Object.hasOwn(patch,key))) {
        if (!/^\+[1-9][0-9]{0,3}$/.test(draft.phone_country_code)) throw Error(t('Choisissez un indicatif téléphonique valide.'));
        const phone=String(draft.phone_national).replace(/[\s()-]+/g,'');
        if (phone && !/^[0-9]{9,10}$/.test(phone)) throw Error(t('Saisissez un numéro de téléphone de 9 à 10 chiffres, sans indicatif.'));
      }
    }
    async function writableClaims() {
      const checked=await api.presence('poll',{token,ids,renew:ids});
      Object.values(checked.records||{}).forEach(accept);
      if (!valid() || ids.some(id=>Number(leases.get(id)?.record?.revision)!==revisions[id])) {
        const conflict=Error(t('La fiche a changé depuis son ouverture. Actualisez-la avant d’enregistrer.'));conflict.code='record_presence_conflict';throw conflict;
      }
      return Object.fromEntries(ids.map(id=>[id,{token,revision:revisions[id]}]));
    }
    function savedRecord(saved,preserved={}) {
      merge(saved,false);revisions={...revisions,...saved.revisions};conflicts=[];state='owned';
      for(const [field,value] of Object.entries(preserved))draft[field]=copy(value);
      for (const id of ids) { const lease=leases.get(id);if (lease?.record && revisions[id]!==undefined) lease.record.revision=Number(revisions[id]); }
      emit('saved');return record;
    }
    function failedWrite(failure) {
      state=failure.saved||failure.uncertain?'uncertain':failure.code==='record_presence_conflict'?'stale':failure.status===403?'forbidden':'offline';
      error=failure.message||t('Enregistrement impossible. Votre brouillon est conservé.');emit('error');
    }
    function trackSave(task) {
      saveTask=task;task.then(()=>{if(saveTask===task)saveTask=null;},()=>{if(saveTask===task)saveTask=null;});return task;
    }
    function save(selectedFields=null) {
      // A second section must not mistake another section's in-flight save for
      // its own success. Writes share a lease and remain serialized.
      if (saveTask) return selectedFields?Promise.reject(Error(t('Un enregistrement est déjà en cours.'))):saveTask;
      return trackSave((async()=>{
        const changes=changed(),scope=selectedFields?new Set(selectedFields):null;
        if(scope&&[...scope].some(field=>!fields[kind].includes(field)))throw Error(t('Section non modifiable.'));
        const patch=Object.fromEntries(Object.entries(changes).filter(([field])=>!scope||scope.has(field)));
        const preserved=Object.fromEntries(Object.entries(changes).filter(([field])=>scope&&!scope.has(field)));
        if (!Object.keys(patch).length) return record;
        if (session.readOnly) throw Error(error||t('Reprenez la main et actualisez la fiche avant d’enregistrer.'));
        validate(patch);++readEpoch;busy=true;state='saving';error='';emit('ownership');
        try {
          const claims=await writableClaims();
          const saved=await api[kind==='lead'?'updateLead':'updateContact'](record,patch,{claims});
          return savedRecord(saved,preserved);
        } catch (failure) {
          failedWrite(failure);throw failure;
        } finally { busy=false;emit('ownership'); }
      })());
    }
    function setSeatBlock(active) {
      if (saveTask) return saveTask;
      return trackSave((async()=>{
        if (kind!=='lead' || typeof api.setSeatBlock!=='function') throw Error(t('Action indisponible.'));
        if (session.readOnly) throw Error(error||t('Reprenez la main avant de modifier la place.'));
        if (session.dirty()) throw Error(t('Enregistrez ou annulez vos modifications avant de modifier la place.'));
        ++readEpoch;busy=true;state='saving';error='';emit('ownership');
        try {
          const claims=await writableClaims();
          return savedRecord(await api.setSeatBlock(record,!!active,{claims}));
        } catch (failure) { failedWrite(failure);throw failure; }
        finally { busy=false;emit('ownership'); }
      })());
    }
    function runAction(action,{refresh=true,ids:relatedIds=[]}={}) {
      if (saveTask) return Promise.reject(Error(t('Une action est déjà en cours.')));
      return trackSave((async()=>{
        if (session.readOnly) throw Error(error||t('Reprenez la main avant de modifier cette fiche.'));
        if (session.dirty()) throw Error(t('Enregistrez ou annulez vos modifications avant cette action.'));
        ++readEpoch;busy=true;state='saving';error='';emit('ownership');
        let written=false;
        const extraIds=[...new Set(relatedIds.map(Number))].filter(id=>!ids.includes(id)).sort((a,b)=>a-b),temporary=[];
        try {
          const claims=await writableClaims();
          // A team move/featured change can affect other editions. Reuse the shared
          // lease token without revoking leases held by another open workspace.
          for(const id of extraIds){
            if(!Number.isSafeInteger(id)||id<=0)throw Error(t('Édition liée invalide.'));
            const existing=leases.get(id);
            if([...(existing?.refs||[])].some(other=>other!==session&&(other.dirty()||other.busy||other.readOnly)))throw Error(t('Réconciliez les modifications de l’édition liée avant de poursuivre.'));
            remember(id,session);temporary.push(id);
            if(!owned(id)){const acquired=await leaseRequest(api,'acquire',id);accept(acquired.record);}
            if(!owned(id))throw Error(t('Une édition liée est en cours de modification par un autre utilisateur.'));
            const fresh=await api.edition(id),revision=Number(fresh.revisions?.[id]);
            if(!Number.isInteger(revision)||fresh.revisions?.[id]==null)throw Error(t('Version de l’édition liée indisponible.'));
            claims[id]={token,revision};
          }
          const result=await action(claims);written=true;
          if (refresh) {
            const fresh=await api[kind](Number(record.id));
            if (kind==='lead' && record.contactId) {
              const contact=await api.contact(Number(record.contactId));
              fresh.revisions={...fresh.revisions,...contact.revisions};
              fresh.blacklisted=contact.blacklisted;fresh.blacklistReason=contact.blacklistReason;
            }
            savedRecord(fresh);
          } else state='owned';
          return result;
        } catch (failure) {
          if (written) { failure.saved=true;failure.message=t('Action enregistrée. Actualisez la fiche avant de poursuivre.'); }
          // A refused module write (422, nothing written) keeps the record editable: the module shows the message (#645).
          if (!written&&failure.status===422&&!failure.saved&&!failure.uncertain) { state='owned';error=''; }
          else failedWrite(failure);
          throw failure;
        } finally { for(const id of temporary)await forget(id,session);busy=false;if(state==='owned')checkOwnership(false);emit('ownership'); }
      })());
    }
    const session={
      kind,api,get record(){return record;},get draft(){return draft;},get state(){return state;},get options(){return options;},get busy(){return busy;},get error(){return error;},get ownership(){return ownership();},get conflicts(){return copy(conflicts);},get optionsLoading(){return optionsLoading;},get optionsError(){return optionsError;},get includeUnavailable(){return includeUnavailable;},get readOnly(){return state!=='owned'||busy||!valid()||conflicts.length>0;},
      dirty:(scope=null)=>Object.keys(changed()).some(field=>!scope||scope.includes(field)),load,refresh,save,saveFields:scope=>save(scope),setSeatBlock,runAction,takeover:()=>load({takeover:true}),loadOptions,onHeartbeat:()=>onHeartbeat(session),
      set(field,value) {
        if (field==='includeUnavailable') { includeUnavailable=!!value;return loadOptions(); }
        if (!fields[kind].includes(field)) throw Error(t('Champ non modifiable.'));
        if (session.readOnly) throw Error(error||t('Cette fiche est en lecture seule.'));
        if (same(draft[field],value)) return;
        draft[field]=copy(value);error='';
        if (kind==='lead' && field==='trip') { draft.date='';draft.editionId=null;draft.departure='';options={...options,editions:[],departures:[]};emit('field');return loadOptions(); }
        if (kind==='lead' && field==='activityId') { draft.option='';options={...options,activityOptions:[]};emit('field');return loadOptions(); }
        if (kind==='lead' && field==='date' && record.pipeline==='group') draft.editionId=options.editions?.find(edition=>edition.date===value)?.id || (value===baseline.date && draft.trip===baseline.trip ? baseline.editionId : null);
        emit('field');
      },
      cancel() { if(busy)throw Error(t('Attendez la fin du chargement.'));draft={...copy(record),...copy(baseline)};conflicts=[];error='';if(valid()&&state==='conflict')state='owned';emit('cancel');void loadOptions(); },
      cancelFields(scope) {
        if(busy)throw Error(t('Attendez la fin du chargement.'));
        if(scope.some(field=>!fields[kind].includes(field)))throw Error(t('Section non modifiable.'));
        for(const field of scope)draft[field]=copy(baseline[field]);
        conflicts=conflicts.filter(item=>!scope.includes(item.field));
        if(!conflicts.length&&valid()&&state==='conflict'){state='owned';error='';}
        emit('cancel');if(kind==='lead'&&scope.includes('trip'))void loadOptions();
      },
      resolve(field,choice) { const conflict=conflicts.find(item=>item.field===field);if(!conflict||!['local','server'].includes(choice))return;draft[field]=copy(conflict[choice]);conflicts=conflicts.filter(item=>item.field!==field);if(!conflicts.length&&valid())state='owned';emit('conflict'); },
      checkOwnership,
      connectionError(failure) { if(busy||['released','forbidden','uncertain'].includes(state))return;state='offline';error=failure.message||t('Connexion interrompue. Votre brouillon est conservé.');emit('error'); },
      async release({keepalive=false}={}) { if(saveTask){if(keepalive)return;await saveTask.catch(()=>{});}++generation;++optionGeneration;optionController?.abort();state='released';busy=false;sessions.delete(session);await Promise.all(ids.map(id=>forget(id,session,keepalive)));if(!sessions.size&&!watchers.size){clearInterval(timer);timer=null;} }
    };
    sessions.add(session);schedule();return session;
  }
  window.addEventListener('beforeunload',event=>{if([...sessions].some(session=>session.dirty())){event.preventDefault();event.returnValue='';}});
  window.addEventListener('pagehide',()=>sessions.forEach(session=>void session.release({keepalive:true})));
  function watchHeartbeat(callback){watchers.add(callback);schedule();return()=>{watchers.delete(callback);if(!sessions.size&&!watchers.size){clearInterval(timer);timer=null;}};}
  // List bulk actions (#630) attach this page's held leases to presence-guarded writes,
  // as the classic presence wrapper does; records held elsewhere stay refused by the server.
  async function claims() {
    const mine=[...leases.keys()].filter(owned),api=[...sessions].find(session=>session.state!=='released')?.api;
    if(!mine.length||!api)return {};
    const result=await api.presence('poll',{token,ids:mine,renew:mine});Object.values(result.records||{}).forEach(accept);
    return Object.fromEntries(mine.filter(owned).map(id=>[id,{token,revision:Number(leases.get(id).record.revision)}]));
  }
  window.TriplanNextEditor={create,watchHeartbeat,claims};
})();
