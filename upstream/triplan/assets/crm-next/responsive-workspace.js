/* CSS owns fluid sizing; shared position-only FLIP connects card and field reflow. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const definitions = {
    lead: [
      ['reservation','.lead-details > .detail-column:first-child > .card:first-child'],
      ['payments','[data-next-payments]'], ['notes','.lead-notes'],
      ['messages','.messages-card'], ['score','.score-card'], ['additional','.additional-card'], ['origin','.origin-card'],
      ['loyalty','[data-next-coupon]'], ['whatsapp-group','[data-next-wa-group]'],
      ['contact','[data-next-linked-contact]'], ['comments','[data-next-comments]'], ['metadata','.contact-disclosure']
    ],
    contact: [
      ['identity','[data-contact-block="identity"],.contact-grid > .detail-column:first-child > .card:first-child'],
      ['channels','[data-contact-channels]'],
      ['overview','[data-contact-block="overview"],.contact-grid > .detail-column:last-child > .card:first-child'],
      ['notes','[data-contact-block="notes"],.contact-grid > .detail-column:first-child > .card:last-child'],
      ['segment','[data-contact-block="segment"],.contact-grid > .detail-column:last-child > .card:nth-child(2)'],
      ['history','[data-contact-block="history"],.contact-grid + .card'], ['messages','[data-contact-block="messages"]'], ['consents','[data-contact-block="consents"]'], ['identities','[data-contact-block="identities"]'], ['wallet','[data-contact-block="wallet"]'], ['duplicates','[data-contact-block="duplicates"]'], ['comments','[data-next-comments]']
    ],
    edition: ['details','private','pricing','team','transport','hebergement','chambres','guide','communication','form','notes','appels','programme','encaissements','activites','depenses','bilan','travelers','placement','rooming','comments']
      .map(name=>[name,`.edition-details > [data-edition-block="${name}"]`]),
    user: ['identity','access','security'].map(name=>[name,`.user-details > [data-user-block="${name}"]`]),
    role: ['identity','team','access','menu','actions'].map(name=>[name,`.user-details > [data-user-block="${name}"]`]),
    evaluation: ['context','scores','answers','comments'].map(name=>[name,`.evaluation-details > [data-evaluation-block="${name}"]`]),
    destination: ['identity','offer','classification','logistics','content','program','lists','faq','videos','providers','field','editions','form']
      .map(name=>[name,`.destination-details > [data-destination-block="${name}"]`]),
    activity: ['identity','offer','options','content','program','faq','seo','providers']
      .map(name=>[name,`.activity-details > [data-activity-block="${name}"]`]),
    provider: ['identity','applicability','pricing','rooms','convention','contacts','comments','notes']
      .map(name=>[name,`.provider-details > [data-provider-block="${name}"]`]),
    // Task record (#655).
    task: ['mission','description','specs','relations','capacity','status','history','comments']
      .map(name=>[name,`.task-details > [data-task-block="${name}"]`]),
    // Task type record (#656).
    'task-type': ['identity','fields','objects','title','automation','preview']
      .map(name=>[name,`.task-type-details > [data-task-type-block="${name}"]`])
  };
  const groupSelector='.user-edit-form,.crm-user-phone-fields,.user-action-editor,.identity-top,.contact-actions,.journey,.status-fields,.contact-status,.field-grid,.identity-read,.contact-notes,.contact-types,.contact-switches,.payment-buttons,.payment-net,.message-filters,[data-resize-group]';
  const excluded='.contact-disclosure,[data-next-comments],[data-provider-comments],#messages,.contact-history-list,.related-leads,.transaction-history,.edition-travelers,dialog,[contenteditable],.crm-choice-menu,.daterangepicker';
  const recordStates=new Map(),sessionChoices=new Map();
  const preferences=()=>window.CrmNextWorkspacePreferences;
  const userScope=()=>String(window.CrmNextConfig?.user?.id||0);
  const defaultCollapsed=(kind,name)=>preferences()?.get(kind,name)??sessionChoices.get(userScope()+'.'+kind+'.'+name)??name==='metadata';
  let blockSequence=0;
  // Section chrome owns presentation only. Move live nodes, never clone editors or forms.
  function sectionControls(host,grid,blocks,key,kind){
    key=key==null?null:userScope()+':'+key;
    const state=recordStates.get(key)||{revealed:new Set(),full:null,scroll:0,fullScroll:0};
    if(key!=null)recordStates.set(key,state);
    // The scroller holds the grid: outside the host for a record, inside it for a side pane.
    const scroll=grid.closest('.record-scroll')||host.parentElement;
    // Whatever wraps the grid inside its host, named by no one: fullscreen hides everything beside this path.
    const containers=[];for(let node=grid.parentElement;node&&node!==host;node=node.parentElement)containers.push(node);
    let mono=false,disposed=false,restoreScroll=true;
    const animations=new Set();
    const collapsed=name=>!state.revealed.has(name)&&defaultCollapsed(kind,name);
    const canCollapse=block=>mono||block.name==='metadata';
    const remember=(name,value)=>{state.revealed.delete(name);sessionChoices.set(userScope()+'.'+kind+'.'+name,value);preferences()?.set(kind,name,value);};
    const glyph=name=>{const node=document.createElement('i');node.className='fa-solid fa-'+name;node.setAttribute('aria-hidden','true');return node;};
    function ensure(){
      let changed=false;
      for(const block of blocks){
        const surface=block.node.matches('.card,details')?block.node:block.node.querySelector(':scope > .card');
        if(!surface||block.surface===surface&&surface.contains(block.heading))continue;
        changed=true;const redraw=block.surface===surface;
        block.surface=surface;surface.classList.add('workspace-block-surface');
        block.native=surface.matches('details');
        let heading=surface.querySelector(':scope > .card-heading,:scope > summary');
        if(!heading){heading=document.createElement('div');heading.className='card-heading';const title=document.createElement('h3');title.textContent=block.name;heading.append(title);surface.prepend(heading);}
        heading.classList.add('workspace-block-heading');block.heading=heading;
        let body=surface.querySelector(':scope > .workspace-block-body');
        if(!body){
          // A module that redrew its card (innerHTML) put its content back outside the body. Moving it blurs a focused
          // control and resets inner scroll: both are put back.
          const focused=surface.contains(document.activeElement)?document.activeElement:null;
          const scrolled=redraw?[...surface.querySelectorAll('*')].filter(node=>node.scrollTop>0).map(node=>[node,node.scrollTop]):[];
          body=document.createElement('div');body.className='workspace-block-body';for(const child of [...surface.childNodes])if(child!==heading)body.append(child);surface.append(body);
          for(const [node,top] of scrolled)node.scrollTop=top;
          if(focused?.isConnected&&document.activeElement!==focused)focused.focus({preventScroll:true});
        }
        body.id ||= 'workspace-block-'+(++blockSequence);block.body=body;
        let trigger=heading.querySelector('.workspace-block-toggle');
        if(!trigger){
          let title=heading.querySelector('h3');
          if(!title){title=document.createElement('h3');for(const child of [...heading.childNodes])if(child.nodeType===Node.TEXT_NODE)title.append(child);if(!title.textContent.trim())title.textContent=block.name;heading.prepend(title);}
          trigger=document.createElement('button');trigger.type='button';trigger.className='workspace-block-toggle';trigger.append(...title.childNodes);title.append(trigger);
          const count=heading.querySelector(':scope > .count');if(count)trigger.append(count);
          heading.querySelectorAll(':scope > .fa-chevron-down,:scope > .fa-chevron-right').forEach(node=>node.remove());
          trigger.append(glyph('chevron-down'));
        }
        if(block.native){heading.tabIndex=-1;heading.setAttribute('role','group');}
        trigger.dataset.workspaceCollapse=block.name;trigger.setAttribute('aria-controls',body.id);block.trigger=trigger;
        let expand=heading.querySelector('.workspace-block-expand');
        if(!expand){expand=document.createElement('button');expand.type='button';expand.className='icon-button workspace-block-expand';expand.dataset.workspaceExpand=block.name;expand.append(glyph('expand'));heading.append(expand);}
        block.expand=expand;const titleCopy=heading.querySelector('h3')?.cloneNode(true);titleCopy?.querySelectorAll('.count,i').forEach(node=>node.remove());block.title=titleCopy?.textContent.trim()||block.name;
      }
      return changed;
    }
    function paint(){
      grid.classList.toggle('is-single-column',mono);
      host.classList.toggle('workspace-block-mode',!!state.full);containers.forEach(node=>node.classList.toggle('workspace-block-container',!!state.full));
      scroll.classList.toggle('workspace-block-scroll',!!state.full);
      grid.classList.toggle('has-fullscreen-block',!!state.full);
      for(const block of blocks){
        if(!block.surface)continue;
        const full=state.full===block.name,open=full||!canCollapse(block)||!collapsed(block.name),collapsible=canCollapse(block)&&!full;
        block.surface.classList.toggle('is-always-collapsible',block.name==='metadata');
        block.surface.classList.toggle('can-collapse',collapsible);
        block.node.classList.toggle('is-fullscreen-block',full);
        block.node.classList.toggle('is-collapsed-block',!open);
        block.body.hidden=!open;
        if(block.native&&block.surface.open!==open)block.surface.open=open;
        block.trigger.disabled=!collapsible;
        block.trigger.setAttribute('aria-expanded',String(open));
        block.expand.setAttribute('aria-label',full?t('Réduire le bloc {title}',{title:block.title}):t('Agrandir le bloc {title}',{title:block.title}));
        block.expand.title=block.expand.getAttribute('aria-label');block.expand.setAttribute('aria-pressed',String(full));
        block.expand.firstElementChild.className='fa-solid fa-'+(full?'compress':'expand');
      }
    }
    function transition(block,change,scale=false){
      window.CrmNextControls?.beforeResize?.(host);
      const motion=window.CrmNextMotion,enabled=motion?.enabled(),targets=scale?[block.node]:blocks.map(item=>item.node);
      const before=enabled?targets.map(node=>[node,node.getBoundingClientRect()]):[];
      animations.forEach(animation=>animation.cancel());animations.clear();change();paint();
      // Read both layouts as batches. Only a deliberate section action scales a card;
      // continuous pane resizing keeps the existing position-only reflow contract.
      const after=before.map(([node,old])=>[node,old,node.getBoundingClientRect()]);
      for(const [node,old,next] of after){
        if(!old.width||!old.height||!next.width||!next.height)continue;
        const x=old.left-next.left,y=old.top-next.top;
        if(!scale&&Math.abs(x)<1&&Math.abs(y)<1)continue;
        node.style.transformOrigin='top left';
        const animation=motion.animate(node,[{transform:`translate(${x}px,${y}px)`+(scale?` scale(${old.width/next.width},${old.height/next.height})`:'')},{transform:'none'}],{duration:180});
        if(animation){animations.add(animation);animation.finished?.catch(()=>{}).finally(()=>animations.delete(animation));}
      }
    }
    function collapse(block){
      if(!canCollapse(block)||state.full===block.name)return;
      const closing=!collapsed(block.name);
      if(closing&&block.body.contains(document.activeElement))block.trigger.focus({preventScroll:true});
      transition(block,()=>remember(block.name,closing));
    }
    function fullscreen(block,restoreFocus=true){
      const leaving=state.full===block.name;
      transition(block,()=>{
        if(leaving)state.full=null;else{if(!state.full)state.scroll=scroll.scrollTop;state.full=block.name;state.fullScroll=0;}
        // Reset after changing the layout so the expanded block starts at its own heading.
        paint();scroll.scrollTop=leaving?state.scroll:0;
      },true);
      if(restoreFocus)block.expand.focus({preventScroll:true});
    }
    const click=event=>{
      const expand=event.target.closest('[data-workspace-expand]'),trigger=event.target.closest('[data-workspace-collapse]');
      const block=blocks.find(item=>item.name===(expand?.dataset.workspaceExpand||trigger?.dataset.workspaceCollapse));
      if(!block){if(event.target.closest('summary.workspace-block-heading')&&!event.target.closest('button,a,input,select'))event.preventDefault();return;}
      // A native summary may also contain entity actions. Only its own activation collapses.
      if(!expand&&event.target.closest('button,a,input,select')!==trigger&&event.target.closest('button,a,input,select'))return;
      event.preventDefault();event.stopPropagation();if(expand)fullscreen(block);else collapse(block);
    };
    const reveal=event=>{const block=blocks.find(item=>item.node.contains(event.target));if(block){state.revealed.add(block.name);paint();}};
    const rememberBlockScroll=event=>{if(event.target===blocks.find(block=>block.name===state.full)?.node)state.fullScroll=event.target.scrollTop;};
    const toggle=event=>{const block=blocks.find(item=>item.native&&item.surface===event.target);if(!block||disposed)return;
      const expected=state.full===block.name||!canCollapse(block)||!collapsed(block.name);
      if(block.surface.open!==expected){if(canCollapse(block)&&state.full!==block.name)remember(block.name,!block.surface.open);paint();}
    };
    const escape=event=>{
      if(event.key!=='Escape'||event.defaultPrevented||!state.full)return;
      // Let nested dialogs, choice controls and popovers consume Escape first.
      const overlay=document.querySelector('dialog[open],.crm-choice-menu.show')||[...document.querySelectorAll('[popover],.daterangepicker')].find(node=>node.getClientRects().length);
      if(overlay)return;
      event.preventDefault();fullscreen(blocks.find(block=>block.name===state.full));
    };
    host.addEventListener('click',click,true);host.addEventListener('workspace-block-reveal',reveal);host.addEventListener('toggle',toggle,true);host.addEventListener('scroll',rememberBlockScroll,true);
    document.addEventListener('keydown',escape);
    return {animating:()=>animations.size>0,sync(columns){
      const changed=mono!==(columns==='1'),enteringMono=!mono&&columns==='1';mono=columns==='1';const structural=ensure();
      // Do not hide the field someone is editing when the pane crosses a breakpoint.
      if(enteringMono)for(const block of blocks)if(block.body?.contains(document.activeElement))state.revealed.add(block.name);
      if(state.full&&!blocks.some(block=>block.name===state.full))state.full=null;
      if(changed||structural||restoreScroll)paint();
      if(restoreScroll){const full=blocks.find(block=>block.name===state.full);if(full)full.node.scrollTop=state.fullScroll;restoreScroll=false;}
    },destroy(){
      const full=blocks.find(block=>block.name===state.full);if(full?.node.isConnected)state.fullScroll=full.node.scrollTop;
      disposed=true;host.removeEventListener('click',click,true);host.removeEventListener('workspace-block-reveal',reveal);host.removeEventListener('toggle',toggle,true);host.removeEventListener('scroll',rememberBlockScroll,true);document.removeEventListener('keydown',escape);animations.forEach(animation=>animation.cancel());host.classList.remove('workspace-block-mode');containers.forEach(node=>node.classList.remove('workspace-block-container'));scroll.classList.remove('workspace-block-scroll');
    }};
  }
  let cleanup = () => {};
  function detach() { cleanup(); cleanup = () => {}; }
  function attach(host,{kind,recordKey}) {
    detach();
    // Applications can register their own record sections without copying this controller.
    const layout=window.CrmNextHooks?.get('workspaceLayout')?.(kind);
    const definition=layout?.blocks||definitions[kind];
    if (!definition) return;
    // Moving blocks blurs a focused control (a module the record just put back); it gets focus again below.
    const active=document.activeElement;
    const existing=host.querySelector('.responsive-record-grid[data-kind="'+kind+'"]');
    const anchor = host.querySelector(layout?.anchor||{lead:'.lead-details',contact:'.contact-grid',edition:'.edition-details',destination:'.destination-details',activity:'.activity-details',provider:'.provider-details',evaluation:'.evaluation-details',user:'.user-details',role:'.user-details',task:'.task-details','task-type':'.task-type-details'}[kind]);
    if (!anchor&&!existing) return;
    const blocks = definition.map(([name,selector]) => ({name,node:existing?.querySelector(':scope > [data-workspace-block="'+name+'"]')||(selector.startsWith('[data-contact-block=')&&host.querySelector(selector.split(',')[0]))||host.querySelector(selector)})).filter(block=>block.node);
    const grid = existing||document.createElement('div'); grid.className='responsive-record-grid'; grid.dataset.kind=kind;
    if(!existing){anchor.before(grid);for (const {name,node} of blocks) { node.dataset.workspaceBlock=name;grid.append(node); }anchor.remove();}
    const sections=sectionControls(host,grid,blocks,recordKey,kind);
    let frame, previous, width, height, mode, groups=[],items=[],dirty=true;
    // Fill a row's remaining tracks before starting a wider section. DOM and tab
    // order stay unchanged; this is not dense placement or a personal layout.
    function fillRows(columns){
      const count=Math.max(1,Number(columns)||1),core=kind==='lead'&&count>1&&['reservation','payments','notes','messages'].every(name=>blocks.some(block=>block.name===name));
      grid.classList.toggle('has-lead-summary',core);
      const fixed=new Set(core?['reservation','payments','notes','messages',...(count===3?['additional']:[])]:[]);
      const rows=[];let row=[],used=0;
      const finish=()=>{if(!row.length)return;row[row.length-1].span+=count-used;rows.push(...row);row=[];used=0;};
      for(const block of blocks){
        if(fixed.has(block.name)){block.node.style.removeProperty('grid-column');continue;}
        if(block.node.hidden)continue;
        const raw=getComputedStyle(block.node).getPropertyValue('--block-span').trim();
        const span=raw==='all'?count:Math.min(count,Math.max(1,Number(raw)||1));
        if(used+span>count)finish();
        row.push({node:block.node,span});used+=span;if(used===count)finish();
      }
      finish();
      for(const {node,span} of rows){const value='span '+span;if(node.style.gridColumn!==value)node.style.gridColumn=value;}
    }
    const running = new Map();
    const cancel = () => {running.forEach(animation=>animation.cancel());running.clear();};
    function collect(){
      groups=[...host.querySelectorAll(groupSelector)].filter(node=>!node.closest(excluded));
      const candidates=new Set(groups.flatMap(group=>[...group.children].filter(node=>!node.matches('script,style,[hidden]'))));
      // A compound field moves once. Never independently transform both it and its children.
      items=[...candidates].filter(node=>![...candidates].some(other=>other!==node&&node.contains(other)))
        .map(node=>({node,owner:blocks.find(block=>block.node.contains(node))?.node||host}));
      dirty=false;
    }
    function snapshot(){
      const offsets=new Map(),rects=new Map();
      function offset(node){
        if(!node)return {x:0,y:0};
        if(!offsets.has(node)){const parent=offset(node.offsetParent);offsets.set(node,{x:parent.x+node.offsetLeft,y:parent.y+node.offsetTop});}
        return offsets.get(node);
      }
      function read(node,owner){
        const point=offset(node),origin=offset(owner);
        rects.set(node,{x:point.x-origin.x,y:point.y-origin.y,width:node.offsetWidth,height:node.offsetHeight});
      }
      blocks.forEach(({node})=>read(node,host));items.forEach(({node,owner})=>read(node,owner));
      // Row membership detects intrinsic flex wrapping without a read of every CSS property.
      const topology=groups.map(group=>{
        const children=[...group.children],bands=[],rows=new Map();
        const visible=children.map(node=>({node,point:offset(node),height:node.offsetHeight,width:node.offsetWidth})).filter(rect=>rect.width&&rect.height);
        visible.sort((a,b)=>a.point.y-b.point.y||a.point.x-b.point.x);
        visible.forEach(rect=>{
          const top=rect.point.y,bottom=top+rect.height;
          let row=bands.findIndex(band=>top<band.bottom-1&&bottom>band.top+1);
          if(row<0){row=bands.length;bands.push({top,bottom});}else{bands[row].top=Math.max(bands[row].top,top);bands[row].bottom=Math.min(bands[row].bottom,bottom);}
          rows.set(rect.node,row);
        });
        // Keep DOM order: centered items can trade their top-edge order while
        // remaining on the same row. That is fluid sizing, not a new arrangement.
        return children.map(node=>rows.get(node)??'-').join(',');
      }).join('|');
      return {rects,topology};
    }
    function translation(node){
      if(!running.has(node))return {x:0,y:0};
      const transform=getComputedStyle(node).transform;
      if(!transform||transform==='none')return {x:0,y:0};
      const values=transform.match(/^matrix(3d)?\((.+)\)$/);
      if(!values)return {x:0,y:0};
      const parts=values[2].split(',').map(Number),index=values[1]?12:4;
      return {x:parts[index]||0,y:parts[index+1]||0};
    }
    const measure = () => {
      frame=null;
      const nextWidth=host.clientWidth,nextHeight=host.offsetHeight;
      if(!nextWidth){cancel();previous=null;width=0;return;}
      const resized=width!=null&&nextWidth!==width;
      if(!resized&&nextHeight===height&&!dirty)return;
      if(resized)window.CrmNextControls?.beforeResize?.(host);
      const nextMode=getComputedStyle(grid).getPropertyValue('--record-columns').trim();
      if(nextMode!==mode||dirty)fillRows(nextMode);
      sections.sync(nextMode);
      if(dirty)collect();
      // Offset geometry ignores outer pane transforms and scrolling. Inner positions
      // are local to their moving card, so parent and child motion never doubles up.
      const next=snapshot(),moves=[];
      if(previous&&resized&&!sections.animating()&&window.CrmNextMotion?.enabled()){
        const rearranged=nextMode!==mode||next.topology!==previous.topology;
        const textWrapped=items.some(({node})=>{const old=previous.rects.get(node),rect=next.rects.get(node);return old?.height&&rect?.height&&Math.abs(old.height-rect.height)>=10;});
        next.rects.forEach((rect,node)=>{
          const old=previous.rects.get(node);if(!old?.width||!old.height||!rect.width||!rect.height)return;
          const dx=old.x-rect.x,dy=old.y-rect.y;
          // Width tracks the pointer directly. Only wrapping/rearrangement or a
          // discrete text-height shift receives motion, never each resize pixel.
          if((!rearranged&&!textWrapped)||(Math.abs(dx)<1&&Math.abs(dy)<1))return;
          const pose=translation(node);moves.push({node,x:dx+pose.x,y:dy+pose.y});
        });
      }else cancel();
      // Complete every geometry/pose read before starting any animation writes.
      for(const {node,x,y} of moves){
          const animation=window.CrmNextMotion.animate(node,[{transform:`translate(${x}px,${y}px)`},{transform:'none'}],{duration:180});
          if(animation){running.set(node,animation);animation.finished?.catch(()=>{}).finally(()=>{if(running.get(node)===animation)running.delete(node);});}
      }
      previous=next;width=nextWidth;height=nextHeight;mode=nextMode;
    };
    const schedule=()=>{if(frame==null)frame=requestAnimationFrame(measure);};
    // ResizeObserver is already coalesced before paint. Apply inverse transforms
    // in that delivery; deferring them another frame would briefly show the new
    // layout and then jump back to the animation's starting position.
    const observer=new ResizeObserver(()=>{if(frame!=null)cancelAnimationFrame(frame);frame=null;measure();});
    // Module mounts may replace payment fields. Refresh only structural changes,
    // ignoring long logs/editor content, and never animate heartbeat renders.
    const mutations=new MutationObserver(records=>{
      if(records.some(record=>!record.target.closest?.(excluded))){dirty=true;schedule();}
    });
    observer.observe(host);mutations.observe(host,{childList:true,subtree:true});measure();
    if(active&&active!==document.body&&active.isConnected&&document.activeElement!==active&&host.contains(active))active.focus({preventScroll:true});
    cleanup=()=>{observer.disconnect();mutations.disconnect();sections.destroy();if(frame!=null)cancelAnimationFrame(frame);cancel();};
  }
  window.CrmNextResponsiveWorkspace={attach,detach,forget:recordKey=>recordStates.delete(userScope()+':'+recordKey)};
})();
