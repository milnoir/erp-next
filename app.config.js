/* Application configuration. This is the only file most projects edit besides /modules.
   A backend can print the same object inline (window.CrmConfig = {...}) with the signed-in user. */
window.CrmConfig = {
  brand: {
    name: 'acme.',                                   // sidebar word mark
    product: 'Acme ERP',                             // document title and workspace card
    workspace: { en: 'Operations', fr: 'Opérations' },
    logo: 'assets/logo.svg',                         // single-colour SVG used as a mask (tinted by --brand-gradient)
  },

  locale: 'en',                 // default language ('en' | 'fr'); users can switch in the account menu
  theme: 'light',               // default before the user chooses: 'light' | 'dark' | 'system'
  currency: 'EUR',              // default ISO currency for money fields
  storageNamespace: 'acme-erp', // prefix for browser-stored UI preferences; make it unique per app
  environment: { en: 'Demo data', fr: 'Données de démonstration' }, // sidebar badge; set to '' in production

  user: {
    name: 'Alex Martin',
    role: { en: 'Administrator', fr: 'Administrateur' },
    logoutUrl: '',              // shows "Sign out" in the account menu when set
  },

  defaultPage: 'customers',

  // Sidebar tree. {section} = heading, {group} = collapsible group, {module} = page of a registered module.
  // Items may also be plain links: {label, icon, href}.
  navigation: [
    { section: { en: 'Workspace', fr: 'Espace de travail' } },
    { group: { en: 'Sales', fr: 'Ventes' }, icon: 'handshake', open: true, children: [{ module: 'customers' }, { module: 'orders' }] },
    { section: { en: 'Management', fr: 'Gestion' } },
    { group: { en: 'Finance', fr: 'Finance' }, icon: 'building-columns', children: [{ module: 'invoices' }] },
  ],

  // Phone bottom dock (≤ 767 px): module ids, or 'menu', 'create', 'search'.
  dock: ['menu', 'customers', 'create', 'orders', 'search'],
};
