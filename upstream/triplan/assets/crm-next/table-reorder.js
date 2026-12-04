/* Pointer presentation only. The shared CRM API owns column order, pin groups and prefs. */
(() => {
  'use strict';
  function mount(dt, container) {
    let cancelActive=()=>{};
    const table=dt._triplanTableElement;
    container.addEventListener('pointerdown',event=>{
      const handle=event.target.closest('.col-reorder-btn,.crm-column-settings-drag');
      if(!handle||event.button!==0||event.isPrimary===false||handle.disabled||dt._triplanBulkCommunicationRunning)return;
      event.preventDefault();event.stopImmediatePropagation();cancelActive();
      window.cancelAdminDatatableActiveInteraction(dt);
      handle.focus({preventScroll:true});
      const settings=handle.matches('.crm-column-settings-drag'), source=handle.closest(settings?'li':'th');
      const sourceIndex=Number(source.dataset.columnIndex), scroll=settings?source.closest('ul'):window.getAdminDatatableScrollCell(table);
      const selector=settings?'.crm-column-settings-row':'thead th[data-column-index]';
      const group=settings?source.dataset.columnSection:source.dataset.columnPin||'';
      const items=[...(settings?scroll:table).querySelectorAll(selector)].filter(node=>!node.hidden && node.getBoundingClientRect().width && (settings?node.dataset.columnSection:node.dataset.columnPin||'')===group && node.querySelector(settings?'.crm-column-settings-drag':'.col-reorder-btn'));
      const originals=new Map(items.map(node=>[node,node.getBoundingClientRect()]));
      const cells=node=>settings?[node]:[...table.querySelectorAll(`[data-column-index="${node.dataset.columnIndex}"]`)].filter(cell=>cell.matches('th,td'));
      const groups=new Map(items.map(node=>[node,cells(node)]));
      const startScroll=settings?scroll.scrollTop:scroll.scrollLeft, start=settings?event.clientY:event.clientX;
      const sourceRect=originals.get(source);
      const sourceCells=groups.get(source), events=new AbortController();
      let pointerX=event.clientX,pointerY=event.clientY, dragging=false,ended=false,ghost,marker,frame,target=null,side='before',lastOrder='';
      const axis=settings?'Y':'X';
      function cleanClone(node) {
        const clone=window.sanitizeAdminDatatableDragClone(node.cloneNode(true));
        clone.querySelectorAll('.admin-col-actions,.admin-col-resizer,.col-reorder-btn,.choice-control').forEach(control=>control.remove());
        clone.removeAttribute('data-column-pin');clone.removeAttribute('data-column-pin-boundary');
        clone.style.cssText='';return clone;
      }
      function lift() {
        dragging=true;handle.setAttribute('aria-grabbed','true');document.body.classList.add('column-drag-active');
        ghost=document.createElement('div');ghost.className='column-carry '+(settings?'column-carry-settings':'column-carry-table');
        ghost.setAttribute('aria-hidden','true');ghost.setAttribute('popover','manual');ghost.inert=true;
        const bounds=scroll.getBoundingClientRect();
        const top=settings?sourceRect.top:Math.max(bounds.top,sourceRect.top);
        const bottom=settings?sourceRect.bottom:Math.min(bounds.bottom,table.getBoundingClientRect().bottom);
        Object.assign(ghost.style,{left:sourceRect.left+'px',top:top+'px',width:sourceRect.width+'px',height:(bottom-top)+'px'});
        sourceCells.forEach(cell=>{
          const rect=cell.getBoundingClientRect();
          if(rect.bottom<=top||rect.top>=bottom)return;
          const row=document.createElement('div');row.className='column-carry-cell';
          if(cell.tagName==='TH')row.classList.add('column-carry-heading');
          Object.assign(row.style,{top:(rect.top-top)+'px',height:rect.height+'px'});
          const clone=cleanClone(cell);if(settings)row.append(clone);else row.append(...clone.childNodes);ghost.append(row);
        });
        document.body.append(ghost);ghost.showPopover?.();
        marker=document.createElement('div');marker.className='column-drop-line';marker.setAttribute('aria-hidden','true');marker.setAttribute('popover','manual');
        document.body.append(marker);marker.showPopover?.();
        sourceCells.forEach(cell=>cell.classList.add('column-lifted'));
        items.forEach(item=>groups.get(item).forEach(cell=>cell.classList.add('column-shifting')));
      }
      function track() {
        if(ended||!source.isConnected){finish(false);return;}
        const bounds=scroll.getBoundingClientRect(), coordinate=settings?pointerY:pointerX;
        const low=settings?bounds.top:bounds.left, high=settings?bounds.bottom:bounds.right;
        if(coordinate<low+28){if(settings)scroll.scrollTop-=8;else scroll.scrollLeft-=10;}
        else if(coordinate>high-28){if(settings)scroll.scrollTop+=8;else scroll.scrollLeft+=10;}
        const delta=(settings?scroll.scrollTop:scroll.scrollLeft)-startScroll;
        ghost.style.transform=`translate${axis}(${coordinate-start}px)`;
        const inside=settings?pointerX>=bounds.left&&pointerX<=bounds.right:pointerY>=bounds.top&&pointerY<=bounds.bottom;
        const peers=items.filter(item=>item!==source);
        const insert=inside?peers.findIndex(item=>{const r=originals.get(item);return coordinate<(settings?r.top+r.height/2:r.left+r.width/2)-delta;}):-1;
        target=inside?(insert<0?peers.at(-1):peers[insert]):null;side=insert<0?'after':'before';
        const ordered=items.filter(item=>item!==source);
        if(target)ordered.splice(ordered.indexOf(target)+(side==='after'?1:0),0,source);else ordered.splice(items.indexOf(source),0,source);
        const gap=ordered.slice(0,ordered.indexOf(source)).reduce((sum,node)=>sum+(settings?originals.get(node).height:originals.get(node).width),settings?originals.get(items[0]).top:originals.get(items[0]).left)-delta;
        marker.hidden=!target;
        if(settings)Object.assign(marker.style,{left:(bounds.left+6)+'px',top:Math.max(bounds.top,Math.min(gap,bounds.bottom-2))+'px',width:(bounds.width-12)+'px',height:'2px'});
        else Object.assign(marker.style,{left:Math.max(bounds.left,Math.min(gap,bounds.right-2))+'px',top:bounds.top+'px',width:'2px',height:bounds.height+'px'});
        const orderKey=ordered.map(node=>node.dataset.columnIndex).join(',');
        if(orderKey!==lastOrder){
          lastOrder=orderKey;
          let offset=settings?originals.get(items[0]).top:originals.get(items[0]).left;
          ordered.forEach(node=>{
            const r=originals.get(node), translate=offset-(settings?r.top:r.left);
            if(node!==source)groups.get(node).forEach(cell=>cell.style.transform=`translate${axis}(${translate}px)`);
            offset+=settings?r.height:r.width;
          });
        }
        frame=requestAnimationFrame(track);
      }
      function finish(commit) {
        if(ended)return;ended=true;events.abort();cancelAnimationFrame(frame);
        marker?.remove();
        window.clearAdminDatatableActiveInteraction(dt,cancelActive);
        handle.setAttribute('aria-grabbed','false');document.body.classList.remove('column-drag-active');
        const ghostRect=ghost?.getBoundingClientRect();
        const animated=[...groups.values()].flat();
        let moved=false;
        const apply=()=>{
          animated.forEach(cell=>{cell.style.removeProperty('transform');cell.classList.remove('column-shifting','column-lifted');});
          if(commit&&dragging&&target)moved=window.moveAdminDatatableColumn(dt,sourceIndex,Number(target.dataset.columnIndex),side);
        };
        // Peers already occupy their preview positions. Commit once; land only the
        // carried column, avoiding two layout reads and an animation per table cell.
        apply();
        if(ghost&&ghostRect){
          const final=settings?[...scroll.querySelectorAll('.crm-column-settings-row')].find(node=>Number(node.dataset.columnIndex)===sourceIndex):table.querySelector(`thead th[data-column-index="${sourceIndex}"]`);
          const r=final?.getBoundingClientRect();
          ghost.style.transform='none';ghost.style.left=ghostRect.left+'px';ghost.style.top=ghostRect.top+'px';
          const animation=r&&window.PrototypeMotion?.animate(ghost,[{transform:'none',opacity:1},{transform:`translate(${r.left-ghostRect.left}px,${r.top-ghostRect.top}px)`,opacity:0}],{duration:160});
          if(animation)animation.finished.catch(()=>{}).finally(()=>ghost.remove());else ghost.remove();
          final?.querySelector(settings?'.crm-column-settings-drag':'.col-reorder-btn')?.focus({preventScroll:true});
        }
        try{if(handle.hasPointerCapture(event.pointerId))handle.releasePointerCapture(event.pointerId);}catch{}
        if(!moved)window.scheduleAdminDatatableInteractionRefresh(dt);
      }
      cancelActive=()=>finish(false);window.registerAdminDatatableActiveInteraction(dt,cancelActive);
      document.addEventListener('pointermove',move=>{
        if(move.pointerId!==event.pointerId)return;
        pointerX=move.clientX;pointerY=move.clientY;
        if(!dragging&&Math.abs((settings?pointerY:pointerX)-start)>=5){lift();track();}
        if(dragging&&move.cancelable)move.preventDefault();
      },{signal:events.signal,passive:false});
      document.addEventListener('pointerup',up=>{if(up.pointerId===event.pointerId)finish(true);},{signal:events.signal});
      document.addEventListener('pointercancel',cancelActive,{signal:events.signal});
      document.addEventListener('keydown',key=>{if(key.key==='Escape'){key.preventDefault();key.stopPropagation();cancelActive();}},{signal:events.signal,capture:true});
      window.addEventListener('blur',cancelActive,{signal:events.signal});
      window.addEventListener('resize',cancelActive,{signal:events.signal});
      window.addEventListener('pagehide',cancelActive,{signal:events.signal});
      handle.addEventListener('lostpointercapture',cancelActive,{signal:events.signal});
      try{handle.setPointerCapture(event.pointerId);}catch{}
    },true);
    dt.on('preDraw.prototypeReorder',()=>cancelActive());
  }
  window.PrototypeTableReorder={mount};
})();
