"""Build only the public CRM preview. The full WordPress project stays outside site/."""
from hashlib import sha256
from datetime import datetime, timezone
from io import BytesIO
import json
from pathlib import Path
import runpy
import shutil
import subprocess
from urllib.parse import urlsplit
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
WORK = ROOT / '.starter/live'
PROJECT = WORK / 'project'
SITE = WORK / 'site'
BUNDLE = PROJECT / 'assets/crm-next'
RUNTIME = ROOT / 'node_modules/pyodide'


def assemble():
    record = json.loads((ROOT / 'tests/starter/values.json').read_text(encoding='utf-8'))
    record['values'].update(PROJECT_NAME='ERP Next', BOARD_TITLE='ERP Next — Démo')
    values = WORK / 'values.json'
    values.write_text(json.dumps(record), encoding='utf-8')
    subprocess.run(['node', ROOT / 'scripts/apply-kit.mjs', '--target', PROJECT, '--values', values], check=True)
    subprocess.run(['node', 'scripts/crm-next.mjs', 'check'], cwd=PROJECT, check=True)
    return runpy.run_path(str(PROJECT / 'scripts/preview-crm-next.py'))


def fixtures(preview, dest):
    # The preview discovers modules by file presence. Only the dictionaries, menu icons
    # and synthetic fixtures need their contents inside the worker's virtual filesystem.
    with ZipFile(dest, 'w') as archive:
        # Fixed timestamps keep the release URL stable between identical builds.
        def add(name, content):
            archive.writestr(ZipInfo(str(name).replace('\\', '/')), content, compress_type=ZIP_DEFLATED)

        for path in [PROJECT / 'scripts/preview-crm-next.py', PROJECT / 'scripts/crm_next_application.py',
                     PROJECT / 'scripts/crm-next-preview-pages.json', PROJECT / 'assets/data/menu-icons.json', *sorted(BUNDLE.glob('i18n/*/*.js')),
                     *(Path(module.__file__) for module in preview['MODULE_FIXTURES'].values())]:
            add(path.relative_to(PROJECT), path.read_bytes())
        modules = {name: {'files': ['installed']} for name in preview['MODULES']}
        add('assets/crm-next/core-manifest.json', json.dumps({'modules': modules}))
        add('assets/crm-next/installed', '')
        add('request.py', (HERE / 'request.py').read_bytes())


def render(preview, locale, base):
    # Render the same shell as npm start with a fixed, synthetic dashboard request.
    class Page(preview['Handler']):
        def __init__(self):
            self.wfile = BytesIO()

        def base_url(self):
            return '/CRM/'

        def send_response(self, status):
            assert status == 200

        def send_header(self, *args):
            pass

        def end_headers(self):
            pass

    page = Page()
    page.document(urlsplit('/CRM/dashboard?locale=' + locale))
    html = page.wfile.getvalue().decode()
    label = 'Demo · Sample data' if locale == 'en' else 'Démo · Données fictives'
    html = html.replace('TEST LOCAL · Données fictives', label).replace('Aperçu local · Données fictives', label)
    # document() set the served language: every page's title in it, as the preview gives the page it serves.
    titles = {name: preview['server_t'](preview['APPLICATION']['title'](name, {})) for name in preview['APPLICATION']['pages']}
    bridge = (HERE / 'bridge.js').read_text(encoding='utf-8').replace('/*PAGE_TITLES*/{}', json.dumps(titles))
    marker = '<base href="/assets/crm-next/">'
    if html.count(marker) != 1 or html.count('</head>') != 1:
        raise ValueError('Unexpected CRM shell')
    return (html.replace('<meta charset="utf-8">', '')
            .replace(marker, f'<meta charset="utf-8"><base href="/{base}/"><meta name="robots" content="noindex,nofollow">')
            .replace('</head>', f'<script>{bridge}</script></head>'))


def build():
    for output in (PROJECT, SITE):
        if output.exists():
            shutil.rmtree(output)
    WORK.mkdir(parents=True, exist_ok=True)
    preview = assemble()
    runtime = 'pyodide-' + json.loads((RUNTIME / 'package.json').read_text())['version']
    (SITE / runtime).mkdir(parents=True)
    for name in ('pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'pyodide-lock.json', 'python_stdlib.zip'):
        shutil.copyfile(RUNTIME / name, SITE / runtime / name)
    (SITE / runtime / 'NOTICE.txt').write_text(
        f'Pyodide {runtime.removeprefix("pyodide-")} (MPL-2.0)\nhttps://mozilla.org/MPL/2.0/\n'
        f'Source: https://github.com/pyodide/pyodide/tree/{runtime.removeprefix("pyodide-")}\n'
        'CPython: https://docs.python.org/3/license.html\n', encoding='utf-8')
    bundle = SITE / 'bundle'
    bundle.mkdir()
    for path in BUNDLE.rglob('*'):
        if path.is_file() and path.suffix.lower() in {'.js', '.css', '.woff', '.woff2', '.ttf', '.gif', '.jpg', '.png', '.svg', '.webp', '.txt'}:
            target = bundle / path.relative_to(BUNDLE)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, target)
    fixtures(preview, bundle / 'sample.zip')
    worker = (HERE / 'worker.mjs').read_text(encoding='utf-8').replace('/pyodide/', f'/{runtime}/')
    (bundle / 'worker.mjs').write_text(worker, encoding='utf-8')
    base = 'crm-' + fingerprint(bundle)[:16]
    bundle.rename(SITE / base)
    for locale, filename in [('fr', 'index.html'), ('en', 'en.html')]:
        (SITE / filename).write_text(render(preview, locale, base), encoding='utf-8')
    shutil.copyfile(HERE / 'htaccess', SITE / '.htaccess')
    (SITE / 'robots.txt').write_text('User-agent: *\nDisallow: /\n', encoding='utf-8')
    release = fingerprint(SITE)
    (SITE / 'release.json').write_text(json.dumps({'demo': 'ERP Next', 'release': release}) + '\n', encoding='utf-8')
    stamp = datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')
    package = WORK / f'erp-next_{stamp}.zip'
    with ZipFile(package, 'w', ZIP_DEFLATED) as archive:
        for path in sorted(SITE.rglob('*')):
            if path.is_file():
                archive.write(path, path.relative_to(SITE))
    print(f'Public demo: {package} ({release[:16]})')


def fingerprint(directory):
    """Ignore timestamps and changes to other files in the repository."""
    digest = sha256()
    for path in sorted(directory.rglob('*')):
        if path.is_file():
            digest.update(path.relative_to(directory).as_posix().encode())
            digest.update(sha256(path.read_bytes()).digest())
    return digest.hexdigest()


if __name__ == '__main__':
    build()
