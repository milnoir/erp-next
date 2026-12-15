// « Finance » (#662): the classic /CRM/finance page in CRM Next. The rows come from TriplanNextConfig.finance and both
// actions post the classic save_crm_finance_config unchanged through CrmNextTransport, with the classic page's payload.
const fs = require('fs'), path = require('path');
const read = name => fs.readFileSync(path.resolve(__dirname, '../..', name), 'utf8');
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const answer = (status, body) => ({ok: status < 400, status, json: async () => body, headers: {get: () => null}});
const row = (slug, label, icon, order, enabled = true, aliases = []) => ({slug, label, icon, enabled, order, aliases});
// The shape of CrmFinanceConfig::exportForJs(): rows keyed by slug, with aliases.
const CONFIG = {
  methods: {online:row('online', 'En ligne', 'fa-credit-card', 10, true, ['card']), cash:row('cash', 'Especes', 'fa-money-bill-wave', 20, true, ['cod']),
    check:row('check', 'Cheque', 'fa-money-check-dollar', 40, false, ['cheque']), transfer:row('transfer', 'Virement', 'fa-building-columns', 30)},
  targets: {triplan:row('triplan', 'Triplan', 'fa-building', 10), caisse:row('caisse', 'Caisse agence', 'fa-cash-register', 10)},
};

