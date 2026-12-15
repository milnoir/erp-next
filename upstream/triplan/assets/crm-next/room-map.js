/* Accommodation room map (#1164): groups (buildings, floors…) that hold sub-groups and rooms, on the provider record.
   The read view opens each group's or room's description and team thread; the « Plan des chambres » section editor
   builds the tree with pointer and keyboard moves. RoomMap.php validates and stores it. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  // Same limits as RoomMap.php.
  const LIMIT={nodes:600,depth:6,places:50,title:80,description:1000,bulk:100};
  const plural=(count,one,many)=>count+' '+(count>1?many:one);
  const reduced=()=>document.documentElement.classList.contains('reduce-motion')||matchMedia('(prefers-reduced-motion: reduce)').matches;
  let sequence=0;

  /** The server map, normalized: nodes in document order; a node whose parent is missing or a room shows at the top level. */
  function model(raw){
    const value=raw&&typeof raw==='object'?raw:{},kinds=new Map(),nodes=[];
    for(const row of Array.isArray(value.nodes)?value.nodes:[]){
      const id=Number(row?.id);if(!Number.isSafeInteger(id)||id<1||kinds.has(id))continue;
      const kind=row.kind==='group'?'group':'room',parent=Number(row.parent);
      nodes.push({id,parent:kinds.get(parent)==='group'?parent:0,kind,title:String(row.title??''),description:String(row.description??''),
        places:kind==='room'?Math.max(0,Math.trunc(Number(row.places))||0):0,comments:Math.max(0,Math.trunc(Number(row.comments))||0)});
      kinds.set(id,kind);
    }
    return {version:typeof value.version==='string'?value.version:'',nodes};
  }
  const childrenOf=nodes=>{const map=new Map([[0,[]]]);nodes.forEach(node=>{if(!map.has(node.parent))map.set(node.parent,[]);map.get(node.parent).push(node);});return map;};
  /** Rooms and places under each group, and under 0 for the whole map. */
  function totals(nodes){
    const byId=new Map(nodes.map(node=>[node.id,node])),out=new Map([[0,{rooms:0,places:0,groups:0}]]);
    nodes.forEach(node=>{if(node.kind==='group'){out.set(node.id,{rooms:0,places:0,groups:0});out.get(0).groups++;}});
    nodes.forEach(node=>{if(node.kind!=='room')return;for(let parent=node.parent;;parent=byId.get(parent).parent){const sum=out.get(parent);sum.rooms++;sum.places+=node.places;if(!parent)break;}});
    return out;
  }
  const amount=sum=>sum.rooms?plural(sum.rooms,'chambre','chambres')+' · '+plural(sum.places,'place','places'):'Aucune chambre';
  const summary=nodes=>{if(!nodes.length)return 'Aucune chambre pour l’instant.';const sum=totals(nodes).get(0);return amount(sum)+(sum.groups?' · '+plural(sum.groups,'groupe','groupes'):'');};
  // Consecutive rooms share one tile grid; a group takes the full width.
  function runs(list){const out=[];for(const node of list){if(node.kind==='room'&&out.at(-1)?.rooms)out.at(-1).rooms.push(node);else out.push(node.kind==='room'?{rooms:[node]}:{group:node});}return out;}
  const badge=node=>node.comments?'<span class="room-badge">'+icon('comment')+'<span aria-hidden="true">'+node.comments+'</span><span class="sr-only">'+plural(node.comments,'commentaire','commentaires')+'</span></span>':'';
  const groupIcon=depth=>depth===1?'building':'layer-group';

  /* ---------- Read view ---------- */
  function tree(map,selected){
    const kids=childrenOf(map.nodes),sums=totals(map.nodes);
    const tile=node=>'<li><button type="button" class="room-tile" data-room-select="'+node.id+'" aria-expanded="'+(node.id===selected)+'"><strong>'+esc(node.title)+'</strong><span class="room-tile-meta">'+icon('bed')+'<span>'+plural(node.places,'place','places')+'</span>'+badge(node)+'</span></button></li>';
    const group=(node,depth)=>'<section class="room-group" data-room-group="'+node.id+'"><button type="button" class="room-group-head" data-room-select="'+node.id+'" aria-expanded="'+(node.id===selected)+'">'+icon(groupIcon(depth))+'<strong>'+esc(node.title)+'</strong>'+badge(node)+'<span class="room-meta">'+amount(sums.get(node.id))+'</span></button><div class="room-group-body">'+(branch(node.id,depth+1)||'<p class="room-map-none">Aucune chambre.</p>')+'</div></section>';
    const branch=(parent,depth)=>runs(kids.get(parent)||[]).map(run=>run.rooms?'<ul class="room-tiles">'+run.rooms.map(tile).join('')+'</ul>':group(run.group,depth)).join('');
    return branch(0,1);
  }
  /** The record block's markup; view() makes it interactive. */
  function render(raw){
    const map=model(raw);
    return '<div class="room-map" data-room-map><p class="room-map-summary" data-room-summary>'+esc(summary(map.nodes))+'</p><div class="room-map-tree" data-room-tree>'+tree(map,0)+'</div><div class="room-detail" data-room-detail hidden></div></div>';
  }
  function details(map,id){
    const byId=new Map(map.nodes.map(node=>[node.id,node])),node=byId.get(id);
    if(!node)return '<p class="room-map-none">Cet élément a été retiré du plan.</p>';
    const path=[];for(let parent=node.parent;parent;parent=byId.get(parent)?.parent||0)path.unshift(byId.get(parent)?.title||'');
    const fact=node.kind==='room'?['Places',plural(node.places,'place','places')]:['Contenu',amount(totals(map.nodes).get(node.id))];
    return '<div class="room-detail-head"><div class="room-detail-title">'+(path.length?'<span class="room-detail-path">'+esc(path.join(' › '))+'</span>':'')+'<h4>'+icon(node.kind==='room'?'bed':'layer-group')+'<span>'+esc(node.title)+'</span></h4></div><button type="button" class="icon-button" data-room-close aria-label="Fermer « '+esc(node.title)+' »" title="Fermer">'+icon('xmark')+'</button></div>'
      +'<dl class="identity-read workspace-facts"><div><dt>'+fact[0]+'</dt><dd>'+esc(fact[1])+'</dd></div></dl>'
      +(node.description?'<p class="room-detail-description">'+esc(node.description)+'</p>':'<p class="room-map-none">Aucune description.</p>');
  }
  /**
   * The read view of one record block: a group or room opens its description and team thread right under its row.
   * The thread is the shared comments module (kind « room »); update() follows record syncs without losing it.
   */
  function view(card,record,options={}){
    let map=model(record?.rooms),selected=0,thread=null,disposed=false;
    const controller=new AbortController(),detailId='room-detail-'+(++sequence),part=selector=>card.querySelector(selector);
    const changed=()=>{if(!disposed)options.onChange?.();};
    function place(){
      const detail=part('[data-room-detail]'),control=selected?part('[data-room-select="'+selected+'"]'):null;if(!detail)return;
      const anchor=control?(control.classList.contains('room-group-head')?control:control.closest('.room-tiles')):null;
      if(!anchor)part('[data-room-map]')?.append(detail);else if(anchor.nextElementSibling!==detail)anchor.after(detail);
    }
    function paint(){
      const root=part('[data-room-map]'),treeNode=part('[data-room-tree]'),detail=part('[data-room-detail]');if(!root||!treeNode||!detail)return;
      const active=document.activeElement,focused=card.contains(active)?active.dataset?.roomSelect:null,inDetail=detail.contains(active);
      // The open thread keeps its nodes: it leaves the tree before the tree is redrawn.
      if(treeNode.contains(detail))root.append(detail);
      part('[data-room-summary]').textContent=summary(map.nodes);treeNode.innerHTML=tree(map,selected);
      card.querySelectorAll('[data-room-select]').forEach(node=>node.setAttribute('aria-controls',detailId));detail.id=detailId;place();
      if(focused)part('[data-room-select="'+focused+'"]')?.focus({preventScroll:true});
      else if(inDetail&&active.isConnected&&document.activeElement!==active)active.focus({preventScroll:true});
      if(thread)window.TriplanRichEditor?.init(detail);
    }
    function rebadge(node){
      const control=part('[data-room-select="'+node.id+'"]');if(!control)return;control.querySelector('.room-badge')?.remove();if(!node.comments)return;
      const template=document.createElement('template');template.innerHTML=badge(node);
      if(control.classList.contains('room-group-head'))control.querySelector('.room-meta').before(template.content);else control.querySelector('.room-tile-meta').append(template.content);
    }
    function counted(){
      const node=map.nodes.find(row=>row.id===selected);
      if(thread?.loaded&&node&&node.comments!==thread.count){node.comments=thread.count;rebadge(node);}
      changed();
    }
    // A comment being written stays unless the user drops it.
    async function release(){
      if(!thread)return true;
      if(thread.busy()){options.notify?.('Attendez la fin de l’envoi du commentaire.');return false;}
      if(thread.hasDraft()&&options.confirm&&!await options.confirm('Abandonner le commentaire ?','Le commentaire en cours sera perdu.'))return false;
      if(disposed||!thread||thread.destroy()===false)return false;
      thread=null;return true;
    }
    function close(){
      const id=selected,detail=part('[data-room-detail]');selected=0;
      if(detail){detail.hidden=true;detail.replaceChildren();}
      paint();part('[data-room-select="'+id+'"]')?.focus({preventScroll:true});changed();
    }
    async function select(id){
      if(!await release()||disposed)return;
      if(id===selected){close();return;}
      const detail=part('[data-room-detail]');if(!detail)return;selected=id;
      detail.hidden=false;detail.innerHTML='<div data-room-info>'+details(map,id)+'</div><div class="room-comments" data-room-comments data-comments-title="Commentaires"></div>';
      paint();
      try{if(!window.TriplanNextComments)throw Error('Commentaires indisponibles. Rechargez la page.');thread=window.TriplanNextComments.mount(detail.querySelector('[data-room-comments]'),{id},{kind:'room',notify:options.notify,confirm:options.confirm,onChange:counted});}
      catch(failure){detail.querySelector('[data-room-comments]').textContent=failure.message;}
      detail.scrollIntoView?.({block:'nearest'});changed();
    }
    card.addEventListener('click',event=>{
      const control=event.target.closest('[data-room-select],[data-room-close]');if(!control||!part('[data-room-map]')?.contains(control))return;
      event.preventDefault();
      if(control.hasAttribute('data-room-close'))void release().then(ok=>{if(ok&&!disposed)close();});
      else void select(Number(control.dataset.roomSelect));
    },{signal:controller.signal});
    paint();
    return {
      update(next){
        if(disposed)return;
        const fresh=model(next?.rooms),shape=value=>JSON.stringify(value.nodes.map(({comments,...rest})=>rest));
        // The open thread knows its own count better than the last record read.
        const local=fresh.nodes.find(node=>node.id===selected);if(local&&thread?.loaded)local.comments=thread.count;
        if(shape(fresh)===shape(map)){fresh.nodes.forEach((node,index)=>{if(map.nodes[index].comments!==node.comments){map.nodes[index].comments=node.comments;rebadge(map.nodes[index]);}});map.version=fresh.version;return;}
        map=fresh;const detail=part('[data-room-detail]');
        if(selected&&!map.nodes.some(node=>node.id===selected)&&!(thread&&(thread.busy()||thread.hasDraft()))&&thread?.destroy()!==false){thread=null;selected=0;if(detail){detail.hidden=true;detail.replaceChildren();}}
        paint();const info=part('[data-room-info]');if(selected&&info)info.innerHTML=details(map,selected);
      },
      hasDraft:()=>Boolean(thread?.hasDraft()),busy:()=>Boolean(thread?.busy()),refresh:()=>thread?.refresh()??Promise.resolve(),
      destroy(){if(thread&&thread.destroy()===false)return false;thread=null;disposed=true;controller.abort();return true;}
    };
  }

  /* ---------- Section editor ---------- */
  /**
   * « Plan des chambres » editor, with the provider-editor.js contract. Every change stays in the draft until the
   * section is saved; values() sends the whole tree in document order with the map version it started from.
   */
  function editor(record,options={}){
    const map=model(record?.rooms),controller=new AbortController(),signal=controller.signal,changed=()=>options.changed?.();
    const root=document.createElement('div');root.className='destination-author provider-author room-editor';root.dataset.authorSection='rooms';
    // Draft tree: a saved node keeps its id as key; a node of this draft is « new-… » until the save.
    const items=new Map([['0',{key:'0',kind:'group',title:'le plan',children:[]}]]);
    map.nodes.forEach(node=>items.set(String(node.id),{key:String(node.id),id:node.id,parent:String(node.parent),kind:node.kind,title:node.title,description:node.description,places:node.places,comments:node.comments,children:[],open:false}));
    map.nodes.forEach(node=>items.get(String(node.parent)).children.push(String(node.id)));
    const bulkValues={parent:'0',count:'10',places:'2',name:'Chambre',start:''};
    let created=0,drag=null,indicator=null,ghost=null,frame=0;
    const depth=key=>{let level=0;for(let current=key;current!=='0';current=items.get(current).parent)level++;return level;};
    const height=key=>1+Math.max(0,...items.get(key).children.map(height));
    const within=(key,ancestor)=>{for(let current=key;current!=='0';current=items.get(current).parent)if(current===ancestor)return true;return false;};
    const count=()=>items.size-1;
    const descendants=key=>{const out=[];const walk=current=>items.get(current).children.forEach(child=>{out.push(child);walk(child);});walk(key);return out;};
    const sum=key=>{const out={rooms:0,places:0};descendants(key).forEach(child=>{const item=items.get(child);if(item.kind==='room'){out.rooms++;out.places+=Number(item.places)||0;}});return out;};
    // Keys are digits or « new-… »: safe in a selector as they are.
    const rowOf=key=>root.querySelector('[data-room-key="'+key+'"]');
    const gripOf=key=>{const row=rowOf(key);return [...row?.querySelectorAll('[data-room-grip]')||[]].find(node=>node.closest('[data-room-key]')===row);};
    const canHold=key=>key==='0'||depth(key)<LIMIT.depth;
    // Buttons name the node they act on; the name follows the title being typed.
    const named=(action,item,glyph,attributes='')=>'<button type="button" class="icon-button" '+attributes+' data-room-label="'+esc(action)+'" aria-label="'+esc(action+' « '+item.title+' »')+'" title="'+esc(action)+'">'+icon(glyph)+'</button>';
    const grip=item=>named('Déplacer',item,'grip-vertical','data-room-grip aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight"').replace('title="Déplacer"','title="Glisser ou utiliser les flèches"');
    const describe=item=>named('Description de',item,'align-left','data-room-describe aria-expanded="'+item.open+'"').replace('class="icon-button"','class="icon-button room-describe'+(item.description.trim()?' has-value':'')+'"');
    const description=item=>'<label class="field room-edit-description"'+(item.open?'':' hidden')+'>Description<textarea data-room-field="description" maxlength="'+LIMIT.description+'" rows="3">'+esc(item.description)+'</textarea></label>';
    const title=(item,label)=>'<label class="field room-edit-name"><span class="sr-only">'+label+'</span><input data-room-field="title" value="'+esc(item.title)+'" maxlength="'+LIMIT.title+'" required autocomplete="off"></label>';
    function roomMarkup(item){
      return '<div class="room-edit-room" data-room-key="'+esc(item.key)+'" data-room-kind="room"><div class="room-edit-line">'+grip(item)+title(item,'Nom de la chambre')+'</div>'
        +'<div class="room-edit-line"><label class="field room-edit-places">'+icon('bed')+'<input data-room-field="places" type="number" inputmode="numeric" min="1" max="'+LIMIT.places+'" step="1" required value="'+esc(item.places)+'"><span>places</span></label>'+describe(item)+named('Supprimer',item,'trash-can','data-room-delete')+'</div>'+description(item)+'</div>';
    }
    function groupMarkup(item){
      const full=count()>=LIMIT.nodes||!canHold(item.key),off=full?' disabled':'';
      return '<section class="room-edit-group" data-room-key="'+esc(item.key)+'" data-room-kind="group"><div class="room-edit-head">'+grip(item)+icon(groupIcon(depth(item.key)))+title(item,'Nom du groupe')
        +'<span class="room-meta" data-room-sum>'+esc(amount(sum(item.key)))+'</span><span class="room-edit-actions">'+named('Ajouter une chambre dans',item,'plus','data-room-add="room"'+off)+named('Ajouter un groupe dans',item,'folder-plus','data-room-add="group"'+off)+describe(item)+named('Supprimer',item,'trash-can','data-room-delete')+'</span></div>'
        +description(item)+'<div class="room-edit-children" data-room-children="'+esc(item.key)+'">'+(branch(item.key)||'<p class="room-map-none">Glissez une chambre ici ou ajoutez-en une.</p>')+'</div></section>';
    }
    const branch=key=>runs(items.get(key).children.map(child=>items.get(child))).map(run=>run.rooms?'<div class="room-edit-tiles">'+run.rooms.map(roomMarkup).join('')+'</div>':groupMarkup(run.group)).join('');
    function bulkMarkup(){
      const groups=['<option value="0">Plan entier</option>'];
      (function walk(key){items.get(key).children.forEach(child=>{const item=items.get(child);if(item.kind!=='group')return;if(canHold(child))groups.push('<option value="'+esc(child)+'"'+(child===bulkValues.parent?' selected':'')+'>'+esc('— '.repeat(depth(child)-1)+item.title)+'</option>');walk(child);});})('0');
      const field=(name,label,attributes)=>'<label class="field">'+label+'<input data-room-bulk-field="'+name+'" value="'+esc(bulkValues[name])+'" '+attributes+'></label>';
      return '<label class="field">Dans<select data-room-bulk-field="parent">'+groups.join('')+'</select></label>'+field('count','Nombre','type="number" inputmode="numeric" min="1" max="'+LIMIT.bulk+'" step="1"')+field('places','Places par chambre','type="number" inputmode="numeric" min="1" max="'+LIMIT.places+'" step="1"')
        +field('name','Nom','maxlength="60" autocomplete="off"')+field('start','Premier numéro','type="number" inputmode="numeric" min="0" max="99999" step="1"')
        +'<div class="room-edit-bulk-actions"><button type="button" class="button primary compact" data-room-bulk-add>Ajouter</button><button type="button" class="button compact" data-room-bulk-cancel>Annuler</button></div><p class="room-edit-bulk-error" role="alert" hidden></p>';
    }
    const bulkId='room-bulk-'+(++sequence);
    root.innerHTML='<div class="room-edit-toolbar"><button type="button" class="button soft compact" data-room-add="group">'+icon('building')+'<span>Groupe</span></button><button type="button" class="button soft compact" data-room-add="room">'+icon('bed')+'<span>Chambre</span></button><button type="button" class="button soft compact" data-room-bulk aria-expanded="false" aria-controls="'+bulkId+'">'+icon('layer-group')+'<span>Plusieurs chambres</span></button><span class="room-meta" data-room-total></span></div>'
      +'<div class="room-edit-bulk" id="'+bulkId+'" data-room-bulk-panel hidden></div><div class="room-edit-tree" data-room-tree data-room-children="0"></div><p class="sr-only" aria-live="polite" data-room-live></p>';
    const live=text=>{const node=root.querySelector('[data-room-live]');node.textContent='';requestAnimationFrame(()=>{node.textContent=text;});};
    function totalsText(){const all=sum('0'),groups=[...items.values()].filter(item=>item.key!=='0'&&item.kind==='group').length;return amount(all)+(groups?' · '+plural(groups,'groupe','groupes'):'');}
    function render(){
      root.querySelector('[data-room-tree]').innerHTML=branch('0')||'<p class="room-map-none">Ajoutez un groupe (bâtiment, étage…) ou une chambre.</p>';
      root.querySelector('[data-room-total]').textContent=totalsText();
      const full=count()>=LIMIT.nodes;root.querySelectorAll('.room-edit-toolbar [data-room-add],[data-room-bulk]').forEach(node=>{node.disabled=full;node.title=full?'Un plan compte au plus '+LIMIT.nodes+' groupes et chambres.':'';});
      if(!root.querySelector('[data-room-bulk-panel]').hidden)bulk(true,false);
      window.PrototypeControls?.enhance(root);
    }
    function sums(){root.querySelectorAll('[data-room-sum]').forEach(node=>{node.textContent=amount(sum(node.closest('[data-room-key]').dataset.roomKey));});root.querySelector('[data-room-total]').textContent=totalsText();}
    function announce(key){
      const item=items.get(key),parent=items.get(item.parent);
      live('« '+item.title+' » : position '+(parent.children.indexOf(key)+1)+' sur '+parent.children.length+(item.parent==='0'?' dans le plan.':' dans « '+parent.title+' ».'));
    }
    // Room numbering continues the last number of the group: « Chambre 104 » follows « Chambre 103 ».
    function nextNumber(key){let max=0;items.get(key).children.forEach(child=>{const item=items.get(child),match=/(\d+)\s*$/.exec(item.title);if(item.kind==='room'&&match)max=Math.max(max,Number(match[1]));});return max+1;}
    function insert(kind,parentKey,title,places){
      const key='new-'+(++created).toString(36);
      items.set(key,{key,id:0,parent:parentKey,kind,title,description:'',places:kind==='room'?places:0,comments:0,children:[],open:false});items.get(parentKey).children.push(key);return key;
    }
    function add(kind,parentKey){
      const parent=items.get(parentKey);if(!parent||parent.kind!=='group'||!canHold(parentKey)||count()>=LIMIT.nodes)return;
      const groups=parent.children.filter(child=>items.get(child).kind==='group').length;
      const key=insert(kind,parentKey,kind==='room'?'Chambre '+nextNumber(parentKey):(parentKey==='0'?'Bâtiment ':'Étage ')+(groups+1),2);
      render();const input=rowOf(key)?.querySelector('[data-room-field="title"]');input?.focus();input?.select();
      live(kind==='room'?'Chambre ajoutée.':'Groupe ajouté.');changed();
    }
    function bulk(open,focus=true){
      const panel=root.querySelector('[data-room-bulk-panel]'),toggle=root.querySelector('[data-room-bulk]');
      // The form exists only while open: a closed panel never blocks the section's validation.
      if(open){if(!items.has(bulkValues.parent)||!canHold(bulkValues.parent))bulkValues.parent='0';if(!bulkValues.start)bulkValues.start=String(nextNumber(bulkValues.parent));panel.innerHTML=bulkMarkup();panel.hidden=false;window.PrototypeControls?.enhance(panel);if(focus)(panel.querySelector('.choice-control:not([hidden]) .dropdown-toggle')||panel.querySelector('select'))?.focus();}
      else{panel.replaceChildren();panel.hidden=true;}
      toggle.setAttribute('aria-expanded',String(open));
    }
    function bulkAdd(){
      const error=root.querySelector('.room-edit-bulk-error'),number=(name,min,max)=>{const value=Number(bulkValues[name]);return Number.isInteger(value)&&value>=min&&value<=max?value:null;};
      const room=Math.min(LIMIT.bulk,LIMIT.nodes-count()),total=number('count',1,room),places=number('places',1,LIMIT.places),start=number('start',0,99999),name=String(bulkValues.name).trim().replace(/\s+/g,' ')||'Chambre';
      const problem=room<1?'Ce plan a atteint '+LIMIT.nodes+' groupes et chambres.':total===null?'Indiquez de 1 à '+room+' chambres.':places===null?'Une chambre compte de 1 à '+LIMIT.places+' places.':start===null?'Indiquez un premier numéro de 0 à 99 999.':'';
      if(problem){error.textContent=problem;error.hidden=false;return;}
      const parentKey=items.has(bulkValues.parent)&&canHold(bulkValues.parent)?bulkValues.parent:'0',keys=[];
      for(let index=0;index<total;index++)keys.push(insert('room',parentKey,(name+' '+(start+index)).slice(0,LIMIT.title),places));
      bulkValues.start='';bulk(false);render();rowOf(keys[0])?.querySelector('[data-room-field="title"]')?.focus();
      live(plural(total,'chambre ajoutée','chambres ajoutées')+(parentKey==='0'?'.':' dans « '+items.get(parentKey).title+' ».'));changed();
    }
    async function remove(key){
      const item=items.get(key),inner=descendants(key),comments=[key,...inner].reduce((total,current)=>total+items.get(current).comments,0);
      if((inner.length||comments)&&options.confirm){
        const parts=[];
        if(inner.length)parts.push(inner.length>1?'Les '+inner.length+' groupes et chambres qu’il contient seront aussi supprimés.':'L’élément qu’il contient sera aussi supprimé.');
        if(comments)parts.push(comments>1?'Ses '+comments+' commentaires ne seront plus visibles.':'Son commentaire ne sera plus visible.');
        if(!await options.confirm('Supprimer « '+item.title+' » ?',parts.join(' ')+' La suppression s’applique à l’enregistrement du plan.')||!items.has(key))return;
      }
      const parent=items.get(item.parent),index=parent.children.indexOf(key);parent.children.splice(index,1);[key,...inner].forEach(current=>items.delete(current));
      render();const next=parent.children[index]??parent.children[index-1];
      (next?gripOf(next):item.parent!=='0'?gripOf(item.parent):root.querySelector('.room-edit-toolbar button'))?.focus();live('« '+item.title+' » supprimé.');changed();
    }
    /** Moves one node; false when the target is not allowed, null when nothing moves. */
    function move(key,parentKey,index){
      const item=items.get(key),from=items.get(item.parent),to=items.get(parentKey);
      if(!to||to.kind!=='group'||within(parentKey,key)||(parentKey==='0'?0:depth(parentKey))+height(key)>LIMIT.depth)return false;
      const old=from.children.indexOf(key);if(from===to&&(index===old||index===old+1))return null;
      from.children.splice(old,1);if(from===to&&old<index)index--;
      to.children.splice(Math.max(0,Math.min(index,to.children.length)),0,key);item.parent=parentKey;return true;
    }
    function step(key,direction){
      const item=items.get(key),parent=items.get(item.parent),index=parent.children.indexOf(key);
      if(direction==='up')return index>0&&move(key,item.parent,index-1);
      if(direction==='down')return index<parent.children.length-1&&move(key,item.parent,index+2);
      if(direction==='in'){const previous=items.get(parent.children[index-1]);return Boolean(previous?.kind==='group'&&move(key,previous.key,previous.children.length));}
      if(item.parent==='0')return false;
      return move(key,parent.parent,items.get(parent.parent).children.indexOf(parent.key)+1);
    }
    function moved(key){render();gripOf(key)?.focus({preventScroll:true});announce(key);changed();}
    // A new target group restarts the numbering after its last room.
    function bulkInput(field){
      const name=field.dataset.roomBulkField;if(name==='parent'&&bulkValues.parent===field.value)return;bulkValues[name]=field.value;
      if(name==='parent'){bulkValues.start=String(nextNumber(items.has(field.value)?field.value:'0'));const start=root.querySelector('[data-room-bulk-field="start"]');if(start)start.value=bulkValues.start;}
    }
    root.addEventListener('input',event=>{
      const bulkField=event.target.closest('[data-room-bulk-field]');if(bulkField){bulkInput(bulkField);return;}
      const field=event.target.closest('[data-room-field]'),row=field?.closest('[data-room-key]'),item=items.get(row?.dataset.roomKey);if(!item)return;
      const name=field.dataset.roomField;item[name]=name==='places'?(field.value===''?'':Number(field.value)):field.value;
      if(name==='title'){field.setCustomValidity('');[...row.querySelectorAll('[data-room-label]')].filter(node=>node.closest('[data-room-key]')===row).forEach(node=>node.setAttribute('aria-label',node.dataset.roomLabel+' « '+field.value+' »'));}
      if(name==='places')sums();
      if(name==='description')[...row.querySelectorAll('[data-room-describe]')].find(node=>node.closest('[data-room-key]')===row)?.classList.toggle('has-value',Boolean(field.value.trim()));
      changed();
    },{signal});
    root.addEventListener('change',event=>{const field=event.target.closest('[data-room-bulk-field]');if(field)bulkInput(field);},{signal});
    root.addEventListener('click',event=>{
      const control=event.target.closest('button');if(!control||control.disabled||!root.contains(control))return;
      const key=control.closest('[data-room-key]')?.dataset.roomKey||'0';
      if(control.matches('[data-room-add]')){event.preventDefault();add(control.dataset.roomAdd,key);}
      else if(control.matches('[data-room-delete]')){event.preventDefault();void remove(key);}
      else if(control.matches('[data-room-describe]')){
        event.preventDefault();const item=items.get(key),row=rowOf(key),label=[...row.querySelectorAll('.room-edit-description')].find(node=>node.closest('[data-room-key]')===row);
        item.open=!item.open;label.hidden=!item.open;control.setAttribute('aria-expanded',String(item.open));if(item.open)label.querySelector('textarea').focus();
      }
      else if(control.matches('[data-room-bulk]')){event.preventDefault();bulk(control.getAttribute('aria-expanded')!=='true');}
      else if(control.matches('[data-room-bulk-add]')){event.preventDefault();bulkAdd();}
      else if(control.matches('[data-room-bulk-cancel]')){event.preventDefault();bulk(false);root.querySelector('[data-room-bulk]').focus();}
    },{signal});
    root.addEventListener('keydown',event=>{
      // Enter in the bulk form adds its rooms instead of saving the section.
      if(event.key==='Enter'&&event.target.closest('[data-room-bulk-field]')&&event.target.tagName==='INPUT'){event.preventDefault();bulkAdd();return;}
      const handle=event.target.closest('[data-room-grip]');if(!handle||handle.disabled||drag)return;
      const direction={ArrowUp:'up',ArrowDown:'down',ArrowRight:'in',ArrowLeft:'out'}[event.key];if(!direction)return;
      event.preventDefault();const key=handle.closest('[data-room-key]').dataset.roomKey,result=step(key,direction);
      if(!result){live(result===false&&direction!=='up'&&direction!=='down'?'Déplacement impossible : un plan compte au plus '+LIMIT.depth+' niveaux, et seul un groupe contient d’autres éléments.':'Déplacement impossible dans cette direction.');return;}
      moved(key);
    },{signal});

    /* Pointer moves: a ghost follows the pointer; the indicator shows the place, red where the node cannot go. */
    function scroller(node){for(let current=node.parentElement;current&&current!==document.body;current=current.parentElement){const style=getComputedStyle(current);if(/(auto|scroll)/.test(style.overflowY)&&current.scrollHeight>current.clientHeight)return current;}return document.scrollingElement||document.documentElement;}
    function hit(x,y){
      const element=document.elementFromPoint(x,y),treeNode=root.querySelector('[data-room-tree]');if(!element||!treeNode.contains(element))return null;
      const row=element.closest('[data-room-key]'),box=element.closest('[data-room-children]');
      if(row?.dataset.roomKind==='room'&&box?.contains(row)){
        const key=row.dataset.roomKey,item=items.get(key),rect=row.getBoundingClientRect(),horizontal=rect.width*1.5<row.parentElement.clientWidth;
        const after=horizontal?x>rect.left+rect.width/2:y>rect.top+rect.height/2;
        return {parent:item.parent,index:items.get(item.parent).children.indexOf(key)+(after?1:0),rect,mode:after?'after':'before',horizontal};
      }
      if(row&&!row.contains(box)){
        const item=items.get(row.dataset.roomKey),head=row.querySelector(':scope > .room-edit-head').getBoundingClientRect(),rect=row.getBoundingClientRect();
        if(y<head.top+head.height*.3)return {parent:item.parent,index:items.get(item.parent).children.indexOf(item.key),rect,mode:'before'};
        return {parent:item.key,index:item.children.length,rect,mode:'inside'};
      }
      // Between rows: the first row after the pointer, along the tile grid for rooms.
      const parentKey=box.dataset.roomChildren,list=items.get(parentKey).children;
      for(let index=0;index<list.length;index++){
        const node=rowOf(list[index]),rect=node.getBoundingClientRect(),tile=node.dataset.roomKind==='room';
        if(y<rect.top||y<=rect.bottom&&(tile?x<rect.left+rect.width/2:y<rect.top+rect.height/2))return {parent:parentKey,index,rect,mode:'before',horizontal:tile&&rect.width*1.5<node.parentElement.clientWidth};
      }
      return {parent:parentKey,index:list.length,rect:(parentKey==='0'?treeNode:rowOf(parentKey)).getBoundingClientRect(),mode:'inside'};
    }
    function show(target){
      indicator||=Object.assign(document.createElement('div'),{className:'room-drop-indicator'});if(!indicator.isConnected)document.body.append(indicator);
      if(!target){indicator.hidden=true;drag.target=null;return;}
      const reason=target.parent===drag.key||within(target.parent,drag.key)?'Un groupe ne peut pas aller dans lui-même.':(target.parent==='0'?0:depth(target.parent))+height(drag.key)>LIMIT.depth?'Un plan compte au plus '+LIMIT.depth+' niveaux.':'';
      const r=target.rect,box=target.mode==='inside'?{left:r.left,top:r.top,width:r.width,height:r.height}:target.horizontal?{left:(target.mode==='after'?r.right+4:r.left-4)-1.5,top:r.top,width:3,height:r.height}:{left:r.left,top:(target.mode==='after'?r.bottom+4:r.top-4)-1.5,width:r.width,height:3};
      indicator.hidden=false;indicator.className='room-drop-indicator '+(target.mode==='inside'?'is-inside':'is-line')+(reason?' is-invalid':'');
      Object.assign(indicator.style,{left:box.left+'px',top:box.top+'px',width:box.width+'px',height:box.height+'px'});
      drag.target=reason?null:target;drag.reason=reason;
    }
    function autoscroll(){
      frame=0;if(!drag?.active)return;
      const area=drag.scroller,page=area===document.scrollingElement||area===document.documentElement,box=page?{top:0,bottom:innerHeight}:area.getBoundingClientRect(),y=drag.lastY;
      const speed=y<box.top+48?-Math.min(12,Math.ceil((box.top+48-y)/4)):y>box.bottom-48?Math.min(12,Math.ceil((y-box.bottom+48)/4)):0;
      if(!speed)return;area.scrollTop+=speed;show(hit(drag.lastX,drag.lastY));frame=requestAnimationFrame(autoscroll);
    }
    function begin(){
      drag.active=true;drag.row.classList.add('is-dragging');document.body.classList.add('room-is-dragging');drag.scroller=scroller(root);
      const item=items.get(drag.key);ghost=document.createElement('div');ghost.className='room-drag-ghost';ghost.setAttribute('aria-hidden','true');
      ghost.innerHTML=icon(item.kind==='room'?'bed':'layer-group')+'<span>'+esc(item.title.trim()||'Sans nom')+'</span>';document.body.append(ghost);
    }
    function end(apply){
      const state=drag;drag=null;cancelAnimationFrame(frame);frame=0;ghost?.remove();ghost=null;if(indicator)indicator.hidden=true;if(!state)return;
      state.row.classList.remove('is-dragging');document.body.classList.remove('room-is-dragging');
      if(state.handle.hasPointerCapture?.(state.pointer))state.handle.releasePointerCapture(state.pointer);
      if(!apply||!state.active)return;
      if(!state.target){if(state.reason)live(state.reason);return;}
      const before=state.row.getBoundingClientRect();if(!move(state.key,state.target.parent,state.target.index))return;
      moved(state.key);const row=rowOf(state.key);
      if(row?.animate&&!reduced()){const after=row.getBoundingClientRect();row.animate([{transform:'translate('+(before.left-after.left)+'px,'+(before.top-after.top)+'px)'},{transform:'none'}],{duration:180,easing:'cubic-bezier(.23,1,.32,1)'});}
    }
    root.addEventListener('pointerdown',event=>{
      const handle=event.target.closest('[data-room-grip]');if(!handle||handle.disabled||event.button!==0||drag)return;
      const row=handle.closest('[data-room-key]');drag={key:row.dataset.roomKey,row,handle,pointer:event.pointerId,x:event.clientX,y:event.clientY,lastX:event.clientX,lastY:event.clientY,active:false,target:null,reason:''};
      handle.setPointerCapture?.(event.pointerId);
    },{signal});
    root.addEventListener('pointermove',event=>{
      if(!drag||event.pointerId!==drag.pointer)return;drag.lastX=event.clientX;drag.lastY=event.clientY;
      if(!drag.active){if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<5)return;begin();}
      event.preventDefault();ghost.style.transform='translate3d('+(event.clientX+12)+'px,'+(event.clientY+12)+'px,0)';show(hit(event.clientX,event.clientY));
      if(!frame)frame=requestAnimationFrame(autoscroll);
    },{signal});
    root.addEventListener('pointerup',event=>{if(drag&&event.pointerId===drag.pointer)end(true);},{signal});
    root.addEventListener('pointercancel',()=>{if(drag)end(false);},{signal});
    // Escape drops the move only: the section's own Escape handling (fullscreen, dialogs) does not see it.
    document.addEventListener('keydown',event=>{if(drag?.active&&event.key==='Escape'){event.preventDefault();event.stopPropagation();end(false);live('Déplacement annulé.');}},{signal,capture:true});
    window.addEventListener('blur',()=>{if(drag)end(false);},{signal});
    render();
    function values(){
      const nodes=[];
      (function walk(key){items.get(key).children.forEach(child=>{const item=items.get(child),parent=item.parent==='0'?0:items.get(item.parent).id||item.parent;
        nodes.push({id:item.id||item.key,parent,kind:item.kind,title:String(item.title).trim().replace(/\s+/g,' '),description:String(item.description).replace(/\r\n?/g,'\n').trim(),places:item.kind==='room'?item.places:0});walk(child);});})('0');
      return {rooms:{version:map.version,nodes}};
    }
    function validate(){root.querySelectorAll('[data-room-field="title"]').forEach(input=>input.setCustomValidity(input.value.trim()?'':'Donnez un nom à cet élément.'));}
    return {root,values,validate,files:()=>[],busy:()=>false,refresh(){},destroy(){end(false);indicator?.remove();controller.abort();}};
  }
  window.TriplanRoomMap={model,render,view,editor,summary:raw=>summary(model(raw).nodes)};
})();
