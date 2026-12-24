"""Core checks and shell of a CRM Next bundle (#1096, #1187, #1304). The asset version is the renderer's (#1271, RendererTest)."""
import importlib.util
import json
from pathlib import Path
import re
import shutil
import tempfile
import unittest

BUNDLE = Path(__file__).resolve().parents[2] / 'assets/crm-next'


class CoreChecksTest(unittest.TestCase):
    def setUp(self):
        source = Path(__file__).resolve().parents[2] / 'scripts/build-crm-next.py'
        spec = importlib.util.spec_from_file_location('crm_next_build_test', source)
        self.build = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.build)
        self.directory = tempfile.TemporaryDirectory(dir=Path(__file__).parent)
        self.addCleanup(self.directory.cleanup)
        self.build.TARGET = Path(self.directory.name)

    def test_an_application_bundle_may_leave_whole_modules_out(self):
        # #1096: an application copies the core and the modules it chose; a chosen module must be complete.
        target = self.build.TARGET
        manifest = {'core': ['core.js'], 'modules': {'base': {'files': ['base.js'], 'uses': []},
                                                     'extra': {'files': ['extra.js', 'extra.css'], 'uses': ['base']}}}
        (target / 'core.js').write_text('window.CoreThing = {};\n')
        self.assertEqual(self.build.core_isolation(manifest), [])
        self.assertEqual(self.build.present_modules(manifest), set())
        (target / 'extra.js').write_text('window.ExtraThing = {};\n')
        self.assertEqual(self.build.core_isolation(manifest), [
            'core-manifest.json lists a missing file: extra.css',
            'Module extra uses base, which is not in the bundle',
        ])
        (target / 'base.js').write_text('window.BaseThing = {};\n')
        (target / 'extra.css').write_text('.extra{}\n')
        self.assertEqual(self.build.core_isolation(manifest), [])

    def test_a_core_or_module_script_that_is_not_listed_may_name_no_earlier_global(self):
        # #1187, #1298: the legacy-name ratchet covers every core script and every script of a module in the bundle,
        # listed or not; the compatibility module and Triplan's own files are not counted.
        target = self.build.TARGET
        manifest = {'core': ['core.js', 'older.js'],
                    'modules': {'extra': {'files': ['extra.js', 'later.js'], 'uses': []},
                                'legacy': {'files': ['legacy.js'], 'uses': []},
                                'absent': {'files': ['absent.js'], 'uses': []}},
                    'legacyNames': {'pattern': r'\b(?:Triplan|Prototype)[A-Z]\w*', 'module': 'legacy',
                                    'counts': {'older.js': 1, 'later.js': 1}}}
        (target / 'core.js').write_text('window.CrmNextThing = {};\n')
        (target / 'older.js').write_text('window.TriplanOlder?.run();\n')
        (target / 'extra.js').write_text('window.CrmNextExtra = {};\n')
        (target / 'later.js').write_text('window.PrototypeLater = {};\n')
        (target / 'legacy.js').write_text("const earlier = {CrmNextThing: 'TriplanThing'};\n")
        (target / 'application.js').write_text('window.TriplanApplication = {};\n')
        self.assertEqual(self.build.core_isolation(manifest), [])
        (target / 'core.js').write_text('window.CrmNextThing = window.TriplanThing;\n')
        (target / 'extra.js').write_text('window.PrototypeExtra = {};\n')
        self.assertEqual(self.build.core_isolation(manifest), [
            'core.js: 1 earlier global names (Triplan*, Prototype*), the ratchet allows 0. '
            'Use the CrmNext* name (docs/crm-next-core.md, « Neutral names »).',
            'extra.js: 1 earlier global names (Triplan*, Prototype*), the ratchet allows 0. '
            'Use the CrmNext* name (docs/crm-next-core.md, « Neutral names »).',
        ])

    def test_no_module_but_the_compatibility_module_lists_it_in_its_uses(self):
        # #1298: the compatibility module is Triplan's; a generic module never lists it.
        target = self.build.TARGET
        manifest = {'core': ['core.js'],
                    'modules': {'extra': {'files': ['extra.js'], 'uses': []},
                                'legacy': {'files': ['legacy.js'], 'uses': []}},
                    'legacyNames': {'pattern': r'\b(?:Triplan|Prototype)[A-Z]\w*', 'module': 'legacy', 'counts': {}}}
        (target / 'core.js').write_text('window.CrmNextThing = {};\n')
        (target / 'extra.js').write_text('window.CrmNextThing.run();\n')
        (target / 'legacy.js').write_text("const earlier = {CrmNextThing: 'TriplanThing'};\n")
        self.assertEqual(self.build.core_isolation(manifest), [])
        manifest['modules']['extra']['uses'] = ['legacy']
        self.assertEqual(self.build.core_isolation(manifest), [
            "core-manifest.json: module extra lists legacy in its uses; the compatibility module is Triplan's. "
            'Use the CrmNext* names (docs/crm-next-core.md, « Neutral names »).',
        ])

    def test_every_hook_the_core_reads_is_in_the_hook_reference(self):
        # #1297: a hook read by the core or a module in the bundle is in « Hooks (#1297) », by name or by prefix; a
        # helper may forward its argument; a module left out of the bundle is not checked.
        target = self.build.TARGET
        (target / 'vendor').mkdir()
        manifest = {'core': ['core.js', 'vendor/table.js'], 'modules': {'extra': {'files': ['extra.js'], 'uses': []}}}
        (target / 'core.js').write_text("window.CrmNextHooks.get('known');window.CrmNextHooks?.get('kind:'+kind);"
                                        "window.CrmNextHooks.get('kind:contact');\n")
        (target / 'vendor/table.js').write_text("function tableHook(name) {\n  return window.CrmNextHooks?.get(name);\n}\n"
                                                "const hook = key => window.CrmNextHooks?.get(key);\n"
                                                "tableHook('panel')?.mount();hook('panel');\n")
        document = ('# Core\n\n### Hooks (#1297)\n\n| Hook | Read by |\n|---|---|\n| `known` | `core.js` |\n'
                    '| `kind:<kind>` | `core.js` |\n| `panel` | `vendor/table.js` |\n\n## Next\n\n| `later` | x |\n')
        self.assertEqual(self.build.hook_reference_problems(manifest, document), [])
        (target / 'extra.js').write_text("window.CrmNextHooks.get('extraHook');window.CrmNextHooks.get('later');\n")
        (target / 'core.js').write_text("window.CrmNextHooks.get(name);window.CrmNextHooks.get('kind');\n")
        self.assertEqual(self.build.hook_reference_problems(manifest, document), [
            'core.js: reads a hook through a computed name; name it with a string (docs/crm-next-core.md, « Hooks »)',
            'core.js: reads the hook kind, missing from « Hooks (#1297) » in docs/crm-next-core.md',
            'extra.js: reads the hook extraHook, missing from « Hooks (#1297) » in docs/crm-next-core.md',
            'extra.js: reads the hook later, missing from « Hooks (#1297) » in docs/crm-next-core.md',
        ])
        self.assertEqual(self.build.hook_reference_problems(manifest, '# Core\n'), [
            'docs/crm-next-core.md has no « Hooks (#1297) » table: every hook the core reads is described there'])

    def test_a_project_shell_composes_from_the_core_shell_and_the_manifest_alone(self):
        # #1304: no index.html (Triplan's own shell) and no module file in the folder, only the two core files.
        for name in ('shell.html', 'core-manifest.json'):
            shutil.copy2(BUNDLE / name, self.build.TARGET / name)
        shell = (self.build.TARGET / 'shell.html').read_text(encoding='utf-8')
        manifest = json.loads((self.build.TARGET / 'core-manifest.json').read_text(encoding='utf-8'))
        loaded = lambda html: re.findall(r'<(?:script defer src|link (?:id="theme" )?rel="stylesheet" href)="([^"]+)"', html)

        def follows(names, html):
            """Each module file with the line it comes after."""
            files = loaded(html)
            return {name: files[files.index(name) - 1] for name in names}

        self.assertEqual(self.build.compose_project(shell, manifest, []), (shell, []))
        html, problems = self.build.compose_project(shell, manifest, ['media', 'rich-editor', 'comments', 'tasks', 'menus'])
        self.assertEqual(problems, [])
        expected = {
            'vendor/rich-editor.css': 'vendor/pipeline-dropdown.css', 'vendor/rich-content.css': 'vendor/rich-editor.css',
            'comments.css': 'responsive-workspace.css', 'media-library.css': 'create-wizards.css', 'task-center.css': 'presentation.css',
            'vendor/rich-editor.js': 'segments.js', 'vendor/mention-cards.js': 'record-editor.js', 'live-rich-editor.js': 'vendor/mention-cards.js',
            'comments.js': 'live-rich-editor.js', 'media-library.js': 'create-wizards.js', 'task-center.js': 'menu-nav.js',
            'task-host.js': 'workspace-host.js', 'menu-host.js': 'task-host.js',
        }
        self.assertEqual(follows(expected, html), expected)
        self.assertEqual(sorted(set(loaded(html)) - set(loaded(shell))), sorted(expected))
        # Nothing else changes: without the modules' lines, the page is the core shell.
        self.assertEqual('\n'.join(line for line in html.split('\n') if line not in map(self.build.shell_line, expected)), shell)
        # Every module: one load order, whatever the order of the choice; the manifest lists menus before contacts.
        html, problems = self.build.compose_project(shell, manifest, sorted(manifest['modules'], reverse=True))
        self.assertEqual(problems, [])
        files = loaded(html)
        self.assertEqual(files[files.index('workspace-host.js') + 1:], ['task-host.js', 'user-host.js', 'personal-host.js',
                         'dashboard-host.js', 'calendar-host.js', 'contact-host.js', 'menu-host.js'])
        self.assertIn('  <!--CRM_NEXT_I18N-->\n  <script defer src="legacy-names.js"></script>\n', html)
        self.assertEqual(self.build.module_shell_problems(manifest), [])

    def test_a_shell_line_without_its_place_fails_with_the_reason(self):
        # #1304: the place of a module's file is in the manifest; the project's own lines hold only its own files.
        shell = '  <link rel="stylesheet" href="core.css">\n  <script defer src="core.js"></script>\n<body></body>\n'
        manifest = {'core': ['core.css', 'core.js'], 'shellOrder': ['extra'],
                    'modules': {'extra': {'files': ['extra.js', 'extra.css'], 'uses': [],
                                          'shell': {'core.css': ['extra.css'], 'core.js': ['extra.js']}}}}
        compose = lambda after=None, modules=('extra',): self.build.compose_project(shell, manifest, modules, after)
        html, problems = compose({'extra.js': ['app.js'], 'core.css': ['app.css']})
        self.assertEqual((html, problems), (
            '  <link rel="stylesheet" href="core.css">\n  <link rel="stylesheet" href="app.css">\n  <link rel="stylesheet" href="extra.css">\n'
            '  <script defer src="core.js"></script>\n  <script defer src="extra.js"></script>\n  <script defer src="app.js"></script>\n<body></body>\n', []))
        self.assertEqual(compose({'core.js': ['extra.js', 'core.js']}, ())[1], [
            "extra.js has no place in the project's own lines: declare it in the shell of module extra in core-manifest.json",
            "core.js has no place in the project's own lines: declare it in shell.html"])
        self.assertEqual(compose({'extra.js': ['app.js']}, ())[1], ['The shell has 0 lines for extra.js, expected one: no place for app.js'])
        manifest['modules']['extra']['shell'] = {'gone.js': ['extra.js', 'other.js']}
        self.assertEqual(compose()[1], [
            'core-manifest.json: the shell of module extra loads other.js, which is not one of its files',
            'The shell has 0 lines for gone.js, expected one: no place for extra.js, other.js'])
        manifest['shellOrder'] = []
        self.assertEqual(compose()[1], ['core-manifest.json: module extra has shell lines and is missing from shellOrder'])

    def test_a_module_file_nothing_loads_has_no_declared_place(self):
        # #1304: a module's file is in its shell or loaded on demand by a script that names it.
        target = self.build.TARGET
        manifest = {'core': ['core.js'], 'modules': {'extra': {
            'files': ['extra-host.js', 'extra.js', 'extra.css', 'i18n/en/extra.js', 'assets/extra/'], 'shell': {'core.js': ['extra-host.js']}, 'uses': []}}}
        (target / 'extra-host.js').write_text("W.script('extra.js');W.style('extra.css');\n")
        (target / 'extra.js').write_text("/* 'extra.js' */\n")
        self.assertEqual(self.build.unplaced_problems(manifest), [])
        (target / 'extra-host.js').write_text("W.style('extra.css');\n")
        self.assertEqual(self.build.unplaced_problems(manifest), [
            "core-manifest.json: extra.js of module extra has no declared place: add it to the module's shell, under the "
            'line of shell.html it follows, or load it on demand from a script'])

if __name__ == '__main__':
    unittest.main()
