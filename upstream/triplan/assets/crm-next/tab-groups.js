/* Groups of open tabs (#1677): a name, a colour and a run of tabs in the row. workspace-host.js owns the tabs and their
   order; this file owns which tab belongs to which group, draws the groups and their menus, and saves them to the
   account (workspace-preferences.js). A group keeps its tabs side by side and disappears with its last one. One that
   opened by itself (gather(), #1687) is saved once a person renames it, colours it or adds a tab. */
(() => {
  'use strict';
  const {t,tn}=window.CrmNextI18n;
  const host=document.querySelector('#record-tabs');
  if(!host)return;
  const MAX=20,colors=[['violet',t('Violet')],['amber',t('Ambre')],['blue',t('Bleu')],['green',t('Vert')],['pink',t('Rose')],['grey',t('Gris')]];
  const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const groups=new Map(),members=new Map(),nodes=new Map();
  let row=null,saved=new Map(),panel=null,edited=null,dismissed={};
  const of=key=>members.get(String(key));
  const store=()=>window.CrmNextWorkspacePreferences;
  const records=count=>tn(count,'{count} fiche','{count} fiches');
  const shown=()=>{const runs=new Map();for(const key of row?.keys()||[])if(of(key))runs.set(of(key),[...runs.get(of(key))||[],key]);return runs;};
  const refresh=()=>row?.set(row.keys());
  const opener=key=>[...host.querySelectorAll('.record-tab')].find(tab=>tab.dataset.tabId===String(key))?.firstElementChild;

  // Membership
  /** Each group's tabs side by side, from its first one; what no open tab uses any more is forgotten. */
  function arrange(keys){
    const open=new Set(keys.map(String)),runs=new Map();
    for(const key of [...members.keys()])if(!open.has(key))members.delete(key);
    for(const key of keys)if(of(key))runs.set(of(key),[...runs.get(of(key))||[],key]);
    for(const id of [...groups.keys()])if(!runs.has(id)){groups.delete(id);nodes.delete(id);if(edited===id)closePanel();}
    const done=new Set();
    return keys.flatMap(key=>{const id=of(key);if(!id)return [key];if(done.has(id))return [];done.add(id);return runs.get(id);});
  }
  const full=()=>[...groups.values()].filter(group=>!group.auto).length>=MAX;
  /** A person changed an automatic group: from now on it is theirs, unless the account has no room left for it. */
  const own=id=>{const group=groups.get(id);if(group?.auto&&!full())group.auto=false;};
  function create(keys,values={}){
    const uses=color=>[...groups.values()].filter(group=>group.color===color).length;let id;
    do id='g'+Math.random().toString(36).slice(2,10).padEnd(8,'0');while(groups.has(id));
    groups.set(id,{name:t('Nouveau groupe'),color:colors.reduce((least,[color])=>uses(color)<uses(least)?color:least,colors[0][0]),folded:false,absent:[],...values});
    for(const key of keys)members.set(String(key),id);
    return id;
  }
  const place=(key,id)=>{if(id)members.set(String(key),id);else members.delete(String(key));};
  /** The same, by hand. */
  const put=(key,id)=>{if(id&&of(key)!==id)own(id);place(key,id);};
  /** Into a group, after its last tab, or out of any group, at the end of the row. */
  function move(key,id){
    const keys=row.keys().filter(item=>item!==key);place(key,null);if(id)own(id);
    const last=id?keys.findLastIndex(item=>of(item)===id):-1;keys.splice(last<0?keys.length:last+1,0,key);place(key,id);
    glide(()=>row.set(keys));
  }
  function fold(id,folded){
    const group=groups.get(id);if(!group)return;
    group.folded=folded;if(folded)closePanel();glide(refresh);
  }
  /** The tabs that stay slide to their new place; nothing moves for the keyboard or with reduced motion. */
  function glide(change){
    const before=new Map([...host.children].map(node=>[node,node.getBoundingClientRect().left]));change();
    if(!window.CrmNextMotion?.enabled())return;
    for(const node of host.children){const delta=before.has(node)?before.get(node)-node.getBoundingClientRect().left:0;if(delta)window.CrmNextMotion.animate(node,[{transform:'translateX('+delta+'px)'},{transform:'none'}],{duration:180});}
  }

  // Account
  /** The account's groups, folded; answers their tabs [{key, name}]. known(key): this page can open that record. */
  function restore(known){
    const tabs=[];
    for(const [id,group] of Object.entries(store()?.groups?.()||{}).sort(([,a],[,b])=>a.order-b.order)){
      const mine=group.tabs.filter(tab=>known(tab.key)&&!of(tab.key));if(!mine.length)continue;
      // Records of a module this page does not load stay in the saved group.
      groups.set(id,{name:group.name||t('Nouveau groupe'),color:group.color,folded:true,absent:group.tabs.filter(tab=>!known(tab.key))});
      for(const tab of mine){members.set(tab.key,id);tabs.push(tab);}
    }
    saved=new Map([...groups.keys()].map((id,order)=>[id,stamp(id,order,tabs.filter(tab=>of(tab.key)===id).map(tab=>tab.key))]));
    return tabs;
  }
  const stamp=(id,order,keys)=>{const {name,color}=groups.get(id);return JSON.stringify([name,color,order,keys.map(String)]);};
  /** Saves the groups that changed, one by one: those of another browser tab stay. */
  function save(name){
    const next=new Map();let order=0;
    for(const [id,run] of shown()){
      if(groups.get(id).auto)continue;
      const keys=run.filter(key=>!String(key).endsWith(':new')),mark=stamp(id,order,keys),group=groups.get(id);
      if(saved.get(id)!==mark)store()?.setGroup?.(id,{name:group.name,color:group.color,order,tabs:[...keys.map(key=>({key:String(key),name:name(key)})),...group.absent]});
      next.set(id,mark);order++;
    }
    for(const id of saved.keys())if(!next.has(id))store()?.setGroup?.(id,null);
    saved=next;
  }

  // Row
  function capsule(id){
    if(nodes.has(id))return nodes.get(id);
    const node=document.createElement('div');node.dataset.tabGroup=id;node.setAttribute('role','group');
    node.innerHTML='<button type="button" class="tab-group-label" data-group-toggle>'+icon('chevron-right')+'<span class="tab-group-name"></span><span class="tab-group-count" aria-hidden="true"></span></button>'
      +'<button type="button" class="icon-button tab-group-more" data-group-menu aria-haspopup="dialog">'+icon('ellipsis')+'</button>';
    nodes.set(id,node);return node;
  }
  const fill=(parent,children)=>{if(children.length!==parent.children.length||children.some((node,index)=>parent.children[index]!==node))parent.replaceChildren(...children);};
  function render(keys,tabs,selected){
    const top=[],runs=new Map();
    keys.forEach((key,index)=>{
      const id=of(key),tab=tabs[index];tab.hidden=!!groups.get(id)?.folded;
      if(!id){top.push(tab);return;}
      if(!runs.has(id)){runs.set(id,[]);top.push(capsule(id));}
      runs.get(id).push(tab);
    });
    const scroll=host.scrollLeft;fill(host,top);
    for(const [id,run] of runs){
      const {name,color,folded}=groups.get(id),node=nodes.get(id),label=node.firstElementChild,more=node.lastElementChild;
      fill(node,[label,...run,more]);
      node.className='tab-group tab-tone-'+color+(folded&&run.some(tab=>tab.dataset.tabId===String(selected))?' has-current':'');node.toggleAttribute('data-folded',folded);
      node.setAttribute('aria-label',t('Groupe {name}',{name}));
      label.querySelector('.tab-group-name').textContent=name;label.querySelector('.tab-group-count').textContent=folded?run.length:'';
      label.setAttribute('aria-expanded',String(!folded));label.setAttribute('aria-label',name+' · '+records(run.length));label.title=name+' · '+(folded?t('Déplier le groupe'):t('Replier le groupe'));
      more.hidden=folded;more.setAttribute('aria-label',t('Actions du groupe {name}',{name}));more.title=t('Actions du groupe');
    }
    if(host.scrollLeft!==scroll)host.scrollLeft=scroll;
  }
  /** The group's block in the list of open records. */
  function heading(id){
    const group=groups.get(id),node=document.createElement('div');node.className='next-tabs-group tab-tone-'+group.color;node.setAttribute('role','group');node.setAttribute('aria-label',group.name);
    node.innerHTML='<div class="next-tabs-group-name" role="presentation"><i class="tab-group-dot" aria-hidden="true"></i><span>'+esc(group.name)+'</span></div>';return node;
  }

  // Menus
  function closePanel(focus=false){
    const id=edited;edited=null;if(panel?.matches(':popover-open'))panel.hidePopover();
    if(focus)nodes.get(id)?.firstElementChild.focus({preventScroll:true});
  }
  function openPanel(id){
    const group=groups.get(id),node=nodes.get(id);if(!group||!node?.isConnected)return;
    if(!panel){
      panel=document.createElement('div');panel.id='tab-group-menu';panel.className='record-actions-menu tab-group-menu';panel.setAttribute('popover','auto');panel.setAttribute('role','dialog');document.body.append(panel);
      // A press on the three dots first closes the open menu: its click must not open it again.
      panel.addEventListener('beforetoggle',event=>{if(event.newState==='closed'){dismissed={id:edited,at:Date.now()};edited=null;}});
      panel.addEventListener('input',event=>{const current=groups.get(edited);if(!current||!event.target.matches('input'))return;current.name=event.target.value.trim()||t('Nouveau groupe');own(edited);refresh();});
      panel.addEventListener('keydown',event=>{if(event.key==='Escape'||event.key==='Enter'&&event.target.matches('input')){event.preventDefault();closePanel(true);}});
      panel.addEventListener('click',event=>{
        const button=event.target.closest('button'),id=edited,current=groups.get(id);if(!button||!current)return;
        if(button.dataset.groupColor){
          current.color=button.dataset.groupColor;own(id);refresh();
          for(const swatch of panel.querySelectorAll('[data-group-color]'))swatch.setAttribute('aria-pressed',String(swatch===button));
          return;
        }
        const run=shown().get(id)||[];closePanel();
        if(button.dataset.groupChoice==='ungroup'){for(const key of run)place(key,null);glide(refresh);opener(run[0])?.focus({preventScroll:true});}
        else row.close(run);
      });
      window.addEventListener('resize',()=>closePanel());
    }
    window.CrmNextRecords?.closeMenu?.();closePanel();edited=id;const run=shown().get(id)||[];
    panel.setAttribute('aria-label',t('Actions du groupe'));
    panel.innerHTML='<label class="tab-group-field"><span>'+esc(t('Nom du groupe'))+'</span><input type="text" maxlength="40" autocomplete="off" value="'+esc(group.name)+'"></label>'
      +'<div class="tab-group-colors" role="group" aria-label="'+esc(t('Couleur'))+'">'+colors.map(([color,label])=>'<button type="button" class="tab-tone-'+color+'" data-group-color="'+color+'" aria-pressed="'+(group.color===color)+'" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+icon('check')+'</button>').join('')+'</div>'
      +'<button type="button" data-group-choice="ungroup">'+icon('object-ungroup')+'<span>'+esc(t('Dégrouper'))+'</span><small>'+esc(t('garde les fiches'))+'</small></button>'
      +'<button type="button" class="is-danger" data-group-choice="close">'+icon('xmark')+'<span>'+esc(t('Fermer le groupe'))+'</span><small>'+esc(records(run.length))+'</small></button>';
    panel.showPopover();
    const rect=node.getBoundingClientRect(),bounds=panel.getBoundingClientRect();
    panel.style.left=Math.max(8,Math.min(rect.left,innerWidth-bounds.width-8))+'px';panel.style.top=Math.max(8,Math.min(rect.bottom+6,innerHeight-bounds.height-8))+'px';
    const input=panel.querySelector('input');input.focus({preventScroll:true});input.select();
  }
  function tabMenu(tab){
    const key=row.keys().find(item=>String(item)===tab.dataset.tabId),mine=of(key),button=tab.firstElementChild;if(key===undefined)return;
    const items=[{action:'new',label:t('Nouveau groupe'),icon:'folder-plus',disabled:full()},
      ...[...shown().keys()].filter(id=>id!==mine).map(id=>({action:id,label:t('Ajouter à « {name} »',{name:groups.get(id).name}),iconClass:'tab-group-dot tab-tone-'+groups.get(id).color})),
      ...(mine?[{action:'leave',label:t('Retirer du groupe'),icon:'arrow-right-from-bracket'}]:[]),{action:'close',label:t('Fermer'),icon:'xmark'}];
    window.CrmNextRecords.openMenu(button,items,choice=>{
      if(choice==='close')row.close([key]);
      else if(choice==='new'){const id=create([key]);refresh();openPanel(id);}
      else{move(key,choice==='leave'?null:choice);opener(key)?.focus({preventScroll:true});}
    },{label:t('Actions de l’onglet')});
  }
  function menuAt(target){
    const group=target.closest('[data-group-toggle],[data-group-menu]')?.closest('.tab-group'),tab=target.closest('.record-tab');
    if(group)openPanel(group.dataset.tabGroup);else if(tab)tabMenu(tab);
    return !!(group||tab);
  }
  host.addEventListener('click',event=>{
    const button=event.target.closest('[data-group-toggle],[data-group-menu]'),id=button?.closest('.tab-group')?.dataset.tabGroup;if(!id)return;
    if(button.matches('[data-group-toggle]'))fold(id,!groups.get(id)?.folded);
    else if(dismissed.id!==id||Date.now()-dismissed.at>250)openPanel(id);
  });
  host.addEventListener('contextmenu',event=>{if(!event.shiftKey&&row&&menuAt(event.target))event.preventDefault();});
  host.addEventListener('keydown',event=>{if((event.key==='ContextMenu'||event.key==='F10'&&event.shiftKey)&&row&&menuAt(event.target))event.preventDefault();});

  window.CrmNextTabGroups={
    /** The workspace's row: keys(), set(keys) draws them again, close(keys) asks about unsaved changes first. */
    connect(value){row=value;},
    of,arrange,render,restore,save,place:put,heading,open:openPanel,
    /** Dropped on another tab: both in a new group, or in that tab's own. */
    join(key,target){const id=of(target)||(full()?null:create([target]));if(id)put(key,id);return id;},
    /** A record opened from a grouped one stays with it. */
    link(key,from){if(of(from))place(key,of(from));return of(key);},
    /** A record opened with its companions: it joins the one already in a group, else they all make a new group, whose
        keys come back. The group it was put in by hand, or opened from (linked), stays, unless that one is automatic. */
    gather(key,keys,name,linked){
      const mine=of(key);if(mine&&(mine!==linked||!groups.get(mine)?.auto))return [];
      const home=keys.filter(item=>String(item)!==String(key)).map(of).find(Boolean);
      if(home){place(key,home);groups.get(home).folded=false;return [];}
      create(keys,{name,auto:true});return keys;
    },
    reveal(key){const group=groups.get(of(key));if(group)group.folded=false;},
    rekey(old,next){const id=of(old);place(old,null);place(next,id);},
  };
})();
