// CRM Next PHP core (#1048): includes/CrmNext/ references only the core, its own module and the modules it
// declares, never Triplan code; every class the plugin names exists. Same rules as
// `node scripts/check-crm-next-php.js`. See docs/crm-next-core.md and docs/crm-next-protocol.md.
const check = require('../../scripts/check-crm-next-php.js');

const manifest = {
  core: 'Core/',
  modules: {
    comments: {folder: 'Modules/Comments/', uses: ['rich-editor']},
    'rich-editor': {folder: 'Modules/RichEditor/', uses: []},
    tasks: {folder: 'Modules/Tasks/', uses: []},
  },
  vocabulary: {pattern: 'lead|edition', counts: {'Core/Labels.php': 1}},
};
const identifiers = ['triplan_nonce', 'triplan_record_presence', 'triplan_assignment_', 'triplan_{object}_comments'];
const php = (namespace, body) => `<?php\n\nnamespace ${namespace};\n\n${body}\n`;
const core = sources => check.coreProblems(new Map(Object.entries(sources)), manifest, identifiers, ['comments', 'rich-editor', 'tasks']);

test('the real tree passes: core boundary, identifiers, ratchet and class references', () => {
  const {problems} = check.run();
  expect(problems).toEqual([]);
});

test('a clean core file and a module using a declared module pass', () => {
  expect(core({
    'includes/CrmNext/Core/Access/Gate.php': php('CrmNext\\Core\\Access', "use CrmNext\\Core\\Host;\nfinal class Gate { public static function check(): bool { return Host::ready() && check_ajax_referer('triplan_nonce', 'nonce', false) && \\WP_User::class !== ''; } }"),
    'includes/CrmNext/Modules/Comments/Thread.php': php('CrmNext\\Modules\\Comments', "use CrmNext\\Modules\\RichEditor\\Content;\nfinal class Thread { public function boot(): void { add_action('wp_ajax_triplan_' . 'x', [Content::class, 'sanitize']); } }"),
    'includes/CrmNext/Core/Labels.php': php('CrmNext\\Core', "final class Labels { const NOTE = 'lead'; }"),
  })).toEqual([]);
});

test('the check catches Triplan classes, functions, constants and an undeclared module', () => {
  const problems = core({
    'includes/CrmNext/Core/Presence/Store.php': php('CrmNext\\Core\\Presence', "use TriplanCRM\\Support\\Permissions;\nfinal class Store { public function a(\\Models\\Lead $lead): void { Permissions::currentUserHasAnyRole([]); triplan_asset_version('x'); echo TRIPLAN_CRM_URL; new \\CrmNext\\Modules\\Tasks\\TaskStore(); } }"),
    'includes/CrmNext/Modules/Comments/Thread.php': php('CrmNext\\Modules\\Comments', "final class Thread { public function a(): void { \\CrmNext\\Modules\\Tasks\\TaskService::read(1); } }"),
  });
  expect(problems.join('\n')).toMatch(/references Triplan class TriplanCRM\\Support\\Permissions/);
  expect(problems.join('\n')).toMatch(/references Triplan class Models\\Lead/);
  expect(problems.join('\n')).toMatch(/calls Triplan function triplan_asset_version\(\)/);
  expect(problems.join('\n')).toMatch(/reads Triplan constant TRIPLAN_CRM_URL/);
  expect(problems.join('\n')).toMatch(/Store\.php:\d+: core file references CrmNext\\Modules\\Tasks\\TaskStore, outside the core/);
  expect(problems.join('\n')).toMatch(/Thread\.php:\d+: comments file references CrmNext\\Modules\\Tasks\\TaskService/);
});

test('the check catches a wrong namespace, a file outside the manifest and a rising ratchet', () => {
  const problems = core({
    'includes/CrmNext/Core/Access/Gate.php': php('CrmNext\\Core', 'final class Gate {}'),
    'includes/CrmNext/Extra/Thing.php': php('CrmNext\\Extra', 'final class Thing {}'),
    'includes/CrmNext/Core/Labels.php': php('CrmNext\\Core', "final class Labels { const A = 'lead'; const B = 'edition'; }"),
  });
  expect(problems).toEqual(expect.arrayContaining([
    'includes/CrmNext/Core/Access/Gate.php: namespace must be CrmNext\\Core\\Access',
    'includes/CrmNext/Extra/Thing.php: outside the core and module folders of includes/CrmNext/manifest.json',
    expect.stringMatching(/Labels\.php: 2 Triplan words, the ratchet allows 1/),
  ]));
});

test('triplan and tp_ strings must be fixed identifiers of the contract', () => {
  const problems = core({
    'includes/CrmNext/Core/Store.php': php('CrmNext\\Core', "final class Store { const A = 'triplan_record_presence'; const B = 'triplan_assignment_'; const C = 'triplan_contact_comments'; const D = 'triplan_secret_option'; const E = 'tp_new_lock_'; }"),
  });
  expect(problems).toEqual([
    "includes/CrmNext/Core/Store.php:5: identifier 'triplan_secret_option' is not in the fixed identifiers of docs/crm-next-protocol.md",
    "includes/CrmNext/Core/Store.php:5: identifier 'tp_new_lock_' is not in the fixed identifiers of docs/crm-next-protocol.md",
  ]);
});

