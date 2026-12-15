"""Core checks of a CRM Next bundle (#1096, #1187). The asset version is the renderer's (#1271, RendererTest)."""
import importlib.util
from pathlib import Path
import tempfile
import unittest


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

if __name__ == '__main__':
    unittest.main()
