/* Example module: Orders. Shows relations (customer), server-computed money, read-only records,
   a status workflow action and conflict handling. */
(() => {
  'use strict';
  const { esc } = Crm.dom;
  const { badge } = Crm.collection;
  const L = Crm.i18n.label;
  const money = (value) => Crm.record.formatMoney(value);

  const STATUS = {
    draft: { label: { en: 'Draft', fr: 'Brouillon' }, tone: 'neutral' },
    confirmed: { label: { en: 'Confirmed', fr: 'Confirmée' }, tone: 'info' },
    shipped: { label: { en: 'Shipped', fr: 'Expédiée' }, tone: 'warning' },
    delivered: { label: { en: 'Delivered', fr: 'Livrée' }, tone: 'success' },
    cancelled: { label: { en: 'Cancelled', fr: 'Annulée' }, tone: 'danger' },
  };
  const statusOptions = Object.entries(STATUS).map(([value, status]) => ({ value, label: status.label }));
  const CATALOGUE = { 'Annual licence': 1200, 'Support pack': 450, 'Onboarding day': 900, 'Hardware kit': 320, 'Training seat': 180, 'Custom report': 650 };
  const productOptions = Object.keys(CATALOGUE).map((value) => ({ value, label: value }));
  const customers = () => window.DemoData.customersProvider?.snapshot() || window.DemoData.customers;
  const customerOptions = () => customers().map((customer) => ({ value: customer.id, label: customer.name }));
  const locked = (row) => row.status === 'delivered' || row.status === 'cancelled';

  // Demo backend. Prices and totals are derived "server side" on every read; the UI only displays them.
  const provider = Crm.data.memory(window.DemoData.orders, {
    searchFields: ['number', 'customer_name', 'product', 'id'],
    sortable: ['number', 'customer_name', 'status', 'date', 'total', 'quantity'],
    latency: 280,
    readonly: locked,
    computed: (row) => {
      const customer = customers().find((c) => String(c.id) === String(row.customer_id));
      const unitPrice = CATALOGUE[row.product] ?? row.unit_price ?? 0;
      return {
        ...row,
        number: row.number || `SO-${19000 + Number(row.id)}`,
        customer_id: Number(row.customer_id),
        customer_name: customer?.name ?? row.customer_name,
        unit_price: unitPrice,
        total: Math.round(unitPrice * Number(row.quantity || 0) * 100) / 100,
      };
    },
  });
  window.DemoData.ordersProvider = provider;

  Crm.app.registerModule({
    id: 'orders',
    label: { en: 'Orders', fr: 'Commandes' },
    itemLabel: { en: 'Order', fr: 'Commande' },
    icon: 'receipt',
    provider,
    statuses: STATUS,   // shared with other modules (customers shows order badges)
    defaultSort: { key: 'date', dir: 'desc' },
    defaultView: 'table',

    title: (row) => row.number,
    subtitle: (row) => row.customer_name,

    card: (row) => ({
      title: `${row.number} · ${row.customer_name}`,
      subtitle: `${row.quantity} × ${row.product}`,
      line: badge(row.status, STATUS),
      aside: money(row.total),
    }),

    columns: [
      { key: 'number', label: { en: 'Order', fr: 'Commande' }, width: 120, sortable: true },
      { key: 'customer_name', label: { en: 'Customer', fr: 'Client' }, width: 200, sortable: true },
      { key: 'status', label: { en: 'Status', fr: 'Statut' }, width: 120, sortable: true, render: (row) => badge(row.status, STATUS), text: (row) => L(STATUS[row.status]?.label) },
      { key: 'product', label: { en: 'Product', fr: 'Produit' }, width: 160 },
      { key: 'quantity', label: { en: 'Qty', fr: 'Qté' }, width: 70, align: 'right', sortable: true },
      { key: 'total', label: { en: 'Total', fr: 'Total' }, width: 120, align: 'right', sortable: true, render: (row) => `<span class="tabular">${esc(money(row.total))}</span>` },
      { key: 'date', label: { en: 'Date', fr: 'Date' }, width: 120, sortable: true, render: (row) => `<span class="tabular">${esc(Crm.record.formatDate(row.date))}</span>` },
    ],

    filters: [
      { key: 'status', label: { en: 'Status', fr: 'Statut' }, options: statusOptions },
      { key: 'product', label: { en: 'Product', fr: 'Produit' }, options: productOptions },
    ],

    identity: (row) => ({
      title: row.number,
      subtitle: row.customer_name,
      initials: 'SO',
      badges: [badge(row.status, STATUS)],
      facts: [
        { label: { en: 'Total', fr: 'Total' }, value: money(row.total) },
        { label: { en: 'Date', fr: 'Date' }, value: Crm.record.formatDate(row.date) },
        { label: { en: 'Customer', fr: 'Client' }, html: `<button type="button" class="table-link" data-related-module="customers" data-related-id="${esc(row.customer_id)}">${esc(row.customer_name)}</button>` },
      ],
    }),

    sections: [
      { id: 'order', title: { en: 'Order', fr: 'Commande' }, fields: [
        { key: 'customer_id', label: { en: 'Customer', fr: 'Client' }, type: 'relation', module: 'customers', labelKey: 'customer_name', span: 2 },
        { key: 'status', label: { en: 'Status', fr: 'Statut' }, type: 'select', required: true, options: statusOptions },
        { key: 'date', label: { en: 'Order date', fr: 'Date de commande' }, type: 'date', required: true },
      ] },
      { id: 'lines', title: { en: 'Line', fr: 'Ligne' }, fields: [
        { key: 'product', label: { en: 'Product', fr: 'Produit' }, type: 'select', required: true, options: productOptions, span: 2 },
        { key: 'quantity', label: { en: 'Quantity', fr: 'Quantité' }, type: 'number', required: true, min: 1, max: 999, step: 1 },
        { key: 'unit_price', label: { en: 'Unit price', fr: 'Prix unitaire' }, type: 'money' },
        { key: 'total', label: { en: 'Total (computed by the server)', fr: 'Total (calculé par le serveur)' }, type: 'money', span: 2 },
      ] },
      { id: 'notes', title: { en: 'Notes', fr: 'Notes' }, wide: true, fields: [
        { key: 'notes', label: { en: 'Internal notes', fr: 'Notes internes' }, type: 'textarea', span: 2, rows: 3 },
      ] },
    ],

    createFields: [
      { key: 'customer_id', label: { en: 'Customer', fr: 'Client' }, type: 'select', required: true, get options() { return customerOptions(); } },
      { key: 'product', label: { en: 'Product', fr: 'Produit' }, type: 'select', required: true, options: productOptions },
      { key: 'quantity', label: { en: 'Quantity', fr: 'Quantité' }, type: 'number', required: true, min: 1, max: 999, step: 1 },
    ],
    createDefaults: { status: 'draft', notes: '', get date() { return new Date().toISOString().slice(0, 10); } },

    actions: [
      { id: 'open-customer', label: { en: 'Open customer', fr: 'Ouvrir le client' }, icon: 'building', run: (row, ctx) => ctx.open('customers', row.customer_id) },
      { id: 'cancel', label: { en: 'Cancel order', fr: 'Annuler la commande' }, icon: 'ban', danger: true,
        enabled: (row) => !locked(row),
        async run(row, ctx) {
          const ok = await ctx.confirm({ title: L({ en: `Cancel ${row.number}?`, fr: `Annuler ${row.number} ?` }), body: esc(L({ en: 'The order becomes read only.', fr: 'La commande passe en lecture seule.' })), confirmLabel: L({ en: 'Cancel order', fr: 'Annuler la commande' }), cancelLabel: ctx.t('confirm.keep'), tone: 'danger' });
          if (!ok) return;
          try {
            await provider.update(row.id, { status: 'cancelled' }, { revision: row.revision });
            await ctx.refresh(row.id);
            ctx.reload();
            ctx.toast(L({ en: `${row.number} cancelled`, fr: `${row.number} annulée` }));
          } catch (error) { ctx.toast(error.message, { tone: 'error' }); }
        } },
      { id: 'simulate-conflict', scope: 'record', label: { en: 'Simulate an edit elsewhere (demo)', fr: 'Simuler une modification ailleurs (démo)' }, icon: 'code-branch',
        enabled: (row) => !locked(row),
        run: (row, ctx) => { provider.touch(row.id, { notes: `${row.notes || ''} [edited elsewhere]`.trim() }); ctx.toast(L({ en: 'Changed elsewhere. Edit and save to see the conflict.', fr: 'Modifiée ailleurs. Modifiez puis enregistrez pour voir le conflit.' })); } },
      { id: 'delete', label: { en: 'Delete', fr: 'Supprimer' }, icon: 'trash', danger: true, enabled: (row) => row.status === 'draft', run: (row, ctx) => ctx.remove(row) },
    ],
  });
})();
