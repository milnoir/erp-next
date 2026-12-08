/* Menu library transport and tree rules for the live menu editor (#660). CrmMenus validates every save. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const SURFACES=['header','desktop','mobile'],MAX_DEPTH=8,MAX_ITEMS=250,ADMIN='legacy-administrator';
  const clone=value=>JSON.parse(JSON.stringify(value));
  const titleKey=value=>String(value??'').trim().replace(/\s+/g,' ').toLowerCase();
  const failure=(message,details={})=>Object.assign(new Error(message),details);

  async function call(action,input={},{signal}={}){
    const config=window.TriplanNextConfig||{},url=new URL(config.ajaxUrl||'',location.href);
    if(!config.ajaxUrl||!config.nonce||url.origin!==location.origin)throw failure(t('Session indisponible. Reconnectez-vous.'));
    const body=new URLSearchParams({action:'crm_menus_'+action,nonce:config.nonce,...input});
    let response,result;
    try{response=await fetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body,signal});result=await response.json();}
    catch(error){if(error.name==='AbortError')throw error;throw failure(action==='list'?t('Menus indisponibles. Réessayez.'):t('Enregistrement non confirmé. Rechargez les menus avant de recommencer.'),{uncertain:action!=='list'});}
    if(!response.ok||result?.success!==true)throw failure(result?.data?.message||t('La demande a échoué.'),{status:response.status});
    return result.data;
  }
  const list=options=>call('list',{catalogue:'1'},options);
  const save=(menu,revision)=>call('save',{revision:String(revision),menu:JSON.stringify({id:menu.id||'',name:menu.name,surfaces:menu.surfaces})});
  const remove=(id,revision)=>call('delete',{id,revision:String(revision)});

  /** Finds an item anywhere in a surface: its list, index, parent item and level (1 = top). */
  function locate(items,id,parent=null,level=1){
    for(let index=0;index<items.length;index++){
      const item=items[index];if(item.id===id)return {list:items,index,item,parent,level};
      const found=locate(item.children||[],id,item,level+1);if(found)return found;
    }
    return null;
  }
  const height=item=>1+Math.max(0,...(item.children||[]).map(height));
  const contains=(item,id)=>(item.children||[]).some(child=>child.id===id||contains(child,id));
  const count=items=>items.reduce((total,item)=>total+1+count(item.children||[]),0);
  const total=menu=>SURFACES.reduce((sum,surface)=>sum+count(menu.surfaces[surface]||[]),0);
  const ids=items=>items.flatMap(item=>[item.id,...ids(item.children||[])]);

  /** The administrator menu must keep Configuration (desktop, top level) and its Menus entry. */
  function lock(menu,surface,item){
    if(menu.id!==ADMIN||surface!=='desktop')return null;
    if(item.id==='settings')return {parent:null,label:t('Configuration reste au premier niveau du menu Administrateur.')};
    if(item.id==='menu-builder')return {parent:'settings',label:t('Menus reste dans Configuration pour garder l’accès à cet éditeur.')};
    return null;
  }

  /** Whether `itemId` may move under `parentId` (null = top level); returns the reason shown to the user when not. */
  function canPlace(menu,surface,itemId,parentId){
    const items=menu.surfaces[surface],source=locate(items,itemId);if(!source)return {ok:false,reason:t('Élément introuvable.')};
    const locked=lock(menu,surface,source.item);if(locked&&(parentId??null)!==locked.parent)return {ok:false,reason:locked.label};
    if(parentId===itemId||(parentId&&contains(source.item,parentId)))return {ok:false,reason:t('Un élément ne peut pas aller dans son propre sous-menu.')};
    const target=parentId?locate(items,parentId):null;
    if(parentId&&(!target||target.item.type!=='submenu'))return {ok:false,reason:t('Seul un sous-menu peut contenir des éléments.')};
    if((target?target.level:0)+height(source.item)>MAX_DEPTH)return {ok:false,reason:t('Un menu a {max} niveaux au maximum.',{max:MAX_DEPTH})};
    const siblings=target?target.item.children:items;
    if(siblings.some(other=>other.id!==itemId&&titleKey(other.title)===titleKey(source.item.title)))return {ok:false,reason:t('« {name} » existe déjà à ce niveau.',{name:source.item.title})};
    return {ok:true};
  }

  /** Moves an item to `index` among the children of `parentId` (null = top level). */
  function move(menu,surface,itemId,parentId,index){
    const check=canPlace(menu,surface,itemId,parentId);if(!check.ok)throw failure(check.reason);
    const items=menu.surfaces[surface],source=locate(items,itemId);
    const siblings=parentId?locate(items,parentId).item.children:items;
    let position=Math.max(0,Math.min(index,siblings.length));
    if(source.list===siblings&&source.index<position)position--;
    source.list.splice(source.index,1);siblings.splice(position,0,source.item);
    return {parentId,index:position};
  }

  /** Keyboard moves: up/down among siblings, into the previous sub-menu, out to the parent's level. */
  function step(menu,surface,itemId,direction){
    const items=menu.surfaces[surface],source=locate(items,itemId);if(!source)return null;
    const parentId=source.parent?.id||null;
    if(direction==='up'||direction==='down'){
      const next=source.index+(direction==='up'?-1:2);if(next<0||next>source.list.length)return null;
      return move(menu,surface,itemId,parentId,next);
    }
    if(direction==='in'){
      const previous=source.list[source.index-1];if(!previous||previous.type!=='submenu')return null;
      return move(menu,surface,itemId,previous.id,previous.children.length);
    }
    if(direction==='out'&&source.parent){
      const parent=locate(items,source.parent.id);
      return move(menu,surface,itemId,parent.parent?.id||null,parent.index+1);
    }
    return null;
  }

  function insert(menu,surface,parentId,item){
    const items=menu.surfaces[surface];
    if(total(menu)>=MAX_ITEMS)throw failure(t('{max} éléments maximum par menu.',{max:MAX_ITEMS}));
    const parent=parentId?locate(items,parentId):null;
    if(parentId&&(!parent||parent.item.type!=='submenu'))throw failure(t('Seul un sous-menu peut contenir des éléments.'));
    if(parent&&parent.level+1>MAX_DEPTH)throw failure(t('Un menu a {max} niveaux au maximum.',{max:MAX_DEPTH}));
    const siblings=parent?parent.item.children:items;
    if(siblings.some(other=>titleKey(other.title)===titleKey(item.title)))throw failure(t('« {name} » existe déjà à ce niveau.',{name:item.title}));
    const entry={...item,id:item.id||uniqueId(items,item.title),children:item.type==='submenu'?item.children||[]:[]};
    siblings.push(entry);return entry;
  }

  function update(menu,surface,itemId,patch){
    const items=menu.surfaces[surface],found=locate(items,itemId);if(!found)throw failure(t('Élément introuvable.'));
    const locked=lock(menu,surface,found.item);
    if(locked&&((patch.type&&patch.type!==found.item.type)||(patch.target!==undefined&&patch.target!==found.item.target)))throw failure(locked.label);
    if(patch.title!==undefined&&found.list.some(other=>other!==found.item&&titleKey(other.title)===titleKey(patch.title)))throw failure(t('« {name} » existe déjà à ce niveau.',{name:patch.title}));
    if(patch.type&&patch.type!=='submenu'&&found.item.children?.length)throw failure(t('Videz ce sous-menu avant de changer son comportement.'));
    Object.assign(found.item,patch);if(found.item.type!=='submenu')found.item.children=[];
    return found.item;
  }

  function removeItem(menu,surface,itemId){
    const found=locate(menu.surfaces[surface],itemId);if(!found)return null;
    const locked=lock(menu,surface,found.item);if(locked||(found.item.children||[]).some(child=>lock(menu,surface,child)))throw failure(t('Cet élément est protégé. {reason}',{reason:locked?.label||''}));
    found.list.splice(found.index,1);return found.item;
  }

  function uniqueId(items,title){
    const taken=new Set(ids(items)),base=(String(title||'element').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'element');
    let id=base,suffix=2;while(taken.has(id))id=base+'-'+suffix++;return id;
  }

  /** Problems the server would refuse, to highlight before saving. */
  function problems(menu){
    const rows=[];
    if(!String(menu.name||'').trim())rows.push({message:t('Donnez un nom au menu.')});
    if(total(menu)>MAX_ITEMS)rows.push({message:t('{max} éléments maximum par menu.',{max:MAX_ITEMS})});
    for(const surface of SURFACES)(function visit(items,level){
      const seen=new Set();
      for(const item of items){
        if(seen.has(titleKey(item.title)))rows.push({surface,id:item.id,message:t('« {name} » existe deux fois au même niveau.',{name:item.title})});seen.add(titleKey(item.title));
        if(level>MAX_DEPTH)rows.push({surface,id:item.id,message:t('« {name} » dépasse {max} niveaux.',{name:item.title,max:MAX_DEPTH})});
        if(item.type==='submenu'&&!(item.children||[]).length)rows.push({surface,id:item.id,message:t('Ajoutez un élément dans le sous-menu « {name} ».',{name:item.title})});
        visit(item.children||[],level+1);
      }
    })(menu.surfaces[surface]||[],1);
    return rows;
  }

  /** Every CRM page a menu links to grants access to it (CrmMenus::roleAccess). */
  function pages(menu){
    const urls=new Set();
    for(const surface of SURFACES)(function visit(items){for(const item of items){if(item.type==='url'&&item.target)urls.add(item.target);visit(item.children||[]);}})(menu.surfaces[surface]||[]);
    return urls;
  }
  function accessChanges(before,after,catalogue=[]){
    const label=url=>catalogue.find(page=>page.url===url)?.title||url,was=pages(before),now=pages(after);
    return {gained:[...now].filter(url=>!was.has(url)).map(label),lost:[...was].filter(url=>!now.has(url)).map(label)};
  }

  /** CrmNavigation::compact and ::mobile live in menu-nav.js, shared with the shell. */
  const {compact,isCreate,mobile}=window.TriplanNextMenuNav;

  window.TriplanNextMenus={SURFACES,MAX_DEPTH,MAX_ITEMS,ADMIN,clone,titleKey,list,save,remove,locate,canPlace,move,step,insert,update,removeItem,uniqueId,problems,accessChanges,compact,isCreate,mobile,lock,total};
})();
