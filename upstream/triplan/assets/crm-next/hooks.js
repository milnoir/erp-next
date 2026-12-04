/* Shared core: named extension points (#1017). A core file reads a hook when it needs it;
   an application file provides it when it loads. Core files never name application globals. */
(() => {
  'use strict';
  const hooks = new Map();
  window.CrmNextHooks = {
    provide(name, value) { hooks.set(name, value); return value; },
    get(name) { return hooks.get(name); },
  };
})();
