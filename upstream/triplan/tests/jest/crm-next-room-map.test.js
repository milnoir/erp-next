// Accommodation room map (#1164): read view with a thread per group or room, and the « Plan des chambres » editor.
const fs = require('fs');
const path = require('path');
const source = fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next/room-map.js'), 'utf8');
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
const nbsp = text => text.replace(/ (?=(chambres?|places?|groupes?|commentaires?)\b)/g, ' ');
let threads;
const plan = () => ({version: 'v1', nodes: [
  {id: 500, parent: 0, kind: 'group', title: 'Bâtiment A', description: 'Accès par la cour', places: 0, comments: 1},
  {id: 501, parent: 500, kind: 'group', title: 'Étage 1', description: '', places: 0, comments: 0},
  {id: 502, parent: 501, kind: 'room', title: 'Chambre 101', description: 'Vue piscine', places: 2, comments: 2},
  {id: 503, parent: 501, kind: 'room', title: 'Chambre 102', description: '', places: 3, comments: 0},
  {id: 504, parent: 0, kind: 'room', title: 'Suite <b>', description: '', places: 4, comments: 0},
  // A room cannot hold another: as on the server, this one shows at the top level.
  {id: 505, parent: 504, kind: 'room', title: 'Annexe', description: '', places: 1, comments: 0},
]});
beforeEach(() => {
  document.body.innerHTML = ''; threads = [];
  window.matchMedia = () => ({matches: false});
  window.TriplanNextComments = {mount: jest.fn((host, record, options) => {
    const thread = {host, record, options, draft: false, loaded: false, count: 0, busy: () => false, hasDraft: () => thread.draft, destroy: jest.fn(() => true), refresh: jest.fn(async () => {})};
    host.textContent = 'Fil ' + record.id; threads.push(thread); return thread;
  })};
  window.eval(source);
});
afterEach(() => { delete window.TriplanRoomMap; delete window.TriplanNextComments; });
function card(map = plan()) {
  const section = document.createElement('section'); section.innerHTML = '<div class="card-heading"><h3>Plan des chambres</h3></div><div data-provider-body>' + window.TriplanRoomMap.render(map) + '</div>';
  document.body.append(section); return section;
}
const ids = root => [...root.querySelectorAll('[data-room-select]')].map(node => Number(node.dataset.roomSelect));

test('the read view nests groups and tiles in document order, with totals and thread sizes', () => {
  const section = card();
  expect(section.querySelector('[data-room-summary]').textContent).toBe(nbsp('4 chambres · 10 places · 2 groupes'));
  expect(ids(section)).toEqual([500, 501, 502, 503, 504, 505]);
  expect(section.querySelector('[data-room-select="500"] .room-meta').textContent).toBe(nbsp('2 chambres · 5 places'));
  expect(section.querySelector('[data-room-select="502"]').textContent).toBe('Chambre 1012\u00a0places22\u00a0commentaires');
  // Titles are text, never markup.
  expect(section.querySelector('[data-room-select="504"] strong').textContent).toBe('Suite <b>');expect(section.querySelector('[data-room-select="504"] b')).toBeNull();
  expect(window.TriplanRoomMap.render({nodes: []})).toContain('Aucune chambre pour l’instant.');
});

