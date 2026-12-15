"""Golden reference for CRM Next: record or compare every page and key state.

    python tests/browser/crm-next-golden/capture.py               # compare against reference/
    python tests/browser/crm-next-golden/capture.py --record      # rewrite reference/
    python tests/browser/crm-next-golden/capture.py --only lead    # scenarios whose name contains "lead"
    python tests/browser/crm-next-golden/capture.py --baseline origin/develop   # compare with a Git ref
    python tests/browser/crm-next-golden/capture.py --generic --server PATH --server-arg=--bundle=DIR --record --out DIR
        # another CRM Next application (#1096): the generic modules' scenarios on its own preview

Each scenario starts its own synthetic preview (scripts/preview-crm-next.py, frozen clock)
and its own browser context. Each capture writes a normalised DOM dump, a per-element
box and computed-style digest, and a viewport screenshot. Comparison fails on any
difference except the list of loaded script/style tags, which is reported separately
because splitting files changes it on purpose, and screenshot noise (at most
PIXEL_ALLOWANCE pixels off by more than PIXEL_TOLERANCE levels per channel). Needs only Python, Pillow and a local
Chrome or Edge (set CRM_NEXT_GOLDEN_BROWSER to choose one).
"""
import argparse
import base64
import difflib
import gzip
import io
import json
import re
import shutil
import subprocess
import sys
import tempfile
import time
import zlib
from pathlib import Path

from PIL import Image, ImageChops

from cdp import Browser, CDPError
import harness
from harness import EPOCH, HERE, ROOT, Preview, navigate, open_tab, settle

REFERENCE = HERE / 'reference'
SNAPSHOT = (HERE / 'snapshot.js').read_text(encoding='utf-8')
# Software rasterisation still shifts a few anti-aliased edge pixels by 1-2 levels between runs.
# A real style change is caught exactly by the computed-style digest, so screenshots only need
# to catch what styles cannot (images, canvas, fonts) and may ignore differences this small.
PIXEL_TOLERANCE = 8
# A few edge pixels (a circle's rim) can move further; a real change moves far more than this.
PIXEL_ALLOWANCE = 16


def js(code, tab='a'):
    return ('js', code, tab)


def capture(suffix='', tab='a'):
    return ('capture', suffix, tab)


def open_(path, tab):
    return ('open', path, tab)


def wait(seconds):
    return ('sleep', seconds)


def until(condition, tab='a', timeout=25, nudge=''):
    """Poll a page condition (optionally running `nudge` first each time) instead of guessing a delay."""
    return ('js', f'const end = performance.now() + {timeout * 1000};'
                  f' for (;;) {{ {nudge}; if ({condition}) break;'
                  f" if (performance.now() > end) throw new Error('Golden step: timed out waiting for ' + {condition!r});"
                  ' await new Promise(resolve => setTimeout(resolve, 250)); }', tab)


CLICK = "await __golden.click({!r})".format
TEXT = "document.body.innerText.includes({!r})".format
TOP = "document.querySelector('#record-scroll')?.scrollTo(0, 0)"
# A real key press targets the focused element (or body), never the document itself.
ESCAPE = "(document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))"
LEADS = '/CRM/leads/?tab=groupTrip'
# A loading skeleton drawn over a region, as while its data loads (ui.js); the next one on the same region replaces it.
SKELETON = "window.CrmNextSkeleton.show(document.querySelector({!r}),{!r})".format
# A skeleton makes the record inert, so its comment editor is read-only; the editor only notices at its next relevant
# mutation (the 15 s lease heartbeat re-renders the comments). Refresh it through its public entry point so the toolbar
# shows that state whenever the heartbeat falls. The earlier name serves --baseline runs of commits before #1298.
EDITOR_READONLY = until("document.querySelector('#record-content .crm-rich-toolbar')?.classList.contains('is-readonly')",
                        nudge='(window.CrmNextRichEditor || window.TriplanRichEditor).init()')
