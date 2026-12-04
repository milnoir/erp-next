/* Shared booking-form editor. The server resolves the existing four inheritance layers. */
(() => {
  'use strict';
  const copy=value=>JSON.parse(JSON.stringify(value)),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const button=(name,label,glyph,extra='')=>'<button type="button" class="icon-button" data-form-action="'+name+'" aria-label="'+esc(label)+'" title="'+esc(label)+'" '+extra+'>'+icon(glyph)+'</button>';
  const labels={label:'Libellé',type:'Type de champ',enabled:'Actif',visible:'Visible',hidden:'Champ technique masqué',required:'Obligatoire pour le voyageur principal',required_secondary:'Obligatoire pour les voyageurs secondaires',hide_secondary:'Masquer pour les voyageurs secondaires',payload:'Enregistrer dans',width:'Largeur prédéfinie',desktop_width:'Largeur desktop (%)',mobile_width:'Largeur mobile (%)',placeholder:'Texte indicatif',help:'Information complémentaire',default:'Valeur par défaut',choices:'Choix disponibles',condition:'Condition prédéfinie',condition_source:'Condition',condition_target:'Champ ou catégorie',condition_operator:'Comparaison',condition_value:'Valeur attendue',source:'Source de la valeur',autocomplete:'Autocomplétion',pattern:'Validation du format',order:'Position'};
  const typeLabels={text:'Texte',textarea:'Texte long',email:'Email',tel:'Téléphone',date:'Date',number:'Nombre',select:'Liste',radio:'Choix unique',checkbox:'Case à cocher',hidden:'Masqué',switch:'Interrupteur',url:'Lien'};
  const normalizeOptions=values=>Array.isArray(values)?values.map(value=>typeof value==='object'?value:{value,label:typeLabels[value]||value}):Object.entries(values||{}).map(([value,definition])=>({value,label:definition&&typeof definition==='object'?definition.label||value:definition}));
  function resolve(context,patch){
    return context.fields.map(field=>{
      const change=patch[field.key];if(change===undefined)return copy(field);
      const next=copy(field);if(change===null){Object.assign(next,copy(field.parent||{}));next.overrides={};return next;}
      next.overrides={...field.overrides};
      for(const [key,value]of Object.entries(change)){if(value===null){next[key]=copy(field.parent?.[key]??'');delete next.overrides[key];}else{next[key]=copy(value);next.overrides[key]=copy(value);}}
      return next;
    }).sort((a,b)=>Number(a.order)-Number(b.order));
  }
  function setProperty(context,patch,key,property,value){
    const field=context.fields.find(field=>field.key===key);if(!field)return patch;
    const result=copy(patch),change=result[key]===null?Object.fromEntries(Object.keys(context.properties||{}).map(name=>[name,null])):{...(result[key]||{})};
    const original=field[property];if(value===null?!Object.hasOwn(field.overrides||{},property):same(original,value))delete change[property];else change[property]=copy(value);
    if(Object.keys(change).length)result[key]=change;else delete result[key];return result;
  }
  async function request(scope,operation,values={},signal){
    const cfg=window.TriplanNextConfig,body=new URLSearchParams({action:'triplan_next_booking_form',nonce:cfg.nonce,operation,scope:scope.scope,product_type:scope.productType||'common',id:String(scope.id||0),...values});
    let response,result;try{response=await fetch(cfg.ajaxUrl,{method:'POST',credentials:'same-origin',body,signal});result=await response.json();}
    catch(error){if(error.name==='AbortError')throw error;throw Object.assign(Error('Réponse indisponible. Votre brouillon est conservé.'),{uncertain:['save','reset'].includes(operation)});}
    if(!response.ok||!result.success)throw Object.assign(Error(result.data?.message||'Le formulaire n’a pas pu être chargé.'),{status:response.status,uncertain:result.data?.uncertain===true});return result.data;
  }
  function mount(host,scope,options={}){
    let context=null,patch={},selected=null,query='',available=false,view='edit',busy=false,disposed=false,uncertain=false,saved=false,generation=0,preview=null,previewStamp='',dragKey=null;
    const controller=new AbortController(),signal=controller.signal,transport=options.request||request;
    const dirty=()=>Object.keys(patch).length>0,fields=()=>context?resolve(context,patch):[],field=()=>fields().find(row=>row.key===selected);
    host.classList.add('booking-form-editor');
    host.innerHTML='<header class="booking-form-heading"><div><h2>Formulaire de réservation</h2><p data-form-scope></p></div><div class="booking-form-heading-actions">'+button('reset','Rétablir les valeurs héritées','rotate-left')+button('save','Enregistrer le formulaire','check')+button('cancel','Annuler les modifications','xmark')+(options.onClose?button('close','Fermer le formulaire','xmark'):'')+'</div></header><div class="booking-form-alert" role="alert" hidden></div><div class="booking-form-toolbar"><div data-form-view></div><span class="booking-form-save-state" role="status"></span></div><div class="booking-form-loading" role="status" aria-label="Chargement du formulaire"><div class="booking-form-loading-list">'+Array.from({length:6},()=>'<span class="skeleton-line"></span>').join('')+'</div><div class="booking-form-loading-fields">'+Array.from({length:6},()=>'<span class="skeleton-line"></span>').join('')+'</div></div><div class="booking-form-body" hidden><aside class="booking-form-fields"><div class="booking-form-field-tools"><label class="booking-form-search">'+icon('magnifying-glass')+'<input type="search" aria-label="Rechercher un champ" placeholder="Rechercher un champ"></label>'+button('available','Ajouter un champ','plus','aria-pressed="false"')+'</div><div class="booking-form-field-list" role="list" aria-label="Champs du formulaire"></div></aside><form class="booking-form-inspector" novalidate></form></div><section class="booking-form-preview" hidden>'+ (window.TriplanDestinationPreview?.controls()||'')+'<div data-destination-preview></div></section>';
    const $=selector=>host.querySelector(selector),alert=$('.booking-form-alert'),body=$('.booking-form-body'),inspector=$('.booking-form-inspector'),list=$('.booking-form-field-list');
    $('[data-form-view]').innerHTML=window.TriplanSegments.html('Affichage du formulaire',[['edit','Champs'],['preview','Aperçu']],'edit');
    const releaseSegments=window.TriplanSegments.mount($('[data-form-view]'));
    const message=text=>{alert.textContent=text||'';alert.hidden=!text;};
    const announce=text=>{ $('.booking-form-save-state').textContent=text;};
    const state=()=>{host.setAttribute('aria-busy',String(busy));body.inert=busy;for(const action of ['save','cancel','reset'])$('[data-form-action="'+action+'"]').disabled=busy||!context?.canEdit||(action==='save'&&(!dirty()||uncertain))||(action==='cancel'&&!dirty());$('[data-form-action="close"]')?.toggleAttribute('disabled',busy&&!!context);$('[data-form-action="available"]').disabled=!context?.canEdit;announce(busy?(context?'Enregistrement…':'Chargement…'):uncertain?'Vérifiez la dernière version avant de réessayer.':dirty()?'Modifications non enregistrées':saved?'Formulaire enregistré':context&&!context.canEdit?'Consultation uniquement':'');options.onChange?.();};
    function renderList(){
      const rows=fields().filter(row=>(available?!row.enabled:row.enabled)&&(!query||(row.label+' '+row.key).toLocaleLowerCase().includes(query)));
      list.innerHTML=rows.length?rows.map(row=>'<div class="booking-form-row'+(selected===row.key?' is-selected':'')+'" role="listitem" data-form-key="'+esc(row.key)+'">'+(!available?button('drag','Déplacer '+row.label+' avec les flèches haut et bas','grip-vertical','draggable="'+!!context.canEdit+'" '+(!context.canEdit?'disabled':'')):'')+'<button type="button" class="booking-form-field-select" data-form-action="select"><strong>'+esc(row.label||row.key)+'</strong><span>'+esc(typeLabels[row.type]||row.type)+(row.hidden?' · Masqué':'')+(row.required?' · Obligatoire':'')+'</span></button><span class="booking-form-field-width">'+esc(row.desktop_width||'100')+'%</span>'+(Object.keys(row.overrides||{}).length?'<span class="booking-form-custom-dot" title="Personnalisé" aria-label="Personnalisé"></span>':'')+(available?button('add','Ajouter '+row.label,'plus'):button('remove','Retirer '+row.label,'minus',''+(!context.canEdit?'disabled':'')))+'</div>').join(''):'<p class="booking-form-empty">'+(query?'Aucun champ trouvé.':available?'Tous les champs sont déjà ajoutés.':'Aucun champ actif.')+'</p>';
      $('[data-form-action="available"]').setAttribute('aria-pressed',String(available));
    }
    function property(name,row,settings={}){
      if(!Object.hasOwn(row,name)&&!context.properties?.[name])return '';
      const spec=context.properties?.[name]||{},value=row[name]??'',custom=Object.hasOwn(row.overrides||{},name),disabled=!context.canEdit||Object.hasOwn(row.constraints||{},name)?' disabled':'',label=labels[name]||name;
      let choices=settings.options||spec.choices||spec.options;if(name==='type')choices=row.allowedTypes;if(name==='payload')choices={traveler:'Voyageur',form:'Réservation',request:'Requête'};
      let input;if(typeof value==='boolean'||spec.type==='boolean')input='<input class="crm-toggle" type="checkbox" role="switch" name="'+name+'" aria-label="'+esc(label)+'"'+(value?' checked':'')+disabled+'>';
      else if(choices)input='<select name="'+name+'" aria-label="'+esc(label)+'"'+disabled+'>'+normalizeOptions(choices).map(option=>'<option value="'+esc(option.value)+'"'+(String(option.value)===String(value)?' selected':'')+'>'+esc(option.label)+'</option>').join('')+'</select>';
      else if(name==='choices'||name==='help')input='<textarea name="'+name+'" aria-label="'+esc(label)+'" rows="'+(name==='choices'?4:2)+'"'+disabled+'>'+esc(Array.isArray(value)?value.join('\n'):value)+'</textarea>';
      else{const numeric=spec.type==='integer'||['desktop_width','mobile_width','order'].includes(name);input='<input name="'+name+'" type="'+(numeric?'number':'text')+'" aria-label="'+esc(label)+'" value="'+esc(value)+'"'+(numeric?' min="'+esc(spec.min??(name==='order'?1:10))+'" max="'+esc(spec.max??(name==='order'?1000:100))+'" step="1"':'')+(name==='mobile_width'?' placeholder="Hérite du desktop"':'')+disabled+'>';}
      const toggle=typeof value==='boolean'||spec.type==='boolean';return '<div class="booking-form-property'+(toggle?' booking-form-toggle':'')+(settings.wide?' booking-form-wide':'')+'" data-property="'+name+'"><label class="field"><span>'+esc(label)+'</span>'+input+'</label><button type="button" class="icon-button booking-form-inherit" data-form-action="inherit" data-property="'+name+'" aria-label="Rétablir '+esc(label.toLowerCase())+' hérité" title="'+(custom?'Personnalisé · rétablir la valeur héritée':'Valeur héritée')+'"'+(!custom?' hidden':'')+(!context.canEdit?' disabled':'')+'>'+icon('rotate-left')+'</button></div>';
    }
    function renderInspector(){
      window.PrototypeControls?.release(inspector);const row=field();
      if(!row){inspector.innerHTML='<div class="booking-form-empty">Sélectionnez un champ pour le configurer.</div>';return;}
      const customized=Object.keys(row.overrides||{}).length;
      const conditionOptions=context.conditionSources||{'':'Toujours visible',field:'Selon un champ',taxonomy:'Selon une catégorie'};
      const targets=row.condition_source==='field'?fields().filter(item=>item.key!==row.key).map(item=>({value:item.key,label:item.label})):context.conditionTargets||[];
      inspector.innerHTML='<div class="booking-form-inspector-title"><h3>'+esc(row.label||row.key)+'</h3><span class="badge">'+(customized?'Personnalisé':'Hérité')+'</span>'+button('reset-field','Rétablir ce champ','rotate-left',!context.canEdit||!customized?'disabled':'')+'</div><div class="booking-form-properties">'+property('label',row,{wide:true})+property('type',row)+property('placeholder',row)+property('desktop_width',row)+property('mobile_width',row)+property('default',row,{wide:true})+( ['select','radio','checkbox'].includes(row.type)?property('choices',row,{wide:true}):'')+property('help',row,{wide:true})+'</div><details class="booking-form-settings" open><summary>Voyageurs '+icon('chevron-down')+'</summary><div class="booking-form-properties">'+['required','required_secondary','hide_secondary'].map(name=>property(name,row,{wide:true})).join('')+'</div></details><details class="booking-form-settings"'+(row.condition_source?' open':'')+'><summary>Affichage conditionnel '+icon('chevron-down')+'</summary><div class="booking-form-properties">'+property('condition_source',row,{options:conditionOptions})+(row.condition_source?property('condition_target',row,{options:[{value:'',label:'Choisir un champ'},...normalizeOptions(targets)]})+property('condition_operator',row,{options:context.conditionOperators})+property('condition_value',row):'')+'</div></details><details class="booking-form-settings"><summary>Avancé '+icon('chevron-down')+'</summary><div class="booking-form-properties">'+['enabled','visible','hidden','payload','source','autocomplete','pattern'].map(name=>property(name,row)).join('')+'</div><code class="booking-form-key">'+esc(row.key)+'</code></details>';
      window.PrototypeControls?.enhance(inspector);
    }
    function render(){
      if(!context)return;$('.booking-form-loading').hidden=true;body.hidden=view!=='edit';$('.booking-form-preview').hidden=view!=='preview';
      $('[data-form-scope]').textContent=context.label+(context.parent?.label?' · Hérite de '+context.parent.label:' · Valeurs communes');
      if(!fields().some(row=>row.key===selected))selected=fields().find(row=>row.enabled&&!row.hidden)?.key||fields()[0]?.key;
      renderList();renderInspector();state();if(view==='preview')showPreview();
    }
    async function load(){
      const ticket=++generation;busy=true;message('');state();
      try{const next=await transport(scope,'context',{},signal);if(disposed||ticket!==generation)return;context=next;patch={};uncertain=false;render();}
      catch(error){if(disposed||error.name==='AbortError')return;message(error.message);$('.booking-form-loading').innerHTML=''+button('retry','Réessayer le chargement','rotate-right');}
      finally{if(ticket===generation&&!disposed){busy=false;state();}}
    }
    function showPreview(){
      const stamp=JSON.stringify([context.version,patch]);if(preview&&previewStamp===stamp){preview.resume?.();return;}
      previewStamp=stamp;preview?.destroy();preview=window.TriplanDestinationPreview.mount($('.booking-form-preview'),{id:scope.id||0,form:stamp},{data:{preview:()=>transport(scope,'preview',{version:context.version,patch:JSON.stringify(patch)},signal)}});
    }
    function change(key,name,value,{redraw=true}={}){
      patch=setProperty(context,patch,key,name,value);saved=false;if(!uncertain)message('');renderList();state();
      if(redraw)renderInspector();else{
        const row=field();if(!row)return;const custom=Object.keys(row.overrides||{}).length;
        inspector.querySelector('h3').textContent=row.label||row.key;inspector.querySelector('.badge').textContent=custom?'Personnalisé':'Hérité';
        inspector.querySelector('[data-form-action="reset-field"]').disabled=!context.canEdit||!custom;
        inspector.querySelectorAll('[data-form-action="inherit"]').forEach(button=>{button.hidden=!Object.hasOwn(row.overrides||{},button.dataset.property);});
      }
    }
    function move(key,target){
      saved=false;
      const rows=fields().filter(row=>row.enabled),from=rows.findIndex(row=>row.key===key),to=rows.findIndex(row=>row.key===target);if(from<0||to<0||from===to)return;
      rows.splice(to,0,rows.splice(from,1)[0]);const before=[...list.children].map(node=>({key:node.dataset.formKey,rect:node.getBoundingClientRect()}));
      rows.forEach((row,index)=>{patch=setProperty(context,patch,row.key,'order',(index+1)*10);});renderList();
      before.forEach(({key,rect})=>{const node=[...list.children].find(node=>node.dataset.formKey===key);if(!node)return;const dy=rect.top-node.getBoundingClientRect().top;if(dy)window.PrototypeMotion?.animate(node,[{transform:'translateY('+dy+'px)'},{transform:'none'}],{duration:180});});state();
    }
    async function save(){
      if(busy||uncertain||!dirty()||!context?.canEdit||!inspector.reportValidity())return;
      busy=true;message('');state();const submitted=copy(patch);let accepted=false;
      try{
        const commit=claims=>transport(scope,'save',{version:context.version,patch:JSON.stringify(submitted),...(claims?{_crm_presence:JSON.stringify(claims)}:{})},signal);
        if(['destination','edition'].includes(scope.scope)&&!options.guardedAction)throw Error('Ouvrez la fiche avant de modifier son formulaire.');
        const result=options.guardedAction?await options.guardedAction(commit):await commit();accepted=true;
        if(disposed)return;context=result.context||result;patch={};uncertain=false;saved=true;render();announce('Formulaire enregistré');await options.onSaved?.(context);
      }catch(error){if(disposed)return;uncertain=accepted||!!error.saved||!!error.uncertain||error.status===409||error.code==='record_presence_conflict';message(error.message);if(uncertain){const reconcile=document.createElement('button');reconcile.type='button';reconcile.className='button compact';reconcile.dataset.formAction='reconcile';reconcile.textContent='Comparer à la version enregistrée';alert.append(' ',reconcile);}}
      finally{busy=false;if(!disposed)state();}
    }
    async function reconcile(){
      if(busy)return;busy=true;state();try{const fresh=await transport(scope,'context',{},signal);if(disposed)return;
        if(same(resolve(context,patch).map(row=>[row.key,...Object.keys(context.properties||{}).map(key=>row[key])]),fresh.fields.map(row=>[row.key,...Object.keys(fresh.properties||{}).map(key=>row[key])]))){await options.reconcile?.();if(disposed)return;context=fresh;patch={};uncertain=false;message('Les modifications sont déjà enregistrées.');render();return;}
        if(!await window.CrmConfirm.open({title:'Recharger le formulaire ?',message:'Une autre version est enregistrée. Recharger abandonnera votre brouillon.',confirmLabel:'Recharger',danger:true}))return;
        await options.reconcile?.();if(disposed)return;context=fresh;patch={};uncertain=false;message('');render();
      }catch(error){if(!disposed){message(error.message);if(uncertain){const retry=document.createElement('button');retry.type='button';retry.className='button compact';retry.dataset.formAction='reconcile';retry.textContent='Réessayer';alert.append(' ',retry);}}}finally{busy=false;if(!disposed)state();}}
    async function cancel(){if(busy||!dirty())return;if(uncertain){await reconcile();return;}if(!await window.CrmConfirm.open({title:'Annuler les modifications ?',message:'Le formulaire enregistré sera conservé.',confirmLabel:'Annuler les modifications',danger:true}))return;patch={};message('');render();}
    async function reset(){if(busy||!context?.canEdit)return;if(!await window.CrmConfirm.open({title:'Rétablir les valeurs héritées ?',message:'Les personnalisations de ce niveau seront retirées à l’enregistrement. Les autres niveaux restent inchangés.',confirmLabel:'Rétablir'}))return;patch=Object.fromEntries(context.fields.filter(row=>Object.keys(row.overrides||{}).length).map(row=>[row.key,null]));render();}
    host.addEventListener('click',event=>{
      const target=event.target.closest('[data-form-action]');if(!target||busy&&!(target.dataset.formAction==='close'&&!context))return;const action=target.dataset.formAction,key=target.closest('[data-form-key]')?.dataset.formKey;
      if(action==='save')void save();else if(action==='cancel')void cancel();else if(action==='reset')void reset();else if(action==='retry')void load();else if(action==='reconcile')void reconcile();else if(action==='close')options.onClose?.();
      else if(action==='available'){available=!available;renderList();}else if(action==='select'){selected=key;renderList();renderInspector();}
      else if(action==='add'||action==='remove'){selected=key;change(key,'enabled',action==='add');if(action==='add'){available=false;renderList();}renderInspector();}
      else if(action==='inherit')change(selected,target.dataset.property,null);else if(action==='reset-field'){patch={...patch,[selected]:null};render();}
    },{signal});
    $('[type="search"]').addEventListener('input',event=>{query=event.target.value.toLocaleLowerCase();renderList();},{signal});
    inspector.addEventListener('submit',event=>{event.preventDefault();void save();},{signal});
    const update=event=>{const input=event.target;if(!input.name||!context?.canEdit)return;let value=input.type==='checkbox'?input.checked:input.name==='choices'?input.value.split('\n').map(item=>item.trim()).filter(Boolean):input.type==='number'&&input.value!==''?Number(input.value):input.value;change(selected,input.name,value,{redraw:['type','condition_source'].includes(input.name)});};
    inspector.addEventListener('input',event=>{if(!event.target.matches('select,[type="checkbox"]'))update(event);},{signal});inspector.addEventListener('change',event=>{if(event.target.matches('select,[type="checkbox"]'))update(event);},{signal});
    host.addEventListener('segmentchange',event=>{if(!event.target.closest('[data-form-view]'))return;view=event.detail.value;body.hidden=view!=='edit';$('.booking-form-preview').hidden=view!=='preview';if(view==='preview'&&context)showPreview();},{signal});
    list.addEventListener('keydown',event=>{if(!event.target.matches('[data-form-action="drag"]')||!['ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();const key=event.target.closest('[data-form-key]').dataset.formKey,rows=fields().filter(row=>row.enabled),index=rows.findIndex(row=>row.key===key),target=rows[index+(event.key==='ArrowUp'?-1:1)];if(target){move(key,target.key);[...list.children].find(node=>node.dataset.formKey===key)?.querySelector('[data-form-action="drag"]')?.focus();}},{signal});
    list.addEventListener('dragstart',event=>{const handle=event.target.closest('[data-form-action="drag"]');if(!handle||!context.canEdit)return;dragKey=handle.closest('[data-form-key]').dataset.formKey;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',dragKey);handle.closest('[data-form-key]').classList.add('is-dragging');},{signal});
    list.addEventListener('dragover',event=>{const row=event.target.closest('[data-form-key]');if(!dragKey||!row)return;event.preventDefault();list.querySelectorAll('.is-drop-target').forEach(node=>node.classList.remove('is-drop-target'));row.classList.add('is-drop-target');},{signal});
    const clearDrag=()=>{dragKey=null;list.querySelectorAll('.is-drop-target,.is-dragging').forEach(node=>node.classList.remove('is-drop-target','is-dragging'));};
    list.addEventListener('drop',event=>{if(!dragKey)return;event.preventDefault();const target=event.target.closest('[data-form-key]');if(target)move(dragKey,target.dataset.formKey);clearDrag();},{signal});list.addEventListener('dragend',clearDrag,{signal});
    const unload=event=>{if(dirty()||busy){event.preventDefault();event.returnValue='';}};window.addEventListener('beforeunload',unload);
    void load();return {dirty,busy:()=>busy,save,async canClose(){return (!busy||!context)&&(!dirty()||await window.CrmConfirm.open({title:'Fermer le formulaire ?',message:'Les modifications non enregistrées seront perdues.',confirmLabel:'Fermer',danger:true}));},destroy(){disposed=true;generation++;controller.abort();preview?.destroy();releaseSegments();window.PrototypeControls?.release(host);window.removeEventListener('beforeunload',unload);host.replaceChildren();}};
  }
  function open(scope,options={}){
    const dialog=document.createElement('dialog'),focus=document.activeElement;dialog.className='booking-form-dialog';dialog.setAttribute('aria-label','Configurer le formulaire de réservation');document.body.append(dialog);dialog.showModal();
    const close=async()=>{if(await editor.canClose())dialog.close();};const editor=mount(dialog,scope,{...options,onClose:close});
    dialog.addEventListener('cancel',event=>{event.preventDefault();void close();});dialog.addEventListener('keydown',event=>{if(event.key==='Escape')event.stopPropagation();});dialog.addEventListener('close',()=>{editor.destroy();dialog.remove();if(focus?.isConnected)focus.focus();},{once:true});window.PrototypeMotion?.animate(dialog,[{opacity:.6,transform:'translateY(8px) scale(.99)'},{opacity:1,transform:'none'}],{duration:180});return editor;
  }
  window.CrmBookingFormBuilder={mount,open,request,resolve,setProperty};
})();
