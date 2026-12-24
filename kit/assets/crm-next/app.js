/* {{PROJECT_NAME}}: the CRM Next application entry (docs/crm-next-core.md, « Application contract »).
   The project's shell, assets/crm-next/index.html (written by scripts/crm-next.mjs), loads this file after the core
   and the generic modules' entry files, which register their own record kinds and pages (tasks, users, profile and
   calendar, dashboards, agenda, contacts, menus). A kind or page registered here with the same name replaces the
   module's. Register the project's own here, then start. Use the core's neutral names (CrmNextConfig, CrmNextLayout,
   … : « Neutral names » in docs/crm-next-core.md), never the earlier Triplan* or Prototype* ones. Browsers load a
   changed file without any step here: the renderer computes the bundle version from the deployed files. */
(() => {
  'use strict';
  const host = window.CrmNextHost;
  const W = window.CrmNextWorkspace;

  // The project's record kinds: host.kind(name, spec), exactly one with « default: true » once the project has its
  // own records. Example:
  //   host.kind('order', {default: true, icon: 'file-invoice', label: 'commande', shape: 'orderWorkspace',
  //     ensure: () => W.script('orders.js'), load: id => window.ProjectOrders.get(Number(id)),
  //     render: order => window.ProjectOrders.render(order)});
  // Every record opens on the core's heading: name, badges, facts, number to copy, buttons, figures. render() starts with
  // it, in a card, and the project's stylesheets give it no style (« Record heading » in docs/crm-next-core.md):
  //   '<section class="card">' + window.CrmNextRecords.head({avatar: {icon: 'file-invoice'}, name: order.client,
  //     kind: 'Commande', states: [{label: order.status, tone: 'confirmed'}], id: order.id}) + '</section>'
  // After a save, window.CrmNextRecords.paintHead(card, html) redraws it and keeps its menu. « headerMenu: true », or a
  // function of the record, adds « Autres actions » with the kind's « actions »: refreshing and archiving go there.
  // What the core draws or runs for each kind comes from three registries (« Record types » in
  // docs/crm-next-core.md; Triplan's own are in its record-types.js). Example for the same kind:
  //   const {t} = window.CrmNextI18n, skeleton = window.CrmNextSkeleton;
  //   // Its loading skeleton, named by the kind's « shape » (without one: the core's neutral « workspace »).
  //   skeleton.shapes.orderWorkspace = () => skeleton.workspace([[t('Client'), 'form'], [t('Lignes'), 'summary']]);
  //   // The fields its record lease edits (without this hook: none) and the data API method that saves them.
  //   window.CrmNextHooks.provide('recordEditor:order', {fields: ['client', 'status', 'note'], save: 'update'});
  //   // Its « Créer » form (without one, the kind does not open). With its own « load » and « create », a form needs
  //   // no creation request. A form without them, or that uses the dialog's « lookup » or « request() », goes through
  //   // the application's creation request: name its AJAX action with window.CrmCreate.configure({action: '…'}) once
  //   // the project's server answers it. Until then such a form says « Requête de création indisponible. » and sends
  //   // nothing. This starter names none: the tasks and contacts forms bring their own « load » and « create ».
  //   window.CrmCreate.register('order', {title: t('Créer une commande'), defaults: () => ({title: ''}),
  //     load: async () => ({}), create: (payload, requestKey) => window.ProjectOrders.create(payload, requestKey)});
  // A saved group of open tabs shows a record's name after a reload when the project's PHP gives it (hook tabs.names in
  // includes/App/, kind '' for the default one, only names the user may read); without it the tab says « Commande 12 »:
  //   Hooks::add('tabs.names', ['' => static fn(array $ids): array => Orders::names($ids)]); // [id => name]
  // The project's pages, in priority order (the core registers « home »). Example:
  //   host.page('orders', {match: () => window.CrmNextConfig.route?.page === 'orders', list: 'commandes',
  //     opens: query => query.order_id ? 'order' : null,
  //     mount: () => { W.region('orders', 'orders-page').hidden = false; window.CrmNextLayout.prepare('orders', {hasTabs: true}); }});
  // A page that opens a linked record needs « opens »: without it, a record closed by the person opens again when the page
  // is reloaded. It answers from the query it is given and nothing else (the core also calls it with one parameter at a
  // time). « closed: url => … » is optional: it completes the address when the server took something else from the
  // record, such as the list shown.
  // The row above a table is the core's: draw it with window.CrmNextCollectionTable.arrangeToolbar(header, {quick, trash,
  // tools, extras, expand}). A page without a table gives its own toolbar the class page-toolbar. Their height, spacing
  // and single row come from styles.css: the project's stylesheets set no height, padding, gap or flex-wrap on them
  // (tests/jest/crm-next-collection-table.test.js refuses it).
  // A button the page draws with data-action, « Réessayer » included, is registered when the page mounts, never with a
  // click listener on document: W.extend({actions: {'retry-orders-page': () => { void ready(); }}}), where ready is the
  // page's own loader. An action nobody registered says « Action en cours de raccordement » (« Workspace part » in
  // docs/crm-next-core.md; tests/jest/crm-next-action-wiring.test.js checks this file too).
  // Optional hooks the core reads when provided (« Hooks (#1297) » in docs/crm-next-core.md lists them all): for example
  // « dashboardRenderers », {[kind]: {html(payload, helpers), and optionally bind(content, {id, payload})}}, for
  // dashboard blocks the project draws itself.

  // The project's part of the shared workspace (header tools, extra actions, unsaved work…).
  W.extend({});

  host.start();
})();
