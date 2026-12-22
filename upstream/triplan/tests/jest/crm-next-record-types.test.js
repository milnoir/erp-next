/**
 * Triplan's record types (record-types.js, #1187 part 5): what the shared core draws for each Triplan record kind,
 * given through the core's registries. Triplan-only: another CRM Next application writes its own.
 */
const fs = require('fs');
const path = require('path');

const BUNDLE = path.resolve(__dirname, '../../assets/crm-next');
const bundle = name => window.eval(fs.readFileSync(path.join(BUNDLE, name), 'utf8'));

let skeleton, neutral;
beforeAll(() => {
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  bundle('vendor/motion.js');
  bundle('ui.js');
  neutral = { ...window.CrmNextSkeleton.shapes };
  bundle('record-types.js');
  skeleton = window.CrmNextSkeleton;
});

const parse = html => { const host = document.createElement('div'); host.innerHTML = html; return host; };
// Each card: [title, shape drawn inside it, extra class, in the primary column].
const cards = html => [...parse(html).querySelectorAll('.skeleton-workspace-grid .skeleton-workspace-card')].map(card => {
  const title = card.querySelector('h3').textContent, body = card.innerHTML.slice(card.querySelector('h3').outerHTML.length);
  const shape = Object.keys(neutral).find(name => ['form', 'summary', 'notes', 'messages'].includes(name) && neutral[name]() === body);
  return [title, shape, card.className.replace('card skeleton-workspace-card', '').trim(), card.parentElement.classList.contains('skeleton-workspace-primary')];
});

test('the items of a Triplan task are editions (hook taskItems, #1618)', () => {
  const items = window.CrmNextHooks.get('taskItems');
  expect([items.column, items.count({ resolved: 0, total: 2 }), items.title]).toEqual(['Éditions', '0 / 2 éditions', 'Demandes par édition']);
});

describe('loading skeletons', () => {
  test('every Triplan record kind keeps its loading blocks', () => {
    expect(cards(skeleton.shapes.workspace())).toEqual([
      ['Réservation', 'form', '', true], ['Paiements', 'summary', '', true], ['Notes', 'notes', '', true],
      ['Messages', 'messages', 'skeleton-workspace-messages', false],
    ]);
    expect(cards(skeleton.shapes.editionWorkspace())).toEqual([
      ['Réservation', 'form', '', false], ['Équipe', 'messages', '', false], ['Transport', 'summary', '', false],
      ['Hébergement', 'summary', '', false], ['Guides', 'summary', '', false], ['Communication', 'messages', '', false],
    ]);
    expect(cards(skeleton.shapes.destinationWorkspace()).map(card => card.slice(0, 2))).toEqual([['Identité', 'form'], ['Tarifs', 'form'], ['Programme', 'notes'], ['Réservation', 'form']]);
    expect(cards(skeleton.shapes.activityWorkspace()).map(card => card.slice(0, 2))).toEqual([['Identité', 'form'], ['Tarification', 'form'], ['Options', 'summary'], ['Contenu', 'notes']]);
    expect(cards(skeleton.shapes.providerWorkspace()).map(card => card.slice(0, 2))).toEqual([['Informations générales', 'form'], ['Applicabilité', 'form'], ['Tarifs et facturation', 'summary'], ['Contacts liés', 'notes']]);
    expect(cards(skeleton.shapes.evaluationWorkspace()).map(card => card.slice(0, 2))).toEqual([['Contexte', 'form'], ['Notes', 'form'], ['Réponses', 'notes']]);
  });

  test('the lead layout replaces the neutral default; the contact layout stays the core one the modules share', () => {
    expect(skeleton.shapes.workspace()).not.toBe(neutral.workspace());
    expect(skeleton.shapes.contactWorkspace).toBe(neutral.contactWorkspace);
  });

  test('each shape app.js names on a Triplan kind is registered', () => {
    const app = fs.readFileSync(path.join(BUNDLE, 'app.js'), 'utf8');
    const named = [...new Set([...app.matchAll(/\.kind\('[^']+',\{[^}]*shape:'([^']+)'/g)].map(match => match[1]))];
    expect(named.length).toBeGreaterThan(5);
    named.forEach(name => expect([name, typeof skeleton.shapes[name]]).toEqual([name, 'function']));
  });
});