test('a group or room opens its description and thread right under its row; an unfinished comment is only dropped on request', async () => {
  const section = card(), confirm = jest.fn(async () => false), onChange = jest.fn();
  const view = window.TriplanRoomMap.view(section, {rooms: plan()}, {confirm, onChange});
  const tile = () => section.querySelector('[data-room-select="502"]');
  tile().click(); await flush();
  expect(window.TriplanNextComments.mount).toHaveBeenCalledWith(expect.any(HTMLElement), {id: 502}, expect.objectContaining({kind: 'room'}));
  const detail = section.querySelector('[data-room-detail]');
  expect(detail.hidden).toBe(false); expect(detail.previousElementSibling.contains(tile())).toBe(true);
  expect(tile().getAttribute('aria-expanded')).toBe('true'); expect(tile().getAttribute('aria-controls')).toBe(detail.id);
  expect(detail.textContent).toContain('Bâtiment A › Étage 1'); expect(detail.textContent).toContain('Vue piscine'); expect(detail.textContent).toContain(nbsp('2 places'));
  // The tile follows the thread's count.
  threads[0].loaded = true; threads[0].count = 3; threads[0].options.onChange();
  expect(tile().querySelector('.room-badge').textContent).toBe('33\u00a0commentaires'); expect(onChange).toHaveBeenCalled();
  expect(view.hasDraft()).toBe(false); threads[0].draft = true; expect(view.hasDraft()).toBe(true);
  section.querySelector('[data-room-select="500"]').click(); await flush();
  expect(confirm).toHaveBeenCalledWith('Abandonner le commentaire ?', 'Le commentaire en cours sera perdu.'); expect(threads).toHaveLength(1); expect(threads[0].destroy).not.toHaveBeenCalled();
  confirm.mockResolvedValueOnce(true); section.querySelector('[data-room-select="500"]').click(); await flush();
  expect(threads[0].destroy).toHaveBeenCalled(); expect(threads[1].record).toEqual({id: 500});
  expect(detail.previousElementSibling).toBe(section.querySelector('[data-room-select="500"]')); expect(detail.textContent).toContain('Accès par la cour');
  // The same row closes it, as does the cross.
  section.querySelector('[data-room-select="500"]').click(); await flush();
  expect(detail.hidden).toBe(true); expect(document.activeElement).toBe(section.querySelector('[data-room-select="500"]'));
  section.querySelector('[data-room-select="504"]').click(); await flush(); section.querySelector('[data-room-close]').click(); await flush();
  expect(detail.hidden).toBe(true); expect(threads[2].destroy).toHaveBeenCalled();
});

test('a record sync updates counts in place, redraws a changed plan without losing the open thread, and closes a removed node', async () => {
  const section = card(), view = window.TriplanRoomMap.view(section, {rooms: plan()}, {});
  section.querySelector('[data-room-select="502"]').click(); await flush();
  const host = section.querySelector('[data-room-comments]'), tree = section.querySelector('[data-room-tree]').firstElementChild;
  view.update({rooms: {...plan(), nodes: plan().nodes.map(node => node.id === 504 ? {...node, comments: 5} : node)}});
  expect(section.querySelector('[data-room-tree]').firstElementChild).toBe(tree); expect(section.querySelector('[data-room-select="504"] .room-badge').textContent).toContain('5');
  view.update({rooms: {...plan(), nodes: plan().nodes.map(node => node.id === 503 ? {...node, title: 'Chambre 102 bis'} : node)}});
  expect(section.querySelector('[data-room-select="503"]').textContent).toContain('Chambre 102 bis');
  expect(section.querySelector('[data-room-comments]')).toBe(host); expect(window.TriplanNextComments.mount).toHaveBeenCalledTimes(1);
  expect(section.querySelector('[data-room-detail]').previousElementSibling.contains(section.querySelector('[data-room-select="502"]'))).toBe(true);
  view.update({rooms: {...plan(), nodes: plan().nodes.filter(node => node.id !== 502)}});
  expect(section.querySelector('[data-room-detail]').hidden).toBe(true); expect(threads[0].destroy).toHaveBeenCalled();
  expect(view.destroy()).toBe(true);
});

