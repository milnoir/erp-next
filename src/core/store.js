/* Namespaced UI preferences. Never store business data here: it is browser-local and unsynchronised. */
(() => {
  'use strict';
  const Crm = (window.Crm = window.Crm || {});
  const namespace = () => (window.CrmConfig?.storageNamespace || 'crm-template');

  function make(storage) {
    return {
      get(key, fallback = null) {
        try {
          const raw = storage.getItem(`${namespace()}:${key}`);
          return raw === null ? fallback : JSON.parse(raw);
        } catch { return fallback; }
      },
      set(key, value) {
        try { storage.setItem(`${namespace()}:${key}`, JSON.stringify(value)); } catch { /* private mode or quota */ }
      },
      remove(key) {
        try { storage.removeItem(`${namespace()}:${key}`); } catch { /* ignore */ }
      },
      clear() {
        try {
          Object.keys(storage).filter((key) => key.startsWith(`${namespace()}:`)).forEach((key) => storage.removeItem(key));
        } catch { /* ignore */ }
      },
    };
  }

  /** `prefs` survive restarts (theme, language, pane widths); `session` lasts for the tab (open records). */
  Crm.store = { prefs: make(localStorage), session: make(sessionStorage) };
})();