# A creation form opened over the page (create-wizards.js), once its metadata has loaded; the next one replaces it.
CREATE = ("await window.CrmCreate.close(); void window.CrmCreate.open({!r},{{defaults:{}}})").format
CREATED = ("document.querySelector('.next-create-dialog')?.open && !document.querySelector('.next-create-loading')"
           " && !!document.querySelector('.next-create-body').children.length")
CREATE_FORMS = (('lead', {}), ('lead-multi', {'mode': 'multi'}), ('contact', {}), ('driver', {'driver_provider_id': 7}),
                ('edition', {}), ('edition-multi', {'mode': 'multi'}), ('edition-youvip', {'kind': 'youvip'}),
                ('edition-request', {'kind': 'business', 'lead': 1001}), ('destination', {}), ('activity', {}),
                ('activity-duplicate', {'duplicate_source': 3001, 'source_title': 'Atlas'}), ('provider', {}))
RECORD_SHAPES = ('workspace', 'contactWorkspace', 'editionWorkspace', 'destinationWorkspace', 'activityWorkspace', 'providerWorkspace',
                 'evaluationWorkspace')

# Each entry: name, path, viewport, theme, steps. The page is captured once loaded
# (as <name>) unless steps start with ('nocapture',); later captures are <name>--<suffix>.
SCENARIOS = [
    # Lead pipelines and the shared chrome around them.
    ('leads-group', LEADS, 'desktop', 'light', []),
    ('leads-activity', '/CRM/leads/?tab=activity', 'desktop', 'light', []),
    ('leads-product', '/CRM/leads/?tab=products', 'desktop', 'light', []),
    ('leads-vip', '/CRM/leads/?tab=youVIP', 'desktop', 'light', []),
    ('leads-business', '/CRM/leads/?tab=teamBuilding', 'desktop', 'light', []),
    ('leads-newsletter', '/CRM/leads/?tab=cold', 'desktop', 'light', []),
    ('leads-shell', LEADS, 'desktop', 'light', [
        ('nocapture',),
        js(CLICK('.header-task')), capture('my-tasks'),
        js("document.querySelector('.header-task').click()"),
        js(CLICK('.header-bell')), capture('task-inbox'),
        js(ESCAPE),
        js(CLICK('[data-action="menu-create"]')), capture('create-menu'),
        js(ESCAPE + ";document.body.click()"),
        js(CLICK('[data-action="list-filters"]')), capture('filters'),
        js(CLICK('[data-action="close-modal"]')),
        js(CLICK('[data-action="toggle-nav"]')), capture('nav-collapsed'),
        js(CLICK('[data-action="toggle-nav"]')),
        js("await __golden.context('#lead-list tbody tr, table tbody tr')"), capture('row-menu'),
    ]),
    # Records: tabs, editing, more actions.
    ('lead-record', LEADS + '&lead_id=1001', 'desktop', 'light', [
        js("await TriplanNextApp.openRecord(2001,'contact')"), capture('contact-tab'),
        js('await TriplanNextApp.openRecord(1002)'), capture('three-tabs'),
        js(CLICK('[data-action="more"]')), capture('more-menu'),
    ]),
    ('lead-editing', LEADS + '&lead_id=1004', 'desktop', 'light', [
        js("await __golden.type('#record-content textarea[name=\"note\"]','Golden — brouillon local')"), capture('dirty-note'),
        js(CLICK('[data-action="edit-additional"]')), capture('additional'),
        js(CLICK('[data-action="close-all"]')), capture('discard-confirm'),
    ]),
    ('lead-conflict', LEADS + '&lead_id=1005', 'desktop', 'light', [
        ('nocapture',),
        js("await __golden.type('#record-content textarea[name=\"note\"]','Golden — modification A')"),
        open_(LEADS + '&lead_id=1005', 'b'), capture('other-editor', 'b'),
        js(CLICK('[data-action="takeover"]'), 'b'), capture('taken-over', 'b'),
        until(TEXT('La modification est réservée')), capture('lost-ownership', 'a'),
        js("await __golden.type('#record-content textarea[name=\"note\"]','Golden — modification B')", 'b'),
        js(CLICK('[data-action="save"]'), 'b'), capture('saved', 'b'),
        js(CLICK('[data-action="close-all"]'), 'b'),
        until(TEXT('Votre valeur'), nudge="await __golden.press('#record-content')"), js(TOP), capture('conflict', 'a'),
    ]),
    ('contact-record', '/CRM/crm-contacts?segment=particulier&contact_id=2001', 'desktop', 'light', []),
    # Collections and their records.
    ('editions', '/CRM/editions', 'desktop', 'light', []),
    ('edition-record', '/CRM/editions?edition_id=3001', 'desktop', 'light', []),
    ('destinations', '/CRM/destination', 'desktop', 'light', []),
    ('destination-record', '/CRM/destination?destination_id=9001', 'desktop', 'light', []),
    ('activities', '/CRM/activities', 'desktop', 'light', []),
    ('activity-record', '/CRM/activities?activity_id=4001', 'desktop', 'light', []),
    ('providers', '/CRM/prestataires', 'desktop', 'light', []),
    ('provider-record', '/CRM/prestataires?provider_id=8101', 'desktop', 'light', []),
    ('transport-prices', '/CRM/prestataires?tab=tarifs-transport', 'desktop', 'light', []),
    ('evaluations', '/CRM/evaluations', 'desktop', 'light', []),
    ('evaluation-record', '/CRM/evaluations?evaluation_id=120001', 'desktop', 'light', []),
    ('contacts-b2c', '/CRM/crm-contacts?segment=particulier', 'desktop', 'light', []),
    ('contacts-b2b', '/CRM/crm-contacts?segment=entreprise', 'desktop', 'light', []),
    ('contacts-providers', '/CRM/crm-contacts?segment=prestataire', 'desktop', 'light', []),
    ('wishlists', '/CRM/wishlists', 'desktop', 'light', []),
    ('tasks', '/CRM/tasks', 'desktop', 'light', []),
    ('task-record', '/CRM/tasks?task_id=9101', 'desktop', 'light', []),
    ('users', '/CRM/users', 'desktop', 'light', []),
    ('user-record', '/CRM/users?user_id=81001', 'desktop', 'light', []),
    ('roles', '/CRM/roles', 'desktop', 'light', []),
    ('role-record', '/CRM/roles?role_id=administrator', 'desktop', 'light', []),
    # Full-width pages.
    ('dashboard', '/CRM/dashboard', 'desktop', 'light', []),
    ('dashboard-lead', '/CRM/dashboard-lead', 'desktop', 'light', []),
    ('dashboard-sales', '/CRM/dashboard-sales', 'desktop', 'light', []),
    ('dashboard-marketing', '/CRM/dashboard-marketing', 'desktop', 'light', []),
    ('profile', '/CRM/profile', 'desktop', 'light', []),
    ('calendar', '/CRM/calendar', 'desktop', 'light', []),
    ('agenda', '/CRM/agenda', 'desktop', 'light', [js(CLICK('[data-agenda-create]')), capture('event-form')]),
    # The contacts module's own page and record; Triplan replaces both with its own (generic runs only).
    ('contacts-module', '/CRM/contacts?contact_id=970001', 'desktop', 'light', []),
    ('menu-builder', '/CRM/menu-builder', 'desktop', 'light', []),
    ('booking-forms', '/CRM/destination-form', 'desktop', 'light', []),
    ('team-evaluation', '/CRM/team-evaluation', 'desktop', 'light', []),
    ('terrain', '/CRM/terrain', 'desktop', 'light', []),
    # Other widths and the dark theme.
    ('laptop-leads', LEADS + '&lead_id=1001', 'laptop', 'light', []),
    ('tablet-leads', LEADS, 'tablet', 'light', []),
    ('mobile-leads', LEADS, 'mobile', 'light', [
        js(CLICK('[data-action="toggle-nav"]')), capture('menu'),
    ]),
    ('mobile-lead-record', LEADS + '&lead_id=1001', 'mobile', 'light', []),
    ('mobile-editions', '/CRM/editions', 'mobile', 'light', []),
    ('mobile-dashboard', '/CRM/dashboard', 'mobile', 'light', []),
    ('dark-lead-record', LEADS + '&lead_id=1001', 'desktop', 'dark', []),
    ('dark-editions', '/CRM/editions?edition_id=3001', 'desktop', 'dark', []),
    ('dark-calendar', '/CRM/calendar', 'desktop', 'dark', []),
    # Loading states (#1187 part 5): each record kind's skeleton over an open record, then the list skeletons.
    ('loading-records', LEADS + '&lead_id=1001', 'desktop', 'light', [('nocapture',)] + [
        step for shape in RECORD_SHAPES for step in (js(SKELETON('#record-content', shape)), EDITOR_READONLY, capture(shape))
    ] + [js(SKELETON('#lead-list', 'list')), capture('list')]),
    ('loading-editions', '/CRM/editions', 'desktop', 'light', [
        ('nocapture',),
        js(SKELETON('.edition-data-block', 'editionTable')), capture('table'),
        js(SKELETON('.edition-data-block', 'editionList')), capture('list'),
    ]),
    # Creation forms (#1187 part 5): every kind and variant the « Créer » dialog offers, then a contact created from a lead.
    ('create-forms', LEADS, 'desktop', 'light', [('nocapture',)] + [
        step for name, defaults in CREATE_FORMS
        for step in (js(CREATE(name.split('-')[0] if name != 'driver' else 'contact', json.dumps(defaults))), until(CREATED), capture(name))
    ] + [js(CREATE('lead', '{}')), until(CREATED), js(CLICK('.next-create-person > .text-button')), until(CREATED + " && document.querySelector('#next-create-title').textContent.includes('contact')"),
         capture('child-contact'), js('await window.CrmCreate.close()'), until(CREATED), capture('back-to-lead'), js('await window.CrmCreate.close()')]),
]


