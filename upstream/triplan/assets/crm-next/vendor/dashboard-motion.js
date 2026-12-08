/* One-shot block entrance and count-up, with immediate keyboard/reduced-motion completion. */
(() => {
  const active=new Map(),animations=new Set(),reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const enabled=()=>!reduced.matches&&!document.documentElement.classList.contains('reduce-motion')&&document.documentElement.dataset.input!=='keyboard';
  function finish(node){const frame=active.get(node);if(frame)cancelAnimationFrame(frame);active.delete(node);node.textContent=node.dataset.finalValue;}
  function count(root){root.querySelectorAll('[data-final-value]').forEach(node=>{finish(node);const text=node.dataset.finalValue,match=text.match(/^([\d\s\u202f\u00a0]+(?:,\d+)?)(.*)$/);if(!enabled()||!match)return;const value=Number(match[1].replace(/\s/g,'').replace(',','.')),decimals=match[1].split(',')[1]?.length||0,start=performance.now();if(!Number.isFinite(value))return;node.setAttribute('aria-label',text);
      const tick=now=>{if(!node.isConnected||!enabled()||now-start>=200){finish(node);return;}const progress=1-Math.pow(1-(now-start)/200,3);node.textContent=window.CrmNextI18n.number(value*progress,{minimumFractionDigits:decimals,maximumFractionDigits:decimals})+match[2];active.set(node,requestAnimationFrame(tick));};active.set(node,requestAnimationFrame(tick));});}
  function enter(root){let order=0;const show=node=>{if(enabled()&&node.animate){const animation=node.animate([{opacity:0,transform:'translateY(8px) scale(.99)'},{opacity:1,transform:'none'}],{duration:160,delay:Math.min(order++*20,60),easing:'cubic-bezier(.23,1,.32,1)',fill:'backwards'});animations.add(animation);animation.finished.catch(()=>{}).finally(()=>animations.delete(animation));}count(node);};
    const observer=window.IntersectionObserver?new IntersectionObserver(entries=>entries.filter(x=>x.isIntersecting).forEach(({target})=>{observer.unobserve(target);show(target);}),{root:root.closest('.dashboard-scroll'),threshold:.05}):null;
    root.querySelectorAll('[data-dashboard-block]').forEach(node=>observer?observer.observe(node):show(node));return()=>{observer?.disconnect();stop();};}
  function stop(){for(const node of active.keys())finish(node);for(const animation of animations)animation.cancel();animations.clear();}
  document.addEventListener('keydown',stop);reduced.addEventListener?.('change',()=>{if(reduced.matches)stop();});
  window.TriplanDashboardMotion={enter,count,stop};
})();
