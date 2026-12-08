/* {{PROJECT_NAME}}: the CRM Next application entry (docs/crm-next-core.md, « Application contract »).
   The project's shell, assets/crm-next/index.html (written by scripts/crm-next.mjs), loads this file after the core
   and the generic modules' entry files, which register their own record kinds and pages (tasks, users, profile and
   calendar, dashboards, agenda, contacts, menus). A kind or page registered here with the same name replaces the
   module's. Register the project's own here, then start. After any change in this folder, run
   « node scripts/crm-next.mjs stamp » so browsers load the new version. */
(() => {
  'use strict';
  const host = window.CrmNextHost;
  const W = window.CrmNextWorkspace;

  // The project's record kinds: host.kind(name, spec), exactly one with « default: true » once the project has its
  // own records. Example:
  //   host.kind('order', {default: true, icon: 'file-invoice', label: 'commande', shape: 'workspace',
  //     ensure: () => W.script('orders.js'), load: id => window.ProjectOrders.get(Number(id)),
  //     render: order => window.ProjectOrders.render(order)});
  // The project's pages, in priority order (the core registers « home »). Example:
  //   host.page('orders', {match: () => window.TriplanNextConfig.route?.page === 'orders', list: 'commandes',
  //     opens: query => query.order_id ? 'order' : null,
  //     mount: () => { W.region('orders', 'orders-page').hidden = false; window.PrototypeLayout.prepare('orders', {hasTabs: true}); }});

  // The project's part of the shared workspace (header tools, extra actions, unsaved work…).
  W.extend({});

  host.start();
})();
