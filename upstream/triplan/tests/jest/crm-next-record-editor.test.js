/**
 * The shared record editor (record-editor.js) and the record types an application gives it through the hook
 * recordEditor:<kind> (#1187 part 5, docs/crm-next-core.md « Record types »). Portable: core files and neutral kinds
 * only. Triplan's leads, contacts and editions are in crm-next-record-editor-triplan.test.js.
 */
const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next/record-editor.js'), 'utf8');
const clone = value => JSON.parse(JSON.stringify(value));
const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
const hooks = window.CrmNextHooks;
const TYPES = ['note', 'memo', 'order', 'invoice'];

let api, versions, rows, opened;
beforeEach(() => {
  jest.useFakeTimers();
  Object.defineProperty(window.crypto, 'randomUUID', { configurable: true, value: () => '12345678-1234-1234-1234-123456789012' });
  versions = { 5: 1, 9: 4, 11: 2, 12: 7 };
  rows = {
    5: { id: 5, title: 'Première note', body: 'Texte', revisions: { 5: 1 } },
    9: { id: 9, owner: 'Agence', blocked: false },
    11: { id: 11, total: 10 },
    12: { id: 12, total: 20 },
  };
  opened = [];
  const read = id => clone({ ...rows[id], revisions: { [id]: versions[id] } });
  api = {
    presence: jest.fn(async (operation, input) => {
      const row = id => ({ id, revision: versions[id], owned: true, owner_id: 10, owner_name: 'Moi', expires_in: 45 });
      return operation === 'poll' ? { records: Object.fromEntries(input.ids.map(id => [id, row(id)])) } : { record: row(input.object_id) };
    }),
    note: jest.fn(async id => read(id)), memo: jest.fn(async id => read(id)), order: jest.fn(async id => read(id)), account: jest.fn(async id => read(id)),
    updateNote: jest.fn(async (record, patch) => { rows[record.id] = { ...rows[record.id], ...patch }; versions[record.id]++; return read(record.id); }),
    update: jest.fn(async (record, patch) => { rows[record.id] = { ...rows[record.id], ...patch }; versions[record.id]++; return read(record.id); }),
  };
  window.eval(source);
});
afterEach(async () => {
  await Promise.all(opened.map(session => session.release()));
  jest.useRealTimers();
  TYPES.forEach(kind => hooks.provide('recordEditor:' + kind, undefined));
  window.CrmNextEditor = undefined;
});
const create = (kind, record) => { const session = window.CrmNextEditor.create(kind, clone(record), api); opened.push(session); return session; };

test('without a type, a kind\'s records are leased with no editable field', async () => {
  const session = create('memo', rows[5]);
  await session.load();
  expect(session.state).toBe('owned');
  expect(api.presence).toHaveBeenCalledWith('acquire', expect.objectContaining({ object_id: 5 }), {});
  expect(() => session.set('title', 'Autre')).toThrow('Champ non modifiable.');
  expect(session.dirty()).toBe(false);
  await expect(session.save()).resolves.toMatchObject({ id: 5 });
  expect(api.update).not.toHaveBeenCalled();
  expect(() => window.CrmNextEditor.create('memo', { id: 0 }, api)).toThrow('Fiche invalide.');
});

test('a type\'s fields: empty values, dirty fields only, saved through its data API method with the record\'s claims', async () => {
  hooks.provide('recordEditor:note', { fields: ['title', 'tags', 'done'], empty: { tags: [], done: false }, save: 'updateNote' });
  const session = create('note', rows[5]);
  await session.load();
  expect(session.draft).toMatchObject({ title: 'Première note', tags: [], done: false, body: 'Texte' });
  session.set('title', 'Note modifiée');
  expect(session.dirty()).toBe(true);
  expect(session.dirty(['tags'])).toBe(false);
  await session.save();
  expect(api.updateNote).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }), { title: 'Note modifiée' }, { claims: { 5: { token: expect.any(String), revision: 1 } } });
  expect(session.record.title).toBe('Note modifiée');
  expect(session.dirty()).toBe(false);
  // Without `save`, the data API's update() writes the patch.
  hooks.provide('recordEditor:order', { fields: ['total'] });
  const order = create('order', rows[11]);
  await order.load();
  order.set('total', 15);
  await order.save();
  expect(api.update).toHaveBeenCalledWith(expect.objectContaining({ id: 11 }), { total: 15 }, expect.any(Object));
});

