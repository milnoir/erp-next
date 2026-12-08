// Injected before any page script: a frozen clock origin, seeded randomness and a
// mutation counter used to decide when the page has settled. __EPOCH_MS__ and
// __SEED__ are replaced by capture.py for each tab.
(() => {
  const RealDate = Date;
  const origin = performance.now();
  const now = () => __EPOCH_MS__ + Math.floor(performance.now() - origin);
  function FrozenDate(...args) {
    if (!new.target) return new RealDate(now()).toString();
    return args.length ? new RealDate(...args) : new RealDate(now());
  }
  FrozenDate.prototype = RealDate.prototype;
  FrozenDate.now = now;
  FrozenDate.parse = RealDate.parse;
  FrozenDate.UTC = RealDate.UTC;
  Object.defineProperty(FrozenDate.prototype, 'constructor', {value: FrozenDate, configurable: true, writable: true});
  globalThis.Date = FrozenDate;

  let seed = __SEED__ >>> 0;
  const random = () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  Math.random = random;
  if (globalThis.crypto) {
    const fill = array => {
      const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
      for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(random() * 256);
      return array;
    };
    try { crypto.getRandomValues = fill; } catch {}
    try {
      crypto.randomUUID = () => {
        const bytes = fill(new Uint8Array(16));
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
      };
    } catch {}
  }

  // Step helpers used by the scenarios in capture.py.
  const find = async (selector, timeout = 8000) => {
    const end = performance.now() + timeout;
    for (;;) {
      const node = document.querySelector(selector);
      if (node) return node;
      if (performance.now() > end) throw new Error('Golden step: missing ' + selector);
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  };
  const state = globalThis.__golden = {
    mutations: 0, lastMutation: performance.now(), find,
    async click(selector) { const node = await find(selector); node.scrollIntoView({block: 'nearest'}); node.click(); return true; },
    async press(selector) {
      const node = await find(selector);
      for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) node.dispatchEvent(new (type.startsWith('pointer') ? PointerEvent : MouseEvent)(type, {bubbles: true, cancelable: true, button: 0}));
      node.click();
      return true;
    },
    async type(selector, text) {
      const node = await find(selector);
      node.focus();
      const prototype = node.localName === 'textarea' ? HTMLTextAreaElement.prototype : node.localName === 'select' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value').set.call(node, text);
      node.dispatchEvent(new Event('input', {bubbles: true}));
      node.dispatchEvent(new Event('change', {bubbles: true}));
      return true;
    },
    async context(selector) {
      const node = await find(selector);
      const box = node.getBoundingClientRect();
      node.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true, button: 2, clientX: box.left + 40, clientY: box.top + box.height / 2}));
      return true;
    },
  };
  const watch = () => {
    new MutationObserver(records => {
      state.mutations += records.length;
      state.lastMutation = performance.now();
    }).observe(document, {subtree: true, childList: true, attributes: true, characterData: true});
    // A blinking caret would make focused-field screenshots flaky.
    const style = document.createElement('style');
    style.setAttribute('data-golden-ignore', '');
    style.textContent = '*{caret-color:transparent!important}';
    (document.head || document.documentElement).appendChild(style);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch, {once: true});
  else watch();
})();