describe('editor', () => {
  let editor, confirm, changed;
  const values = () => editor.values().rooms.nodes.map(node => [node.id, node.parent, node.kind, node.title, node.places]);
  const row = key => editor.root.querySelector('[data-room-key="' + key + '"]');
  const own = (key, selector) => [...row(key).querySelectorAll(selector)].find(node => node.closest('[data-room-key]') === row(key));
  const press = (key, name) => own(key, '[data-room-grip]').dispatchEvent(new KeyboardEvent('keydown', {key: name, bubbles: true}));
  beforeEach(() => {
    confirm = jest.fn(async () => true); changed = jest.fn();
    editor = window.TriplanRoomMap.editor({rooms: plan()}, {confirm, changed}); document.body.append(editor.root);
  });
  afterEach(() => editor.destroy());

  test('values() sends the whole tree in document order with the version it started from', () => {
    expect(editor.values()).toEqual({rooms: {version: 'v1', nodes: [
      {id: 500, parent: 0, kind: 'group', title: 'Bâtiment A', description: 'Accès par la cour', places: 0},
      {id: 501, parent: 500, kind: 'group', title: 'Étage 1', description: '', places: 0},
      {id: 502, parent: 501, kind: 'room', title: 'Chambre 101', description: 'Vue piscine', places: 2},
      {id: 503, parent: 501, kind: 'room', title: 'Chambre 102', description: '', places: 3},
      {id: 504, parent: 0, kind: 'room', title: 'Suite <b>', description: '', places: 4},
      {id: 505, parent: 0, kind: 'room', title: 'Annexe', description: '', places: 1},
    ]}});
    expect(editor.root.querySelector('[data-room-total]').textContent).toBe(nbsp('4 chambres · 10 places · 2 groupes'));
    expect(editor.files()).toEqual([]); expect(editor.busy()).toBe(false);
  });

  test('typing edits the draft and the buttons that name the node; a blank title is refused', () => {
    const title = own(502, '[data-room-field="title"]'), places = own(502, '[data-room-field="places"]');
    title.value = '  Chambre   101 A '; title.dispatchEvent(new Event('input', {bubbles: true}));
    places.value = '3'; places.dispatchEvent(new Event('input', {bubbles: true}));
    expect(values()[2]).toEqual([502, 501, 'room', 'Chambre 101 A', 3]); expect(changed).toHaveBeenCalled();
    expect(own(502, '[data-room-delete]').getAttribute('aria-label')).toBe('Supprimer «   Chambre   101 A  »');
    expect(own(500, '[data-room-sum]').textContent).toBe(nbsp('2 chambres · 6 places'));
    own(503, '[data-room-describe]').click(); const description = own(503, '[data-room-field="description"]');
    expect(description.closest('label').hidden).toBe(false); expect(document.activeElement).toBe(description);
    description.value = 'Lits jumeaux\r\n'; description.dispatchEvent(new Event('input', {bubbles: true}));
    expect(editor.values().rooms.nodes[3].description).toBe('Lits jumeaux'); expect(own(503, '[data-room-describe]').classList.contains('has-value')).toBe(true);
    title.value = '   '; editor.validate(); expect(title.validationMessage).toBe('Donnez un nom à cet élément.');
  });

  test('adding continues the numbering of the group; several rooms at once; Enter in that form adds them', () => {
    own(501, '[data-room-add="room"]').click();
    expect(values()[4]).toEqual(['new-1', 501, 'room', 'Chambre 103', 2]); expect(document.activeElement).toBe(own('new-1', '[data-room-field="title"]'));
    editor.root.querySelector('.room-edit-toolbar [data-room-add="group"]').click();
    expect(values().at(-1)).toEqual(['new-2', 0, 'group', 'Bâtiment 2', 0]);
    own('new-2', '[data-room-add="group"]').click(); expect(values().at(-1)).toEqual(['new-3', 'new-2', 'group', 'Étage 1', 0]);
    editor.root.querySelector('[data-room-bulk]').click();
    const field = name => editor.root.querySelector('[data-room-bulk-field="' + name + '"]');
    field('parent').value = 'new-3'; field('parent').dispatchEvent(new Event('change', {bubbles: true}));
    expect(field('start').value).toBe('1');
    field('count').value = '0'; field('count').dispatchEvent(new Event('input', {bubbles: true}));
    editor.root.querySelector('[data-room-bulk-add]').click();
    expect(editor.root.querySelector('.room-edit-bulk-error').textContent).toBe('Indiquez de 1 à 100 chambres.');
    field('count').value = '3'; field('count').dispatchEvent(new Event('input', {bubbles: true}));
    field('name').value = 'Ch.'; field('name').dispatchEvent(new Event('input', {bubbles: true}));
    field('places').dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true}));
    expect(values().slice(-3)).toEqual([['new-4', 'new-3', 'room', 'Ch. 1', 2], ['new-5', 'new-3', 'room', 'Ch. 2', 2], ['new-6', 'new-3', 'room', 'Ch. 3', 2]]);
    expect(editor.root.querySelector('[data-room-bulk-panel]').hidden).toBe(true); expect(editor.root.querySelector('[data-room-bulk-field]')).toBeNull();
  });

  test('arrow keys on the grip move up, down, into the previous group and out, and say where', async () => {
    press(505, 'ArrowUp'); expect(values().map(node => node[0])).toEqual([500, 501, 502, 503, 505, 504]);
    await frame(); expect(editor.root.querySelector('[data-room-live]').textContent).toBe('« Annexe » : position 2 sur 3 dans le plan.');
    expect(document.activeElement).toBe(own(505, '[data-room-grip]'));
    press(505, 'ArrowRight'); expect(values()[4]).toEqual([505, 500, 'room', 'Annexe', 1]);
    await frame(); expect(editor.root.querySelector('[data-room-live]').textContent).toBe('« Annexe » : position 2 sur 2 dans « Bâtiment A ».');
    press(505, 'ArrowLeft'); expect(values()[4]).toEqual([505, 0, 'room', 'Annexe', 1]);
    press(500, 'ArrowUp'); await frame(); expect(editor.root.querySelector('[data-room-live]').textContent).toBe('Déplacement impossible dans cette direction.');
    press(504, 'ArrowRight'); await frame(); expect(editor.root.querySelector('[data-room-live]').textContent).toContain('seul un groupe contient d’autres éléments');
    expect(changed).toHaveBeenCalledTimes(3);
  });

  test('a plan has six levels at most', async () => {
    let key = '500';
    for (const level of [2, 3, 4, 5, 6]) { own(key, '[data-room-add="group"]').click(); key = 'new-' + (level - 1); }
    expect(own(key, '[data-room-add="group"]').disabled).toBe(true); expect(own(key, '[data-room-add="room"]').disabled).toBe(true);
    // A sixth-level group cannot enter its sixth-level neighbour either.
    own('new-4', '[data-room-add="group"]').click(); const before = values();
    press('new-6', 'ArrowRight'); await frame();
    expect(values()).toEqual(before); expect(editor.root.querySelector('[data-room-live]').textContent).toContain('au plus 6 niveaux');
  });

  test('deleting a group with rooms or threads asks first and takes its content with it', async () => {
    confirm.mockResolvedValueOnce(false); own(500, '[data-room-delete]').click(); await flush();
    expect(confirm).toHaveBeenCalledWith('Supprimer « Bâtiment A » ?', 'Les 3 groupes et chambres qu’il contient seront aussi supprimés. Ses 3 commentaires ne seront plus visibles. La suppression s’applique à l’enregistrement du plan.');
    expect(values()).toHaveLength(6);
    own(500, '[data-room-delete]').click(); await flush();
    expect(values().map(node => node[0])).toEqual([504, 505]); expect(document.activeElement).toBe(own(504, '[data-room-grip]'));
    confirm.mockClear(); own(505, '[data-room-delete]').click(); await flush();
    expect(confirm).not.toHaveBeenCalled(); expect(values().map(node => node[0])).toEqual([504]);
  });

  test('a pointer drag drops into a group, refuses a group inside itself, and Escape cancels', async () => {
    const rect = (top, height = 40) => ({top, bottom: top + height, left: 0, right: 400, width: 400, height, x: 0, y: top});
    const head = key => row(key).querySelector(':scope > .room-edit-head');
    let target = null; document.elementFromPoint = jest.fn(() => target);
    const pointer = (node, type, y) => node.dispatchEvent(new MouseEvent(type, {bubbles: true, button: 0, clientX: 200, clientY: y}));
    const drag = (key, over, y) => {
      const grip = own(key, '[data-room-grip]'); jest.spyOn(head('500'), 'getBoundingClientRect').mockReturnValue(rect(80));jest.spyOn(row('500'), 'getBoundingClientRect').mockReturnValue(rect(80, 400));
      jest.spyOn(head('501'), 'getBoundingClientRect').mockReturnValue(rect(140)); jest.spyOn(row('501'), 'getBoundingClientRect').mockReturnValue(rect(140, 200));
      pointer(grip, 'pointerdown', 600); target = over; pointer(grip, 'pointermove', y); return grip;
    };
    const grip = drag(504, own(500, '[data-room-field="title"]'), 110);
    expect(document.querySelector('.room-drag-ghost').textContent).toBe('Suite <b>');
    expect(document.querySelector('.room-drop-indicator').className).toBe('room-drop-indicator is-inside');
    pointer(grip, 'pointerup', 110);
    expect(values().map(node => [node[0], node[1]])).toEqual([[500, 0], [501, 500], [502, 501], [503, 501], [504, 500], [505, 0]]);
    expect(document.querySelector('.room-drag-ghost')).toBeNull(); expect(document.activeElement).toBe(own(504, '[data-room-grip]')); expect(changed).toHaveBeenCalled();
    const group = drag(500, own(501, '[data-room-field="title"]'), 170);
    expect(document.querySelector('.room-drop-indicator').classList.contains('is-invalid')).toBe(true);
    pointer(group, 'pointerup', 170); await frame();
    expect(values()[0]).toEqual([500, 0, 'group', 'Bâtiment A', 0]); expect(editor.root.querySelector('[data-room-live]').textContent).toBe('Un groupe ne peut pas aller dans lui-même.');
    const again = drag(505, own(500, '[data-room-field="title"]'), 110);
    document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true, cancelable: true}));
    pointer(again, 'pointerup', 110); expect(values().at(-1)).toEqual([505, 0, 'room', 'Annexe', 1]); expect(document.querySelector('.room-drag-ghost')).toBeNull();
    delete document.elementFromPoint;
  });
});
