// Runs before the deferred CRM scripts capture fetch. No form or record is sent to the host.
(() => {
  const config = window.TriplanNextConfig;
  const titles = /*PAGE_TITLES*/{};
  const route = location.pathname.match(/^\/CRM\/([a-z0-9-]+)\/?$/)?.[1];
  const query = Object.fromEntries(new URLSearchParams(location.search));
  const locale = config.i18n.locale;
  const stateKey = 'erp-next-demo:' + document.baseURI;
  config.baseUrl = location.origin + '/CRM/';
  config.route.query = query;
  config.route.pipeline = query.tab || '';
  if (config.allowedPages.includes(route)) {
    config.route.page = route;
    config.route.title = titles[route];
  }
  if (locale === 'en') {
    for (const group of config.navigation.desktop) {
      for (const child of group.children || []) {
        if (child.href) child.href += (child.href.includes('?') ? '&' : '?') + 'locale=en';
      }
    }
    for (const key of ['profileUrl', 'calendarUrl']) config.account[key] += '?locale=en';
  }

  const network = window.fetch.bind(window);
  const pending = new Map();
  let serial = 0, worker;
  function unavailable() {
    for (const entry of pending.values()) entry.reject(new Error('Demo unavailable'));
    pending.clear();
    worker?.terminate();
    worker = null;
  }
  window.fetch = async (input, options) => {
    const url = new URL(input instanceof Request ? input.url : input, document.baseURI);
    if (url.origin !== location.origin || url.pathname !== config.ajaxUrl) return network(input, options);
    if (!worker) throw new Error('Demo unavailable');
    const request = new Request(input, options);
    const body = await request.arrayBuffer();
    if (request.signal.aborted) throw request.signal.reason;
    const id = ++serial;
    const result = await new Promise((resolve, reject) => {
      const abort = () => {
        pending.delete(id);
        reject(request.signal.reason);
      };
      pending.set(id, {resolve, reject, signal: request.signal, abort});
      request.signal.addEventListener('abort', abort, {once: true});
      worker.postMessage({id, method: request.method, path: url.pathname + url.search,
        mime: request.headers.get('content-type') || '', body, locale}, [body]);
    });
    return new Response(result.body, {status: result.status, headers: result.headers});
  };
  worker = new Worker(new URL('worker.mjs', document.baseURI), {type: 'module'});
  try {
    if (query.reset === '1') {
      sessionStorage.removeItem(stateKey);
      const url = new URL(location.href);
      url.searchParams.delete('reset');
      history.replaceState(null, '', url);
    }
    worker.postMessage({snapshot: sessionStorage.getItem(stateKey)});
  } catch {} // Storage can be disabled. The worker still holds the current page's data.
  worker.onerror = unavailable;
  worker.onmessage = ({data: {id, failed, result}}) => {
    if (!id && failed) return unavailable();
    if (result?.snapshot) {
      try { sessionStorage.setItem(stateKey, result.snapshot); } catch {}
    }
    if (result?.locale && result.locale !== locale) {
      const url = new URL(location.href);
      url.searchParams.set('locale', result.locale);
      history.replaceState(null, '', url);
    }
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    entry.signal.removeEventListener('abort', entry.abort);
    if (failed) entry.reject(new Error('Demo request failed'));
    else entry.resolve(result);
  };
})();
