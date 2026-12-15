/* « Modèles » (#657 part 2): the classic /CRM/emails?view=template editor. Clients or Équipe, then a group of the
   classic navigation (categories, with their number of variants), then one card per variant: subject, main content on
   the shared rich editor (code or visual, variables), conditional blocks, use cases, layout, internal recipient and the
   two switches, as the classic form. A layered client email first picks its level (Commun, product, zone, destination,
   activity): a level reads its parent until « Personnaliser ici », saves only its differences and can go back to the
   inherited content. The preview is the saved content with the classic sample data; « Envoyer un test » sends that
   saved content to one address. Every save names the version it read: a template changed elsewhere meanwhile is
   refused (409) and offered again from the server. CrmNextEmails answers every call. */
(() => {
  'use strict';
  const ACTION='triplan_next_emails',FIELDS=/^(subject_template|body_template|layout_key|recipient_override|enabled|allow_manual_send|sections\[|case_contents\[)/;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const AUDIENCES=[['client','Clients'],['team','Équipe']],SCOPES=['common','product','market','destination','activity'];
  const text=value=>typeof value==='string'?value:'',list=value=>Array.isArray(value)?value:[];
  const option=item=>({key:text(item?.key),label:text(item?.label)||text(item?.key),customized:item?.customized===true});
  function editorModel(raw){
    const eventKey=text(raw?.eventKey);if(!/^[a-z0-9_]+$/.test(eventKey))throw Error('Un modèle reçu est invalide.');
    const layer=raw.layer&&typeof raw.layer==='object'?raw.layer:null;
    return {eventKey,name:text(raw.name)||eventKey,summary:text(raw.summary),audience:raw.audience==='team'?'team':'client',enabled:raw.enabled===true,allowManual:raw.allowManual===true,
      layoutKey:text(raw.layoutKey),recipient:text(raw.recipient),subject:text(raw.subject),body:text(raw.body),version:text(raw.version),
      sections:list(raw.sections).map(item=>({key:text(item?.key),html:text(item?.html)})).filter(item=>item.key),
      cases:list(raw.cases).map(item=>({key:text(item?.key),label:text(item?.label)||text(item?.key),placeholders:list(item?.placeholders).map(String)})).filter(item=>item.key),
      caseContents:raw.caseContents&&typeof raw.caseContents==='object'?raw.caseContents:{},placeholders:list(raw.placeholders).map(String),
      preview:{subject:text(raw.preview?.subject),body:text(raw.preview?.body)},
      layer:layer?{isRoot:layer.isRoot===true,scopeType:SCOPES.includes(layer.scopeType)?layer.scopeType:'common',scopeKey:text(layer.scopeKey)||'common',hasLocal:layer.hasLocal===true,
        canReset:layer.canReset===true,parentLabel:text(layer.parentLabel),customized:Number(layer.customized)||0,fields:{subject:layer.fields?.subject===true,body:layer.fields?.body===true,layout:layer.fields?.layout===true},
        breadcrumbs:list(layer.breadcrumbs).map(item=>({label:text(item?.label),type:SCOPES.includes(item?.type)?item.type:'common',key:text(item?.key)||'common'})),
        products:list(layer.products).map(option),markets:list(layer.markets).map(option),destinations:list(layer.destinations).map(option),activities:list(layer.activities).map(option)}:null};
  }
  /* ---------- Shared with « Mise en page » ---------- */
  function rich(name,content,rows,tokens,label,id){
    return '<div class="crm-email-rich-editor emails-rich" data-email-editor>'
      +(tokens.length?'<div class="emails-variables"><select data-emails-variable aria-label="Variable à insérer dans « '+esc(label)+' »"><option value="">Variable</option>'+tokens.map(token=>'<option value="'+esc(token)+'">'+esc(token)+'</option>').join('')+'</select><button type="button" class="button compact" data-emails-insert>'+icon('plus')+'Ajouter</button></div>':'')
      +'<textarea class="crm-email-source" id="'+id+'" name="'+esc(name)+'" rows="'+rows+'" spellcheck="false" data-email-editor-source>'+esc(content)+'</textarea>'
      +'<div class="emails-rich-surface" data-email-editor-visual contenteditable="true" spellcheck="false" aria-label="'+esc(label)+'" hidden></div></div>';
  }
  // The classic inserter: at the cursor of the source in code mode, or in the visual editor.
  function insert(editor){
    const token=editor.querySelector('[data-emails-variable]')?.value;if(!token)return;
    const source=editor.querySelector('[data-email-editor-source]'),visual=editor.querySelector('[data-email-editor-visual]');
    if(visual&&!visual.hidden){const tiny=window.tinymce?.get(visual.id);visual.focus();if(tiny)tiny.insertContent(esc(token));else document.execCommand('insertText',false,token);visual.dispatchEvent(new Event('input',{bubbles:true}));return;}
    const start=source.selectionStart||0,end=source.selectionEnd||0;source.value=source.value.slice(0,start)+token+source.value.slice(end);source.focus();source.selectionStart=source.selectionEnd=start+token.length;
    source.dispatchEvent(new Event('input',{bubbles:true}));source.dispatchEvent(new Event('change',{bubbles:true}));
  }
  window.PrototypeSkeleton.shapes.emailsTemplate=()=>'<div class="emails-template-skeleton"><span class="skeleton-bar" style="width:34%"></span><span class="skeleton-bar" style="width:62%"></span><div class="card skeleton-stack"><span class="skeleton-bar" style="width:48%"></span><span class="skeleton-bar skeleton-control" style="width:100%"></span><span class="skeleton-bar skeleton-control" style="width:100%;height:160px"></span></div></div>';

  function create({host,call,notice,address,frame,changed=()=>{}}){
    const q=selector=>host.querySelector(selector),dirty=new Set(),busy=new Set(),customizing=new Set(),events=new AbortController();
    let audience='client',group='',scope={type:'common',key:'common'},categories=[],catalogueOf='',data=null,ticket=0,request,started=false,stale=false,disposed=false,releaseSegments=null;
    host.innerHTML='<div class="emails-templates"><aside class="card emails-nav" aria-label="Modèles d’emails"><div data-emails-audience>'
      +window.TriplanSegments.html('Destinataires des modèles',AUDIENCES,audience,{className:'emails-audience',controlled:true})+'</div>'
      +'<label class="field emails-nav-select"><span>Modèle</span><select data-emails-group-select data-skip-choice></select></label><nav class="emails-nav-list" aria-label="Modèles"></nav></aside>'
      +'<section class="emails-editor" data-emails-editor aria-label="Modèle ouvert"></section></div>';
    releaseSegments=window.TriplanSegments.mount(q('[data-emails-audience]'));
    const editorOf=key=>data?.editors.find(item=>item.eventKey===key),child=e=>!!e.layer&&!e.layer.isRoot;
    /* ---------- Navigation ---------- */
    function renderNav(){
      window.TriplanSegments.sync(q('.emails-audience'),audience);
      q('[data-emails-group-select]').innerHTML=categories.map(category=>'<optgroup label="'+esc(category.label)+'">'+category.groups.map(item=>'<option value="'+esc(item.key)+'"'+(item.key===group?' selected':'')+'>'+esc(item.label)+(item.count>1?' ('+item.count+')':'')+'</option>').join('')+'</optgroup>').join('');
      q('.emails-nav-list').innerHTML=categories.map(category=>'<p class="emails-nav-heading">'+esc(category.label)+'</p><ul>'+category.groups.map(item=>'<li><button type="button" data-emails-group="'+esc(item.key)+'"'+(item.key===group?' aria-current="true"':'')+'><span>'+esc(item.label)+'</span><span class="emails-nav-count" title="'+item.count+' variante'+(item.count>1?'s':'')+'">'+item.count+'</span></button></li>').join('')+'</ul>').join('')||'<p class="emails-nav-heading">Aucun modèle</p>';
    }
    /* ---------- Level picker (layered client emails) ---------- */
    const scopeButton=(type,item,label=item.label)=>{const current=scope.type===type&&scope.key===item.key;return '<button type="button" class="emails-level'+(current?' is-current':'')+'" data-emails-scope="'+esc(type+':'+item.key)+'" aria-pressed="'+current+'">'+esc(label)+(item.customized?'<span class="emails-dot" title="Personnalisé"></span><span class="sr-only"> (personnalisé)</span>':'')+'</button>';};
    function scopeSelect(type,label,items,id){
      return '<label class="field emails-levels-pick" for="'+id+'"><span>'+label+'</span><select id="'+id+'" data-emails-scope-select="'+type+'"><option value="">Choisir '+(type==='destination'?'une destination':'une activité')+'</option>'
        +items.map(item=>'<option value="'+esc(item.key)+'"'+(scope.type===type&&scope.key===item.key?' selected':'')+'>'+esc(item.label+(item.customized?' · personnalisé':''))+'</option>').join('')+'</select></label>';
    }
    function levels(e){
      const layer=e.layer,id='emails-'+e.eventKey,trip=scope.type==='market'||scope.type==='destination'||scope.type==='product'&&scope.key==='group_trip',activity=scope.type==='activity'||scope.type==='product'&&scope.key==='activity';
      const crumbs=layer.breadcrumbs.map((crumb,index)=>index===layer.breadcrumbs.length-1?'<span aria-current="page">'+esc(crumb.label)+'</span>':'<button type="button" class="emails-crumb" data-emails-scope="'+esc(crumb.type+':'+crumb.key)+'">'+esc(crumb.label)+'</button>').join(icon('chevron-right'));
      return '<section class="emails-levels" aria-labelledby="'+id+'-levels"><div class="emails-levels-head"><h3 id="'+id+'-levels">'+icon('code-branch')+'Niveau modifié</h3><span class="emails-levels-count">'+layer.customized+' personnalisation'+(layer.customized>1?'s':'')+'</span></div>'
        +'<nav class="emails-crumbs" aria-label="Chemin d’héritage">'+crumbs+'</nav>'
        +'<div class="emails-levels-row"><span class="emails-levels-label">Base</span><div class="emails-levels-options">'+scopeButton('common',{key:'common',label:'Commun',customized:false})+'</div></div>'
        +(layer.products.length?'<div class="emails-levels-row"><span class="emails-levels-label">Produit</span><div class="emails-levels-options">'+layer.products.map(item=>scopeButton('product',item)).join('')+'</div></div>':'')
        +(trip&&layer.markets.length?'<div class="emails-levels-row"><span class="emails-levels-label">Zone</span><div class="emails-levels-options">'+layer.markets.map(item=>scopeButton('market',item)).join('')+'</div></div>':'')
        +(trip&&layer.destinations.length?scopeSelect('destination','Destination',layer.destinations,id+'-destination'):'')
        +(activity&&layer.activities.length?scopeSelect('activity','Activité',layer.activities,id+'-activity'):'')
        +'<p class="emails-hint">Un niveau non personnalisé reprend automatiquement son parent.</p></section>';
    }
    /* ---------- Editor card ---------- */
    const source=(e,field)=>child(e)?' <span class="emails-source'+(e.layer.fields[field]?' is-local">Local':'">Hérité')+'</span>':'';
    const fold=(title,detail,body)=>'<details class="emails-fold"><summary><span><strong>'+esc(title)+'</strong><small>'+esc(detail)+'</small></span>'+icon('chevron-down')+'</summary>'+body+'</details>';
    function layoutField(e,locked){
      return '<label class="field emails-field"><span class="emails-label">Mise en page'+source(e,'layout')+'</span><select name="layout_key"'+(locked?' disabled':'')+'>'
        +data.layouts.map(item=>'<option value="'+esc(item.key)+'"'+(item.key===e.layoutKey?' selected':'')+'>'+esc(item.name)+'</option>').join('')+'</select></label>';
    }
    function card(e){
      const id='emails-'+e.eventKey,isChild=child(e),local=isChild&&(e.layer.hasLocal||customizing.has(e.eventKey)),locked=isChild&&!local;
      const [tone,label,glyph]=isChild?(e.layer.hasLocal?['info','Personnalisé','pen']:['muted','Hérité','link']):(e.enabled?['success','Actif','circle-check']:['muted','Désactivé','circle-pause']);
      const detail=isChild?(e.layer.hasLocal?'Personnalisation locale active':'Hérité de '+(e.layer.parentLabel||'son parent')):e.summary;
      const banner=isChild?'<div class="emails-banner'+(e.layer.hasLocal?' is-local':'')+'">'+icon(e.layer.hasLocal?'link-slash':'link')+'<span><strong>'+(e.layer.hasLocal?'Contenu personnalisé':'Contenu hérité')+'</strong><small>'
        +(e.layer.hasLocal?'Seuls les champs marqués « Local » remplacent ceux du parent.':'Aucun contenu local : les changements du parent sont repris automatiquement.')+'</small></span>'
        +(local?'':'<button type="button" class="button compact primary" data-emails-customize>'+icon('pen')+'Personnaliser ici</button>')+'</div>':'';
      const fields='<label class="field emails-field" for="'+id+'-subject"><span class="emails-label">Objet'+source(e,'subject')+'</span><input type="text" id="'+id+'-subject" name="subject_template" value="'+esc(e.subject)+'" placeholder="Objet de l’email" autocomplete="off"></label>'
        +'<div class="field emails-field"><label class="emails-label" for="'+id+'-body">Contenu principal'+source(e,'body')+'</label>'+rich('body_template',e.body,12,e.placeholders,'Contenu principal',id+'-body')+'</div>';
      const root=isChild?'':(e.sections.length?'<div class="emails-subsection"><h4>Blocs conditionnels</h4>'+e.sections.map(item=>fold(item.key,'Bloc inséré selon le contexte',rich('sections['+item.key+']',item.html,6,e.placeholders,'Bloc '+item.key,id+'-section-'+item.key))).join('')+'</div>':'')
        +(e.cases.length&&!e.layer?'<div class="emails-subsection"><h4>Variantes par cas d’usage</h4>'+e.cases.map(item=>fold(item.label,'Remplace le contenu principal pour ce cas',rich('case_contents['+item.key+']',text(e.caseContents[item.key]),8,item.placeholders,item.label,id+'-case-'+item.key))).join('')+'</div>':'')
        +'<div class="emails-template-grid">'+layoutField(e,false)+(e.audience==='team'?'<label class="field emails-field" for="'+id+'-recipient"><span class="emails-label">Destinataire interne</span><input type="text" id="'+id+'-recipient" name="recipient_override" value="'+esc(e.recipient)+'" placeholder="equipe@triplan.ma" autocomplete="off"></label>':'')+'</div>'
        +'<div class="emails-switches"><label class="switch-field"><span>Modèle actif</span><input type="checkbox" role="switch" class="crm-toggle" name="enabled" value="1"'+(e.enabled?' checked':'')+'></label>'
        +'<label class="switch-field"><span>Envoi manuel autorisé</span><input type="checkbox" role="switch" class="crm-toggle" name="allow_manual_send" value="1"'+(e.allowManual?' checked':'')+'></label></div>';
      const test=e.allowManual?'<form class="emails-test" data-emails-test="'+esc(e.eventKey)+'" novalidate><h4>Envoyer un test</h4><div class="emails-test-row"><label class="field" for="'+id+'-test"><span>Adresse</span><input type="email" id="'+id+'-test" name="recipient" placeholder="vous@triplan.ma" autocomplete="email" required></label>'
        +(e.cases.length?'<label class="field" for="'+id+'-case"><span>Cas d’usage</span><select id="'+id+'-case" name="case_key"><option value="">Cas par défaut</option>'+e.cases.map(item=>'<option value="'+esc(item.key)+'">'+esc(item.label)+'</option>').join('')+'</select></label>':'')
        +'</div><button type="submit" class="button">'+icon('paper-plane')+'Envoyer le test</button><p class="emails-hint">Le test part avec le contenu enregistré de ce niveau.</p></form>':'';
      return '<div class="emails-unit" data-emails-unit="'+esc(e.eventKey)+'">'+(e.layer?levels(e):'')+'<article class="card emails-template-card" data-emails-template="'+esc(e.eventKey)+'" aria-labelledby="'+id+'-name">'
        +'<header class="emails-template-head"><span class="emails-chip is-'+e.audience+'">'+(e.audience==='team'?'Équipe':'Client')+'</span><div class="emails-template-title"><h3 id="'+id+'-name">'+esc(e.name)+'</h3>'+(detail?'<p>'+esc(detail)+'</p>':'')+'</div>'
        +'<span class="emails-status is-'+tone+'">'+icon(glyph)+'<span>'+label+'</span></span></header><div class="emails-template-body">'
        +'<form class="emails-template-form" data-emails-form="'+esc(e.eventKey)+'" novalidate>'+banner+(isChild?'<fieldset class="emails-fields" data-emails-fields'+(locked?' disabled':'')+'><legend class="sr-only">Contenu de ce niveau</legend>'+fields+layoutField(e,locked)+'</fieldset>':fields+root)
        +'<div class="emails-template-actions">'+(isChild&&e.layer.canReset?'<button type="button" class="button" data-emails-reset>'+icon('rotate-left')+'Revenir au contenu hérité</button>':'')
        +'<button type="submit" class="button primary" data-emails-save'+(locked?' disabled':'')+'>'+icon('floppy-disk')+(isChild?'Enregistrer cette personnalisation':'Enregistrer le modèle')+'</button></div></form>'
        +'<aside class="emails-template-aside" aria-label="Aperçu et test"><section class="emails-template-preview" aria-labelledby="'+id+'-preview"><div class="emails-preview-bar"><h4 id="'+id+'-preview">Aperçu</h4>'
        +window.TriplanSegments.html('Format de l’aperçu',[['desktop','Ordinateur','desktop'],['mobile','Mobile','mobile-screen-button']],'desktop',{className:'emails-device'})+'</div>'
        +'<p class="emails-preview-subject"><span>Objet</span><strong title="'+esc(e.preview.subject)+'">'+esc(e.preview.subject||'Sans objet')+'</strong></p>'
        +'<div class="emails-preview-stage" data-device="desktop"><iframe class="emails-preview" sandbox="allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" title="'+esc('Aperçu de « '+e.name+' »')+'"></iframe></div>'
        +'<p class="emails-hint">Contenu enregistré, avec des données d’exemple.</p></section>'+test+'</aside></div></article></div>';
    }
    function mountUnit(unit){
      const e=editorOf(unit.dataset.emailsUnit);if(!e)return;
      unit.querySelector('.emails-preview').srcdoc=frame(e.preview.body);
      window.TriplanSegments.mount(unit.querySelector('.emails-device'));window.TriplanRichEditor?.init(unit);window.PrototypeControls.enhance(unit);
    }
    function renderEditor(){
      const target=q('[data-emails-editor]');window.PrototypeControls.release(target);
      if(!data?.group){target.innerHTML='<section class="card">'+window.PrototypeRecords.empty({title:'Aucun modèle',detail:'Aucun modèle n’est défini pour ces destinataires.',action:null,glyph:'pen-ruler'})+'</section>';return;}
      target.innerHTML='<header class="emails-editor-head"><h2 tabindex="-1">'+esc(data.group.label)+'</h2>'+(data.group.description?'<p>'+esc(data.group.description)+'</p>':'')+'</header>'+data.editors.map(card).join('');
      target.querySelectorAll('[data-emails-unit]').forEach(mountUnit);window.TriplanRichEditor?.init(target);
    }
    // One variant again (after a save or a reset): the other cards keep what is being typed in them.
    function replaceUnit(e){
      const old=q('[data-emails-unit="'+e.eventKey+'"]');if(!old)return;window.PrototypeControls.release(old);
      old.outerHTML=card(e);const unit=q('[data-emails-unit="'+e.eventKey+'"]');mountUnit(unit);window.TriplanRichEditor?.init(q('[data-emails-editor]'));
    }
    /* ---------- Loading ---------- */
    async function load({focus}={}){
      const mine=++ticket,target=q('[data-emails-editor]'),catalogue=catalogueOf!==audience;request?.abort();request=new AbortController();
      const clear=window.PrototypeSkeleton.show(target,'emailsTemplate');host.setAttribute('aria-busy','true');
      try{
        const {data:result}=await call(ACTION,{operation:catalogue?'templates':'template',audience,group,scope_type:scope.type,scope_key:scope.key},request.signal);
        if(mine!==ticket||disposed)return;
        if(catalogue){categories=list(result.categories).map(item=>({key:text(item?.key),label:text(item?.label)||'Autres',groups:list(item?.groups).map(entry=>({key:text(entry?.key),label:text(entry?.label)||text(entry?.key),count:Number(entry?.count)||0})).filter(entry=>entry.key)}));catalogueOf=audience;}
        const editors=list(result.editors).map(editorModel),found=result.group&&typeof result.group==='object'?{key:text(result.group.key),label:text(result.group.label),description:text(result.group.description)}:null;
        data={group:found,layouts:list(result.layouts).map(item=>({key:text(item?.key),name:text(item?.name)||text(item?.key)})).filter(item=>item.key),editors};
        group=found?.key||'';const layered=editors.find(item=>item.layer);scope=layered?{type:layered.layer.scopeType,key:layered.layer.scopeKey}:{type:'common',key:'common'};
        dirty.clear();customizing.clear();renderNav();renderEditor();address({audience,group,scope});focus?.();
      }catch(error){
        if(error.name==='AbortError'||mine!==ticket||disposed)return;
        target.innerHTML='<div class="emails-load-error" role="alert"><span>'+esc(error.message)+'</span><button type="button" class="button" data-emails-templates-retry>Réessayer</button></div>';
      }finally{clear();if(mine===ticket)host.removeAttribute('aria-busy');}
    }
    const leave=()=>!dirty.size?Promise.resolve(true):window.CrmConfirm.open({title:'Abandonner les modifications ?',message:'Les modifications non enregistrées de ce modèle seront perdues.',confirmLabel:'Abandonner',cancelLabel:'Continuer la modification',danger:true});
    async function go(next,focus){
      if(busy.size){notice('Attendez la fin de l’enregistrement.');return false;}
      if(!await leave()||disposed)return false;
      if(next.audience)audience=next.audience;if(next.group!==undefined)group=next.group;if(next.scope)scope=next.scope;
      await load({focus});return true;
    }
    /* ---------- Writes ---------- */
    const at=()=>[['audience',audience],['group',group],['scope_type',scope.type],['scope_key',scope.key]];
    function lock(key,on){busy[on?'add':'delete'](key);const unit=q('[data-emails-unit="'+key+'"]');unit?.toggleAttribute('aria-busy',on);unit?.querySelectorAll('[data-emails-save],[data-emails-reset],.emails-test button[type="submit"]').forEach(button=>{if(on){button.dataset.wasDisabled=String(button.disabled);button.disabled=true;}else if(button.dataset.wasDisabled){button.disabled=button.dataset.wasDisabled==='true';delete button.dataset.wasDisabled;}});}
    async function conflict(error){
      if(error.status!==409){notice(error.message);return;}
      if(await window.CrmConfirm.open({title:'Modèle modifié entre-temps',message:'Il a été enregistré ailleurs depuis son ouverture. Le recharger efface les modifications non enregistrées de cette page.',confirmLabel:'Recharger le modèle',cancelLabel:'Garder mes modifications'})&&!disposed){dirty.clear();await load();}
    }
    async function save(form){
      const e=editorOf(form.dataset.emailsForm);if(!e||busy.has(e.eventKey))return;
      const isChild=child(e),pairs=[['operation',isChild?'save_layer':'save'],['event_key',e.eventKey],['version',e.version],...at()];
      // Every field is single-valued: one value per name, the switches below as explicit 0 / 1.
      const values=new FormData(form);for(const key of new Set(values.keys()))if(FIELDS.test(key)&&key!=='enabled'&&key!=='allow_manual_send')pairs.push([key,String(values.get(key)??'')]);
      if(!isChild)pairs.push(['enabled',form.elements.enabled.checked?'1':'0'],['allow_manual_send',form.elements.allow_manual_send.checked?'1':'0']);
      lock(e.eventKey,true);
      try{
        const {data:result}=await call(ACTION,pairs);if(disposed)return;
        const fresh=editorModel(result.editor);data.editors=data.editors.map(item=>item.eventKey===fresh.eventKey?fresh:item);dirty.delete(e.eventKey);customizing.delete(e.eventKey);
        busy.delete(e.eventKey);replaceUnit(fresh);notice(text(result.message)||'Modèle enregistré.');changed();
        q('[data-emails-unit="'+fresh.eventKey+'"] [data-emails-save]')?.focus();
      }catch(error){if(!disposed)await conflict(error);}
      finally{if(busy.has(e.eventKey))lock(e.eventKey,false);}
    }
    async function reset(e){
      if(busy.has(e.eventKey)||!await window.CrmConfirm.open({title:'Revenir au contenu hérité ?',message:'La personnalisation de ce niveau sera effacée : il reprendra le contenu de '+(e.layer.parentLabel||'son parent')+'.',confirmLabel:'Revenir au contenu hérité',cancelLabel:'Garder la personnalisation',danger:true})||disposed)return;
      lock(e.eventKey,true);
      try{
        const {data:result}=await call(ACTION,[['operation','reset_layer'],['event_key',e.eventKey],['version',e.version],...at()]);if(disposed)return;
        const fresh=editorModel(result.editor);data.editors=data.editors.map(item=>item.eventKey===fresh.eventKey?fresh:item);dirty.delete(e.eventKey);customizing.delete(e.eventKey);
        busy.delete(e.eventKey);replaceUnit(fresh);notice(text(result.message)||'Personnalisation effacée.');changed();
        const unit=q('[data-emails-unit="'+fresh.eventKey+'"]');(unit?.querySelector('[data-emails-customize]')||unit?.querySelector('[data-emails-save]'))?.focus();
      }catch(error){if(!disposed)await conflict(error);}
      finally{if(busy.has(e.eventKey))lock(e.eventKey,false);}
    }
    async function test(form){
      const e=editorOf(form.dataset.emailsTest),input=form.elements.recipient;if(!e||busy.has(e.eventKey))return;
      const recipient=input.value.trim();if(!recipient||!input.checkValidity()){notice('Adresse email invalide.');input.focus();return;}
      lock(e.eventKey,true);
      try{const {data:result}=await call(ACTION,[['operation','test'],['event_key',e.eventKey],['recipient',recipient],['case_key',form.elements.case_key?.value||''],...at()]);notice(text(result.message)||'Test envoyé.');}
      catch(error){notice(error.message);}
      finally{lock(e.eventKey,false);}
    }
    function customize(unit){
      const e=editorOf(unit.dataset.emailsUnit);if(!e||!child(e))return;customizing.add(e.eventKey);
      const fields=unit.querySelector('[data-emails-fields]');fields.disabled=false;fields.querySelector('select[name="layout_key"]').disabled=false;unit.querySelector('[data-emails-save]').disabled=false;
      unit.querySelector('[data-emails-customize]')?.remove();window.TriplanRichEditor?.init(unit);window.PrototypeControls.enhance(unit);unit.querySelector('input[name="subject_template"]')?.focus();
    }
    /* ---------- Events ---------- */
    const track=event=>{const target=event.target,form=target.closest?.('[data-emails-form]');if(form&&(target.closest('[data-email-editor-visual]')||FIELDS.test(target.name||'')))dirty.add(form.dataset.emailsForm);};
    host.addEventListener('input',track,{signal:events.signal});
    host.addEventListener('change',event=>{
      track(event);const target=event.target;
      if(target.matches('[data-emails-group-select]')){const previous=group;void go({group:target.value,scope:{type:'common',key:'common'}}).then(done=>{if(!done)target.value=previous;});}
      if(target.matches('[data-emails-scope-select]')&&target.value){const previous=scope;void go({scope:{type:target.dataset.emailsScopeSelect,key:target.value}},()=>q('[data-emails-scope-select]')?.focus()).then(done=>{if(!done)target.value=previous.type===target.dataset.emailsScopeSelect?previous.key:'';});}
    },{signal:events.signal});
    host.addEventListener('submit',event=>{
      // The shared rich editor copies the visual content into its source during capture, before this bubble listener.
      const form=event.target;if(form.matches('[data-emails-form]')){event.preventDefault();void save(form);}
      else if(form.matches('[data-emails-test]')){event.preventDefault();void test(form);}
    },{signal:events.signal});
    host.addEventListener('segmentchange',event=>{const device=event.target.closest('.emails-device');if(device)device.closest('.emails-template-preview').querySelector('.emails-preview-stage').dataset.device=event.detail.value;},{signal:events.signal});
    host.addEventListener('click',event=>{
      const button=event.target.closest('button');if(!button||button.disabled)return;
      const segment=button.closest('.emails-audience')&&button.dataset.segmentValue;
      if(segment&&segment!==audience){void go({audience:segment,group:'',scope:{type:'common',key:'common'}});return;}
      if(button.dataset.emailsGroup&&button.dataset.emailsGroup!==group)void go({group:button.dataset.emailsGroup,scope:{type:'common',key:'common'}},()=>q('[data-emails-editor] h2')?.focus());
      if(button.dataset.emailsScope){const [type,key]=button.dataset.emailsScope.split(':');if(type!==scope.type||key!==scope.key)void go({scope:{type,key}},()=>q('[data-emails-scope="'+type+':'+key+'"]')?.focus());}
      if(button.hasAttribute('data-emails-customize'))customize(button.closest('[data-emails-unit]'));
      if(button.hasAttribute('data-emails-reset')){const e=editorOf(button.closest('[data-emails-unit]')?.dataset.emailsUnit);if(e)void reset(e);}
      if(button.hasAttribute('data-emails-insert'))insert(button.closest('[data-email-editor]'));
      if(button.hasAttribute('data-emails-templates-retry'))void load();
    },{signal:events.signal});
    return {
      // ?audience=, ?group=, ?scope_type= and ?scope_key= as the classic page; anything unknown opens the first group.
      open(query={}){if(started)return;audience=query.audience==='team'?'team':'client';group=/^[a-z0-9_]+$/.test(query.group||'')?query.group:'';
        scope=SCOPES.includes(query.scope_type)&&query.scope_type!=='common'&&query.scope_key?{type:query.scope_type,key:String(query.scope_key)}:{type:'common',key:'common'};},
      activate(){if(!started||stale){started=true;stale=false;return load();}return Promise.resolve();},
      // Leaving « Modèles » after « Abandonner »: the edits are dropped and the saved template is read on return.
      discard(){if(dirty.size){dirty.clear();customizing.clear();stale=true;}},
      // A layout created, renamed or deleted in « Mise en page »: the layout choices are read again on return.
      expire(){stale=true;},
      reload(){return dirty.size||busy.size?Promise.resolve(false):load().then(()=>true);},
      leave,state:()=>({audience,group,scope}),hasDraft:()=>dirty.size>0,hasPending:()=>busy.size>0,
      invalidate(){ticket++;request?.abort();},
      destroy(){disposed=true;ticket++;request?.abort();events.abort();releaseSegments?.();window.PrototypeControls.release(host);},
    };
  }
  window.PrototypeEmailTemplates={create,editorModel,rich,insert};
})();
