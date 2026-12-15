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

    def test_a_core_script_that_is_not_listed_may_name_no_earlier_global(self):
        # #1187: the legacy-name ratchet covers every core script, listed or not; module files are not core.
        target = self.build.TARGET
        manifest = {'core': ['core.js', 'older.js'], 'modules': {'extra': {'files': ['extra.js'], 'uses': []}},
                    'legacyNames': {'pattern': r'\b(?:Triplan|Prototype)[A-Z]\w*', 'counts': {'older.js': 1}}}
        (target / 'core.js').write_text('window.CrmNextThing = {};\n')
        (target / 'older.js').write_text('window.TriplanOlder?.run();\n')
        (target / 'extra.js').write_text('window.PrototypeExtra = {};\n')
        self.assertEqual(self.build.core_isolation(manifest), [])
        (target / 'core.js').write_text('window.CrmNextThing = window.TriplanThing;\n')
        self.assertEqual(self.build.core_isolation(manifest), [
            'core.js: 1 earlier global names (Triplan*, Prototype*), the ratchet allows 0. '
            'Use the CrmNext* name (docs/crm-next-core.md, « Neutral names »).',
        ])

if __name__ == '__main__':
    unittest.main()
