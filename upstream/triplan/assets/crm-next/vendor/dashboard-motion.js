/* One-shot block entrance and count-up, with immediate keyboard/reduced-motion completion.
   A figure is [data-count] (its value) with data-from, data-decimals, data-order (its column) and data-final-value (its final
   text); a bar is [data-share] with the same data-from and data-order. The final state is already in the markup. */
(() => {
  const DURATION=700,STEP=60,active=new Map(),animations=new Set(),reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const enabled=()=>!reduced.matches&&!document.documentElement.classList.contains('reduce-motion')&&document.documentElement.dataset.input!=='keyboard';
  function track(animation){animations.add(animation);animation.finished.catch(()=>{}).finally(()=>animations.delete(animation));}
  function finish(node){const frame=active.get(node);if(frame)cancelAnimationFrame(frame);active.delete(node);node.textContent=node.dataset.finalValue;}
  // French separates thousands with a narrow space, which closes up in bold type: figures use the plain one.
  const text=(value,decimals)=>window.CrmNextI18n.number(value,{minimumFractionDigits:decimals,maximumFractionDigits:decimals}).replace(/\u202f/g,'\u00a0');
  function count(root){
    const nodes=[...root.querySelectorAll('[data-count]')],delay=node=>STEP*Number(node.dataset.order||0);nodes.forEach(finish);if(!enabled())return;
    for(const node of nodes){
      const to=Number(node.dataset.count),from=Number(node.dataset.from||0),decimals=Number(node.dataset.decimals||0),start=performance.now()+delay(node);if(!Number.isFinite(to)||!Number.isFinite(from)||to===from)continue;
      const draw=progress=>{node.textContent=text(from+(to-from)*progress,decimals);};
      const tick=now=>{if(!node.isConnected||!enabled()||now-start>=DURATION){finish(node);return;}draw(1-Math.pow(1-Math.max(0,now-start)/DURATION,3));active.set(node,requestAnimationFrame(tick));};
      draw(0);active.set(node,requestAnimationFrame(tick));
    }
    for(const node of root.querySelectorAll('[data-share]'))if(node.animate&&node.dataset.from!==node.dataset.share)track(node.animate([{transform:`translateX(${Number(node.dataset.from||0)-100}%)`},{transform:`translateX(${Number(node.dataset.share)-100}%)`}],{duration:DURATION,delay:delay(node),easing:'cubic-bezier(.33,1,.68,1)',fill:'backwards'}));
  }
  function enter(root){let order=0;const show=node=>{if(enabled()&&node.animate){const animation=node.animate([{opacity:0,transform:'translateY(8px) scale(.99)'},{opacity:1,transform:'none'}],{duration:160,delay:Math.min(order++*20,60),easing:'cubic-bezier(.23,1,.32,1)',fill:'backwards'});track(animation);}count(node);};
    const observer=window.IntersectionObserver?new IntersectionObserver(entries=>entries.filter(x=>x.isIntersecting).forEach(({target})=>{observer.unobserve(target);show(target);}),{root:root.closest('.dashboard-scroll'),threshold:.05}):null;
    root.querySelectorAll('[data-dashboard-block]').forEach(node=>observer?observer.observe(node):show(node));return()=>{observer?.disconnect();stop();};}
  function stop(){for(const node of active.keys())finish(node);for(const animation of animations)animation.cancel();animations.clear();}
  document.addEventListener('keydown',stop);reduced.addEventListener?.('change',()=>{if(reduced.matches)stop();});
  window.CrmNextDashboardMotion={enter,count,stop,text};
})();
