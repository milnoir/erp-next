/* Shared dashboard canvas. Draft layout only; callers own the Save boundary. */
(() => {
  const {t}=window.CrmNextI18n;
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  function normalize(saved,definitions){const known=new Map(definitions.map(x=>[x.id,x])),seen=new Set(),result=[];
    for(const row of Array.isArray(saved)?saved:[]){const def=known.get(row.id);if(!def||seen.has(row.id))continue;seen.add(row.id);result.push({id:row.id,cols:clamp(Math.round(Number(row.cols)||def.cols),3,12),rows:clamp(Math.round(Number(row.rows)||def.rows),6,24)});}
    definitions.filter(x=>!seen.has(x.id)).forEach(x=>result.push({id:x.id,cols:x.cols,rows:x.rows}));return result;
  }
  function move(rows,id,target){const next=rows.map(x=>({...x})),from=next.findIndex(x=>x.id===id);if(from<0)return next;const [row]=next.splice(from,1);next.splice(clamp(target,0,next.length),0,row);return next;}
  // Shelves preserve order and give every neighbour one shared height. No masonry gaps.
  function pack(items,width){const groups=[];let group,used=12,start=1;
    for(const item of items){const span=width<600?12:width<=900?(item.cols>8?12:6):item.cols;
      if(used+span>12){group={items:[],height:6,start};groups.push(group);used=0;}
      const minimum=width<700&&['ov_acquisition','mkt_overview'].includes(item.id)?17:width<600?(item.id==='marketing'?14:item.id==='performance'?11:6):6;
      group.items.push({...item,span,column:used+1});group.height=Math.max(group.height,item.rows,minimum);used+=span;
    }
    for(const row of groups){row.start=start;start+=row.height;}
    return groups;
  }
  function resizeRow(items,id,height,width){const group=pack(items,width).find(row=>row.items.some(item=>item.id===id));const ids=new Set(group?.items.map(x=>x.id));return items.map(item=>ids.has(item.id)?{...item,rows:clamp(height,6,24)}:item);}
  // Opt-in rectangle packing: a block owns its height; later blocks fill available
  // space without changing their saved dimensions or the accessible DOM order.
  function packIndependent(items,width,minimumRows=()=>6){const occupied=[],groups=[];
    for(const item of items){const span=width<600?12:width<=900?Math.max(6,item.cols):item.cols,height=Math.max(item.rows,Math.ceil(minimumRows(item.id,span)||6),6);let start=0,column=0,found=false;
      for(;!found;start++)for(column=0;column<=12-span;column++){let fits=true;for(let y=start;y<start+height&&fits;y++)for(let x=column;x<column+span;x++)if(occupied[y]?.[x]){fits=false;break;}if(fits){found=true;break;}}
      start--;for(let y=start;y<start+height;y++){occupied[y]??=[];for(let x=column;x<column+span;x++)occupied[y][x]=true;}
      groups.push({items:[{...item,span,column:column+1}],height,start:start+1});
    }return groups;
  }
  // Sizes for every block at this width, in the order given, without gaps (#1772). Blocks are cut into bands: neighbours of
  // one height, or one tall block beside a stack of shorter ones. packIndependent draws both exactly as chosen here.
  // measure(id,cols) returns {rows, most, cost}: the height the content needs at that width, the height it can still make
  // use of, and what that width costs it. Costs are in grid cells (one column by one row), like the page's own area.
  function arrange(items,width,measure){
    const least=width<600?12:width<=900?6:3,spans=Array.from({length:13-least},(_,index)=>least+index),sizes=items.map(item=>new Map(spans.map(span=>[span,measure(item.id,span)]))),best=[{cost:0,rows:[]}];
    const split=(left,count)=>count===1?(left>=least?[[left]]:[]):spans.flatMap(span=>split(left-span,count-1).map(rest=>[span,...rest]));
    const offer=(start,height,cols,heights)=>{const boxes=cols.map((span,index)=>sizes[start+index].get(span)),end=start+cols.length;
      if(heights.some((rows,index)=>rows>24&&rows>boxes[index].rows))return; // a saved height stops at 24
      // Halves, thirds and quarters line up from one band to the next; other widths must earn their place.
      const uneven=(cols.every(span=>span%3===0||span%4===0)?0:9)+Math.max(...cols)-Math.min(...cols),cost=best[start].cost+12*height+uneven+boxes.reduce((sum,box,index)=>sum+box.cost+2*cols[index]*Math.max(0,heights[index]-box.most),0);
      if(!best[end]||cost<best[end].cost)best[end]={cost,rows:[...best[start].rows,...cols.map((span,index)=>({id:items[start+index].id,cols:span,rows:cols.length===1&&boxes[0].most<=boxes[0].rows?6:Math.min(24,heights[index])}))]}; // alone, it keeps following its content
    };
    for(let end=1;end<=items.length;end++)for(let count=1;count<=Math.min(end,4);count++){const start=end-count,need=(index,span)=>Math.max(6,Math.ceil(sizes[start+index].get(span).rows));
      for(const cols of split(12,count)){const height=Math.max(...cols.map((span,index)=>need(index,span)));offer(start,height,cols,cols.map(()=>height));}
      if(count>2)for(const [side,span] of split(12,2))for(const tall of [0,1]){const cols=Array.from({length:count},(_,index)=>index===tall?span:side),heights=cols.map((value,index)=>need(index,value));
        const stack=heights.reduce((sum,rows)=>sum+rows,0)-heights[tall],height=Math.max(stack,heights[tall]);let spare=height-stack;heights[tall]=height;
        for(let index=0;index<count;index++)if(index!==tall){const more=Math.min(spare,Math.max(0,Math.floor(sizes[start+index].get(side).most)-heights[index]));heights[index]+=more;spare-=more;}
        heights[count-1]+=spare;offer(start,height,cols,heights);
      }
    }
    return best[items.length].rows;
  }
  function mount(root,{getLayout,onChange,announce=()=>{},independent=false,minimumRows=()=>6}){let editing=false,gesture,frame,autoFrame;
    const cards=()=>[...root.querySelectorAll('[data-dashboard-block]')];
    const groups=()=>independent?packIndependent(getLayout(),root.clientWidth||1200,minimumRows):pack(getLayout(),root.clientWidth||1200);
    function apply(){const width=root.clientWidth||1200;if(independent)for(const row of getLayout()){const node=root.querySelector(`[data-dashboard-block="${row.id}"]`);if(node)node.style.gridColumn=`span ${width<600?12:width<=900?Math.max(6,row.cols):row.cols}`;}
      let index=0;for(const group of groups())for(const row of group.items){const node=root.querySelector(`[data-dashboard-block="${row.id}"]`);if(!node)continue;node.style.setProperty('--block-cols',row.cols);node.style.setProperty('--block-rows',group.height);node.style.gridColumn=`${row.column} / span ${row.span}`;node.style.gridRow=`${group.start} / span ${group.height}`;if(root.children[index]!==node)root.insertBefore(node,root.children[index]||null);index++;node.dataset.dashboardRow=String(group.start);node.querySelectorAll('[data-resize]').forEach(b=>b.setAttribute('aria-valuetext',independent?t('{cols} colonnes, hauteur du bloc {rows} rangées',{cols:row.cols,rows:group.height}):t('{cols} colonnes, hauteur de la ligne {rows} rangées',{cols:row.cols,rows:group.height})));}}
    function change(next,animated=true){const nodes=cards().filter(node=>node!==gesture?.card),motion=window.CrmNextUiMotion;const update=()=>{onChange(next);apply();};if(independent){const before=animated&&motion?new Map(nodes.map(node=>[node,node.getBoundingClientRect()])):null;nodes.forEach(node=>node.getAnimations?.().forEach(animation=>animation.cancel()));update();if(before)for(const node of nodes){const old=before.get(node),now=node.getBoundingClientRect(),x=old.left-now.left,y=old.top-now.top;if(x||y)motion.animate(node,[{transform:`translate(${x}px,${y}px)`},{transform:'none'}],{duration:180});}}else if(animated&&motion)motion.layout(nodes,update);else update();}
    function stop(cancel=false){if(!gesture)return;const old=gesture;gesture=null;cancelAnimationFrame(frame);cancelAnimationFrame(autoFrame);if(old.ghost)old.ghost.remove();old.card.classList.remove('is-dragging','is-resizing');root.classList.remove('has-gesture');root.querySelectorAll('.is-drop-target').forEach(x=>x.classList.remove('is-drop-target'));if(cancel)change(old.original,false);try{root.releasePointerCapture(old.pointerId);}catch{}old.handle.focus({preventScroll:true});const block=old.card.getAttribute('aria-label') || old.card.querySelector('h2,h3,summary')?.textContent || t('Bloc');announce(cancel?t('Modification annulée'):old.kind==='move'?t('{block} déplacé',{block}):t('{block} redimensionné',{block}));}
    function tick(){if(!gesture)return;const g=gesture,dx=g.x-g.startX,dy=g.y-g.startY;
      if(!g.started&&Math.hypot(dx,dy)<5)return;
      if(!g.started){g.started=true;root.classList.add('has-gesture');g.card.classList.add(g.kind==='move'?'is-dragging':'is-resizing');if(g.kind==='move'){g.ghost=g.card.cloneNode(true);g.ghost.removeAttribute('id');g.ghost.querySelectorAll('[id]').forEach(x=>x.removeAttribute('id'));g.ghost.classList.add('dashboard-drag-ghost');g.ghost.classList.remove('is-dragging');g.ghost.setAttribute('aria-hidden','true');g.ghost.inert=true;Object.assign(g.ghost.style,{width:g.rect.width+'px',height:g.rect.height+'px',left:g.rect.left+'px',top:g.rect.top+'px'});document.body.append(g.ghost);g.card.querySelectorAll('canvas').forEach((source,i)=>{const copy=g.ghost.querySelectorAll('canvas')[i];copy.width=source.width;copy.height=source.height;copy.getContext('2d')?.drawImage(source,0,0);});}}
      if(g.kind==='move'){
        g.ghost.style.transform=`translate(${dx}px,${dy}px) rotate(1deg)`;
        const hit=document.elementFromPoint(g.x,g.y)?.closest('[data-dashboard-block]');
        if(hit&&hit!==g.card&&hit!==g.lastHit&&root.contains(hit)){g.lastHit=hit;const next=getLayout(),index=next.findIndex(x=>x.id===hit.dataset.dashboardBlock);root.querySelectorAll('.is-drop-target').forEach(x=>x.classList.remove('is-drop-target'));hit.classList.add('is-drop-target');change(move(next,g.card.dataset.dashboardBlock,index));}
      }else{
        const mobile=root.clientWidth<600,step=(root.clientWidth+12)/12,rows=clamp(g.height+Math.round(dy*(g.edge==='n'?-1:1)/36),6,24),cols=mobile?g.row.cols:clamp(g.row.cols+Math.round(dx*(g.edge==='w'?-1:1)/step),3,12);
        let next=getLayout().map(row=>row.id!==g.row.id?row:{...row,cols:g.edge==='s'||g.edge==='n'?row.cols:cols});
        if(!['e','w'].includes(g.edge))next=independent?next.map(row=>row.id===g.row.id?{...row,rows}:row):resizeRow(next,g.row.id,rows,root.clientWidth);
        if(JSON.stringify(next)!==JSON.stringify(getLayout()))change(next,independent);
      }
    }
    function autoscroll(){if(!gesture)return;const box=(root.closest('.record-scroll') || root.parentElement).getBoundingClientRect(),g=gesture,speed=g.y<box.top+60?-14:g.y>box.bottom-60?14:0;if(speed){(root.closest('.record-scroll') || root.parentElement).scrollTop+=speed;tick();}autoFrame=requestAnimationFrame(autoscroll);}
    root.addEventListener('pointerdown',event=>{const handle=event.target.closest('[data-drag-block],[data-resize]');if(!editing||!handle||event.button!==0||gesture)return;
      const card=handle.closest('[data-dashboard-block]'),row=getLayout().find(x=>x.id===card.dataset.dashboardBlock);event.preventDefault();handle.focus({preventScroll:true});
      gesture={handle,card,row:{...row},height:groups().find(group=>group.items.some(x=>x.id===row.id)).height,original:structuredClone(getLayout()),kind:handle.hasAttribute('data-resize')?'resize':'move',edge:handle.dataset.resize,startX:event.clientX,startY:event.clientY,x:event.clientX,y:event.clientY,pointerId:event.pointerId,rect:card.getBoundingClientRect()};root.setPointerCapture?.(event.pointerId);autoFrame=requestAnimationFrame(autoscroll);
    });
    root.addEventListener('pointermove',event=>{if(!gesture||event.pointerId!==gesture.pointerId)return;gesture.x=event.clientX;gesture.y=event.clientY;cancelAnimationFrame(frame);frame=requestAnimationFrame(tick);});
    root.addEventListener('pointerup',event=>{if(gesture&&event.pointerId===gesture.pointerId){tick();stop();}});
    root.addEventListener('pointercancel',()=>stop(true));root.addEventListener('lostpointercapture',()=>stop(true));
    root.addEventListener('keydown',event=>{if(event.key==='Escape'&&gesture){event.preventDefault();stop(true);return;}const handle=event.target.closest('[data-drag-block],[data-resize]');if(!editing||!handle||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key))return;event.preventDefault();
      const card=handle.closest('[data-dashboard-block]'),id=card.dataset.dashboardBlock,rows=getLayout(),index=rows.findIndex(x=>x.id===id),direction=['ArrowLeft','ArrowUp'].includes(event.key)?-1:1;
      if(handle.hasAttribute('data-drag-block'))change(move(rows,id,event.key==='Home'?0:event.key==='End'?rows.length-1:index+direction),false);
      else if(['ArrowUp','ArrowDown'].includes(event.key)){const group=groups().find(group=>group.items.some(x=>x.id===id));change(independent?rows.map(row=>row.id===id?{...row,rows:clamp(group.height+direction,6,24)}:row):resizeRow(rows,id,group.height+direction,root.clientWidth||1200),false);}
      else change(rows.map(row=>row.id===id?{...row,cols:clamp(row.cols+direction,3,12)}:row),false);
      handle.focus({preventScroll:true});announce(t('{block} : position {position}, {cols} colonnes, {rows} rangées',{block:card.getAttribute('aria-label') || card.querySelector('h2,h3,summary')?.textContent || t('Bloc'),position:getLayout().findIndex(x=>x.id===id)+1,cols:getLayout().find(x=>x.id===id).cols,rows:getLayout().find(x=>x.id===id).rows}));
    });
    const cancel=()=>stop(true);window.addEventListener('resize',cancel);window.addEventListener('blur',cancel);
    let width;const observer=window.ResizeObserver?new ResizeObserver(()=>{if(width!==root.clientWidth){width=root.clientWidth;apply();}}):null;observer?.observe(root);
    return{apply,change,setEditing(value){stop(true);editing=value;root.classList.toggle('is-configuring',value);root.querySelectorAll('[data-drag-block],[data-resize]').forEach(x=>{x.hidden=!value;x.tabIndex=value?0:-1;});},cancel,destroy(){stop(true);observer?.disconnect();window.removeEventListener('resize',cancel);window.removeEventListener('blur',cancel);}};
  }
  window.CrmNextDashboardLayout={normalize,move,pack,resizeRow,packIndependent,arrange,mount};
})();
