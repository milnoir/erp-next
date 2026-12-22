/* « RH › Employés » (#1368): one staff member's private file. Sections edited one at a time (personal details,
   contract, an accompagnateur's tax status (#1528), pay), the base salaries by start date (#1568), the exit (#1369: date and reason; on that date the account closes and the file turns read only) and the
   scanned documents. Every save, upload and removal names the file's version; another draft
   opened on the same version moves to the new one. Values stay in memory only (no browser storage, autocomplete off);
   documents download through the access-checked endpoint, never a public address. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const button=(attribute,label,glyph)=>'<button type="button" class="icon-button" '+attribute+' aria-label="'+esc(label)+'" title="'+esc(label)+'">'+icon(glyph)+'</button>';
  const MAX_BYTES=10*1024*1024,TONES={team:'confirmed',freelance:'new',former:'unpaid',banned:'canceled'};
  const SECTIONS={
    personal:{label:'Informations personnelles',fields:[
      {name:'cin',label:'CIN',attrs:'maxlength="20" autocapitalize="characters"'},
      {name:'birth_date',label:'Date de naissance',type:'date',attrs:'min="1900-01-01"'},
      {name:'address',label:'Adresse',type:'textarea',attrs:'maxlength="300" rows="2"'},
      {name:'emergency_name',label:'Contact d’urgence',attrs:'maxlength="100"'},
      {name:'emergency_phone',label:'Téléphone d’urgence',type:'tel',attrs:'maxlength="30"'}]},
    contract:{label:'Contrat',fields:[
      {name:'type',label:'Type de contrat',type:'select'},
      {name:'job_title',label:'Poste',attrs:'maxlength="100"'},
      {name:'start_date',label:'Date de début',type:'date'},
      {name:'end_date',label:'Date de fin',type:'date'}]},
    // The ICE and the IF go with « Oui » only: shown and required then, cleared by the server otherwise.
    tax:{label:'Statut fiscal',role:'accompagnateur',fields:[
      {name:'auto_entrepreneur',label:'Auto-entrepreneur',type:'select',options:{yes:'Oui',no:'Non'}},
      {name:'ice',label:'ICE',mono:true,when:{auto_entrepreneur:'yes'},attrs:'inputmode="numeric" maxlength="25" placeholder="15 chiffres"'},
      {name:'tax_id',label:'IF (identifiant fiscal)',mono:true,when:{auto_entrepreneur:'yes'},attrs:'inputmode="numeric" maxlength="15"'}]},
    pay:{label:'Paie',hint:'Montants en dirhams (MAD).',fields:[
      {name:'rib',label:'RIB',attrs:'inputmode="numeric" maxlength="40"'},
      {name:'cnss',label:'Numéro CNSS',attrs:'inputmode="numeric" maxlength="20"'},
      {name:'daily_rate',label:'Tarif journalier',money:true,attrs:'inputmode="decimal" maxlength="20"'}]},
  };
  const applies=(field,values)=>Object.entries(field.when||{}).every(([name,value])=>values?.[name]===value);
  const date=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)?value.split('-').reverse().join('/'):value;
  const rib=value=>value.replace(/^(\d{3})(\d{3})(\d{16})(\d{2})$/,'$1 $2 $3 $4');
  const money=value=>window.CrmNextI18n?.money?window.CrmNextI18n.money(Number(value)):value+' MAD';
  const size=bytes=>bytes<1024*1024?Math.max(1,Math.round(bytes/1024))+' Ko':(Math.round(bytes/104857.6)/10).toLocaleString('fr-FR')+' Mo';
  const facts=entries=>'<dl class="identity-read workspace-facts">'+entries.map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>';
  function render(record){
    return '<div class="employee-workspace"><section class="card employee-identity"><div class="identity-top"><div><h2 id="record-name" tabindex="-1">'+esc(record.name)+'</h2><p data-employee-updated></p></div><span class="record-id"><span>#'+esc(record.id)+'</span>'+button('data-employee-copy','Copier l’identifiant','copy')+'</span></div>'
      +'<div class="contact-actions" data-employee-badges></div><p class="employee-hint">'+icon('lock')+' Confidentiel : visible avec le droit RH uniquement.</p><p class="employee-hint employee-readonly" data-employee-readonly hidden></p></section><div class="employee-details">'
      +Object.entries(SECTIONS).filter(([,section])=>!section.role||(record.roles||[]).includes(section.role)).map(([key,section])=>'<section class="card" data-employee-block="'+key+'"><div class="card-heading"><h3>'+esc(section.label)+'</h3>'+button('data-employee-edit="'+key+'"','Modifier '+section.label.toLocaleLowerCase('fr'),'pen')+'</div><div data-employee-body></div></section>').join('')
      +'<section class="card" data-employee-block="salary"><div class="card-heading"><h3>Salaire mensuel brut</h3>'+button('data-employee-edit="salary"','Ajouter un salaire','plus')+'</div><div data-employee-body></div></section>'
      +'<section class="card" data-employee-block="exit"><div class="card-heading"><h3>Départ</h3>'+button('data-employee-edit="exit"','Enregistrer un départ','pen')+'</div><div data-employee-body></div></section>'
      +'<section class="card" data-employee-block="documents"><div class="card-heading"><h3>Documents</h3><span class="employee-count" data-employee-count></span></div><ul class="employee-documents" data-employee-documents></ul>'
      +'<form class="employee-upload" data-employee-upload><label class="employee-field"><span>Type de document</span><select name="document_kind" aria-label="Type de document" required>'+Object.entries(record.document_kinds||{}).map(([value,label])=>'<option value="'+esc(value)+'">'+esc(label)+'</option>').join('')+'</select></label>'
      +'<label class="employee-field"><span>Fichier</span><input type="file" name="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" required></label><button type="submit" class="button primary" data-employee-send>'+icon('upload')+'<span>Ajouter</span></button>'
      +'<p class="employee-hint">PDF, JPG ou PNG, 10 Mo maximum.</p><p class="employee-error" role="alert" hidden></p></form></section></div></div>';
  }
  function mount(host,initial,options={}){
    let record=initial,busy=false,uploading=false,uncertain=false,disposed=false;
    const data=options.data||window.TriplanNextEmployees,events=new AbortController(),drafts=new Map();
    const q=selector=>host.querySelector(selector),block=key=>q('[data-employee-block="'+key+'"]'),notify=message=>options.notify?.(message),emit=()=>options.onChange?.();
    const canEdit=()=>!busy&&!uncertain&&record.canEdit===true,canExit=()=>!busy&&!uncertain&&record.exit?.can_change===true;
    const values=key=>Object.fromEntries(SECTIONS[key].fields.map(field=>[field.name,String(record[key]?.[field.name]??'')]));
    function shown(key,field){
      const value=String(record[key]?.[field.name]??'');if(!value)return '—';
      if(field.type==='date')return esc(date(value));if(field.type==='select')return esc((field.options||record.contracts)?.[value]||value);
      if(field.name==='rib'||field.mono)return '<span class="employee-mono">'+esc(field.name==='rib'?rib(value):value)+'</span>';if(field.money)return esc(money(value));
      return '<span class="employee-text">'+esc(value)+'</span>';
    }
    function input(field,draft){
      const value=draft[field.name],when=applies(field,draft);
      const attrs='name="'+field.name+'" autocomplete="off" '+(field.attrs||''),label='<span>'+esc(field.label)+'</span>';
      if(field.type==='select')return '<label class="employee-field">'+label+'<select '+attrs+' aria-label="'+esc(field.label)+'"><option value="">Non renseigné</option>'+Object.entries(field.options||record.contracts||{}).map(([key,text])=>'<option value="'+esc(key)+'"'+(key===value?' selected':'')+'>'+esc(text)+'</option>').join('')+'</select></label>';
      if(field.type==='textarea')return '<label class="employee-field employee-wide">'+label+'<textarea '+attrs+'>'+esc(value)+'</textarea></label>';
      return '<label class="employee-field"'+(when?'':' hidden')+'>'+label+'<input type="'+(field.type||'text')+'" value="'+esc(value)+'" spellcheck="false" '+attrs+(field.when&&when?' required':'')+'></label>';
    }
    // A choice shows or hides the fields that depend on it; what was typed stays in the draft until the save.
    function dependents(key,form){
      const draft=drafts.get(key)?.values;if(!draft)return;
      for(const field of SECTIONS[key]?.fields||[]){if(!field.when)continue;const control=form.elements[field.name],when=applies(field,draft);control.required=when;control.closest('.employee-field').hidden=!when;}
    }
    function draw(key){
      if(key==='exit')return drawExit();
      if(key==='salary')return drawSalary();
      const surface=block(key),state=drafts.get(key),body=surface.querySelector('[data-employee-body]'),section=SECTIONS[key];
      window.PrototypeControls?.release(body);surface.querySelector('[data-section-save]')?.remove();surface.querySelector('[data-employee-edit]').hidden=!!state||record.canEdit!==true;
      if(state){const actions=document.createElement('div');actions.className='section-save-actions';actions.dataset.sectionSave='';actions.innerHTML='<button type="submit" form="employee-'+esc(record.id)+'-'+key+'" class="icon-button" aria-label="Enregistrer '+esc(section.label.toLocaleLowerCase('fr'))+'" title="Enregistrer">'+icon('check')+'</button>'+button('data-employee-cancel="'+key+'"','Annuler les modifications','xmark');surface.querySelector('.card-heading').append(actions);}
      const hint=section.hint?'<p class="employee-hint">'+esc(section.hint)+'</p>':'';
      body.innerHTML=state?'<form id="employee-'+esc(record.id)+'-'+key+'" class="employee-edit-form" data-employee-form="'+key+'">'+section.fields.map(field=>input(field,state.values)).join('')+hint+'<p class="employee-error" role="alert" hidden></p></form>':facts(section.fields.filter(field=>applies(field,record[key])).map(field=>[field.label,shown(key,field)]))+hint;
      window.PrototypeControls?.enhance(body);
    }
    // The base salaries, newest first: each runs until the next one starts, and payroll takes the one in force that month.
    const since=row=>row.from?'depuis le '+date(row.from):'depuis le début du contrat',coming=row=>'à partir du '+date(row.from);
    function drawSalary(){
      const surface=block('salary'),state=drafts.get('salary'),body=surface.querySelector('[data-employee-body]'),rows=record.salaries||[];
      window.PrototypeControls?.release(body);surface.querySelector('[data-section-save]')?.remove();surface.querySelector('[data-employee-edit]').hidden=!!state||record.canEdit!==true;
      if(state){const actions=document.createElement('div');actions.className='section-save-actions';actions.dataset.sectionSave='';actions.innerHTML='<button type="submit" form="employee-'+esc(record.id)+'-salary" class="icon-button" aria-label="Enregistrer le salaire" title="Enregistrer">'+icon('check')+'</button>'+button('data-employee-cancel="salary"','Annuler les modifications','xmark');surface.querySelector('.card-heading').append(actions);}
      body.innerHTML=(state?'<form id="employee-'+esc(record.id)+'-salary" class="employee-edit-form" data-employee-form="salary"><label class="employee-field"><span>Montant (MAD)</span><input name="amount" value="'+esc(state.values.amount)+'" inputmode="decimal" maxlength="20" autocomplete="off" required></label>'
        +'<label class="employee-field"><span>À partir du</span><input type="date" name="from" value="'+esc(state.values.from)+'" min="2000-01-01" autocomplete="off" required></label><p class="employee-error" role="alert" hidden></p></form>':'')
        +(rows.length?'<ul class="employee-salaries">'+rows.map(row=>'<li class="is-'+esc(row.state)+'"><div><strong>'+esc(money(row.amount))+'</strong><span>'+esc(row.state==='coming'?coming(row):since(row))+(row.state==='current'?' · en vigueur':'')+'</span>'+(row.added_label?'<span>Saisi le '+esc(row.added_label)+'</span>':'')+'</div>'
          +(record.canEdit===true&&!state?button('data-employee-salary-remove="'+esc(row.from)+'"','Supprimer le salaire de '+money(row.amount),'trash-can'):'')+'</li>').join('')+'</ul>':state?'':'<p class="employee-hint">Aucun salaire saisi.</p>')
        +(rows.length||state?'<p class="employee-hint">Chaque paie prend le salaire en vigueur ce mois-là.</p>':'');
      window.PrototypeControls?.enhance(body);
    }
    // What a leaving person still has (#1587): said before the exit is saved, never a reason to refuse it.
    const toRecover=exit=>exit.equipment?.length?'<p class="employee-warn">'+icon('toolbox')+'<span><strong>Matériel à récupérer :</strong> '+esc(exit.equipment.join(', '))+'</span></p>':'';
    // The exit: none, pending (the account closes on its date), due (date reached, account still open) or effective.
    function drawExit(){
      const surface=block('exit'),state=drafts.get('exit'),body=surface.querySelector('[data-employee-body]'),exit=record.exit||{state:'none'},pen=surface.querySelector('[data-employee-edit]');
      window.PrototypeControls?.release(body);surface.querySelector('[data-section-save]')?.remove();
      const label=exit.state==='none'?'Enregistrer un départ':'Modifier le départ';pen.hidden=!!state||exit.can_change!==true;pen.setAttribute('aria-label',label);pen.title=label;
      if(state){const actions=document.createElement('div');actions.className='section-save-actions';actions.dataset.sectionSave='';actions.innerHTML='<button type="submit" form="employee-'+esc(record.id)+'-exit" class="icon-button" aria-label="Enregistrer le départ" title="Enregistrer">'+icon('check')+'</button>'+button('data-employee-cancel="exit"','Annuler les modifications','xmark');surface.querySelector('.card-heading').append(actions);
        body.innerHTML='<form id="employee-'+esc(record.id)+'-exit" class="employee-edit-form" data-employee-form="exit"><label class="employee-field"><span>Date de départ</span><input type="date" name="date" value="'+esc(state.values.date)+'" autocomplete="off" required'+(record.contract?.start_date?' min="'+esc(record.contract.start_date)+'"':'')+'></label>'
          +'<label class="employee-field"><span>Motif</span><select name="reason" aria-label="Motif" autocomplete="off" required><option value="">Choisir…</option>'+Object.entries(record.exit_reasons||{}).map(([key,text])=>'<option value="'+esc(key)+'"'+(key===state.values.reason?' selected':'')+'>'+esc(text)+'</option>').join('')+'</select></label>'
          +'<p class="employee-hint">Le compte passe en Former à cette date : connexion bloquée, sessions fermées, fiche en lecture seule.</p>'
          +toRecover(exit)
          +(exit.state!=='none'?'<p class="employee-wide"><button type="button" class="button employee-exit-clear" data-employee-exit-clear>'+icon('rotate-left')+'<span>Annuler le départ</span></button></p>':'')+'<p class="employee-error" role="alert" hidden></p></form>';}
      else{const day=esc(date(exit.date||'')),hints={pending:'Le compte passera en Former le '+day+'.',due:'Date atteinte : le compte est encore actif.',effective:'Compte fermé depuis le '+day+'. Fiche en lecture seule.'};
        body.innerHTML=exit.state==='none'?'<p class="employee-hint">Aucun départ enregistré.</p>':facts([['Date de départ',day],['Motif',esc(exit.reason_label||exit.reason)]])+'<p class="employee-hint">'+hints[exit.state]+'</p>'+toRecover(exit);}
      window.PrototypeControls?.enhance(body);
    }
    function documents(){
      const rows=record.documents||[];q('[data-employee-count]').textContent=rows.length?String(rows.length):'';
      q('[data-employee-documents]').innerHTML=rows.length?rows.map(row=>'<li data-employee-document="'+esc(row.id)+'"><span class="employee-document-glyph">'+icon(/\.pdf$/i.test(row.name)?'file-pdf':'file-image')+'</span><div><a href="'+esc(row.url)+'" download>'+esc(row.name)+'</a><span>'+esc([row.kind_label,row.uploaded_label,size(Number(row.size)||0),row.uploaded_by].filter(Boolean).join(' · '))+'</span></div>'+(record.canEdit===true?button('data-employee-remove="'+esc(row.id)+'"','Supprimer '+row.name,'trash-can'):'')+'</li>').join(''):'<li class="employee-documents-empty">Aucun document.</li>';
    }
    function header(){
      q('#record-name').textContent=record.name;
      q('[data-employee-updated]').textContent=record.updated_label?'Modifiée le '+record.updated_label:'';q('[data-employee-updated]').hidden=!record.updated_label;
      q('[data-employee-badges]').innerHTML='<span class="status-cell '+(TONES[record.status]||'')+'">'+esc(record.status_label||record.status)+'</span>'+(record.role_labels||record.roles||[]).map(label=>'<span class="employee-role">'+esc(label)+'</span>').join('');
      const readOnly=q('[data-employee-readonly]');readOnly.hidden=record.canEdit===true;readOnly.innerHTML=icon('box-archive')+' Lecture seule : départ effectif le '+esc(date(record.exit?.date||''))+'.';
    }
    function lock(){
      host.querySelectorAll('[data-employee-edit],[data-employee-remove],[data-employee-salary-remove],[data-employee-form] :is(input,select,textarea),[data-section-save] button[type=submit],[data-employee-upload] :is(input,select,button)').forEach(control=>{control.disabled=!canEdit();});
      host.querySelectorAll('[data-employee-edit="exit"],[data-employee-exit-clear]').forEach(control=>{control.disabled=!canExit();});
      host.querySelectorAll('[data-employee-cancel]').forEach(control=>{control.disabled=busy;});
      const send=q('[data-employee-send]');send.setAttribute('aria-busy',String(uploading));send.querySelector('span').textContent=uploading?'Envoi…':'Ajouter';
      q('[data-employee-upload]').hidden=record.canEdit!==true;
      window.PrototypeControls?.enhance(host);
    }
    function sync(next){record=next;header();[...Object.keys(SECTIONS),'salary','exit'].forEach(key=>{if(block(key)&&!drafts.has(key))draw(key);});documents();lock();}
    // A write moves the open drafts started on the same version to the new one; an older draft stays refused.
    function moved(previous,next){for(const draft of drafts.values())if(draft.version===previous)draft.version=next.version;record=next;sync(next);}
    async function written(next,previous,message){if(disposed)return;moved(previous,next);await options.onSaved?.(next);notify(message);}
    // The first salary usually starts with the contract; a raise gets its own date.
    const started=key=>key==='exit'?{date:record.exit?.date||'',reason:record.exit?.reason||''}:key==='salary'?{amount:'',from:record.salaries?.length?'':record.contract?.start_date||''}:values(key);
    function edit(key){const exit=key==='exit';if(!(exit?canExit():canEdit()&&(key==='salary'||SECTIONS[key]))||drafts.has(key))return;drafts.set(key,{version:record.version,values:started(key)});draw(key);lock();block(key).querySelector('input:not(:disabled),select:not(:disabled):not(.choice-native-hidden),.choice-control button:not(:disabled),textarea:not(:disabled)')?.focus({preventScroll:true});emit();}
    async function persist(key){
      const state=drafts.get(key),form=block(key).querySelector('form');if(!canEdit()||!state||!form)return;
      const alert=form.querySelector('[role="alert"]');alert.hidden=true;busy=true;lock();emit();
      try{const next=await data.save(record.id,key,state.values,state.version);if(disposed)return;drafts.delete(key);await written(next,state.version,'Modifications enregistrées');}
      catch(error){if(disposed)return;if(error.saved)uncertain=true;alert.hidden=false;alert.textContent=error.message||'Enregistrement impossible.';alert.scrollIntoView?.({block:'nearest'});}
      finally{busy=false;if(!disposed){lock();emit();}}
    }
    async function addSalary(){
      const state=drafts.get('salary'),form=block('salary').querySelector('form');if(!canEdit()||!state||!form)return;
      const alert=form.querySelector('[role="alert"]'),{amount,from}=state.values,same=(record.salaries||[]).find(row=>row.from===from);alert.hidden=true;
      if(!amount.trim()||!from){alert.hidden=false;alert.textContent=!amount.trim()?'Indiquez le montant.':'Indiquez la date de début.';return;}
      if(same&&!await options.confirm?.({title:'Remplacer ce salaire ?',message:'Un salaire de '+money(same.amount)+' commence déjà le '+date(from)+'. Le nouveau montant le remplace.',confirmLabel:'Remplacer'}))return;
      if(!canEdit()||drafts.get('salary')!==state)return;
      busy=true;lock();emit();
      try{const next=await data.salary(record.id,from,amount,state.version);if(disposed)return;drafts.delete('salary');await written(next,state.version,'Salaire enregistré');}
      catch(error){if(disposed)return;if(error.saved)uncertain=true;alert.hidden=false;alert.textContent=error.message||'Enregistrement impossible.';}
      finally{busy=false;if(!disposed){lock();emit();}}
    }
    async function removeSalary(from){
      const row=(record.salaries||[]).find(item=>item.from===from);if(!canEdit()||!row)return;
      if(!await options.confirm?.({title:'Supprimer ce salaire ?',message:money(row.amount)+', '+(row.state==='coming'?coming(row):since(row))+', sera retiré de l’historique. Les paies déjà validées gardent leur montant.',confirmLabel:'Supprimer',danger:true})||!canEdit())return;
      const previous=record.version;busy=true;lock();emit();
      try{const next=await data.removeSalary(record.id,from,previous);await written(next,previous,'Salaire supprimé');}
      catch(error){if(disposed)return;if(error.saved)uncertain=true;notify(error.message||'Suppression impossible.');}
      finally{busy=false;if(!disposed){lock();emit();}}
    }
    // An exit is confirmed first: it closes the account on its date, at once when that date is reached.
    async function leave(clear){
      const state=drafts.get('exit'),form=block('exit').querySelector('form');if(!canExit()||!state||!form)return;
      const alert=form.querySelector('[role="alert"]'),values=clear?{date:'',reason:''}:state.values;alert.hidden=true;
      if(!clear&&(!values.date||!values.reason)){alert.hidden=false;alert.textContent=!values.date?'Indiquez la date de départ.':'Choisissez le motif du départ.';return;}
      const now=!clear&&values.date<=(record.exit?.today||'');
      const spec=clear?{title:'Annuler ce départ ?',message:'Le départ prévu le '+date(record.exit?.date||'')+' est supprimé ; le compte reste actif.',confirmLabel:'Annuler le départ',danger:true}
        :{title:'Enregistrer ce départ ?',message:now?'Le compte de '+record.name+' passe en Former dès maintenant : connexion bloquée et sessions fermées. La fiche passe en lecture seule.':'Le compte de '+record.name+' passera en Former le '+date(values.date)+' : la connexion sera bloquée à partir de ce jour et la fiche passera en lecture seule.',confirmLabel:'Enregistrer le départ',danger:true};
      if(!clear&&record.exit?.equipment?.length)spec.message+=' Matériel à récupérer : '+record.exit.equipment.join(', ')+'. Les administrateurs reçoivent une tâche.';
      if(!await options.confirm?.(spec)||!canExit()||drafts.get('exit')!==state)return;
      busy=true;lock();emit();
      try{const next=await data.exit(record.id,values.date,values.reason,state.version);if(disposed)return;drafts.delete('exit');await written(next,state.version,clear?'Départ annulé':now?'Départ enregistré, compte fermé':'Départ enregistré');}
      catch(error){if(disposed)return;if(error.saved)uncertain=true;alert.hidden=false;alert.textContent=error.message||'Enregistrement impossible.';}
      finally{busy=false;if(!disposed){lock();emit();}}
    }
    async function upload(form){
      if(!canEdit())return;const alert=form.querySelector('[role="alert"]'),file=form.elements.file.files[0],kind=form.elements.document_kind.value;alert.hidden=true;
      // Checked here too: a file over the server's post size would arrive without its form, refused as an expired session.
      const problem=!file?'Choisissez un fichier.':!/\.(pdf|jpe?g|png)$/i.test(file.name)?'Formats acceptés : PDF, JPG et PNG.':file.size<=0||file.size>MAX_BYTES?'Le fichier doit faire 10 Mo au maximum.':!kind?'Choisissez le type de document.':'';
      if(problem){alert.hidden=false;alert.textContent=problem;return;}
      const previous=record.version;busy=uploading=true;lock();emit();
      try{const next=await data.upload(record.id,kind,file,previous);if(disposed)return;form.reset();await written(next,previous,'Document ajouté');}
      catch(error){if(disposed)return;if(error.saved)uncertain=true;alert.hidden=false;alert.textContent=error.message||'Envoi impossible.';}
      finally{busy=uploading=false;if(!disposed){lock();emit();}}
    }
    async function remove(id){
      const row=(record.documents||[]).find(item=>item.id===id);if(!canEdit()||!row)return;
      if(!await options.confirm?.({title:'Supprimer ce document ?',message:'« '+row.name+' » sera retiré de la fiche et effacé.',confirmLabel:'Supprimer',danger:true}))return;
      if(!canEdit())return;const previous=record.version;busy=true;lock();emit();
      try{const next=await data.remove(record.id,id,previous);await written(next,previous,'Document supprimé');}
      catch(error){if(disposed)return;if(error.saved)uncertain=true;notify(error.message||'Suppression impossible.');}
      finally{busy=false;if(!disposed){lock();emit();}}
    }
    // Rereads the file when nothing is being edited or sent; clears an uncertain write once the server answers.
    async function heartbeat(){if(busy||drafts.size||disposed)return;const next=await data.get(record.id);if(disposed||busy||drafts.size)return;const changed=next.version!==record.version;uncertain=false;sync(next);if(changed)await options.onReconciled?.(next);}
    const signal={signal:events.signal};
    host.addEventListener('input',event=>{const input=event.target,state=drafts.get(input.closest('[data-employee-form]')?.dataset.employeeForm);if(state&&Object.hasOwn(state.values,input.name)){state.values[input.name]=input.value;emit();}},signal);
    host.addEventListener('change',event=>{const input=event.target,form=input.closest('[data-employee-form]'),state=drafts.get(form?.dataset.employeeForm);if(state&&Object.hasOwn(state.values,input.name)){state.values[input.name]=input.value;dependents(form.dataset.employeeForm,form);}emit();},signal);
    host.addEventListener('click',event=>{
      const target=event.target.closest('button');if(!target)return;
      if(target.hasAttribute('data-employee-edit'))edit(target.dataset.employeeEdit);
      if(target.hasAttribute('data-employee-cancel')){drafts.delete(target.dataset.employeeCancel);draw(target.dataset.employeeCancel);lock();emit();void heartbeat().catch(error=>notify(error.message));}
      if(target.hasAttribute('data-employee-remove'))void remove(target.dataset.employeeRemove);
      if(target.hasAttribute('data-employee-salary-remove'))void removeSalary(target.dataset.employeeSalaryRemove);
      if(target.hasAttribute('data-employee-exit-clear'))void leave(true);
      if(target.hasAttribute('data-employee-copy'))window.PrototypeCopy?.write(target,String(record.id)).catch(()=>notify('Copie impossible.'));
    },signal);
    host.addEventListener('submit',event=>{const form=event.target;event.preventDefault();if(form.matches('[data-employee-form="exit"]'))void leave(false);else if(form.matches('[data-employee-form="salary"]'))void addSalary();else if(form.matches('[data-employee-form]'))void persist(form.dataset.employeeForm);else if(form.matches('[data-employee-upload]'))void upload(form);},signal);
    sync(record);
    return {sync,edit,heartbeat,refresh:heartbeat,hasDraft:()=>drafts.size>0||!!q('[data-employee-upload] input[type=file]')?.files?.length,busy:()=>busy,resume:lock,
      destroy(){if(busy)return false;disposed=true;events.abort();window.PrototypeControls?.release(host);return true;}};
  }
  window.PrototypeEmployees={render,mount,sections:SECTIONS};
})();
