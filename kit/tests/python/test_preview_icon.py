"""The local preview shows the project's tab icon: TAB_ICON of includes/App/Shell.php, else the empty icon.

Runs the preview (scripts/preview-crm-next.py) with the project's own application (scripts/crm_next_application.py).
"""
import importlib.util
import os
import re
import threading
import unittest
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def load_preview():
    """Import the preview with the project's application and bundle, as `npm run preview` serves them."""
    saved = {key: os.environ.get(key) for key in ('CRM_NEXT_PREVIEW_APP', 'CRM_NEXT_PREVIEW_BUNDLE')}
    os.environ['CRM_NEXT_PREVIEW_APP'] = str(ROOT / 'scripts/crm_next_application.py')
    os.environ.pop('CRM_NEXT_PREVIEW_BUNDLE', None)
    try:
        spec = importlib.util.spec_from_file_location('project_preview_icon', ROOT / 'scripts/preview-crm-next.py')
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module
    finally:
        for key, value in saved.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value


class PreviewIconTest(unittest.TestCase):
    def test_the_page_shows_the_icon_shell_php_names(self):
        icon = re.search(r"private const TAB_ICON = '([^']*)';", (ROOT / 'includes/App/Shell.php').read_text(encoding='utf-8')).group(1)
        preview = load_preview()
        quiet = type('QuietHandler', (preview.Handler,), {'log_message': lambda *args: None})
        server = ThreadingHTTPServer(('127.0.0.1', 0), quiet)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        base = f'http://127.0.0.1:{server.server_port}'
        try:
            with urllib.request.urlopen(base + '/CRM/home', timeout=10) as response:
                html = response.read().decode('utf-8')
            if not icon:
                self.assertIn('<link rel="icon" href="data:,">', html)
                return
            self.assertIn(f'<link rel="icon" href="/assets/crm-next/{icon}">', html)
            self.assertNotIn('data:,', html)
            with urllib.request.urlopen(base + '/assets/crm-next/' + icon, timeout=10) as response:
                self.assertEqual(response.status, 200)
                self.assertTrue(response.headers.get_content_type().startswith('image/'), response.headers.get_content_type())
                self.assertTrue(response.read())
        finally:
            server.shutdown()
            server.server_close()


if __name__ == '__main__':
    unittest.main()