# Scenarios that use only the generic modules (tasks, users and roles, personal pages, calendar, contacts, menus, dashboards):
# another CRM Next application records them with --generic (#1096).
GENERIC_SCENARIOS = ('tasks', 'task-record', 'users', 'user-record', 'roles', 'role-record', 'profile', 'calendar', 'dark-calendar', 'agenda', 'contacts-module', 'menu-builder',
                     'dashboard')
# Generic module pages an application with its own replaces: recorded only with --generic.
GENERIC_ONLY = ('contacts-module',)


def seed_for(name, tab):
    return zlib.crc32(f'{name}:{tab}'.encode())


def snapshot(page, out, name, problems):
    # The DOM dump and the screenshot must show the same moment: retry if the page changed between them.
    for attempt in range(3):
        settled = settle(page)
        before = page.evaluate('globalThis.__golden?.mutations')
        data = page.evaluate(SNAPSHOT, timeout=120)
        shot = page.send('Page.captureScreenshot', {'format': 'png'}, timeout=60)['data']
        if page.evaluate('globalThis.__golden?.mutations') == before:
            break
    else:
        problems.append(f'{name}: the page kept changing while it was captured')
    # Fixed gzip timestamp and lossless WebP: re-recording an unchanged page rewrites identical bytes.
    (out / f'{name}.dom.txt.gz').write_bytes(gzip.compress(data['dom'].encode('utf-8'), 9, mtime=0))
    (out / f'{name}.styles.txt.gz').write_bytes(gzip.compress(data['styles'].encode('utf-8'), 9, mtime=0))
    Image.open(io.BytesIO(base64.b64decode(shot))).convert('RGB').save(out / f'{name}.webp', 'WEBP', lossless=True, method=6)
    # Stack traces name the scenario's own port.
    errors = sorted({re.sub(r'http://127\.0\.0\.1:\d+', 'http://preview.local', error) for error in page.errors})
    entry = {'name': name, 'url': data['url'], 'title': data['title'], 'settled': settled, 'errors': errors}
    if not settled:
        problems.append(f'{name}: page did not settle (captured anyway)')
    return entry


