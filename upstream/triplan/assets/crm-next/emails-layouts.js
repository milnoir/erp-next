/* « Mise en page » (#657 part 3): the classic /CRM/emails?view=layout editor. The layouts (the default first) and
   « Nouvelle mise en page » (an empty envelope or a copy of a layout), then the open layout: name, description, the HTML
   envelope on the shared rich editor ({{content}} receives each email), « Mise en page active », the preview of the
   saved envelope around sample content, and the emails that use it. « Supprimer » removes a layout that no email uses,
   never the default one. Every save or delete names the version it read: a layout changed elsewhere meanwhile is refused
   (409) and offered again from the server. CrmNextEmails answers every call. */
(() => {
  'use strict';
  const ACTION='triplan_next_emails',FIELDS=/^(name|description|html_wrapper|enabled)$/;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const text=value=>typeof value==='string'?value:'',list=value=>Array.isArray(value)?value:[],KEY=/^[a-z0-9_]+$/;
  function layoutModel(raw){
    const key=text(raw?.key);if(!KEY.test(key))throw Error('Une mise en page reçue est invalide.');
    return {key,name:text(raw.name)||key,description:text(raw.description),html:text(raw.html),enabled:raw.enabled===true,isDefault:raw.isDefault===true,
      usage:list(raw.usage).map(String),placeholders:list(raw.placeholders).map(String),preview:text(raw.preview),version:text(raw.version)};
  }
  const entry=raw=>({key:text(raw?.key),name:text(raw?.name)||text(raw?.key),enabled:raw?.enabled===true,isDefault:raw?.isDefault===true});

  function create({host,call,notice,address,frame,changed=()=>{}}){
    const q=selector=>host.querySelector(selector),events=new AbortController(),{rich,insert}=window.PrototypeEmailTemplates;
    let key='',layouts=[],layout=null,ticket=0,request,started=false,stale=false,disposed=false,dirty=false,busy=false,releaseDevice=null;
    host.innerHTML='<div class="emails-templates emails-layouts"><aside class="card emails-nav" aria-label="Mises en page">'
      +'<label class="field emails-nav-select"><span>Mise en page</span><select data-emails-layout-select data-skip-choice></select></label><nav class="emails-nav-list" aria-label="Mises en page"></nav>'
      +'<details class="emails-layout-create"><summary class="button compact">'+icon('plus')+'Nouvelle mise en page</summary><form data-emails-layout-create novalidate>'
      +'<label class="field" for="emails-layout-new-name"><span>Nom</span><input type="text" id="emails-layout-new-name" name="name" maxlength="190" autocomplete="off" required></label>'
      +'<label class="field" for="emails-layout-new-source"><span>Créer à partir de</span><select id="emails-layout-new-source" name="source_key" data-skip-choice></select></label>'
      +'<button type="submit" class="button primary">'+icon('plus')+'Créer la mise en page</button></form></details></aside>'
      +'<section class="emails-editor" data-emails-layout-editor aria-label="Mise en page ouverte"></section></div>';
    /* ---------- Navigation ---------- */
    function renderNav(){
      q('[data-emails-layout-select]').innerHTML=layouts.map(item=>'<option value="'+esc(item.key)+'"'+(item.key===key?' selected':'')+'>'+esc(item.name)+(item.enabled?'':' (désactivée)')+'</option>').join('');
      q('.emails-nav-list').innerHTML='<ul>'+layouts.map(item=>'<li><button type="button" data-emails-layout="'+esc(item.key)+'"'+(item.key===key?' aria-current="true"':'')+'><span>'+esc(item.name)+'</span>'
        +(item.isDefault?'<span class="emails-nav-count">Par défaut</span>':item.enabled?'':'<span class="emails-nav-count">Désactivée</span>')+'</button></li>').join('')+'</ul>';
      const source=q('[name="source_key"]'),chosen=source.value;
      source.innerHTML='<option value="">Enveloppe vide</option>'+layouts.map(item=>'<option value="'+esc(item.key)+'">'+esc(item.name)+'</option>').join('');
      source.value=layouts.some(item=>item.key===chosen)?chosen:'';
    }
    /* ---------- Editor card ---------- */
    function card(l){
      const id='emails-layout-'+l.key,[tone,label,glyph]=l.enabled?['success','Active','circle-check']:['muted','Désactivée','circle-pause'];
      const usage=l.usage.length?'<details class="emails-fold"><summary><span><strong>Utilisée par '+l.usage.length+' email'+(l.usage.length>1?'s':'')+'</strong><small>Modèles et niveaux qui l’ont choisie</small></span>'+icon('chevron-down')+'</summary>'
        +'<ul class="emails-usage">'+l.usage.map(item=>'<li>'+esc(item)+'</li>').join('')+'</ul></details>':'<p class="emails-hint">Cette mise en page n’est associée à aucun email.</p>';
      const remove=l.isDefault?'':'<div class="emails-layout-delete"><button type="button" class="button is-danger" data-emails-layout-delete'+(l.usage.length?' disabled aria-describedby="'+id+'-delete-hint"':'')+'>'+icon('trash')+'Supprimer la mise en page</button>'
        +(l.usage.length?'<p class="emails-hint" id="'+id+'-delete-hint">Choisissez une autre mise en page dans ces emails avant de la supprimer.</p>':'')+'</div>';
      return '<article class="card emails-template-card" data-emails-layout-card="'+esc(l.key)+'" aria-labelledby="'+id+'-name">'
        +'<header class="emails-template-head"><span class="emails-chip">'+(l.isDefault?'Par défaut':'Personnalisée')+'</span><div class="emails-template-title"><h2 id="'+id+'-name" tabindex="-1">'+esc(l.name)+'</h2><p>'+esc(l.description||'Enveloppe HTML associable à vos emails dans « Modèles ».')+'</p></div>'
        +'<span class="emails-status is-'+tone+'">'+icon(glyph)+'<span>'+label+'</span></span></header><div class="emails-template-body">'
        +'<form class="emails-template-form" data-emails-layout-form novalidate><div class="emails-template-grid">'
        +'<label class="field emails-field" for="'+id+'-title"><span class="emails-label">Nom</span><input type="text" id="'+id+'-title" name="name" value="'+esc(l.name)+'" maxlength="190" autocomplete="off" required></label>'
        +'<label class="field emails-field" for="'+id+'-description"><span class="emails-label">Description</span><input type="text" id="'+id+'-description" name="description" value="'+esc(l.description)+'" autocomplete="off"></label></div>'
        +'<div class="field emails-field"><label class="emails-label" for="'+id+'-html">Enveloppe HTML</label><p class="emails-hint">Le contenu de chaque email s’insère à la place de <code>{{content}}</code>.</p>'
        +rich('html_wrapper',l.html,16,l.placeholders,'Enveloppe HTML',id+'-html')+'</div>'
        +'<div class="emails-switches"><label class="switch-field"><span>Mise en page active</span><input type="checkbox" role="switch" class="crm-toggle" name="enabled" value="1"'+(l.enabled?' checked':'')+'></label></div>'
        +'<div class="emails-template-actions"><button type="submit" class="button primary" data-emails-layout-save>'+icon('floppy-disk')+'Enregistrer la mise en page</button></div></form>'
        +'<aside class="emails-template-aside" aria-label="Aperçu et emails associés"><section class="emails-template-preview" aria-labelledby="'+id+'-preview"><div class="emails-preview-bar"><h4 id="'+id+'-preview">Aperçu</h4>'
        +window.TriplanSegments.html('Format de l’aperçu',[['desktop','Ordinateur','desktop'],['mobile','Mobile','mobile-screen-button']],'desktop',{className:'emails-device'})+'</div>'
        +'<div class="emails-preview-stage" data-device="desktop"><iframe class="emails-preview" sandbox="allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" title="'+esc('Aperçu de « '+l.name+' »')+'"></iframe></div>'
        +'<p class="emails-hint">Enveloppe enregistrée, avec un texte d’exemple à la place de {{content}}.</p></section>'
        +'<section class="emails-layout-usage" aria-labelledby="'+id+'-usage"><h4 id="'+id+'-usage">Emails associés</h4>'+usage+remove+'</section></aside></div></article>';
    }
    function renderEditor(){
      const target=q('[data-emails-layout-editor]');releaseDevice?.();releaseDevice=null;window.PrototypeControls.release(target);
      if(!layout){target.innerHTML='<section class="card">'+window.PrototypeRecords.empty({title:'Aucune mise en page',detail:'Créez une mise en page pour l’associer à vos emails.',action:null,glyph:'table-cells-large'})+'</section>';return;}
      target.innerHTML=card(layout);target.querySelector('.emails-preview').srcdoc=frame(layout.preview);
      releaseDevice=window.TriplanSegments.mount(target.querySelector('.emails-device'));window.TriplanRichEditor?.init(target);window.PrototypeControls.enhance(target);
    }
    function show(result,focus){
      layouts=list(result.layouts).map(entry).filter(item=>KEY.test(item.key));layout=result.layout?layoutModel(result.layout):null;key=layout?.key||'';
      dirty=false;renderNav();renderEditor();address({layout:key});focus?.();
    }
    /* ---------- Loading ---------- */
    async function load({focus}={}){
      const mine=++ticket,target=q('[data-emails-layout-editor]');request?.abort();request=new AbortController();
      const clear=window.PrototypeSkeleton.show(target,'emailsTemplate');host.setAttribute('aria-busy','true');
      try{
        const {data:result}=await call(ACTION,{operation:'layouts',layout:key},request.signal);
        if(mine!==ticket||disposed)return;stale=false;show(result,focus);
      }catch(error){
        if(error.name==='AbortError'||mine!==ticket||disposed)return;
        target.innerHTML='<div class="emails-load-error" role="alert"><span>'+esc(error.message)+'</span><button type="button" class="button" data-emails-layouts-retry>Réessayer</button></div>';
      }finally{clear();if(mine===ticket)host.removeAttribute('aria-busy');}
    }
    const leave=()=>!dirty?Promise.resolve(true):window.CrmConfirm.open({title:'Abandonner les modifications ?',message:'Les modifications non enregistrées de cette mise en page seront perdues.',confirmLabel:'Abandonner',cancelLabel:'Continuer la modification',danger:true});
    async function go(next,focus){
      if(busy){notice('Attendez la fin de l’enregistrement.');return false;}
      if(!await leave()||disposed)return false;
      key=next;await load({focus});return true;
    }
    /* ---------- Writes ---------- */
    function lock(on){
      busy=on;host.toggleAttribute('aria-busy',on);
      host.querySelectorAll('[data-emails-layout-save],[data-emails-layout-delete],[data-emails-layout-create] button[type="submit"]').forEach(button=>{if(on){button.dataset.wasDisabled=String(button.disabled);button.disabled=true;}else if(button.dataset.wasDisabled){button.disabled=button.dataset.wasDisabled==='true';delete button.dataset.wasDisabled;}});
    }
    async function conflict(error){
      if(error.status!==409){notice(error.message);return;}
      if(await window.CrmConfirm.open({title:'Mise en page modifiée entre-temps',message:'Elle a été enregistrée ailleurs depuis son ouverture. La recharger efface les modifications non enregistrées de cette page.',confirmLabel:'Recharger la mise en page',cancelLabel:'Garder mes modifications'})&&!disposed){dirty=false;await load();}
    }
    async function write(pairs,{done,fallback,failed=conflict}){
      if(busy)return;lock(true);
      try{const {data:result}=await call(ACTION,pairs);if(disposed)return;lock(false);show(result,done);notice(text(result.message)||fallback);changed();}
      catch(error){if(!disposed)await failed(error);}
      finally{if(busy)lock(false);}
    }
    function save(form){
      if(!layout)return;
      // One value per field; the switch as an explicit 0 / 1.
      const values=new FormData(form),pairs=[['operation','save_layout'],['layout_key',layout.key],['version',layout.version]];
      for(const name of new Set(values.keys()))if(FIELDS.test(name)&&name!=='enabled')pairs.push([name,String(values.get(name)??'')]);
      pairs.push(['enabled',form.elements.enabled.checked?'1':'0']);
      return write(pairs,{fallback:'Mise en page enregistrée.',done:()=>q('[data-emails-layout-save]')?.focus()});
    }
    function add(form){
      const name=form.elements.name.value.trim();if(!name){notice('Indiquez un nom pour la mise en page.');form.elements.name.focus();return;}
      if(dirty){notice('Enregistrez ou abandonnez d’abord les modifications de la mise en page ouverte.');return;}
      return write([['operation','create_layout'],['name',name],['source_key',form.elements.source_key.value]],{fallback:'Mise en page créée.',failed:error=>notice(error.message),
        done:()=>{form.reset();form.closest('details').open=false;q('[data-emails-layout-editor] input[name="name"]')?.focus();}});
    }
    async function remove(){
      if(!layout||busy||!await window.CrmConfirm.open({title:'Supprimer la mise en page ?',message:'« '+layout.name+' » sera supprimée définitivement. Aucun email ne l’utilise.',confirmLabel:'Supprimer',cancelLabel:'Garder la mise en page',danger:true})||disposed)return;
      return write([['operation','delete_layout'],['layout_key',layout.key],['version',layout.version]],{fallback:'Mise en page supprimée.',done:()=>q('[data-emails-layout-card] h2')?.focus()});
    }
    /* ---------- Events ---------- */
    const track=event=>{const target=event.target;if(target.closest?.('[data-emails-layout-form]')&&(target.closest('[data-email-editor-visual]')||FIELDS.test(target.name||'')))dirty=true;};
    host.addEventListener('input',track,{signal:events.signal});
    host.addEventListener('change',event=>{
      track(event);const target=event.target;
      if(target.matches('[data-emails-layout-select]')&&target.value!==key){const previous=key;void go(target.value).then(done=>{if(!done)target.value=previous;});}
    },{signal:events.signal});
    host.addEventListener('submit',event=>{
      // The shared rich editor copies the visual content into its source during capture, before this bubble listener.
      const form=event.target;if(form.matches('[data-emails-layout-form]')){event.preventDefault();void save(form);}
      else if(form.matches('[data-emails-layout-create]')){event.preventDefault();void add(form);}
    },{signal:events.signal});
    host.addEventListener('segmentchange',event=>{const device=event.target.closest('.emails-device');if(device)device.closest('.emails-template-preview').querySelector('.emails-preview-stage').dataset.device=event.detail.value;},{signal:events.signal});
    host.addEventListener('click',event=>{
      const button=event.target.closest('button');if(!button||button.disabled)return;
      if(button.dataset.emailsLayout&&button.dataset.emailsLayout!==key){const next=button.dataset.emailsLayout;void go(next,()=>q('[data-emails-layout="'+next+'"]')?.focus());}
      if(button.hasAttribute('data-emails-layout-delete'))void remove();
      if(button.hasAttribute('data-emails-insert'))insert(button.closest('[data-email-editor]'));
      if(button.hasAttribute('data-emails-layouts-retry'))void load();
    },{signal:events.signal});
    return {
      // ?layout= as the classic page; an unknown layout opens the first (the default one).
      open(query={}){if(!started)key=KEY.test(query.layout||'')?query.layout:'';},
      activate(){if(!started||stale){started=true;return load();}return Promise.resolve();},
      // Leaving after « Abandonner »: the edits are dropped and the saved layout is read on return.
      discard(){if(dirty){dirty=false;stale=true;}},
      // A template saved in « Modèles » may now use another layout: « Emails associés » is read again on return.
      expire(){stale=true;},
      reload(){return dirty||busy?Promise.resolve(false):load().then(()=>true);},
      leave,state:()=>({layout:key}),hasDraft:()=>dirty,hasPending:()=>busy,
      invalidate(){ticket++;request?.abort();},
      destroy(){disposed=true;ticket++;request?.abort();events.abort();releaseDevice?.();window.PrototypeControls.release(host);},
    };
  }
  window.PrototypeEmailLayouts={create,layoutModel};
})();