test('the contract lists its fixed identifiers', () => {
  const listed = check.contractIdentifiers();
  expect(listed).toEqual(expect.arrayContaining(['triplan_nonce', 'triplan_record_presence', 'TriplanNextConfig', 'X-Triplan-Record-Revisions']));
  // The section's prose quotes notation (`{…}`, `_`); only its list items name identifiers.
  expect(listed).not.toContain('{…}');
  expect(check.identifierListed('triplan_unlisted_option', listed)).toBe(false);
  expect(check.identifierListed('triplan_unlisted_', listed)).toBe(false);
  const prose = '## Fixed identifiers\n\nA name ending in `_` is a prefix and `{…}` stands for a variable part.\n\n- `triplan_nonce`,\n  `triplan_{object}_comments`.\n';
  expect(check.contractIdentifiers(prose)).toEqual(['triplan_nonce', 'triplan_{object}_comments']);
});

test('class references: a missed rename fails, an alias file or a declared class passes', () => {
  const sources = new Map(Object.entries({
    'includes/CrmNext/Core/Access/Permissions.php': php('CrmNext\\Core\\Access', 'final class Permissions {}'),
    'includes/Support/Permissions.php': "<?php\nclass_alias(\\CrmNext\\Core\\Access\\Permissions::class, 'TriplanCRM\\\\Support\\\\Permissions');\n",
    'includes/Services/Uses.php': php('TriplanCRM\\Services', "use TriplanCRM\\Support\\Permissions;\nuse TriplanCRM\\Support\\Admin\\CrmAccess;\nfinal class Uses { public function a(): void { Permissions::x(); CrmAccess::allows('a'); Helper::go(); } }\nfinal class Helper {}"),
  }));
  expect(check.classProblems(sources)).toEqual(['includes/Services/Uses.php:7: unknown class TriplanCRM\\Support\\Admin\\CrmAccess (written CrmAccess)']);
  expect(check.classProblems(sources, ['includes/Services/Uses.php: TriplanCRM\\Support\\Admin\\CrmAccess', 'includes/Gone.php: TriplanCRM\\Gone'])).toEqual([
    "tests/jest/fixtures/crm-next-php-class-baseline.json: 'includes/Gone.php: TriplanCRM\\Gone' is resolved now; remove it from the baseline.",
  ]);
});

test('another application runs the check on its own tree with its own prefixes (#1096)', () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-next-php-'));
  const write = (rel, text) => { fs.mkdirSync(path.dirname(path.join(root, rel)), {recursive: true}); fs.writeFileSync(path.join(root, rel), text); };
  try {
    const modules = {...manifest.modules, tasks: {...manifest.modules.tasks, files: ['assets/data/tasks.json']}};
    write('includes/CrmNext/manifest.json', JSON.stringify({...manifest, modules, vocabulary: {pattern: 'lead', counts: {'Modules/RichEditor/Old.php': 0}}}));
    write('includes/CrmNext/Core/Host.php', php('CrmNext\\Core', 'final class Host {}'));
    write('includes/CrmNext/Modules/Comments/Thread.php', php('CrmNext\\Modules\\Comments', 'final class Thread {}'));
    write('plugin.php', php('Acme', 'final class Plugin { public function boot(): void { \\CrmNext\\Core\\Host::class; \\Acme\\Missing::go(); } }'));
    const {problems, notes} = check.run({root, scan: ['plugin.php', 'includes'], prefixes: ['Acme\\', 'CrmNext\\']});
    // No baseline, no protocol document, no front-end manifest; the left-out rich-editor takes its ratchet entry along.
    expect(problems).toEqual([
      'plugin.php:5: unknown class Acme\\Missing (written \\Acme\\Missing)',
      'includes/CrmNext/manifest.json: module comments uses rich-editor, which is not in this tree',
    ]);
    expect(notes).toEqual(['No docs/crm-next-protocol.md: the fixed-identifier rule was skipped.']);
    write('includes/CrmNext/Modules/RichEditor/Content.php', php('CrmNext\\Modules\\RichEditor', 'final class Content {}'));
    // A chosen module brings the files outside includes/CrmNext/ that it reads.
    write('includes/CrmNext/Modules/Tasks/Task.php', php('CrmNext\\Modules\\Tasks', 'final class Task {}'));
    expect(check.run({root, scan: ['includes'], prefixes: ['Acme\\']}).problems).toEqual([
      'includes/CrmNext/manifest.json: module tasks needs assets/data/tasks.json, which is not in this tree',
      'includes/CrmNext/manifest.json: ratchet entry for a missing file Modules/RichEditor/Old.php',
    ]);
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
  expect(check.parseArguments(['--root', 'x', '--scan=a,b', '--prefixes', 'Acme\\,CrmNext\\', '--baseline', '', '--protocol', 'p.md'])).toEqual({
    root: require('path').resolve('x'), scan: ['a', 'b'], prefixes: ['Acme\\', 'CrmNext\\'], baseline: '', protocol: 'p.md',
  });
  expect(() => check.parseArguments(['--bundle', 'x'])).toThrow('Unknown option --bundle');
});

test('comments, strings, inline HTML and alternative syntax are not class references', () => {
  const info = check.analyse([
    '<?php namespace TriplanCRM\\Admin;',
    '// Missing::call() in a comment',
    '/* new Gone() */',
    "$a = 'Missing::call()';",
    '?><p>Gone::x</p><?php if ($a): ?>',
    '<?php endif; foreach ($rows as $row): echo date("Y"); endforeach;',
    '$f = static fn($term) => $term ? home_url("/") : get_permalink(1);',
    'function typed(Real $value): Other { return new Third(); }',
  ].join('\n'));
  expect(info.references.map(ref => ref.name)).toEqual(['TriplanCRM\\Admin\\Third', 'TriplanCRM\\Admin\\Real', 'TriplanCRM\\Admin\\Other']);
});