def run_scenario(browser, scenario, out, problems, root):
    name, path, viewport, theme, steps = scenario
    preview = Preview(root)
    tabs = {}
    entries = []
    try:
        tabs['a'] = open_tab(browser, viewport, seed_for(name, 'a'), theme)
        navigate(tabs['a'], preview.url(path))
        if not (steps and steps[0] == ('nocapture',)):
            entries.append(snapshot(tabs['a'], out, name, problems))
        else:
            settle(tabs['a'])
        for step in steps:
            kind = step[0]
            if kind == 'nocapture':
                continue
            if kind == 'sleep':
                time.sleep(step[1])
            elif kind == 'open':
                tabs[step[2]] = open_tab(browser, viewport, seed_for(name, step[2]), theme)
                navigate(tabs[step[2]], preview.url(step[1]))
                settle(tabs[step[2]])
            elif kind == 'js':
                page = tabs[step[2]]
                try:
                    page.evaluate(f'(async () => {{ {step[1]}; return true; }})()')
                except CDPError as error:
                    problems.append(f'{name}: step failed: {step[1][:80]} — {error}')
                settle(page)
            elif kind == 'capture':
                entries.append(snapshot(tabs[step[2]], out, f'{name}--{step[1]}', problems))
    finally:
        for page in tabs.values():
            page.close()
            try:
                browser.send('Target.disposeBrowserContext', {'browserContextId': page.context}, timeout=10)
            except CDPError:
                pass
        preview.close()
    return entries


