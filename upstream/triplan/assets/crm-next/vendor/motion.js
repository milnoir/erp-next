/* Shared CRM motion. Interrupted, keyboard and reduced-motion actions settle immediately. */
(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)'), running = new Map();
  const enabled = () => !reduced.matches && !document.documentElement.classList.contains('reduce-motion') && document.documentElement.dataset.input === 'pointer';
  function animate(node, frames, options = {}) {
    running.get(node)?.cancel();
    if (!enabled() || !node.animate) return;
    const animation = node.animate(frames, {duration:200,easing:'cubic-bezier(.23,1,.32,1)',...options});
    running.set(node,animation);
    const cleanup = () => {if(running.get(node)===animation)running.delete(node);};
    animation.onfinish=cleanup; animation.oncancel=cleanup;
    return animation;
  }
  function layout(nodes, change) {
    // Read the current visual position before cancelling an interrupted transition.
    const before = new Map(nodes.map(node=>[node,node.getBoundingClientRect()]));
    nodes.forEach(node=>running.get(node)?.cancel());
    change();
    if(!enabled())return Promise.resolve();
    const settled=[];nodes.forEach(node=>{
      const old=before.get(node), next=node.getBoundingClientRect();
      if(!next.width||!next.height)return;
      node.style.transformOrigin='top left';
      const transform=old.width&&old.height ? `translate(${old.left-next.left}px,${old.top-next.top}px) scale(${old.width/next.width},${old.height/next.height})` : 'translate(0,6px) scale(.99)';
      const animation=animate(node,[{transform,opacity:old.width?1:0},{transform:'none',opacity:1}]);if(animation?.finished)settled.push(animation.finished.catch(()=>{}));
    });return Promise.all(settled);
  }
  document.addEventListener('pointerdown', () => { document.documentElement.dataset.input = 'pointer'; }, true);
  document.addEventListener('keydown', () => { document.documentElement.dataset.input = 'keyboard'; }, true);
  function stop() {running.forEach(animation=>animation.cancel());running.clear();}
  reduced.addEventListener('change',stop);
  window.addEventListener('resize',stop);
  document.addEventListener('keydown',stop);
  window.CrmNextUiMotion={enabled,animate,layout,stop};

})();
