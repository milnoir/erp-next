/* Live menu editor (#660): the real navigation edited in place. CrmMenus validates and stores every menu. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const SURFACES={header:t('En-tête'),desktop:t('Menu latéral'),mobile:t('Barre mobile')};
  const TYPES=[
    {value:'url',label:t('Page du CRM'),icon:'fa-solid fa-file-lines',detail:t('Ouvre une page du CRM.')},
    {value:'submenu',label:t('Sous-menu'),icon:'fa-solid fa-folder-tree',detail:t('Regroupe d’autres éléments.')},
    {value:'action',label:t('Action'),icon:'fa-solid fa-bolt',detail:t('Créer, replier la navigation ou se déconnecter.')}
  ];
  const STEPS=['',t('Comportement'),t('Cible'),t('Titre et icône')];
  const DEFAULT_ICONS={url:'fa-solid fa-file-lines',submenu:'fa-solid fa-folder',action:'fa-solid fa-bolt'};
  const reduced=()=>typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;

  function mount(host,{notice=()=>{},confirm=spec=>window.CrmConfirm.open(spec)}={}){
    const M=window.TriplanNextMenus,events=new AbortController(),signal=events.signal;
    let library=null,catalogue={icons:{},pages:[],actions:[]},canManage=false,menuId=null,draft=null,baseline=null,device='desktop',busy=false,destroyed=false,drag=null,problems=[],loadError='';
    // Canvas state kept across renders: folded sub-menus, the sub-menu open in the phone and the settings panel.
    const collapsed=new Set();let panel=null,phoneOpen=null,suppressClick=false;
    const empty=()=>({header:[],desktop:[],mobile:[]});
    const current=()=>library?.menus.find(menu=>menu.id===menuId)||null;
    const dirty=()=>!!draft&&(!baseline||JSON.stringify(draft)!==JSON.stringify(baseline));
    const live=message=>{const node=host.querySelector('[data-menu-live]');if(node)node.textContent=message;};

    function select(id){
      const menu=library.menus.find(row=>row.id===id)||library.menus[0]||null;
      menuId=menu?.id||null;draft=menu?{id:menu.id,name:menu.name,surfaces:M.clone(menu.surfaces)}:null;baseline=draft?M.clone(draft):null;problems=[];
      panel=null;phoneOpen=null;collapsed.clear();
    }

    async function load(keep=menuId){
      busy=true;loadError='';render();
      try{
        const data=await M.list({signal});if(destroyed)return;
        library=data;catalogue=data.catalogue||catalogue;canManage=data.can_manage===true;select(keep);
      }catch(error){if(error.name==='AbortError')return;loadError=error.message;}
      finally{busy=false;if(!destroyed)render();}
    }

    /** Ids of the sub-menus containing an element, outermost first. */
    function ancestors(items,id,path=[]){
      for(const item of items){if(item.id===id)return path;const found=ancestors(item.children||[],id,[...path,item.id]);if(found)return found;}
      return null;
    }
    /** Unfolds the sub-menus around an element and, on the phone, opens the menu that shows it. */
    function reveal(surface,id){
      const path=ancestors(draft.surfaces[surface],id)||[];path.forEach(parent=>collapsed.delete(surface+':'+parent));
      if(surface!=='mobile'||device!=='mobile')return;
      const items=draft.surfaces.mobile,top=path[0]||id,visible=M.mobile(items).some(item=>item.id===top&&items.includes(item));
      if(!visible)phoneOpen='overflow';else if(path.length)phoneOpen=top;
    }

    /* ---------- Rendering ---------- */
    const problemKeys=()=>new Set(problems.filter(row=>row.id).map(row=>row.surface+':'+row.id));
    const isSelected=(surface,id)=>panel?.mode==='edit'&&panel.surface===surface&&panel.id===id;
    function node(item,surface,level,keys,overflow){
      const submenu=item.type==='submenu',locked=M.lock(draft,surface,item),label=esc(item.title),selected=isSelected(surface,item.id);
      const folded=submenu&&collapsed.has(surface+':'+item.id),group='menu-group-'+surface+'-'+esc(item.id);
      const children=submenu?'<div class="menu-node-children nav-children" role="group" id="'+group+'" data-children="'+esc(item.id)+'"'+(folded?' hidden':'')+'>'+(item.children||[]).map(child=>node(child,surface,level+1,keys)).join('')
        +(canManage?'<button type="button" class="menu-add menu-add-inside" data-menu-add="'+surface+'" data-parent="'+esc(item.id)+'">'+icon('plus')+'<span>'+t('Ajouter dans « {name} »',{name:label})+'</span></button>':'')+'</div>':'';
      return '<div class="menu-node'+(overflow?' is-overflow':'')+(selected?' is-selected':'')+'" role="treeitem" aria-level="'+level+'"'+(submenu?' aria-expanded="'+!folded+'"':'')+' data-node="'+esc(item.id)+'" data-surface="'+surface+'"'+(keys.has(surface+':'+item.id)?' data-problem':'')+'>'
        +'<div class="menu-node-row">'
        +(canManage?'<button type="button" class="menu-grip" data-grip aria-label="'+t('Déplacer « {name} »',{name:label})+'" aria-describedby="menu-move-help">'+icon('grip-vertical')+'</button>':'')
        +'<button type="button" class="nav-item menu-node-item'+(item.show_title?'':' is-icon-only')+'" data-edit'+(canManage?'':' disabled')+' aria-label="'+(item.show_title?t('Régler « {name} »',{name:label}):t('Régler « {name} », titre masqué',{name:label}))+'"'+(selected?' aria-current="true"':'')+'><i class="'+esc(item.icon||'fa-solid fa-circle')+'" aria-hidden="true"></i><span class="nav-label">'+label+'</span></button>'
        +(item.type==='action'?'<span class="menu-node-tag">'+t('Action')+'</span>':'')+(overflow?'<span class="menu-node-tag">'+t('Dans « Plus »')+'</span>':'')
        +(locked?'<span class="menu-node-lock" title="'+esc(locked.label)+'">'+icon('lock')+'<span class="sr-only">'+esc(locked.label)+'</span></span>':'')
        +(submenu?'<button type="button" class="menu-collapse" data-collapse aria-expanded="'+!folded+'" aria-controls="'+group+'" aria-label="'+(folded?t('Déplier « {name} »',{name:label}):t('Replier « {name} »',{name:label}))+'" title="'+(folded?t('Déplier'):t('Replier'))+'">'+icon(folded?'chevron-right':'chevron-down')+'</button>':'')
        +'</div>'+children+'</div>';
    }
    const addButton=(surface,text=t('Ajouter'))=>canManage?'<button type="button" class="menu-add" data-menu-add="'+surface+'" data-parent="">'+icon('plus')+'<span>'+text+'</span></button>':'';
    function tree(surface,orientation,overflow=new Set()){
      const keys=problemKeys(),items=draft.surfaces[surface];
      return '<div class="menu-tree" role="tree" aria-label="'+SURFACES[surface]+'" data-tree="'+surface+'" data-orientation="'+orientation+'">'
        +(items.length?items.map(item=>node(item,surface,1,keys,overflow.has(item.id))).join(''):'<p class="menu-tree-empty">'+t('Aucun élément dans « {name} ».',{name:SURFACES[surface]})+'</p>')
        +addButton(surface)+'</div>';
    }
    const hidden=(items,visible)=>new Set(items.filter(item=>!visible.some(row=>row.id===item.id)).map(item=>item.id));
    function chip(item){return '<span class="menu-preview-item" title="'+esc(item.title)+'"><i class="'+esc(item.icon||'fa-solid fa-circle')+'" aria-hidden="true"></i>'+(item.show_title?'<span>'+esc(item.title)+'</span>':'')+'</span>';}

    /** One dock slot of the phone: drag it to reorder, click it to set it (a sub-menu also opens above the dock). */
    function dockSlot(item,items,keys){
      if(!items.includes(item)){
        const open=phoneOpen==='overflow';
        return '<div class="menu-dock-more" data-children=""><button type="button" class="menu-dock-slot'+(open?' is-open':'')+'" data-phone-open="overflow" aria-expanded="'+open+'" aria-label="'+t('« Plus » : {count} élément(s) au-delà de la barre',{count:item.children.length})+'" title="'+t('Plus (automatique)')+'">'+icon('ellipsis')+'</button></div>';
      }
      const label=esc(item.title),submenu=item.type==='submenu',selected=isSelected('mobile',item.id),open=phoneOpen===item.id;
      const classes='menu-dock-slot'+(M.isCreate(item)?' is-create':'')+(item.show_title?' has-label':'')+(open?' is-open':'');
      const content='<i class="'+esc(item.icon||'fa-solid fa-circle')+'" aria-hidden="true"></i>'+(item.show_title?'<span class="nav-label">'+label+'</span>':'');
      const control=canManage?'<button type="button" class="'+classes+'" data-grip data-edit aria-label="'+(submenu?t('Régler « {name} », sous-menu',{name:label}):t('Régler « {name} »',{name:label}))+'" aria-describedby="menu-move-help" title="'+label+'"'+(selected?' aria-current="true"':'')+(submenu?' aria-expanded="'+open+'"':'')+'>'+content+'</button>'
        :submenu?'<button type="button" class="'+classes+'" data-phone-open="'+esc(item.id)+'" aria-expanded="'+open+'" aria-label="'+t('{name}, sous-menu',{name:label})+'" title="'+label+'">'+content+'</button>':'<span class="'+classes+'" title="'+label+'">'+content+'<span class="sr-only">'+label+'</span></span>';
      return '<div class="menu-node menu-dock-node'+(selected?' is-selected':'')+'" data-node="'+esc(item.id)+'" data-surface="mobile"'+(keys.has('mobile:'+item.id)?' data-problem':'')+'><div class="menu-node-row">'+control+'</div></div>';
    }
    /** What a dock sub-menu or « Plus » shows above the dock, edited like the sidebar. */
    function phonePopup(items,dock,keys){
      if(phoneOpen==='overflow'){
        const more=dock.find(item=>!items.includes(item));
        if(more)return '<div class="menu-phone-popup" role="group" aria-label="'+t('Plus')+'"><p class="menu-phone-popup-title">'+t('Plus')+' <small>· '+t('rempli automatiquement')+'</small></p><div class="menu-tree" data-orientation="vertical" data-children="">'+more.children.map(item=>node(item,'mobile',1,keys)).join('')+'</div></div>';
      }else{
        const open=phoneOpen&&items.find(item=>item.id===phoneOpen&&item.type==='submenu');
        if(open)return '<div class="menu-phone-popup" role="group" aria-label="'+esc(open.title)+'"><p class="menu-phone-popup-title">'+esc(open.title)+'</p><div class="menu-tree" data-orientation="vertical" data-children="'+esc(open.id)+'">'+(open.children||[]).map(child=>node(child,'mobile',2,keys)).join('')
          +(canManage?'<button type="button" class="menu-add menu-add-inside" data-menu-add="mobile" data-parent="'+esc(open.id)+'">'+icon('plus')+'<span>'+t('Ajouter dans « {name} »',{name:esc(open.title)})+'</span></button>':'')+'</div></div>';
      }
      phoneOpen=null;
      return '<div class="menu-phone-idle"><span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span><p class="menu-hint">'+t('Touchez un sous-menu ou « Plus » pour voir son contenu.')+'</p></div>';
    }
    function canvas(){
      if(device==='mobile'){
        const items=draft.surfaces.mobile,dock=M.mobile(items),keys=problemKeys();
        return '<div class="menu-canvas menu-canvas-mobile"><div class="menu-phone-column"><div class="menu-phone" data-tree="mobile" role="group" aria-label="'+t('Barre mobile')+'"><div class="menu-phone-screen">'+phonePopup(items,dock,keys)+'</div>'
          +'<div class="menu-phone-dock" data-orientation="horizontal" data-dock>'+(dock.length?dock.map(item=>dockSlot(item,items,keys)).join(''):'<p class="menu-tree-empty">'+t('Barre vide')+'</p>')+'</div></div>'
          +addButton('mobile',t('Ajouter dans la barre'))+'</div>'
          +'<div class="menu-canvas-main"><p class="menu-hint">'+t('« Créer » reste au centre de la barre ; au-delà de cinq emplacements, les éléments passent dans « Plus ».')+'</p>'+panelHtml()+'</div></div>';
      }
      // The preview shows the sidebar's own wordmark, which the renderer fills from the brand (#1017).
      const header=draft.surfaces.header,visible=M.compact(header,4),brand=document.querySelector('.brand-name')?.textContent.trim()||'';
      return '<div class="menu-canvas menu-canvas-desktop"><aside class="menu-canvas-sidebar" aria-label="'+t('Menu latéral')+'"><span class="menu-canvas-brand">'+esc(brand)+'</span>'+tree('desktop','vertical')+'</aside>'
        +'<div class="menu-canvas-main"><section class="menu-surface menu-canvas-header"><h3>'+t('En-tête')+'</h3>'+tree('header','horizontal',hidden(header,visible))
        +'<p class="menu-hint">'+t('Aperçu : {items}',{items:visible.length?visible.map(chip).join(''):t('aucun élément')})+'</p></section>'+panelHtml()+'</div></div>';
    }

    /* ---------- Settings panel (adding is a wizard, editing one form) ---------- */
    const steps=()=>panel.type==='submenu'?[1,3]:[1,2,3];
    function field(label,html){return '<label class="field">'+'<span>'+esc(label)+'</span>'+html+'</label>';}
    const targetLabel=(type,target)=>type==='action'?catalogue.actions.find(action=>action.value===target)?.label||target:catalogue.pages.find(page=>page.url===target)?.title||'';
    const targetIcon=(type,target)=>type==='action'?catalogue.actions.find(action=>action.value===target)?.icon:null;
    function typeChoices(compact,disabled=()=>false){
      return '<fieldset class="next-create-choices menu-type-choices'+(compact?' is-compact':'')+'"><legend>'+t('Comportement')+'</legend>'+TYPES.map(type=>'<label class="next-create-choice menu-type-choice"><input type="radio" name="menu-type" data-menu-key="panel-type-'+type.value+'" value="'+type.value+'"'+(type.value===panel.type?' checked':'')+(disabled(type)?' disabled':'')+'><span><i class="'+type.icon+'" aria-hidden="true"></i><strong>'+type.label+'</strong>'+(compact?'':'<small>'+type.detail+'</small>')+'</span></label>').join('')+'</fieldset>';
    }
    /** The CRM's own select, enhanced into the shared searchable picker. */
    function targetField(){
      if(panel.type==='submenu')return '<p class="menu-hint">'+t('Un sous-menu n’a pas de cible : ajoutez-y des éléments.')+'</p>';
      const action=panel.type==='action',rows=action?catalogue.actions.map(row=>[row.value,row.label]):catalogue.pages.map(page=>[page.url,page.title+' — '+page.url]);
      if(panel.target&&!rows.some(([value])=>value===panel.target))rows.unshift([panel.target,panel.target]);
      return field(action?t('Action'):t('Page du CRM'),'<select name="menu-target" data-menu-key="panel-target"><option value="">'+(action?t('Choisir une action…'):t('Choisir une page…'))+'</option>'
        +rows.map(([value,label])=>'<option value="'+esc(value)+'"'+(value===panel.target?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select>');
    }
    function lookFields(){
      return field(t('Titre'),'<input name="title" data-menu-key="panel-title" required maxlength="80" value="'+esc(panel.title)+'">')
        +'<label class="edition-setting-check menu-show-title"><input class="crm-checkbox" type="checkbox" name="show" data-menu-key="panel-show"'+(panel.show?' checked':'')+'><span>'+t('Afficher le titre à côté de l’icône')+'</span></label>'
        +'<div class="field menu-icon-field"><span>'+t('Icône')+'</span><input type="search" name="icon-query" data-menu-key="panel-icon-search" aria-label="'+t('Rechercher une icône')+'" placeholder="'+t('Rechercher une icône…')+'" autocomplete="off" value="'+esc(panel.query)+'">'
        +'<div class="menu-icon-grid" role="listbox" aria-label="'+t('Icônes')+'" data-icon-grid></div><button type="button" class="text-button" data-icon-more hidden>'+t('Afficher plus')+'</button></div>';
    }
    function panelHtml(){
      if(!canManage)return '';
      if(!panel)return '<section class="menu-panel is-idle" data-menu-panel aria-label="'+t('Réglages de l’élément')+'"><p>'+icon('arrow-pointer')+'<span>'+t('Cliquez un élément pour le régler, ou « Ajouter » pour en créer un.')+'</span></p></section>';
      const add=panel.mode==='add',items=draft.surfaces[panel.surface];let found=null,locked=null,hasChildren=false;
      if(!add){found=M.locate(items,panel.id);if(!found){panel=null;return panelHtml();}locked=M.lock(draft,panel.surface,found.item);hasChildren=(found.item.children||[]).length>0;}
      const parent=add&&panel.parent?M.locate(items,panel.parent)?.item.title:found?.parent?.title;
      let body='',submit=t('Appliquer'),back=false;
      if(add){
        const list=steps(),position=list.indexOf(panel.step);submit=position===list.length-1?t('Ajouter'):t('Suivant');back=position>0;
        body='<ol class="menu-wizard-steps">'+list.map(step=>'<li aria-current="'+(step===panel.step?'step':'false')+'">'+STEPS[step]+'</li>').join('')+'</ol>'
          +(panel.step===1?typeChoices(false):panel.step===2?targetField():lookFields());
      }else{
        body=(locked?'<p class="menu-hint">'+icon('lock')+' '+esc(locked.label)+'</p>':'')+lookFields()
          +typeChoices(true,type=>!!locked||(hasChildren&&type.value!=='submenu'))+(hasChildren?'<p class="menu-hint">'+t('Videz ce sous-menu pour changer son comportement.')+'</p>':'')
          +(locked?'<p class="menu-hint">'+esc(targetLabel(panel.type,panel.target)||t('Sous-menu'))+'</p>':targetField());
      }
      return '<section class="menu-panel" data-menu-panel aria-labelledby="menu-panel-title"><form class="menu-panel-form" data-panel-form novalidate>'
        +'<header class="menu-panel-header"><div><h3 id="menu-panel-title" tabindex="-1">'+(add?t('Ajouter un élément'):t('Régler « {name} »',{name:esc(found.item.title)}))+'</h3><small>'+SURFACES[panel.surface]+(parent?' › '+esc(parent):'')+'</small></div>'
        +'<button type="button" class="icon-button" data-panel-close aria-label="'+t('Fermer les réglages')+'" title="'+t('Fermer')+'">'+icon('xmark')+'</button></header>'
        +'<div class="menu-panel-body">'+body+'</div><p class="menu-panel-error" role="alert"'+(panel.error?'':' hidden')+'>'+esc(panel.error)+'</p>'
        +'<footer class="menu-panel-footer">'+(!add&&!locked?'<button type="button" class="button menu-dialog-danger" data-panel-delete>'+t('Supprimer')+'</button>':'')
        +(back?'<button type="button" class="button" data-panel-back>'+t('Retour')+'</button>':'')
        +'<button type="button" class="button" data-panel-close>'+t('Annuler')+'</button><button type="submit" class="button primary" data-menu-key="panel-submit">'+submit+'</button></footer></form></section>';
    }
    function drawIcons(){
      const grid=host.querySelector('[data-icon-grid]');if(!grid||!panel)return;
      const words=panel.query.toLowerCase().split(/\s+/).filter(Boolean),rows=Object.entries(catalogue.icons||{}).filter(([name,keywords])=>words.every(word=>(name+' '+keywords).toLowerCase().includes(word)));
      const shown=rows.slice(0,panel.limit);if(panel.icon&&!shown.some(([name])=>name===panel.icon)&&rows.some(([name])=>name===panel.icon))shown.unshift(rows.find(([name])=>name===panel.icon));
      grid.innerHTML=shown.map(([name])=>'<button type="button" role="option" class="menu-icon-option" data-icon="'+esc(name)+'" aria-selected="'+(name===panel.icon)+'" aria-label="'+esc(name.replace(/^fa-\w+ fa-/,'').replace(/-/g,' '))+'" title="'+esc(name.replace(/^fa-\w+ fa-/,''))+'"><i class="'+esc(name)+'" aria-hidden="true"></i></button>').join('')||'<p class="menu-hint">'+t('Aucune icône trouvée.')+'</p>';
      host.querySelector('[data-icon-more]').hidden=rows.length<=panel.limit;
    }
    function focusPanel(){
      const box=host.querySelector('[data-menu-panel]');if(!box)return;box.scrollIntoView?.({block:'nearest'});
      (box.querySelector('[name="menu-type"]:checked:not(:disabled),[name="title"]')||box.querySelector('h3'))?.focus({preventScroll:true});
    }
    function focusNode(surface,id){host.querySelector('[data-node="'+CSS.escape(id)+'"][data-surface="'+surface+'"] [data-edit]')?.focus({preventScroll:true});}
    function openEdit(surface,id,fromDock){
      const found=M.locate(draft.surfaces[surface],id);if(!found)return;const item=found.item;
      panel={mode:'edit',surface,id,title:item.title,show:item.show_title!==false,icon:item.icon,type:item.type,target:item.target,query:'',limit:60,error:''};
      if(fromDock)phoneOpen=item.type==='submenu'?item.id:null;
      render();focusPanel();
    }
    function openAdd(surface,parent){
      panel={mode:'add',surface,parent:parent||null,step:1,type:'url',target:'',title:'',icon:'',show:true,query:'',limit:60,error:''};
      render();focusPanel();
    }
    function closePanel(){
      const previous=panel;panel=null;render();if(!previous)return;
      if(previous.mode==='edit')focusNode(previous.surface,previous.id);
      else host.querySelector('[data-menu-add="'+previous.surface+'"][data-parent="'+CSS.escape(previous.parent||'')+'"]')?.focus({preventScroll:true});
    }
    function fail(message){if(!panel)return;panel.error=message;const box=host.querySelector('.menu-panel-error');if(box){box.textContent=message;box.hidden=!message;}}
    function submitPanel(){
      if(!panel)return;panel.error='';
      if(panel.mode==='add'){
        const list=steps(),position=list.indexOf(panel.step);
        if(panel.step===2&&!panel.target)return fail(panel.type==='action'?t('Choisissez une action.'):t('Choisissez une page du CRM.'));
        if(position<list.length-1){
          panel.step=list[position+1];
          if(panel.step===3){if(!panel.title)panel.title=targetLabel(panel.type,panel.target);if(!panel.icon)panel.icon=targetIcon(panel.type,panel.target)||DEFAULT_ICONS[panel.type];}
          render();focusPanel();return;
        }
        if(!panel.title.trim())return fail(t('Saisissez un titre.'));
        try{
          const surface=panel.surface,item=M.insert(draft,surface,panel.parent,{title:panel.title.trim(),show_title:panel.show,icon:panel.icon,type:panel.type,target:panel.type==='submenu'?'':panel.target});
          panel=null;problems=[];reveal(surface,item.id);if(item.type==='submenu'&&surface==='mobile'&&device==='mobile'&&!ancestors(draft.surfaces.mobile,item.id)?.length)phoneOpen=item.id;
          render();live(t('« {name} » ajouté.',{name:item.title}));
          if(item.type==='submenu'){notice(t('Ajoutez maintenant un élément dans « {name} ».',{name:item.title}));host.querySelector('[data-menu-add][data-parent="'+CSS.escape(item.id)+'"]')?.focus({preventScroll:true});}
          else focusNode(surface,item.id);
        }catch(error){fail(error.message);}
        return;
      }
      const found=M.locate(draft.surfaces[panel.surface],panel.id);if(!found){panel=null;render();return;}
      const locked=M.lock(draft,panel.surface,found.item);
      if(!panel.title.trim())return fail(t('Saisissez un titre.'));
      if(!locked&&panel.type!=='submenu'&&!panel.target)return fail(panel.type==='action'?t('Choisissez une action.'):t('Choisissez une page du CRM.'));
      try{
        const patch={title:panel.title.trim(),show_title:panel.show,icon:panel.icon};
        if(!locked)Object.assign(patch,{type:panel.type,target:panel.type==='submenu'?'':panel.target});
        const {surface,id}=panel;M.update(draft,surface,id,patch);panel=null;problems=[];render();live(t('« {name} » mis à jour.',{name:patch.title}));focusNode(surface,id);
      }catch(error){fail(error.message);}
    }
    async function deleteItem(){
      if(!panel)return;const {surface,id}=panel,found=M.locate(draft.surfaces[surface],id);if(!found)return;const item=found.item;
      if((item.children||[]).length&&!await confirm({title:t('Supprimer « {name} » ?',{name:item.title}),message:t('Ses {count} élément(s) seront aussi retirés du menu.',{count:item.children.length}),confirmLabel:t('Supprimer'),danger:true}))return;
      try{M.removeItem(draft,surface,id);if(phoneOpen===id)phoneOpen=null;panel=null;problems=[];render();live(t('« {name} » supprimé.',{name:item.title}));}catch(error){fail(error.message);}
    }

    function render(){
      if(destroyed)return;
      if(!library){host.innerHTML=loadError?'<section class="card menu-editor-state" role="alert"><p>'+esc(loadError)+'</p><button type="button" class="button" data-menu-retry>'+t('Réessayer')+'</button></section>':'<section class="card menu-editor-state" role="status"><span class="skeleton-bar"></span><span class="skeleton-bar"></span></section>';return;}
      const menu=current(),roles=menu?.roles||[],isNew=draft&&!draft.id,admin=draft?.id===M.ADMIN;
      const active=document.activeElement&&host.contains(document.activeElement)?document.activeElement:null;
      const focus=active?{node:active.closest('[data-node]')?.dataset.node,surface:active.closest('[data-node]')?.dataset.surface,part:active.hasAttribute('data-grip')?'[data-grip]':active.hasAttribute('data-collapse')?'[data-collapse]':'[data-edit]',key:active.dataset.menuKey}:null;
      window.PrototypeControls?.release(host);
      host.innerHTML='<section class="menu-editor" aria-label="'+t('Éditeur de menus')+'" aria-busy="'+busy+'">'
        +'<header class="menu-editor-toolbar"><label class="field menu-picker"><span class="sr-only">'+t('Menu')+'</span><select data-menu-select data-menu-key="select">'
        +library.menus.map(row=>'<option value="'+esc(row.id)+'"'+(row.id===menuId&&!isNew?' selected':'')+'>'+esc(row.name)+'</option>').join('')+(isNew?'<option value="" selected>'+t('{name} (nouveau)',{name:esc(draft.name)})+'</option>':'')+'</select></label>'
        +(canManage?'<div class="menu-editor-actions"><button type="button" class="icon-button" data-menu-key="new" data-menu-new aria-label="'+t('Nouveau menu')+'" title="'+t('Nouveau menu')+'">'+icon('plus')+'</button><button type="button" class="icon-button" data-menu-key="duplicate" data-menu-duplicate aria-label="'+t('Dupliquer ce menu')+'" title="'+t('Dupliquer')+'"'+(draft?'':' disabled')+'>'+icon('copy')+'</button><button type="button" class="icon-button" data-menu-key="rename" data-menu-rename aria-label="'+t('Renommer ce menu')+'" title="'+t('Renommer')+'"'+(draft?'':' disabled')+'>'+icon('pen')+'</button><button type="button" class="icon-button" data-menu-key="delete" data-menu-delete aria-label="'+t('Supprimer ce menu')+'" title="'+(admin?t('Le menu Administrateur est protégé'):roles.length?t('Réaffectez les rôles avant de supprimer'):t('Supprimer'))+'"'+(!draft||isNew||admin||roles.length?' disabled':'')+'>'+icon('trash-can')+'</button></div>':'')
        +window.PrototypeSegments.html(t('Affichage'),[['desktop',t('Ordinateur')],['mobile',t('Mobile')]],device,{attribute:'data-menu-device',controlled:true})
        +'<span class="menu-editor-status" role="status">'+(busy?t('Enregistrement…'):dirty()?t('Modifications non enregistrées'):'')+'</span>'
        +(canManage?'<div class="menu-editor-save"><button type="button" class="button" data-menu-key="cancel" data-menu-cancel'+(dirty()&&!busy?'':' disabled')+'>'+t('Annuler')+'</button><button type="button" class="button primary" data-menu-key="save" data-menu-save'+(dirty()&&!busy?'':' disabled')+'>'+t('Enregistrer')+'</button></div>':'')+'</header>'
        +'<p class="menu-editor-meta">'+(draft?t('Utilisé par : {roles}',{roles:roles.length?roles.map(role=>esc(role.name)).join(', '):t('aucun rôle')}):t('Aucun menu'))+(canManage?' · <span id="menu-move-help">'+t('Glissez un élément par sa poignée pour le déplacer, ou au clavier Alt + ↑/↓ (Alt + ←/→ dans les barres), Alt + → pour entrer dans le sous-menu précédent, Alt + ← pour en sortir. Cliquez un élément pour le régler.')+'</span>':' · '+t('Lecture seule'))+'</p>'
        +(problems.length?'<div class="menu-editor-error" role="alert"><strong>'+t('À corriger avant d’enregistrer :')+'</strong><ul>'+problems.map(row=>'<li>'+esc(row.message)+'</li>').join('')+'</ul></div>':'')
        +(draft?canvas():'<section class="card menu-editor-state"><p>'+t('Aucun menu. Créez-en un pour commencer.')+'</p></section>')
        +'<div class="sr-only" aria-live="polite" data-menu-live></div></section>';
      // « Créer » keeps the centre column of the dock, like CrmNavigation::mobile.
      const dock=host.querySelector('[data-dock]'),slots=dock?[...dock.children].filter(child=>!child.matches('p')):[],create=slots.findIndex(child=>child.querySelector('.is-create'));
      if(create>=0)slots.forEach((child,index)=>{child.style.gridColumn=String(3+index-create);});
      window.PrototypeSegments.mount(host);window.PrototypeControls?.enhance(host);drawIcons();
      if(focus){const target=focus.node?host.querySelector('[data-node="'+CSS.escape(focus.node)+'"][data-surface="'+focus.surface+'"] '+focus.part)||host.querySelector('[data-node="'+CSS.escape(focus.node)+'"][data-surface="'+focus.surface+'"] [data-edit]'):focus.key?host.querySelector('[data-menu-key="'+focus.key+'"]'):null;target?.focus({preventScroll:true});}
    }

    /* ---------- Menu dialogs ---------- */
    function nameDialog(title,value,apply){
      const element=document.createElement('dialog');element.className='next-create-dialog menu-item-dialog';element.setAttribute('aria-labelledby','menu-dialog-title');
      element.innerHTML='<form class="next-create-form" novalidate><header class="next-create-header"><h2 id="menu-dialog-title">'+esc(title)+'</h2><button type="button" class="icon-button" data-dialog-close aria-label="'+t('Fermer')+'">'+icon('xmark')+'</button></header><div class="next-create-body">'+field(t('Nom du menu'),'<input name="name" required maxlength="80" value="'+esc(value)+'">')+'</div><p class="next-create-error" role="alert" hidden></p><footer class="next-create-footer"><button type="button" class="button" data-dialog-close>'+t('Annuler')+'</button><button type="submit" class="button primary">'+t('Valider')+'</button></footer></form>';
      document.body.append(element);element.showModal?.();if(!element.open)element.setAttribute('open','');
      const close=()=>{element.close?.();element.remove();},error=element.querySelector('.next-create-error'),input=element.querySelector('input');
      element.querySelectorAll('[data-dialog-close]').forEach(button=>button.addEventListener('click',close));
      element.addEventListener('cancel',event=>{event.preventDefault();close();});
      input.focus();input.select();
      element.querySelector('form').addEventListener('submit',event=>{event.preventDefault();const name=input.value.trim(),fault=!name?t('Saisissez un nom de menu.'):library.menus.some(menu=>menu.id!==draft?.id&&M.titleKey(menu.name)===M.titleKey(name))?t('Un menu porte déjà ce nom.'):'';
        error.textContent=fault;error.hidden=!fault;if(fault)return;close();apply(name);});
    }

    /* ---------- Menu actions ---------- */
    async function discard(){return !dirty()||await confirm({title:t('Abandonner les modifications ?'),message:t('Les changements de « {name} » ne seront pas enregistrés.',{name:draft?.name||t('ce menu')}),confirmLabel:t('Abandonner'),danger:true});}
    async function save(){
      problems=M.problems(draft);if(problems.length){render();live(t('Le menu contient des éléments à corriger.'));return;}
      const before=baseline||{surfaces:empty()},changes=M.accessChanges(before,draft,catalogue.pages),roles=current()?.roles||[];
      const details=[{label:t('Rôles'),value:roles.length?roles.map(role=>role.name).join(', '):t('Aucun rôle n’utilise ce menu')}];
      if(changes.gained.length)details.push({label:t('Pages ajoutées'),value:changes.gained.join(', ')});
      if(changes.lost.length)details.push({label:t('Pages retirées'),value:changes.lost.join(', ')});
      const message=draft.id===M.ADMIN?t('Le rôle Administrateur garde l’accès à toutes les pages : ce menu ne change que sa navigation.'):roles.length?(changes.gained.length||changes.lost.length?t('Ces rôles gagnent ou perdent l’accès aux pages listées dès leur prochain chargement de page.'):t('Aucun accès ne change : seuls l’ordre, les titres ou les icônes changent.')):t('L’enregistrement ne change aucun accès tant qu’aucun rôle n’utilise ce menu.');
      if(!await confirm({title:t('Enregistrer « {name} » ?',{name:draft.name}),message,details,confirmLabel:t('Enregistrer')}))return;
      busy=true;render();
      try{
        const result=await M.save(draft,library.revision);if(destroyed)return;
        library=result;catalogue=result.catalogue||catalogue;select(result.saved_id);
        notice(t('Menu enregistré. Les accès s’appliquent au prochain chargement de page.'));live(t('Menu enregistré.'));
      }catch(error){problems=[{message:error.status===409?t('{message} Rechargez les menus : vos modifications non enregistrées seront perdues.',{message:error.message}):error.message}];}
      finally{busy=false;render();}
    }
    async function changeMenu(id){
      if(!await discard()){render();return;}
      select(id);render();
    }

    /* ---------- Drag and drop ---------- */
    let indicator=null,ghost=null;
    function locateNode(element){const surface=element.dataset.surface;return {surface,id:element.dataset.node,found:M.locate(draft.surfaces[surface],element.dataset.node)};}
    function hit(x,y){
      const element=document.elementFromPoint(x,y);if(!element||!host.contains(element))return null;
      const zone=element.closest('[data-tree]');if(!zone||zone.dataset.tree!==drag.surface)return null;
      const group=element.closest('[data-children]');const row=element.closest('.menu-node-row');
      if(!row){
        if(group){
          // An empty data-children (« Plus ») stands for the end of the top level.
          if(!group.dataset.children)return {parent:null,index:draft.surfaces[drag.surface].length,anchor:group,mode:'end'};
          if(drag.node.contains(group))return {invalid:t('Un élément ne peut pas aller dans son propre sous-menu.'),anchor:group,mode:'end'};
          const parent=M.locate(draft.surfaces[drag.surface],group.dataset.children);return parent?{parent:group.dataset.children,index:parent.item.children.length,anchor:group,mode:'end'}:null;
        }
        return {parent:null,index:draft.surfaces[drag.surface].length,anchor:zone,mode:'end'};
      }
      const target=row.closest('[data-node]');if(target===drag.node||drag.node.contains(target))return {invalid:t('Déposez l’élément ailleurs que sur lui-même.'),anchor:row,mode:'inside'};
      const {found}=locateNode(target),rect=row.getBoundingClientRect(),horizontal=target.parentElement?.dataset.orientation==='horizontal';
      const ratio=horizontal?(x-rect.left)/Math.max(1,rect.width):(y-rect.top)/Math.max(1,rect.height);
      if(found.item.type==='submenu'&&ratio>.3&&ratio<.7)return {parent:found.item.id,index:found.item.children.length,anchor:row,mode:'inside'};
      const after=ratio>=.5;return {parent:found.parent?.id||null,index:found.index+(after?1:0),anchor:row,mode:after?'after':'before',horizontal};
    }
    function showIndicator(target){
      indicator ||=Object.assign(document.createElement('div'),{className:'menu-drop-indicator'});if(!indicator.isConnected)document.body.append(indicator);
      if(!target){indicator.hidden=true;return;}
      const rect=target.anchor.getBoundingClientRect(),check=target.invalid?{ok:false,reason:target.invalid}:M.canPlace(draft,drag.surface,drag.id,target.parent);
      indicator.hidden=false;indicator.className='menu-drop-indicator is-'+target.mode+(check.ok?'':' is-invalid')+(target.horizontal?' is-horizontal':'');
      const box=target.mode==='inside'||target.mode==='end'?{left:rect.left,top:rect.top,width:rect.width,height:rect.height}:target.horizontal?{left:(target.mode==='after'?rect.right:rect.left)-1,top:rect.top,width:3,height:rect.height}:{left:rect.left,top:(target.mode==='after'?rect.bottom:rect.top)-1,width:rect.width,height:3};
      Object.assign(indicator.style,{left:box.left+'px',top:box.top+'px',width:box.width+'px',height:box.height+'px'});
      drag.target=check.ok?target:null;const status=host.querySelector('.menu-editor-status');if(status)status.textContent=check.ok?'':check.reason;
    }
    function endDrag(apply){
      const state=drag;drag=null;ghost?.remove();ghost=null;if(indicator)indicator.hidden=true;state?.node.classList.remove('is-dragging');document.body.classList.remove('menu-is-dragging');
      // A drag must not also count as a click on the slot it started from.
      if(state?.active){suppressClick=true;setTimeout(()=>{suppressClick=false;},0);}
      if(!apply||!state?.active||!state.target){if(state?.active)render();return;}
      const before=state.node.getBoundingClientRect(),fromDock=!!state.node.closest('[data-dock]');
      try{M.move(draft,state.surface,state.id,state.target.parent,state.target.index);}catch(error){notice(error.message);render();return;}
      problems=[];reveal(state.surface,state.id);render();const moved=host.querySelector('[data-node="'+CSS.escape(state.id)+'"][data-surface="'+state.surface+'"]');const title=M.locate(draft.surfaces[state.surface],state.id)?.item.title;live(t('« {name} » déplacé.',{name:title}));
      // Settle only within one strip: a slot travelling between the dock and a popup would overflow them mid-flight.
      if(moved&&!reduced()&&moved.animate&&fromDock===!!moved.closest('[data-dock]')){const after=moved.getBoundingClientRect();moved.animate([{transform:'translate('+(before.left-after.left)+'px,'+(before.top-after.top)+'px)'},{transform:'none'}],{duration:180,easing:'cubic-bezier(.23,1,.32,1)'});}
    }
    host.addEventListener('pointerdown',event=>{
      const grip=event.target.closest('[data-grip]');if(!grip||!canManage||busy||event.button!==0||!draft)return;
      const element=grip.closest('[data-node]');drag={id:element.dataset.node,surface:element.dataset.surface,node:element,x:event.clientX,y:event.clientY,active:false,pointer:event.pointerId,target:null};
      grip.setPointerCapture?.(event.pointerId);
    },{signal});
    host.addEventListener('pointermove',event=>{
      if(!drag||event.pointerId!==drag.pointer)return;
      if(!drag.active){if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<5)return;drag.active=true;drag.node.classList.add('is-dragging');document.body.classList.add('menu-is-dragging');
        const row=drag.node.querySelector('.menu-node-row'),rect=row.getBoundingClientRect();ghost=row.cloneNode(true);ghost.className='menu-node-row menu-drag-ghost';ghost.style.width=rect.width+'px';drag.offset={x:drag.x-rect.left,y:drag.y-rect.top};document.body.append(ghost);}
      event.preventDefault();ghost.style.transform='translate('+(event.clientX-drag.offset.x)+'px,'+(event.clientY-drag.offset.y)+'px)';
      showIndicator(hit(event.clientX,event.clientY));
    },{signal});
    host.addEventListener('pointerup',event=>{if(drag&&event.pointerId===drag.pointer)endDrag(true);},{signal});
    host.addEventListener('pointercancel',()=>{if(drag)endDrag(false);},{signal});
    document.addEventListener('keydown',event=>{if(event.key==='Escape'&&drag){event.preventDefault();endDrag(false);}},{signal});

    /* ---------- Clicks, fields and keyboard ---------- */
    host.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&panel&&!event.defaultPrevented&&event.target.closest?.('[data-menu-panel]')&&!event.target.closest('.crm-choice-menu')){event.preventDefault();closePanel();return;}
      const grip=event.target.closest?.('[data-grip]');if(!grip||!event.altKey||!canManage||busy)return;
      const element=grip.closest('[data-node]'),surface=element.dataset.surface,id=element.dataset.node,horizontal=element.parentElement?.dataset.orientation==='horizontal';
      const direction=(horizontal?{ArrowLeft:'up',ArrowRight:'down',ArrowUp:'in'}:{ArrowUp:'up',ArrowDown:'down',ArrowRight:'in',ArrowLeft:'out'})[event.key];if(!direction)return;event.preventDefault();
      try{const result=M.step(draft,surface,id,direction);if(!result){live(t('Déplacement impossible dans cette direction.'));return;}
        problems=[];reveal(surface,id);render();host.querySelector('[data-node="'+CSS.escape(id)+'"][data-surface="'+surface+'"] [data-grip]')?.focus({preventScroll:true});
        const parent=result.parentId?M.locate(draft.surfaces[surface],result.parentId)?.item.title:SURFACES[surface];
        live(t('« {name} » en position {position} dans « {parent} ».',{name:M.locate(draft.surfaces[surface],id).item.title,position:result.index+1,parent}));
      }catch(error){live(error.message);}
    },{signal});
    host.addEventListener('click',event=>{
      const target=event.target.closest('button');if(!target||busy)return;
      if(suppressClick){suppressClick=false;return;}
      if(target.hasAttribute('data-menu-retry'))return void load();
      if(target.dataset.menuDevice){if(device!==target.dataset.menuDevice){device=target.dataset.menuDevice;panel=null;phoneOpen=null;render();}return;}
      if(target.hasAttribute('data-collapse')){const element=target.closest('[data-node]'),key=element.dataset.surface+':'+element.dataset.node;if(collapsed.has(key))collapsed.delete(key);else collapsed.add(key);render();return;}
      if(target.dataset.phoneOpen){phoneOpen=phoneOpen===target.dataset.phoneOpen?null:target.dataset.phoneOpen;render();return;}
      if(!canManage)return;
      if(target.dataset.icon){if(!panel)return;panel.icon=target.dataset.icon;host.querySelectorAll('[data-icon]').forEach(node=>node.setAttribute('aria-selected',String(node===target)));return;}
      if(target.hasAttribute('data-icon-more')){if(panel){panel.limit+=60;drawIcons();}return;}
      if(target.hasAttribute('data-panel-close'))return void closePanel();
      if(target.hasAttribute('data-panel-back')){const list=steps();panel.step=list[Math.max(0,list.indexOf(panel.step)-1)];panel.error='';render();focusPanel();return;}
      if(target.hasAttribute('data-panel-delete'))return void deleteItem();
      if(target.hasAttribute('data-edit')){const element=target.closest('[data-node]');openEdit(element.dataset.surface,element.dataset.node,!!target.closest('[data-dock]'));return;}
      if(target.dataset.menuAdd){openAdd(target.dataset.menuAdd,target.dataset.parent||null);return;}
      if(target.hasAttribute('data-menu-save'))return void save();
      if(target.hasAttribute('data-menu-cancel'))return void(async()=>{if(!await discard())return;if(draft&&!draft.id)select(library.menus[0]?.id);else{draft=M.clone(baseline);problems=[];panel=null;}render();})();
      if(target.hasAttribute('data-menu-new'))return void(async()=>{if(!await discard())return;nameDialog(t('Nouveau menu'),'',name=>{menuId=null;draft={id:'',name,surfaces:empty()};baseline=null;problems=[];panel=null;phoneOpen=null;render();});})();
      if(target.hasAttribute('data-menu-duplicate'))return void(async()=>{const source=current();if(!source||!await discard())return;nameDialog(t('Dupliquer « {name} »',{name:source.name}),t('Copie de {name}',{name:source.name}),name=>{menuId=null;draft={id:'',name,surfaces:M.clone(source.duplicate_surfaces||source.surfaces)};baseline=null;problems=[];panel=null;phoneOpen=null;render();});})();
      if(target.hasAttribute('data-menu-rename'))return void nameDialog(t('Renommer le menu'),draft.name,name=>{draft.name=name;render();});
      if(target.hasAttribute('data-menu-delete'))return void(async()=>{const menu=current();if(!menu||!await confirm({title:t('Supprimer « {name} » ?',{name:menu.name}),message:t('Ce menu n’est utilisé par aucun rôle. La suppression est définitive.'),confirmLabel:t('Supprimer'),danger:true}))return;
        busy=true;render();try{library=await M.remove(menu.id,library.revision);select(library.menus[0]?.id);notice(t('Menu supprimé.'));}catch(error){problems=[{message:error.message}];}finally{busy=false;render();}})();
    },{signal});
    host.addEventListener('input',event=>{
      if(!panel)return;
      if(event.target.name==='title')panel.title=event.target.value;
      else if(event.target.name==='icon-query'){panel.query=event.target.value;panel.limit=60;drawIcons();}
    },{signal});
    host.addEventListener('change',event=>{
      if(event.target.matches('[data-menu-select]'))return void changeMenu(event.target.value);
      if(!panel)return;
      if(event.target.name==='show')panel.show=event.target.checked;
      else if(event.target.name==='menu-target'){panel.target=event.target.value;fail('');}
      else if(event.target.name==='menu-type'){
        panel.type=event.target.value;panel.target='';
        if(panel.mode==='add'){panel.title='';panel.icon='';}else render();
      }
    },{signal});
    host.addEventListener('submit',event=>{if(!event.target.matches('[data-panel-form]'))return;event.preventDefault();submitPanel();},{signal});
    window.addEventListener('beforeunload',event=>{if(dirty()||busy){event.preventDefault();event.returnValue='';}},{signal});

    const ready=load();
    return {ready,reload:()=>load(),hasDraft:()=>dirty(),hasPending:()=>busy,destroy(){destroyed=true;events.abort();ghost?.remove();indicator?.remove();window.PrototypeControls?.release(host);}};
  }
  window.TriplanNextMenuEditor={mount};
})();
