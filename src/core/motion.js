/* Shared motion. Interrupted, keyboard and reduced-motion actions settle immediately.
   Tracks the last input modality on <html data-input="pointer|keyboard"> for the CSS motion rules. */
(() => {
  'use strict';
  const Crm = (window.Crm = window.Crm || {});
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const running = new Map();

  const enabled = () => !reduced.matches && !root.classList.contains('reduce-motion') && root.dataset.input === 'pointer';

  /** Web Animations API wrapper: one running animation per node, cancelled by the next. */
  function animate(node, frames, options = {}) {
    running.get(node)?.cancel();
    if (!enabled() || !node?.animate) return null;
    const animation = node.animate(frames, { duration: 180, easing: 'cubic-bezier(.23,1,.32,1)', ...options });
    running.set(node, animation);
    const cleanup = () => { if (running.get(node) === animation) running.delete(node); };
    animation.onfinish = cleanup;
    animation.oncancel = cleanup;
    return animation;
  }

  /** FLIP: measure, apply `change`, then animate each node from its previous position (position only). */
  function layout(nodes, change) {
    const before = new Map(nodes.map((node) => [node, node.getBoundingClientRect()]));
    nodes.forEach((node) => running.get(node)?.cancel());
    change();
    if (!enabled()) return;
    nodes.forEach((node) => {
      const old = before.get(node), next = node.getBoundingClientRect();
      if (!node.isConnected || !next.width || !old.width) return;
      const dx = old.left - next.left, dy = old.top - next.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      animate(node, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }]);
    });
  }

  function stop() { running.forEach((animation) => animation.cancel()); running.clear(); }

  root.dataset.input = 'pointer';
  document.addEventListener('pointerdown', () => { root.dataset.input = 'pointer'; }, true);
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Shift' && event.key !== 'Control' && event.key !== 'Meta' && event.key !== 'Alt') root.dataset.input = 'keyboard';
  }, true);
  reduced.addEventListener('change', stop);
  addEventListener('resize', stop);

  Crm.motion = { enabled, animate, layout, stop };
})();
