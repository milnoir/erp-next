"""Release fingerprints are stable across checkouts and include lazy dependencies."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest


class BundleVersionTest(unittest.TestCase):
    def setUp(self):
        source = Path(__file__).resolve().parents[2] / 'scripts/build-crm-next.py'
        spec = importlib.util.spec_from_file_location('crm_next_build_test', source)
        self.build = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.build)
        self.directory = tempfile.TemporaryDirectory(dir=Path(__file__).parent)
        self.addCleanup(self.directory.cleanup)
        self.build.TARGET = Path(self.directory.name)

    def test_version_includes_nested_assets_and_ignores_manifest(self):
        target = self.build.TARGET
        (target / 'vendor').mkdir()
        dependency = target / 'vendor/lazy.js'
        dependency.write_bytes(b'let value=1;\n')
        version = self.build.bundle_version()
        self.assertRegex(version, r'^[0-9a-f]{20}$')
        (target / 'bundle-manifest.json').write_text('{"assetVersion":"ignored"}')
        self.assertEqual(version, self.build.bundle_version())
        dependency.write_bytes(b'let value=2;\n')
        self.assertNotEqual(version, self.build.bundle_version())

    def test_text_line_endings_are_portable_but_binary_bytes_are_exact(self):
        script = self.build.TARGET / 'assets.js'
        script.write_bytes(b'one\ntwo\n')
        version = self.build.bundle_version()
        script.write_bytes(b'one\r\ntwo\r\n')
        self.assertEqual(version, self.build.bundle_version())
        font = self.build.TARGET / 'font.woff2'
        font.write_bytes(b'\r\n')
        version = self.build.bundle_version()
        font.write_bytes(b'\n')
        self.assertNotEqual(version, self.build.bundle_version())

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

    def test_stamp_writes_the_asset_version_and_keeps_other_keys(self):
        target = self.build.TARGET
        (target / 'app.js').write_text('let app=1;\n')
        self.build.stamp()
        manifest = json.loads((target / 'bundle-manifest.json').read_text(encoding='utf-8'))
        self.assertEqual(manifest, {'assetVersion': self.build.bundle_version()})
        (target / 'bundle-manifest.json').write_text('{"reference": "kept", "assetVersion": "old"}')
        self.build.stamp()
        manifest = json.loads((target / 'bundle-manifest.json').read_text(encoding='utf-8'))
        self.assertEqual(manifest, {'reference': 'kept', 'assetVersion': self.build.bundle_version()})


if __name__ == '__main__':
    unittest.main()
