/* Example of a page whose backend is not connected yet. The page exists in navigation and shows an
   explicit "not connected" state: it never shows fabricated data or reports a fake success. */
Crm.app.registerModule({
  id: 'invoices',
  label: { en: 'Invoices', fr: 'Factures' },
  itemLabel: { en: 'Invoice', fr: 'Facture' },
  icon: 'file-invoice',
  provider: Crm.data.unavailable(),
});
