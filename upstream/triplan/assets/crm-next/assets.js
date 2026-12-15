/* One release version for all lazily loaded CRM Next dependencies. */
(() => {
  'use strict';
  const config = window.CrmNextConfig || {};
  const base = new URL(config.assetBase || './', document.baseURI);
  window.CrmNextAssets = {url(path) {
    const url = new URL(path, base);
    if (config.assetVersion && url.origin === base.origin && url.pathname.startsWith(base.pathname)) {
      url.searchParams.set('v', config.assetVersion);
    }
    return url.href;
  }};
})();