describe('Finance page', () => {
  let host, controller, fetchMock, notice, confirm, server;
  const q = selector => host.querySelector(selector), all = selector => [...host.querySelectorAll(selector)];
  const text = node => node.textContent.replace(/\s+/g, ' ').trim();
  const bodies = () => fetchMock.mock.calls.map(call => Object.fromEntries(new URLSearchParams(call[1].body)));
  const mount = (options = {}) => { controller = window.TriplanNextFinance.mount(host, {config:JSON.parse(JSON.stringify(CONFIG)), canEdit:true, notice, confirm, ...options}); return controller; };
  const rows = key => all('[data-fin-section="'+key+'"] [data-fin-row]');
  const field = (row, name) => row.querySelector('[data-fin-field="'+name+'"]');
  const values = key => rows(key).map(item => [field(item, 'slug').value, field(item, 'label').value, field(item, 'icon').value, field(item, 'enabled').checked, field(item, 'order').value]);
  const type = (input, value) => { input.value = value; input.dispatchEvent(new Event('input', {bubbles:true})); };
  const click = async button => { button.click(); await flush(); };
  const saved = config => answer(200, {success:true, data:{message:'Configuration finance sauvegardee', config}});

  beforeEach(() => {
    document.body.innerHTML = '<main id="dashboards-page"></main>'; host = document.querySelector('#dashboards-page');
    window.TriplanNextConfig = {ajaxUrl:'/wp-admin/admin-ajax.php', nonce:'page', finance:CONFIG};
    server = values => saved(CONFIG);
    fetchMock = jest.fn(async (_url, init) => server(new URLSearchParams(init.body)));
    window.fetch = fetchMock;
    window.eval(read('assets/crm-next/transport.js')); // the transport captures fetch when it loads
    window.eval(read('assets/crm-next/finance-page.js'));
    notice = jest.fn(); confirm = jest.fn(async () => true);
  });
  afterEach(() => { controller?.destroy(); delete window.TriplanNextFinance; });

  test('shows both lists as the classic page: order then label, icon preview, « Actif » and a count', () => {
    mount();
    expect(all('[data-fin-section] h2').map(text)).toEqual(['Moyens de paiement', 'Cibles de paiement']);
    expect(all('[data-fin-section="methods"] thead th').map(text)).toEqual(['Slug', 'Libellé', 'Icône', 'Actif', 'Ordre', 'Retirer']);
    expect(values('methods')).toEqual([['online', 'En ligne', 'fa-credit-card', true, '10'], ['cash', 'Especes', 'fa-money-bill-wave', true, '20'],
      ['transfer', 'Virement', 'fa-building-columns', true, '30'], ['check', 'Cheque', 'fa-money-check-dollar', false, '40']]);
    // Equal orders keep the label order (« Caisse agence » before « Triplan »).
    expect(values('targets').map(item => item[0])).toEqual(['caisse', 'triplan']);
    expect(all('[data-fin-count]').map(text)).toEqual(['4 éléments', '2 éléments']);
    expect(rows('methods')[0].querySelector('[data-fin-preview] i').className).toBe('fa-solid fa-credit-card');
    expect(rows('methods')[0].querySelector('[data-fin-remove]').getAttribute('aria-label')).toBe('Retirer En ligne');
    expect(field(rows('methods')[0], 'slug').labels[0].textContent).toBe('Slug');
    expect(q('.fin-readonly')).toBeNull();
    expect(q('h1')).toBeNull(); // the shell header carries the page title
    expect(controller.dirty()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('the icon preview keeps only Font Awesome classes; the typed value is saved as it is', async () => {
    mount();
    const icon = field(rows('targets')[0], 'icon'), preview = () => rows('targets')[0].querySelector('[data-fin-preview] i').className;
    type(icon, 'fa-brands fa-cc-visa');
    expect(preview()).toBe('fa-brands fa-cc-visa');
    type(icon, 'fa-gift onmouseover=x');
    expect(preview()).toBe('fa-solid fa-gift');
    type(icon, '   ');
    expect(preview()).toBe('fa-solid fa-circle-question');
    type(icon, 'fa-gift <b>');
    await click(q('[data-fin-save]'));
    expect(JSON.parse(bodies()[0].finance).targets.caisse.icon).toBe('fa-gift <b>');
  });

  test('saves the classic payload: keyed by normalized slug, last duplicate wins, blank rows skipped, no aliases', async () => {
    mount();
    const methods = rows('methods');
    type(field(methods[1], 'slug'), '  Cash ');                 // normalized like the classic page
    type(field(methods[2], 'slug'), ''); type(field(methods[2], 'label'), 'Virement Bancaire!');  // slug from the label
    type(field(methods[3], 'icon'), ''); type(field(methods[3], 'order'), '');                   // icon and order fall back
    await click(q('[data-fin-add="methods"]'));
    const added = rows('methods')[4];
    expect([field(added, 'icon').value, field(added, 'enabled').checked, field(added, 'order').value]).toEqual(['fa-circle-question', true, '0']);  // the classic createRow() defaults
    expect(document.activeElement).toBe(field(added, 'slug'));
    await click(q('[data-fin-add="methods"]'));                // left blank: skipped
    type(field(rows('methods')[4], 'slug'), 'cash'); type(field(rows('methods')[4], 'label'), 'Espèces caisse'); type(field(rows('methods')[4], 'order'), '1.5');
    // The earlier « cash » row says it will not be saved.
    expect(rows('methods')[1].querySelector('[data-fin-dup]').hidden).toBe(false);
    expect(text(rows('methods')[1].querySelector('[data-fin-dup]'))).toBe('Slug « cash » repris plus bas : cette ligne ne sera pas enregistrée.');
    expect(field(rows('methods')[1], 'slug').getAttribute('aria-describedby')).toBe(rows('methods')[1].querySelector('[data-fin-dup]').id);
    field(rows('targets')[1], 'enabled').click();
    expect(controller.dirty()).toBe(true);
    expect(text(q('[data-fin-status]'))).toBe('Modifications non enregistrées.');
    await click(q('[data-fin-save]'));
    const body = bodies()[0];
    expect(Object.keys(body)).toEqual(['action', 'nonce', 'finance']);
    expect([body.action, body.nonce]).toEqual(['save_crm_finance_config', 'page']);
    expect(body.finance).toBe(JSON.stringify({
      methods: {
        online:{slug:'online', label:'En ligne', icon:'fa-credit-card', enabled:1, order:10},
        cash:{slug:'cash', label:'Espèces caisse', icon:'fa-circle-question', enabled:1, order:1.5},
        virement_bancaire_:{slug:'virement_bancaire_', label:'Virement Bancaire!', icon:'fa-building-columns', enabled:1, order:30},
        check:{slug:'check', label:'Cheque', icon:'fa-circle-question', enabled:0, order:0},
      },
      targets: {
        caisse:{slug:'caisse', label:'Caisse agence', icon:'fa-cash-register', enabled:1, order:10},
        triplan:{slug:'triplan', label:'Triplan', icon:'fa-building', enabled:0, order:10},
      },
    }));
  });

  test('posts exactly what the classic page posts for the same edits', async () => {
    // The classic page (admin/pages/finance.php markup, assets/js/admin/finance/index.js) and the new one, side by side.
    const classicRow = item => '<tr data-finance-row><td><input data-finance-field="slug" value="'+item.slug+'"></td><td><input data-finance-field="label" value="'+item.label+'"></td>'
      +'<td><span data-finance-icon-preview><i></i></span><input data-finance-field="icon" value="'+item.icon+'"></td>'
      +'<td><input type="checkbox" data-finance-field="enabled"'+(item.enabled ? ' checked' : '')+'></td><td><input type="number" data-finance-field="order" value="'+item.order+'"></td>'
      +'<td><button type="button" data-finance-remove-row>Retirer</button></td></tr>';
    const sorted = key => window.TriplanNextFinance.rowsOf(CONFIG, key);
    const classic = document.createElement('div');
    classic.innerHTML = '<div data-crm-finance-page><button data-crm-finance-reset></button><button data-crm-finance-save></button>'
      +['methods', 'targets'].map(key => '<section data-finance-section data-finance-section-key="'+key+'"><span data-finance-count></span><table><tbody data-finance-rows>'
        +sorted(key).map(classicRow).join('')+'</tbody></table><button data-finance-add-row></button></section>').join('')+'</div>';
    document.body.appendChild(classic);
    window.triplanAdminData = {ajaxUrl:'/wp-admin/admin-ajax.php', nonce:'page'}; window.toastr = {success:jest.fn(), error:jest.fn()};
    window.TriplanConfirm = {ask:async () => true};
    window.eval(read('assets/js/admin/finance/index.js'));
    mount();
    // The same edits on both pages: rename, slug from the label, a duplicate, a removed row, two added rows (one blank).
    const edit = (rowsOf, name, addButton, removeButton) => {
      const set = (item, key, value) => { const input = item.querySelector('['+name+'="'+key+'"]'); if (input.type === 'checkbox') input.checked = value; else input.value = value; input.dispatchEvent(new Event('input', {bubbles:true})); };
      let list = rowsOf('methods');
      set(list[0], 'label', '  Carte bancaire  '); set(list[1], 'slug', 'Ca$h Box'); set(list[2], 'slug', ''); set(list[3], 'enabled', true); set(list[3], 'order', '-5');
      rowsOf('targets')[0].querySelector(removeButton).click();
      addButton('targets').click(); addButton('targets').click();
      list = rowsOf('targets');
      // An added row keeps its default « Actif » and order on both pages.
      set(list[1], 'slug', 'triplan'); set(list[1], 'label', 'Triplan bis'); set(list[1], 'icon', ' fa-star ');
    };
    edit(key => [...classic.querySelectorAll('[data-finance-section-key="'+key+'"] [data-finance-row]')], 'data-finance-field',
      key => classic.querySelector('[data-finance-section-key="'+key+'"] [data-finance-add-row]'), '[data-finance-remove-row]');
    edit(rows, 'data-fin-field', key => q('[data-fin-add="'+key+'"]'), '[data-fin-remove]');
    classic.querySelector('[data-crm-finance-save]').click(); await flush();
    await click(q('[data-fin-save]'));
    const [classicBody, nextBody] = bodies();
    expect(classicBody.action).toBe('save_crm_finance_config');
    expect(nextBody).toEqual(classicBody);
    delete window.triplanAdminData; delete window.toastr; delete window.TriplanConfirm;
  });

  test('redraws from the saved configuration, updates the shared config and says which default rows came back', async () => {
    const returned = {methods:{...CONFIG.methods, gift:row('gift', 'Carte cadeau', 'fa-gift', 50)}, targets:{triplan:CONFIG.targets.triplan}};
    server = () => saved(returned);
    mount();
    const target = rows('targets')[0];
    target.querySelector('[data-fin-remove]').click();          // « Caisse agence » (added) leaves the draft
    expect(document.activeElement).toBe(rows('targets')[0].querySelector('[data-fin-remove]'));
    rows('methods')[0].querySelector('[data-fin-remove]').click();
    await click(q('[data-fin-add="methods"]'));
    type(field(rows('methods')[3], 'slug'), 'gift'); type(field(rows('methods')[3], 'label'), 'Carte cadeau');
    q('[data-fin-save]').focus();
    await click(q('[data-fin-save]'));
    // The server's answer is what the page shows: CrmFinanceConfig keeps its default « En ligne ».
    expect(values('methods').map(item => item[0])).toEqual(['online', 'cash', 'transfer', 'check', 'gift']);
    expect(values('targets').map(item => item[0])).toEqual(['triplan']);
    expect(window.TriplanNextConfig.finance).toBe(returned);
    const message = 'Configuration finance enregistrée. Lignes par défaut conservées : En ligne. Désactivez-les plutôt que de les retirer.';
    expect(text(q('[data-fin-status]'))).toBe(message);
    expect(q('[data-fin-status]').dataset.tone).toBe('warn');
    expect(notice).toHaveBeenCalledWith(message);
    expect(document.activeElement).toBe(q('[data-fin-save]'));
    expect(controller.dirty()).toBe(false);
  });

  test('resets after a confirmation by posting {}, as the classic page', async () => {
    confirm.mockResolvedValueOnce(false);
    mount();
    await click(q('[data-fin-reset]'));
    expect(confirm).toHaveBeenCalledWith({title:'Réinitialiser la configuration finance ?', message:'Les moyens et les cibles de paiement reviennent aux valeurs par défaut. Les lignes ajoutées sont supprimées.',
      confirmLabel:'Réinitialiser', danger:true});
    expect(fetchMock).not.toHaveBeenCalled();
    server = () => saved({methods:{online:CONFIG.methods.online}, targets:{triplan:CONFIG.targets.triplan}});
    await click(q('[data-fin-reset]'));
    expect(bodies()).toEqual([{action:'save_crm_finance_config', nonce:'page', finance:'{}'}]);
    expect(values('targets').map(item => item[0])).toEqual(['triplan']);
    expect(notice).toHaveBeenCalledWith('Configuration finance réinitialisée.');
  });

  test('a refused save keeps the draft and says why; an unknown result asks to reload before trying again', async () => {
    server = () => answer(403, {success:false, data:{message:'Acces refuse'}});
    mount();
    type(field(rows('methods')[0], 'label'), 'Paiement en ligne');
    await click(q('[data-fin-save]'));
    expect(text(q('[data-fin-status]'))).toBe('Acces refuse');
    expect(field(rows('methods')[0], 'label').value).toBe('Paiement en ligne');
    expect(field(rows('methods')[0], 'label').disabled).toBe(false);
    expect(q('[data-fin-save]').hasAttribute('aria-disabled')).toBe(false);
    expect(controller.dirty()).toBe(true);
    const uncertain = 'Résultat de l’enregistrement inconnu. Rechargez la page pour vérifier la configuration avant de recommencer.';
    for (const reply of [() => { throw new TypeError('offline'); }, () => answer(500, {success:false, data:{message:'boom'}}), () => answer(200, {success:true, data:{message:'ok'}})]) {
      server = reply;
      await click(q('[data-fin-save]'));
      expect(text(q('[data-fin-status]'))).toBe(uncertain);
      expect(field(rows('methods')[0], 'label').value).toBe('Paiement en ligne');
    }
    expect(notice).toHaveBeenLastCalledWith(uncertain);
  });

  test('locks the page while a save runs and sends it once', async () => {
    let release;
    server = () => new Promise(resolve => { release = () => resolve(saved(CONFIG)); });
    mount();
    type(field(rows('methods')[0], 'label'), 'X');
    q('[data-fin-save]').click(); await flush();
    expect(q('[data-fin-save]').getAttribute('aria-busy')).toBe('true');
    expect(all('[data-fin-field]').every(input => input.disabled)).toBe(true);
    expect(all('[data-fin-add], [data-fin-remove], [data-fin-reset]').every(button => button.getAttribute('aria-disabled') === 'true')).toBe(true);
    expect(controller.busy()).toBe(true);
    q('[data-fin-save]').click(); q('[data-fin-reset]').click(); await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
    const event = new Event('beforeunload', {cancelable:true});
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    release(); await flush();
    expect(controller.busy()).toBe(false);
    expect(text(q('[data-fin-status]'))).toBe('Configuration finance enregistrée.');
  });

  test('warns before leaving with unsaved rows, and not after destroy', () => {
    mount();
    const leave = () => { const event = new Event('beforeunload', {cancelable:true}); window.dispatchEvent(event); return event.defaultPrevented; };
    expect(leave()).toBe(false);
    rows('targets')[1].querySelector('[data-fin-remove]').click();
    expect(controller.dirty()).toBe(true);
    expect(leave()).toBe(true);
    controller.destroy();
    expect(leave()).toBe(false);
  });

  test('is read-only for people who may not save', () => {
    mount({canEdit:false});
    expect(text(q('.fin-readonly'))).toBe('Lecture seule : seuls les administrateurs enregistrent la configuration finance.');
    expect(all('[data-fin-field]').every(input => input.disabled)).toBe(true);
    expect(all('.fin-page button')).toHaveLength(0);
    expect(q('[data-fin-status]')).toBeNull();
    expect(controller.dirty()).toBe(false);
    expect(values('methods')).toHaveLength(4);
  });

  test('accepts the preview lists and an empty configuration', () => {
    mount({config:{methods:[{slug:'cash', label:'Espèces', enabled:true}]}});
    expect(values('methods')).toEqual([['cash', 'Espèces', 'fa-circle-question', true, '0']]);
    expect(rows('targets')).toHaveLength(0);
    expect(q('[data-fin-section="targets"] [data-fin-empty]').hidden).toBe(false);
    expect(text(q('[data-fin-section="targets"] [data-fin-count]'))).toBe('0 élément');
  });
});
