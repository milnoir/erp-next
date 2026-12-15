/**
 * Loading skeletons of the shared core (ui.js, #1187 part 5): the record workspace builder an application uses for its
 * kinds' shapes, and the neutral shapes the core draws when the application provides none. Portable: core files only.
 */
const fs = require('fs');
const path = require('path');

const BUNDLE = path.resolve(__dirname, '../../assets/crm-next');
const bundle = name => window.eval(fs.readFileSync(path.join(BUNDLE, name), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(BUNDLE, 'core-manifest.json'), 'utf8'));

let skeleton;
beforeAll(() => {
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  bundle('vendor/motion.js');
  bundle('ui.js');
  skeleton = window.CrmNextSkeleton;
});

const parse = html => { const host = document.createElement('div'); host.innerHTML = html; return host; };
// Each card of a record skeleton: its title, its classes and whether it sits in the primary column.
const cards = html => [...parse(html).querySelectorAll('.skeleton-workspace-grid .skeleton-workspace-card')].map(card => ({
  title: card.querySelector('h3').textContent,
  className: card.className,
  primary: card.parentElement.classList.contains('skeleton-workspace-primary'),
}));

test('workspace(blocks) draws the identity card, then one card per block with its shape, in a primary column when grouped', () => {
  const html = skeleton.workspace([[['Client', 'form'], ['Lignes', 'summary']], ['Échanges <récents>', 'messages', 'skeleton-workspace-messages']]);
  const root = parse(html).firstElementChild;
  expect(root.className).toBe('skeleton-workspace');
  expect(root.firstElementChild.innerHTML).toBe(skeleton.shapes.identity());
  expect(cards(html)).toEqual([
    { title: 'Client', className: 'card skeleton-workspace-card ', primary: true },
    { title: 'Lignes', className: 'card skeleton-workspace-card ', primary: true },
    { title: 'Échanges <récents>', className: 'card skeleton-workspace-card skeleton-workspace-messages', primary: false },
  ]);
  // Titles are text: an application's title never becomes markup.
  expect(html).toContain('<h3>Échanges &lt;récents&gt;</h3>');
  const [client, lines] = parse(html).querySelectorAll('.skeleton-workspace-primary > section');
  expect(client.innerHTML).toBe('<h3>Client</h3>' + skeleton.shapes.form());
  expect(lines.innerHTML).toBe('<h3>Lignes</h3>' + skeleton.shapes.summary());
});

test('the neutral record shapes name no application record type', () => {
  expect(cards(skeleton.shapes.workspace()).map(card => card.title)).toEqual(['Identité', 'Vue d’ensemble', 'Notes']);
  expect(cards(skeleton.shapes.contactWorkspace()).map(card => card.title)).toEqual(['Identité', 'Vue d’ensemble', 'Réservations', 'Notes']);
  const words = new RegExp(manifest.vocabulary.pattern, 'i');
  for (const name of ['workspace', 'contactWorkspace', 'list', 'row', 'summary']) expect([name, words.test(skeleton.shapes[name]())]).toEqual([name, false]);
  expect(parse(skeleton.shapes.list()).querySelectorAll('.skeleton-list-row')).toHaveLength(6);
});

test('a record shape registered by the application is drawn while its record loads; an unknown shape draws a form', () => {
  const target = document.createElement('div');
  document.body.append(target);
  skeleton.shapes.invoiceWorkspace = () => skeleton.workspace([['Lignes', 'summary']]);
  const clear = skeleton.show(target, 'invoiceWorkspace');
  expect(target.getAttribute('aria-busy')).toBe('true');
  expect(cards(target.querySelector('.skeleton-overlay').innerHTML).map(card => card.title)).toEqual(['Lignes']);
  clear();
  expect(target.querySelector('.skeleton-overlay')).toBeNull();
  expect(target.hasAttribute('aria-busy')).toBe(false);
  skeleton.show(target, 'absentWorkspace')();
  const fallback = skeleton.show(target, 'absentWorkspace');
  expect(target.querySelector('.skeleton-overlay').innerHTML).toBe(skeleton.shapes.form());
  fallback();
  delete skeleton.shapes.invoiceWorkspace;
  target.remove();
});
