const fs = require('fs');
const path = require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read = name => fs.readFileSync(path.join(__dirname, '../../assets/crm-next', name), 'utf8');
const flush = async () => {for (let i = 0; i < 120; i++) await Promise.resolve();};
const clone = value => JSON.parse(JSON.stringify(value));

test('retained contact modules preserve independent drafts through lead saves, shared leases, close guards and inactive heartbeats', async () => {
  jest.useFakeTimers();
  const visible = jest.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  document.body.innerHTML = read('index.html').split('<body>')[1].split('</body>')[0];
  const modal = document.querySelector('#modal');
  modal.showModal = function () {this.open = true;};
  modal.close = function () {this.open = false;this.dispatchEvent(new Event('close'));};
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  delete window.TriplanConfirm;window.eval(fs.readFileSync(path.join(__dirname,'../../assets/js/admin/confirmations.js'),'utf8'));window.eval(read('confirmation.js'));
  window.crypto.randomUUID = () => 'contact-retention-token';
  let contact = {
    id: 7, name: 'Test Contact', firstName: 'Test', lastName: 'Contact', status: 'Nouveau', statusSlug: 'new',
    gender: 'Homme', genderCode: 'M', birthday: '1990-04-10', types: ['particulier'],
    phone_country_code: '+212', phone_national: '600000000', phone: '+212600000000', email: 'test@example.test',
    preferredNote: 'Préférence', commercialNote: 'Suivi', blacklisted: false, blacklistReason: '', revisions: {7: 1},
    contactPhones: [{id: 'p1', label: 'Personnel', country_code: '+212', number: '600000000', whatsapp: true}],
    contactEmails: [{id: 'e1', label: 'Personnel', email: 'test@example.test', primary: true}], channelsVersion: 'channels-1',
  };
  const lead = {
    id: 41, contactId: 7, name: 'Test Contact', firstName: 'Test', lastName: 'Contact', pipeline: 'group',
    trip: 'Atlas', date: '2026-12-01', departure: 'Rabat', editionId: 99, singleStatus: 'not_requested',
    statusSlug: 'new', status: 'Non traité', paymentSlug: 'paid', paymentLabel: 'Payé',
    phone: '+212600000000', email: 'test@example.test', gender: 'Homme', familySize: 1,
    transactions: [], messages: [], transactionsLoaded: true, messagesLoaded: true, additional: {}, metadata: {},
    familyMembers: [], note: '', blacklisted: false, blacklistReason: '', cancelationReason: '', revisions: {41: 1, 7: 1},
  };
  const owned = id => ({id, owned: true, owner_id: 9, owner_name: 'Agent', expires_in: 600, revision: id === 7 ? contact.revisions[7] : lead.revisions[id]});
  const api = {
    statuses: {new: 'Non traité'}, payments: {paid: 'Payé'},
    lead: jest.fn(async () => clone({...lead, revisions: {41: lead.revisions[41], 7: contact.revisions[7]}})),
    contact: jest.fn(async () => clone(contact)), counts: async () => ({matrix: {}, trash: 0}),
    contactHistory: async () => ({leads: []}),
    presence: jest.fn(async (operation, payload) => operation === 'poll'
      ? {records: Object.fromEntries(payload.ids.map(id => [id, owned(id)]))} : {record: owned(payload.object_id)}),
    reservationOptions: async () => ({trips: [{value: 'Atlas', label: 'Atlas'}], departures: [{value: 'Rabat', label: 'Rabat'}],
      editions: [{id: 99, date: '2026-12-01', left: 4, onSale: true}], singleStatuses: [{value: 'not_requested', label: 'Non demandée'}]}),
    updateContact: jest.fn(),
    updateLead: jest.fn(async (_record, patch) => {
      Object.assign(lead, clone(patch));lead.revisions = {41: lead.revisions[41] + 1, 7: contact.revisions[7]};
      return clone(lead);
    }),
  };
  window.TriplanNextConfig = {user: {id: 9, name: 'Agent', initials: 'A'}, canManageRecords: true,
    baseUrl: 'http://localhost/CRM/', route: {page: 'leads', pipeline: 'group', query: {lead_id: 41}, title: 'Leads'}, navigation: {desktop: []}};
  window.TriplanNextData = api;
  window.PrototypeLeadDetails = {tone: () => '', gender: () => ''};
  window.PrototypeControls = {release: () => {}, enhance: () => {}};
  window.PrototypeRecords = {...window.CrmNextRecords, empty: ({title}) => '<p>' + title + '</p>', closeMenu: () => {}};
  window.PrototypeTabs = {cancel: () => {}};
  window.PrototypeLayout = {prepare:jest.fn(),workspaceState: () => {}, setPage: () => {}, refresh: () => {}};
  window.PrototypeShell = {syncActive: () => {}, setSearchProvider: () => {}};
  window.TriplanPipelineDropdown = {set: () => {}};
  window.PrototypeWorkspace = {setProvider: async () => {}, update: () => {}, selected: () => {}, reload: jest.fn()};
  window.PrototypeRecordActions = {enhance: () => {}};
  window.PrototypeSkeleton = {show: () => () => {}};
  window.PrototypeMotion = {animate: () => {}, layout: (_nodes, change) => change()};
  const sessions = [], controllers = [];
  window.eval(read('vendor/contact-phone.js'));
  window.eval(read('record-editor.js'));window.eval(read('record-types.js'));
  const create = window.TriplanNextEditor.create;
  window.TriplanNextEditor.create = (...args) => {const session = create(...args);sessions.push(session);return session;};
  window.eval(read('format.js'));
  window.eval(read('contact-channels.js'));
  window.eval(read('lead-contact-link.js'));
  const mount = window.TriplanContactChannels.mount;
  window.TriplanContactChannels.mount = (host, record, options) => {
    const controller = mount(host, record, options);
    const destroy = controller.destroy;controller.destroy = jest.fn(destroy);
    controllers.push({host, controller, kind: options.kind});return controller;
  };
  loadApp();
  const click = selector => document.querySelector(selector).click();
  const edit = (field, value) => {field.value = value;field.dispatchEvent(new Event('input', {bubbles: true}));};
  try {
    await flush();
    const leadSession = sessions.find(session => session.kind === 'lead');
    const quick = controllers.find(item => item.kind === 'lead');
    expect(quick).toBeDefined();
    click('[data-next-linked-contact] [data-contact-edit]');
    const quickLabel = quick.host.querySelector('[data-channel-type="phones"] [data-channel-field="label"]');
    edit(quickLabel, 'Brouillon lié');
    expect(quick.controller.hasDraft()).toBe(true);

    // This contact draft is deliberately invalid and independently published.
    // The lead header must save only the lead, retaining the untouched contact DOM.
    const quickPhone = quick.host.querySelector('[data-channel-field="number"]');
    edit(quickPhone, '123');expect(() => quick.controller.validate()).toThrow('9 à 10');
    edit(document.querySelector('[data-record-edit][name="note"]'), 'Note du lead à enregistrer');
    const leadSave = document.querySelector('[data-record-save-actions] [data-action="save"]');
    expect(leadSave.disabled).toBe(false);leadSave.click();await flush();
    expect(api.updateLead).toHaveBeenCalledTimes(1);
    expect(api.updateLead).toHaveBeenCalledWith(expect.anything(), {note: 'Note du lead à enregistrer'},
      expect.objectContaining({claims: {41: expect.objectContaining({token: 'contact-retention-token', revision: 1}),
        7: expect.objectContaining({token: 'contact-retention-token', revision: 1})}}));
    expect(leadSession.record.revisions[41]).toBe(2);expect(leadSession.dirty()).toBe(false);
    expect(api.updateContact).not.toHaveBeenCalled();expect(contact.contactPhones[0].number).toBe('600000000');
    expect(quick.controller.hasDraft()).toBe(true);expect(quick.host.querySelector('[data-channel-field="number"]')).toBe(quickPhone);
    expect(quickPhone.value).toBe('123');expect(quickLabel.value).toBe('Brouillon lié');
    edit(quickPhone, '600000000');
    quickLabel.focus();
    const readsWhileTyping = api.contact.mock.calls.length;
    await leadSession.onHeartbeat();await flush();
    expect(api.contact).toHaveBeenCalledTimes(readsWhileTyping);
    expect(quick.host.querySelector('[data-channel-field="label"]')).toBe(quickLabel);
    expect(document.activeElement).toBe(quickLabel);

    click('[data-contact-open]');await flush();
    const standalone = controllers.find(item => item.kind === 'contact');
    expect(standalone).toBeDefined();
    click('[data-contact-channels] [data-contact-edit]');
    const email = standalone.host.querySelector('[data-channel-field="email"]');
    email.focus();edit(email, 'draft@example.test');
    expect(standalone.host.querySelector('[data-channel-field="email"]')).toBe(email);
    expect(document.activeElement).toBe(email);
    // The contact tab and quick editor share ownership, but retain independent drafts.
    const contactClaims = api.presence.mock.calls.filter(([operation, payload]) => operation === 'acquire' && payload.object_id === 7);
    expect(contactClaims.length).toBeGreaterThan(0);
    expect(new Set(contactClaims.map(([, payload]) => payload.token))).toEqual(new Set(['contact-retention-token']));
    expect(api.presence.mock.calls.some(([operation, payload]) => operation === 'release' && payload.object_id === 7)).toBe(false);
    click('[data-open-key="41"]');await flush();
    expect(document.querySelector('[data-next-linked-contact]')).toBe(quick.host);
    expect(quick.host.querySelector('[data-channel-field="label"]')).toBe(quickLabel);
    expect(quickLabel.value).toBe('Brouillon lié');
    click('[data-open-key="contact:7"]');await flush();
    expect(document.querySelector('[data-contact-channels]')).toBe(standalone.host);
    expect(standalone.host.querySelector('[data-channel-field="email"]').value).toBe('draft@example.test');
    jest.setSystemTime(Date.now() + 31000);
    const readsInactive = api.lead.mock.calls.length;
    await leadSession.onHeartbeat();await flush();
    expect(api.lead).toHaveBeenCalledTimes(readsInactive);
    click('[data-action="cancel"]');await flush();
    expect(standalone.host.querySelector('[data-channel-field="email"]').value).toBe('test@example.test');
    click('[data-open-key="41"]');await flush();
    expect(quickLabel.value).toBe('Brouillon lié');

    click('[data-close="41"]');
    expect(document.querySelector('.crm-confirm')?.open).toBe(true);
    expect(quick.controller.destroy).not.toHaveBeenCalled();
    click('.crm-confirm [data-confirm-no]');await flush();
    let finishSave;
    api.updateContact.mockImplementationOnce(async (_record, patch) => new Promise(resolve => {finishSave = () => {
      contact = {...contact, ...patch, revisions: {7: 2}, channelsVersion: 'channels-2'};resolve(clone(contact));
    };}));
    click('[data-next-linked-contact] [data-contact-edit]');await flush();
    click('[data-close="41"]');
    expect(document.querySelector('[data-open-key="41"]')).not.toBeNull();
    expect(document.querySelector('.crm-confirm')).toBeNull();
    expect(quick.controller.destroy).not.toHaveBeenCalled();
    finishSave();await flush();
    expect(api.updateContact).toHaveBeenCalledWith(expect.anything(), {contactPhones: [expect.objectContaining({label: 'Brouillon lié'})]},
      expect.objectContaining({claims: {7: expect.objectContaining({token: 'contact-retention-token', revision: 1})}}));
    expect(quick.controller.hasDraft()).toBe(false);

    click('[data-next-linked-contact] [data-contact-edit]');
    edit(quick.host.querySelector('[data-channel-field="label"]'), 'À abandonner');
    click('[data-close="41"]');
    expect(document.querySelector('.crm-confirm')?.open).toBe(true);
    click('.crm-confirm [data-confirm-yes]');await flush();
    expect(quick.controller.destroy).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-open-key="41"]')).toBeNull();
    expect(document.querySelector('[data-contact-channels]')).toBe(standalone.host);
    expect(standalone.host.querySelector('[data-channel-field="label"]').value).toBe('Brouillon lié');
    expect(api.presence.mock.calls.filter(([operation, payload]) => operation === 'release' && payload.object_id === 7)).toHaveLength(0);
    click('[data-close="contact:7"]');await flush();
    expect(standalone.controller.destroy).toHaveBeenCalledTimes(1);
    expect(api.presence.mock.calls.filter(([operation, payload]) => operation === 'release' && payload.object_id === 7)).toHaveLength(1);
  } finally {
    await Promise.all(sessions.map(session => session.release()));
    visible.mockRestore();jest.useRealTimers();
  }
});
