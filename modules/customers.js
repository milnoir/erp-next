/* Example module: Customers. Copy this file to start a new entity (see docs/MODULES.md).
   Everything entity-specific lives here; the shell, list, table, tabs and editor are shared. */
(() => {
  'use strict';
  const { esc } = Crm.dom;
  const { badge } = Crm.collection;
  const L = Crm.i18n.label;

  const STATUS = {
    lead: { label: { en: 'Lead', fr: 'Prospect' }, tone: 'info' },
    active: { label: { en: 'Active', fr: 'Actif' }, tone: 'success' },
    inactive: { label: { en: 'Inactive', fr: 'Inactif' }, tone: 'neutral' },
  };
  const SEGMENTS = [
    { value: 'smb', label: { en: 'Small business', fr: 'PME' } },
    { value: 'enterprise', label: { en: 'Enterprise', fr: 'Grand compte' } },
    { value: 'public', label: { en: 'Public sector', fr: 'Secteur public' } },
  ];
  const COUNTRIES = [
    { value: 'MA', label: { en: 'Morocco', fr: 'Maroc' } }, { value: 'FR', label: { en: 'France', fr: 'France' } },
    { value: 'ES', label: { en: 'Spain', fr: 'Espagne' } }, { value: 'PT', label: { en: 'Portugal', fr: 'Portugal' } },
    { value: 'BE', label: { en: 'Belgium', fr: 'Belgique' } },
  ];
  const statusOptions = Object.entries(STATUS).map(([value, status]) => ({ value, label: status.label }));
  const segmentLabel = (value) => L(SEGMENTS.find((s) => s.value === value)?.label ?? value);

  // Demo backend. In a real project: provider: Crm.data.rest({ baseUrl: '/api/customers', ... })
  const provider = Crm.data.memory(window.DemoData.customers, {
    searchFields: ['name', 'contact', 'email', 'city', 'id'],
    sortable: ['name', 'contact', 'city', 'status', 'segment', 'created', 'credit_limit'],
    latency: 280, // demo only: makes loading states visible
    // Derived on read, like a server would: the UI never computes business values.
    computed: (row) => {
      const orders = (window.DemoData.ordersProvider?.all() || window.DemoData.orders).filter((order) => String(order.customer_id) === String(row.id));
      return { ...row, order_count: orders.length, recent_orders: [...orders].sort((x, y) => String(y.date).localeCompare(String(x.date))).slice(0, 5).map(({ id, number, status, date }) => ({ id, number, status, date })) };
    },
  });

  window.DemoData.customersProvider = provider;

  Crm.app.registerModule({
    id: 'customers',
    label: { en: 'Customers', fr: 'Clients' },
    itemLabel: { en: 'Customer', fr: 'Client' },
    icon: 'building',
    provider,
    defaultSort: { key: 'name', dir: 'asc' },

    title: (row) => row.name,
    subtitle: (row) => [row.contact, row.city].filter(Boolean).join(' · '),

    // Compact list card
    card: (row) => ({
      title: row.name,
      subtitle: [row.contact, row.city].filter(Boolean).join(' · '),
      line: `${badge(row.status, STATUS)}${row.vip ? '<span class="badge warning plain">VIP</span>' : ''}`,
      aside: `${row.order_count} ${L(row.order_count === 1 ? { en: 'order', fr: 'commande' } : { en: 'orders', fr: 'commandes' })}`,
    }),

    // Table columns. `sortable` only takes effect when the provider lists the key in capabilities.sort.
    columns: [
      { key: 'name', label: { en: 'Customer', fr: 'Client' }, width: 220, sortable: true,
        render: (row) => `<span class="table-identity"><strong>${esc(row.name)}</strong><small>${esc(row.email)}</small></span>` },
      { key: 'contact', label: { en: 'Contact', fr: 'Contact' }, width: 160, sortable: true },
      { key: 'status', label: { en: 'Status', fr: 'Statut' }, width: 110, sortable: true, render: (row) => badge(row.status, STATUS), text: (row) => L(STATUS[row.status]?.label) },
      { key: 'segment', label: { en: 'Segment', fr: 'Segment' }, width: 140, sortable: true, render: (row) => esc(segmentLabel(row.segment)), text: (row) => segmentLabel(row.segment) },
      { key: 'city', label: { en: 'City', fr: 'Ville' }, width: 130, sortable: true },
      { key: 'credit_limit', label: { en: 'Credit limit', fr: 'Plafond' }, width: 120, align: 'right', sortable: true, render: (row) => `<span class="tabular">${esc(Crm.record.formatMoney(row.credit_limit))}</span>` },
      { key: 'created', label: { en: 'Created', fr: 'Créé le' }, width: 120, sortable: true, render: (row) => `<span class="tabular">${esc(Crm.record.formatDate(row.created))}</span>` },
    ],

    filters: [
      { key: 'status', label: { en: 'Status', fr: 'Statut' }, options: statusOptions },
      { key: 'segment', label: { en: 'Segment', fr: 'Segment' }, options: SEGMENTS },
    ],

    // Record header
    identity: (row) => ({
      title: row.name,
      subtitle: [row.contact, segmentLabel(row.segment)].filter(Boolean).join(' · '),
      badges: [badge(row.status, STATUS), row.vip ? '<span class="badge warning plain">VIP</span>' : ''],
      facts: [
        { label: { en: 'E-mail', fr: 'E-mail' }, html: `<a href="mailto:${esc(row.email)}">${esc(row.email)}</a>` },
        { label: { en: 'Phone', fr: 'Téléphone' }, html: `<a href="tel:${esc(row.phone.replace(/\s/g, ''))}">${esc(row.phone)}</a>` },
        { label: { en: 'Owner', fr: 'Responsable' }, value: row.owner },
        { label: { en: 'Orders', fr: 'Commandes' }, value: String(row.order_count) },
      ],
    }),

    // Record sections. Editable fields save together through the shared save bar.
    sections: [
      { id: 'contact', title: { en: 'Contact', fr: 'Contact' }, fields: [
        { key: 'name', label: { en: 'Company', fr: 'Société' }, required: true, span: 2, maxlength: 120 },
        { key: 'contact', label: { en: 'Contact person', fr: 'Interlocuteur' } },
        { key: 'phone', label: { en: 'Phone', fr: 'Téléphone' }, type: 'tel', autocomplete: 'tel' },
        { key: 'email', label: { en: 'E-mail', fr: 'E-mail' }, type: 'email', required: true, span: 2 },
      ] },
      { id: 'account', title: { en: 'Account', fr: 'Compte' }, fields: [
        { key: 'status', label: { en: 'Status', fr: 'Statut' }, type: 'select', required: true, options: statusOptions },
        { key: 'segment', label: { en: 'Segment', fr: 'Segment' }, type: 'select', options: SEGMENTS },
        { key: 'owner', label: { en: 'Account owner', fr: 'Responsable' } },
        { key: 'credit_limit', label: { en: 'Credit limit', fr: 'Plafond de crédit' }, type: 'number', min: 0, step: 1000,
          validate: (value) => (value > 500000 ? L({ en: 'Above 500,000 needs finance approval.', fr: 'Au-delà de 500 000, validation finance requise.' }) : '') },
        { key: 'vip', label: { en: 'VIP account', fr: 'Compte VIP' }, type: 'switch', span: 2 },
      ] },
      { id: 'address', title: { en: 'Address', fr: 'Adresse' }, fields: [
        { key: 'city', label: { en: 'City', fr: 'Ville' } },
        { key: 'country', label: { en: 'Country', fr: 'Pays' }, type: 'select', options: COUNTRIES },
        { key: 'created', label: { en: 'Customer since', fr: 'Client depuis' }, type: 'date', readonly: true },
      ] },
      { id: 'notes', title: { en: 'Notes', fr: 'Notes' }, fields: [
        { key: 'notes', label: { en: 'Internal notes', fr: 'Notes internes' }, type: 'textarea', span: 2, rows: 4, maxlength: 2000 },
      ] },
      // A custom read-only section. Related records open as tabs in the current page.
      { id: 'orders', title: { en: 'Recent orders', fr: 'Dernières commandes' }, wide: true,
        render: (row) => (row.recent_orders.length
          ? `<dl class="facts">${row.recent_orders.map((order) => `<div><dt>${esc(Crm.record.formatDate(order.date))}</dt><dd><button type="button" class="table-link" data-related-module="orders" data-related-id="${order.id}">${esc(order.number)}</button> ${badge(order.status, Crm.app.modules.get('orders')?.statuses)}</dd></div>`).join('')}</dl>`
          : Crm.feedback.emptyState({ glyph: 'receipt', title: L({ en: 'No order yet', fr: 'Aucune commande' }) })) },
    ],

    // Creation dialog fields (defaults to the required fields when omitted)
    createFields: [
      { key: 'name', label: { en: 'Company', fr: 'Société' }, required: true },
      { key: 'email', label: { en: 'E-mail', fr: 'E-mail' }, type: 'email', required: true },
      { key: 'segment', label: { en: 'Segment', fr: 'Segment' }, type: 'select', options: SEGMENTS },
    ],
    createDefaults: { status: 'lead', owner: 'Alex Martin', vip: false, credit_limit: 10000, contact: '', phone: '', city: '', country: 'MA', notes: '', created: new Date().toISOString().slice(0, 10) },

    // Actions: scope 'row' (list menu), 'record' (record menu) or both when omitted.
    actions: [
      { id: 'new-order', label: { en: 'New order', fr: 'Nouvelle commande' }, icon: 'cart-plus',
        run: (row) => Crm.app.createRecord(Crm.app.modules.get('orders'), { customer_id: row.id, customer_name: row.name }) },
      { id: 'email', label: { en: 'Send e-mail', fr: 'Envoyer un e-mail' }, icon: 'envelope', run: (row) => { location.href = `mailto:${row.email}`; } },
      { id: 'delete', label: { en: 'Delete', fr: 'Supprimer' }, icon: 'trash', danger: true, run: (row, ctx) => ctx.remove(row) },
    ],
  });
})();
