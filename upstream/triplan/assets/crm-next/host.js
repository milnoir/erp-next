/* Shared core host (#1017): registries the application fills in, and the services every page uses.
   Record kinds: a record of kind K opens in a tab keyed `K:<id>`; the default kind uses its bare
   numeric id. A kind spec may carry: default, prefix, textId (string ids), icon, label, shape
   (loading skeleton), scoped (record-scoped editing rights), access (users and roles).
   A kind spec also carries its record lifecycle, read by workspace-host.js (#1094).
   Pages: page(name, {match, mount, list, width, storageKey, opens, closed}) in priority order; start(fallback)
   mounts the first page whose match() holds, or calls fallback. Registering a name again replaces it
   and keeps its place. list, width and storageKey describe a collection page's pane (layout.js);
   opens(query) names the kind the route opens in a tab; closed(url) completes the address that record has left
   (workspace-host.js). lifecycle({before, after, fallback}) wraps start(): before(page) runs first, then the
   page mounts (or the fallback), then after(name).
   Services: the shell's toast (notify), modal and confirmations, same-origin links, and
   stylesheet/script loading through assets.js. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const kinds = new Map(), pages = new Map();
  let fallback = null, lifecycle = {}, toastTimer, returnFocus;
  const $ = selector => document.querySelector(selector);
  const assetUrl = name => window.CrmNextAssets?.url(name) || name;
  const host = {
    kind(name, spec = {}) {
      kinds.set(name, {prefix: name + ':', ...spec, name});
      if (spec.default) fallback = name;
      return host;
    },
    spec: name => kinds.get(name),
    defaultKind: () => fallback,
    kindOf(key) {
      const text = String(key);
      for (const spec of kinds.values()) if (!spec.default && text.startsWith(spec.prefix)) return spec.name;
      return fallback;
    },
    idOf(key) {
      const spec = kinds.get(host.kindOf(key)), text = String(key);
      const raw = spec && !spec.default ? text.slice(spec.prefix.length) : text;
      return spec?.textId ? raw : Number(raw);
    },
    recordId: (id, kind) => kinds.get(kind)?.textId ? String(id) : Number(id),
    keyOf(id, kind) {
      const spec = kinds.get(kind);
      return spec?.default ? Number(id) : (spec?.prefix ?? kind + ':') + host.recordId(id, kind);
    },
    page(name, spec) {
      pages.set(name, {...spec, name});
      return host;
    },
    pageSpec: name => pages.get(name),
    lifecycle(spec = {}) {
      lifecycle = spec;
      return host;
    },
    start(otherwise) {
      const page = [...pages.values()].find(entry => entry.match()) || null;
      lifecycle.before?.(page);
      if (page) page.mount(); else (otherwise || lifecycle.fallback)?.();
      lifecycle.after?.(page?.name ?? null);
      return page?.name ?? null;
    },
    notify(message) {
      clearTimeout(toastTimer);
      $('#toast').textContent = message;
      $('#toast').classList.add('visible');
      toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 3500);
    },
    modal(title, content) {
      returnFocus = document.activeElement;
      $('#modal-title').textContent = title;
      const body = $('#modal-body');
      body.replaceChildren();
      if (typeof content === 'string') body.innerHTML = content; else body.append(content);
      $('#modal').showModal();
      window.CrmNextControls.enhance(body);
    },
    // Once per page, after the shell markup exists: release the modal's controls and give focus back on close.
    bindModal() {
      $('#modal').addEventListener('close', () => {
        window.CrmNextControls.release($('#modal-body'));
        if (returnFocus?.isConnected) returnFocus.focus();
      });
    },
    async confirmDiscard(callback) {
      if (await window.CrmConfirm.open({title: t('Modifications non enregistrées'), message: t('Fermer sans enregistrer les modifications ?'), cancelLabel: t('Continuer la modification'), confirmLabel: t('Fermer sans enregistrer'), danger: true})) callback();
    },
    confirm: (title, message) => window.CrmConfirm.open(title, message),
    safeHref(value, base) {
      try {
        const url = new URL(value, base);
        return url.origin === location.origin ? url.href : '';
      } catch {
        return '';
      }
    },
    // A loader with its own cache: each script loads once; a failed load can be retried. The error may be a
    // function, read when a load fails.
    scriptLoader({error = t('Module indisponible. Réessayez.')} = {}) {
      const scripts = new Map();
      return name => {
        if (scripts.has(name)) return scripts.get(name);
        const task = new Promise((resolve, reject) => {
          const node = document.createElement('script');
          node.src = assetUrl(name);
          node.onload = resolve;
          node.onerror = () => { scripts.delete(name); node.remove(); reject(Error(typeof error === 'function' ? error() : error)); };
          document.head.append(node);
        });
        scripts.set(name, task);
        return task;
      };
    },
    loadStyle(name) {
      if ($('link[data-next-style="' + name + '"]')) return;
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = assetUrl(name);
      link.dataset.nextStyle = name;
      document.head.append(link);
    },
  };
  window.CrmNextHost = host;
})();