def split_assets(text):
    """Separate <script>/<link>/<style> lines (and their content hash) from the rest."""
    body, assets = [], []
    skip_indent = None
    for line in text.splitlines():
        indent = len(line) - len(line.lstrip(' '))
        if skip_indent is not None and indent > skip_indent:
            assets.append(line.strip())
            continue
        skip_indent = None
        stripped = line.lstrip(' ')
        if stripped.startswith(('<script', '<link', '<style')):
            assets.append(stripped)
            skip_indent = indent
            continue
        body.append(line)
    return body, assets


def read_text(path):
    return gzip.decompress(path.read_bytes()).decode('utf-8')


def compare(reference, current, report, complete):
    failures, notes = [], []
    reference_index = {entry['name']: entry for entry in json.loads((reference / 'index.json').read_text(encoding='utf-8'))['captures']}
    current_index = {entry['name']: entry for entry in json.loads((current / 'index.json').read_text(encoding='utf-8'))['captures']}
    names = set(current_index) | (set(reference_index) if complete else set())
    for name in sorted(names):
        if name not in current_index or name not in reference_index:
            failures.append(f'{name}: capture {"missing" if name not in current_index else "absent from the reference"}')
            continue
        lines = []
        old_body, old_assets = split_assets(read_text(reference / f'{name}.dom.txt.gz'))
        new_body, new_assets = split_assets(read_text(current / f'{name}.dom.txt.gz'))
        if old_body != new_body:
            lines += list(difflib.unified_diff(old_body, new_body, f'reference/{name}.dom', f'current/{name}.dom', n=2, lineterm=''))
        old = read_text(reference / f'{name}.styles.txt.gz').splitlines()
        new = read_text(current / f'{name}.styles.txt.gz').splitlines()
        if old != new:
            lines += list(difflib.unified_diff(old, new, f'reference/{name}.styles', f'current/{name}.styles', n=1, lineterm=''))
        if reference_index[name]['errors'] != current_index[name]['errors']:
            lines.append(f'errors: {reference_index[name]["errors"]} -> {current_index[name]["errors"]}')
        old_image = Image.open(reference / f'{name}.webp').convert('RGB')
        new_image = Image.open(current / f'{name}.webp').convert('RGB')
        if old_image.size != new_image.size:
            lines.append(f'screenshot size {old_image.size} -> {new_image.size}')
        else:
            red, green, blue = ImageChops.difference(old_image, new_image).split()
            mask = ImageChops.lighter(ImageChops.lighter(red, green), blue).point(lambda value: 255 if value > PIXEL_TOLERANCE else 0)
            box = mask.getbbox()
            changed = mask.histogram()[255]
            if changed > PIXEL_ALLOWANCE:
                lines.append(f'screenshot: {changed} pixels differ within {box}')
                Image.composite(Image.new('RGB', new_image.size, (255, 0, 64)), new_image, mask).save(current / f'{name}.diff.png')
        if old_assets != new_assets:
            notes.append(f'{name}: loaded scripts/styles changed (+{len(set(new_assets) - set(old_assets))} -{len(set(old_assets) - set(new_assets))})')
        if lines:
            failures.append(f'{name}: {len(lines)} difference lines')
            report.append(f'## {name}\n' + '\n'.join(lines[:400]))
    return failures, notes