test('a type\'s rules refuse a save before any write and keep the draft', async () => {
  const validate = jest.fn((patch, { draft }) => { if (Object.hasOwn(patch, 'title') && !draft.title.trim()) throw Error('Titre requis.'); });
  hooks.provide('recordEditor:note', { fields: ['title'], save: 'updateNote', validate });
  const session = create('note', rows[5]);
  await session.load();
  session.set('title', '  ');
  const polls = api.presence.mock.calls.length;
  await expect(session.save()).rejects.toThrow('Titre requis.');
  expect(validate).toHaveBeenCalledWith({ title: '  ' }, expect.objectContaining({ record: expect.any(Object), draft: expect.any(Object), baseline: { title: 'Première note' } }));
  expect(api.presence.mock.calls.length).toBe(polls);
  expect(api.updateNote).not.toHaveBeenCalled();
  expect(session.draft.title).toBe('  ');
  expect(session.state).toBe('owned');
});

test('a link is leased with the record, its revisions join and its values are copied; a changed link makes the record stale', async () => {
  rows[5].accountId = 9;
  const join = jest.fn((record, account, action) => { record.owner = account.owner; });
  hooks.provide('recordEditor:note', {
    fields: ['title'], save: 'updateNote', join,
    links: record => (record.accountId ? [record.accountId] : []),
    linked: (record, call) => (record.accountId ? call.account(record.accountId) : null),
  });
  const session = create('note', rows[5]);
  await session.load();
  expect(api.presence.mock.calls.filter(([operation]) => operation === 'acquire').map(([, input]) => input.object_id)).toEqual([5, 9, 5, 9]);
  expect(api.account).toHaveBeenCalledWith(9);
  expect(join).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }), expect.objectContaining({ id: 9 }), false);
  expect(session.record.owner).toBe('Agence');
  session.set('title', 'Avec compte');
  await session.save();
  expect(api.updateNote.mock.calls[0][2].claims).toEqual({ 5: { token: expect.any(String), revision: 1 }, 9: { token: expect.any(String), revision: 4 } });
  // After a guarded action the link is read again with the record: join(…, true).
  await session.runAction(async () => ({ ok: true }));
  expect(join).toHaveBeenLastCalledWith(expect.objectContaining({ id: 5 }), expect.objectContaining({ id: 9 }), true);
  rows[5].accountId = 0;
  versions[5]++;
  await session.refresh();
  expect(session.state).toBe('stale');
  expect(session.error).toBe('Une fiche liée a changé. Réconciliez la fiche avant de modifier.');
});

test('a record its user may only read is never leased and keeps refreshing while open', async () => {
  hooks.provide('recordEditor:note', { readOnly: record => record.canManage === false });
  const session = create('note', { ...rows[5], canManage: false });
  rows[5] = { ...rows[5], canManage: false, title: 'Lue' };
  await session.load();
  expect(session.state).toBe('forbidden');
  expect(session.error).toBe('Consultation uniquement.');
  expect(api.presence).not.toHaveBeenCalled();
  await expect(session.refresh()).resolves.toBe(true);
  expect(session.record.title).toBe('Lue');
  // A kind without readOnly never refreshes a forbidden record.
  const memo = create('memo', rows[5]);
  api.presence.mockRejectedValueOnce(Object.assign(Error('Accès refusé.'), { status: 403 }));
  await memo.load();
  expect(memo.state).toBe('forbidden');
  await expect(memo.refresh()).resolves.toBe(false);
});

test('choices: read for the draft, replaced and read again when a field changes, after a refresh or a cancelled section', async () => {
  const reads = [];
  const options = jest.fn(record => ({ draft, signal }) => { reads.push(draft.body); expect(signal).toBeInstanceOf(AbortSignal); return Promise.resolve({ choices: [draft.body] }); });
  const changed = jest.fn((field, value, context) => (field === 'body' ? { options: { ...context.options, choices: [] } } : undefined));
  hooks.provide('recordEditor:note', { fields: ['title', 'body'], save: 'updateNote', options, changed, reload: ['body'] });
  const session = create('note', rows[5]);
  await session.load();
  await settle();
  expect(reads).toEqual(['Texte']);
  expect(session.options).toEqual({ choices: ['Texte'] });
  session.set('title', 'Sans effet');
  await settle();
  expect(reads).toEqual(['Texte']);
  const pending = session.set('body', 'Nouveau');
  expect(session.options).toEqual({ choices: [] });
  await pending;
  expect(reads).toEqual(['Texte', 'Nouveau']);
  session.cancelFields(['body']);
  await settle();
  expect(reads).toEqual(['Texte', 'Nouveau', 'Texte']);
  rows[5].body = 'Du serveur';
  versions[5]++;
  await session.refresh();
  await settle();
  expect(reads.at(-1)).toBe('Du serveur');
});