def source(root):
    def git(*args):
        try:
            return subprocess.run(['git', '-C', str(root), *args], capture_output=True, text=True).stdout.strip()
        except OSError:  # No Git: an assembled application tree (#1096).
            return ''
    # The last commit that changed what the preview runs: stable when a branch is rebased or squashed.
    return {'commit': git('log', '-1', '--format=%H', '--', 'assets/crm-next', 'scripts'),
            'localChanges': bool(git('status', '--porcelain', '--', 'assets/crm-next', 'scripts'))}


def record(selected, out, root, merge=False):
    """Capture `selected` scenarios from the checkout at `root` into `out`."""
    out.mkdir(parents=True, exist_ok=True)
    problems, captures = [], []
    browser = Browser()
    try:
        for scenario in selected:
            started = time.monotonic()
            entries = run_scenario(browser, scenario, out, problems, root)
            captures += entries
            print(f'{scenario[0]}: {len(entries)} capture(s) in {time.monotonic() - started:.1f}s', flush=True)
    finally:
        browser.close()
    index_path = out / 'index.json'
    if merge and index_path.exists():
        previous = {entry['name']: entry for entry in json.loads(index_path.read_text(encoding='utf-8'))['captures']}
        previous.update({entry['name']: entry for entry in captures})
        captures = list(previous.values())
    captures.sort(key=lambda entry: entry['name'])
    index = {'source': source(root), 'epoch': EPOCH, 'captures': captures}
    index_path.write_text(json.dumps(index, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')
    for problem in problems:
        print('WARNING', problem, flush=True)
    return problems


def localized(scenario, locale):
    """The same scenario in another interface language (#1047): every preview path gets ?locale=…."""
    def path(value):
        return value + ('&' if '?' in value else '?') + 'locale=' + locale
    name, start, viewport, theme, steps = scenario
    steps = [(step[0], path(step[1]), *step[2:]) if step[0] == 'open' else step for step in steps]
    return (name, path(start), viewport, theme, steps)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--record', action='store_true', help='rewrite the committed reference (or --out)')
    parser.add_argument('--only', default='', help='comma-separated substrings of scenario names')
    parser.add_argument('--out', help='capture directory (default: a temporary directory)')
    parser.add_argument('--baseline', help='record the reference from this Git ref in a temporary worktree, then compare')
    parser.add_argument('--reference', help='compare against this capture directory instead of reference/')
    parser.add_argument('--compare', nargs=2, metavar=('REFERENCE', 'CURRENT'), help='only compare two existing capture directories')
    parser.add_argument('--generic', action='store_true', help='only the scenarios of the generic modules (another CRM Next application)')
    parser.add_argument('--server', help='preview script to run (default: scripts/preview-crm-next.py of the checkout)')
    parser.add_argument('--server-arg', action='append', default=[], metavar='OPTION',
                        help='option passed to the preview, for example --server-arg=--bundle=DIR (repeatable)')
    parser.add_argument('--ready', default=harness.READY, help='page that answers once the preview is up (default: %(default)s)')
    parser.add_argument('--locale', help='record the scenarios in this interface language (?locale=en) for review; '
                                         'never compared with the French reference')
    args = parser.parse_args()
    harness.SERVER = Path(args.server).resolve() if args.server else None
    harness.SERVER_ARGS = args.server_arg
    harness.READY = args.ready
    if args.compare:
        reference, current = (Path(value) for value in args.compare)
        report = []
        failures, notes = compare(reference, current, report, complete=True)
        (current / 'report.md').write_text('\n\n'.join(report) + '\n', encoding='utf-8')
        for note in notes:
            print('NOTE', note)
        print('\n'.join('DIFF ' + failure for failure in failures))
        print(f'Golden reference: {len(failures)} capture(s) differ.' if failures else 'Golden reference: all captures identical.')
        sys.exit(1 if failures else 0)
    selected = [scenario for scenario in SCENARIOS if not args.only or any(part in scenario[0] for part in args.only.split(','))]
    if args.generic:
        selected = [scenario for scenario in selected if scenario[0] in GENERIC_SCENARIOS]
    else:
        selected = [scenario for scenario in selected if scenario[0] not in GENERIC_ONLY]
    if not selected:
        raise SystemExit('No scenario matches --only')
    if args.locale:
        if not re.fullmatch(r'[a-z]{2}', args.locale) or args.locale == 'fr' or args.record or args.baseline:
            raise SystemExit('--locale takes a translated language code (for example en) and only records, with --out')
        # The browser's own locale follows the interface language (en-GB formats, decision of 2026-12-07).
        harness.LOCALE = {'en': 'en-GB'}.get(args.locale, args.locale)
        out = Path(args.out or tempfile.mkdtemp(prefix=f'crm-next-golden-{args.locale}-'))
        problems = record([localized(scenario, args.locale) for scenario in selected], out, ROOT)
        print(f'Recorded the {args.locale} captures for review in {out}' + (f' with {len(problems)} warning(s)' if problems else ''))
        sys.exit(1 if problems else 0)
    if args.record:
        out = Path(args.out) if args.out else REFERENCE
        if not args.only and out.exists():
            shutil.rmtree(out)
        problems = record(selected, out, ROOT, merge=bool(args.only))
        print(f'Recorded in {out}' + (f' with {len(problems)} warning(s)' if problems else ''))
        sys.exit(1 if problems else 0)
    out = Path(args.out or tempfile.mkdtemp(prefix='crm-next-golden-'))
    worktree = None
    try:
        if args.baseline:
            worktree = Path(tempfile.mkdtemp(prefix='crm-next-golden-base-')) / 'checkout'
            subprocess.run(['git', '-C', str(ROOT), 'worktree', 'add', '--detach', str(worktree), args.baseline], check=True, capture_output=True)
            reference = worktree.parent / 'reference'
            print(f'Recording the baseline from {args.baseline} ...', flush=True)
            if record(selected, reference, worktree):
                raise SystemExit('The baseline itself produced warnings; fix the scenarios first.')
        else:
            reference = Path(args.reference) if args.reference else REFERENCE
        print('Recording the current checkout ...', flush=True)
        problems = record(selected, out, ROOT)
        report = []
        failures, notes = compare(reference, out, report, complete=not args.only)
        (out / 'report.md').write_text('\n\n'.join(report) + '\n', encoding='utf-8')
    finally:
        if worktree:
            subprocess.run(['git', '-C', str(ROOT), 'worktree', 'remove', '--force', str(worktree)], capture_output=True)
    for note in notes:
        print('NOTE', note)
    if failures or problems:
        print('\n'.join('DIFF ' + failure for failure in failures))
        print(f'Golden reference: {len(failures)} capture(s) differ, {len(problems)} warning(s). Details: {out / "report.md"}')
        sys.exit(1)
    print(f'Golden reference: all captures identical ({out})')


if __name__ == '__main__':
    main()