test('display values a read leaves out stay as they were when the type retains them', async () => {
  hooks.provide('recordEditor:note', { fields: ['title'], save: 'updateNote', retain: ['history'] });
  Object.assign(rows[5], { history: ['ouverte'], extra: 'perdu' });
  const session = create('note', rows[5]);
  await session.load();
  expect(session.record).toMatchObject({ history: ['ouverte'], extra: 'perdu' });
  delete rows[5].history;
  delete rows[5].extra;
  rows[5].title = 'Changée ailleurs';
  versions[5]++;
  await session.refresh();
  expect(session.record).toMatchObject({ title: 'Changée ailleurs', history: ['ouverte'] });
  expect(session.record.extra).toBeUndefined();
});

test('another write the type allows runs alone, under the claims, with the type\'s wording', async () => {
  api.archive = jest.fn(async (record, value) => { rows[5].archived = value; versions[5]++; return clone({ ...rows[5], revisions: { 5: versions[5] } }); });
  hooks.provide('recordEditor:note', { fields: ['title'], save: 'updateNote', writes: { archive: { dirty: 'Enregistrez avant d’archiver.' } } });
  const session = create('note', rows[5]);
  await session.load();
  await expect(session.write('delete', true)).rejects.toThrow('Action indisponible.');
  session.set('title', 'Brouillon');
  await expect(session.write('archive', true)).rejects.toThrow('Enregistrez avant d’archiver.');
  session.cancel();
  await expect(session.write('archive', true)).resolves.toMatchObject({ archived: true });
  expect(api.archive).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }), true, { claims: { 5: { token: expect.any(String), revision: 1 } } });
  expect(session.record.revisions).toEqual({ 5: 2 });
  // Without the type's wording, the core's own.
  hooks.provide('recordEditor:note', { fields: ['title'], writes: { archive: {} } });
  const other = create('note', { ...rows[5], id: 5 });
  await other.load();
  other.set('title', 'Brouillon');
  await expect(other.write('archive', false)).rejects.toThrow('Enregistrez ou annulez vos modifications avant cette action.');
});

test('a guarded action\'s related records are leased for it, read with the record\'s kind and released afterwards', async () => {
  hooks.provide('recordEditor:order', {});
  const session = create('order', rows[11]);
  await session.load();
  const action = jest.fn(async claims => ({ claims }));
  const result = await session.runAction(action, { ids: [12] });
  expect(api.order).toHaveBeenCalledWith(12);
  expect(result.claims).toEqual({ 11: { token: expect.any(String), revision: 2 }, 12: { token: expect.any(String), revision: 7 } });
  expect(api.presence).toHaveBeenCalledWith('release', expect.objectContaining({ object_id: 12 }), { keepalive: false });
  await expect(session.runAction(action, { ids: [-1] })).rejects.toThrow('Fiche liée invalide.');
  // A related record held elsewhere: nothing is sent and the record stays editable (#1596).
  const presence = api.presence.getMockImplementation();
  api.presence.mockImplementation(async (operation, input) => operation === 'acquire' && input.object_id === 12
    ? { record: { id: 12, revision: 7, owned: false, owner_id: 99, expires_in: 45 } } : presence(operation, input));
  await expect(session.runAction(action, { ids: [12] })).rejects.toThrow('Une fiche liée est en cours de modification par un autre utilisateur.');
  expect(action).toHaveBeenCalledTimes(1);
  expect(session.readOnly).toBe(false);
  api.presence.mockImplementation(presence);
  hooks.provide('recordEditor:invoice', { messages: { relatedInvalid: 'Facture liée invalide.' } });
  api.invoice = api.order;
  const invoice = create('invoice', rows[12]);
  await invoice.load();
  await expect(invoice.runAction(action, { ids: [0] })).rejects.toThrow('Facture liée invalide.');
});
