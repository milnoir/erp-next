"""The strip above a collection stays level with the record (rule U80), measured in the synthetic preview.

    python tests/browser/crm-next-golden/strip.py [--only users,tasks] [--server <preview.py>] [--verbose]

Opens every page of the preview's menu, on a computer with several list widths and on a phone, and fails when:
- a control of the strip is not exactly as tall as the height token (32 px, 44 px for touch);
- the strip needs more than one row, or a control leaves it;
- the first block under the strip does not start level with the record beside it;
- a tool can be reached neither in the strip nor behind « … »;
- a control in the toolbar of a full-width page (.page-toolbar) has another height.
Layout only: Jest cannot see it, and the server tests do not run a browser.
"""
import argparse
import sys
from concurrent.futures import ThreadPoolExecutor

import harness
from cdp import Browser, CDPError

# One load per group, then each viewport and its list widths. 300 px is the narrowest list a person can drag.
VIEWS = [[('desktop', (300, 326, 480, 720, None)), ('laptop', (326,))], [('tablet', (None,)), ('mobile', (None,))]]
# The longest choice of the first pipeline: a chosen status shows its own label inside the button.
CHOOSE = r"""(async () => {
  const wait = ms => new Promise(done => setTimeout(done, ms));
  const field = [...document.querySelectorAll('.collection-toolbar .crm-pipe-field')].find(node => node.getClientRects().length);
  if (!field) return false;
  const options = [...field.querySelectorAll('[data-pipe-value]')].sort((a, b) => b.textContent.length - a.textContent.length);
  field.querySelector('.crm-pipe-trigger').click(); await wait(120); options[0]?.click(); await wait(500);
  return Boolean(options.length);
})()"""
MEASURE = r"""(async (width) => {
  const wait = ms => new Promise(done => setTimeout(done, ms));
  const style = document.getElementById('strip-width') || document.head.appendChild(Object.assign(document.createElement('style'), {id: 'strip-width'}));
  style.textContent = width ? '#split-layout{grid-template-columns:' + width + 'px var(--workspace-gap) minmax(0,1fr)!important}#split-layout>.list-pane{display:flex!important;width:auto!important}#split-layout>.workspace{display:flex!important;grid-column:3!important}' : '';
  await wait(220);
  const box = node => node.getBoundingClientRect(), seen = node => node.getClientRects().length > 0 && box(node).width > 1;
  const page = [...document.querySelectorAll('.collection-page')].find(node => seen(node));
  const strip = page && page.querySelector('.collection-toolbar');
  const token = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--workspace-control-height'));
  if (!token) return {unstyled: true};
  const name = node => node.matches('.list-filter-button,.crm-table-filter-toggle') ? 'Filtres' : (node.getAttribute('aria-label') || node.textContent || '').trim().replace(/\s+/g, ' ').replace(/ : \d+$/, '').slice(0, 40) || node.className.toString().slice(0, 40);
  const picker = '.button,.icon-button,.pane-expand,.crm-table-icon,.crm-pipe-trigger,.crm-pipe-trash,.list-filter-button,.crm-segments,.choice-control > .dropdown-toggle,.search,.emails-system,select';
  const inside = node => !node.closest('.crm-table-menu,.crm-choice-menu,.crm-pipe-menu,.crm-segments > *');
  if (!strip || !seen(strip)) {
    // A page without a collection: only its own toolbar's heights.
    const own = [...document.querySelectorAll('.page-toolbar')].filter(node => seen(node) && !node.closest('[aria-hidden=true]'));
    const parts = own.flatMap(node => [...node.querySelectorAll(picker)]).filter(node => seen(node) && inside(node));
    return own.length ? {tools: [], page: true, problems: parts.filter(node => Math.abs(box(node).height - token) > .6).map(node => name(node) + ' is ' + box(node).height.toFixed(1) + ' px, not ' + token)} : null;
  }
  const controls = [...strip.querySelectorAll(picker)].filter(node => seen(node) && inside(node));
  const area = box(strip), problems = [];
  const quick = strip.querySelector('.collection-toolbar-quick');
  for (const node of controls) {
    const rect = box(node);
    if (Math.abs(rect.height - token) > .6) problems.push(name(node) + ' is ' + rect.height.toFixed(1) + ' px, not ' + token);
    if (Math.abs(rect.top - area.top) > .6) problems.push(name(node) + ' is not aligned (' + (rect.top - area.top).toFixed(1) + ' px)');
    if (!quick.contains(node) && (rect.right > area.right + .6 || rect.left < area.left - .6)) problems.push(name(node) + ' leaves the strip');
    if (node.scrollHeight > node.clientHeight + 1 && !node.matches('.crm-segments,select')) problems.push(name(node) + ' has a label taller than itself (' + node.scrollHeight + ')');
  }
  if (Math.abs(area.height - token) > .6) problems.push('the strip is ' + area.height.toFixed(1) + ' px, not ' + token);
  const next = [...page.children].find(node => seen(node) && !node.contains(strip) && getComputedStyle(node).position !== 'absolute');
  const record = document.querySelector('#record-scroll'), bar = document.querySelector('.workspace-bar');
  if (record && next && seen(record)) {
    if (Math.abs(box(record).top - box(next).top) > .6) problems.push('the list starts at ' + box(next).top.toFixed(1) + ', the record at ' + box(record).top.toFixed(1));
    if (Math.abs(box(bar).top - area.top) > .6 || Math.abs(box(bar).height - area.height) > .6) problems.push('the strip and the tabs differ');
  }
  const more = strip.querySelector('.collection-toolbar-more-button'), panel = strip.querySelector('.collection-toolbar-more');
  const waiting = panel.hasAttribute('popover');
  if (waiting) {
    panel.showPopover(); await wait(60);
    const rect = box(panel), tools = [...panel.querySelectorAll(picker)].filter(node => seen(node) && inside(node));
    if (!seen(more)) problems.push('tools are hidden without « … »');
    if (!tools.length) problems.push('« … » opens on nothing');
    if (rect.left < 0 || rect.right > innerWidth || rect.bottom > innerHeight) problems.push('« … » leaves the window');
    for (const node of tools) if (Math.abs(box(node).height - token) > .6) problems.push(name(node) + ' in « … » is ' + box(node).height.toFixed(1) + ' px, not ' + token);
    controls.push(...tools); panel.hidePopover();
  }
  return {problems, tools: controls.filter(node => node !== more).map(name).sort(), waiting, scrolls: quick.scrollWidth > quick.clientWidth + 1, pane: Math.round(area.width)};
})(%s)"""


def pages(page, preview):
    harness.navigate(page, preview.url(harness.READY))
    harness.settle(page)
    links = page.evaluate("[...document.querySelectorAll('.sidebar a[href]')].map(a => a.pathname + a.search)")
    return sorted(set(link for link in links if '/CRM' in link))


def check(browser, preview, views, paths):
    tab = harness.open_tab(browser, views[0][0], 1)
    lines = []

    def measure(path, view, width, state, tools):
        label = f'{path} · {view}' + (f' · list {width} px' if width else '') + state
        try:
            found = tab.evaluate(MEASURE % ('null' if width is None else width))
        except CDPError as error:
            lines.append((path, label, ['not measured: ' + str(error)[:120]], None))
            return None
        if found and found.get('unstyled'):
            lines.append((path, label, ['not measured: a stylesheet is missing'], None))
            return None
        if found:
            missing = [name for name in tools or [] if name not in found['tools']]
            lines.append((path, label, found['problems'] + (['missing: ' + ', '.join(missing)] if missing else []), found))
        return found

    try:
        for path in paths:
            size(tab, views[0][0])
            for _attempt in range(3):  # The local server can drop a stylesheet when six pages load at once.
                harness.navigate(tab, preview.url(path))
                harness.settle(tab, quiet=0.4)
                if tab.evaluate("[...document.querySelectorAll('link[rel=stylesheet]')].every(link => link.sheet?.cssRules.length)"):
                    break
            for view, widths in views:
                size(tab, view)
                tools = None
                for width in widths:
                    found = measure(path, view, width, '', tools)
                    tools = tools or (found or {}).get('tools')
                    if not tools:
                        break
                if tools is None:
                    break
            if tools and tab.evaluate(CHOOSE):
                view, widths = views[-1]
                measure(path, view, widths[0], ' · longest choice', None)
    finally:
        tab.close()
    return lines


def size(tab, view):
    viewport = harness.VIEWPORTS[view]
    tab.send('Emulation.setDeviceMetricsOverride', {'width': viewport['width'], 'height': viewport['height'], 'deviceScaleFactor': 1, 'mobile': viewport['mobile']})


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--only', default='', help='comma-separated substrings of page addresses')
    parser.add_argument('--server', help='preview script to run (default: scripts/preview-crm-next.py of the checkout)')
    parser.add_argument('--server-arg', action='append', default=[], metavar='OPTION')
    parser.add_argument('--ready', default=harness.READY, help='page that answers once the preview is up (default: %(default)s)')
    parser.add_argument('--verbose', action='store_true', help='print the pages that pass too')
    args = parser.parse_args()
    harness.SERVER, harness.SERVER_ARGS, harness.READY = args.server, args.server_arg, args.ready
    preview, browser = harness.Preview(), Browser()
    try:
        first = harness.open_tab(browser, 'desktop', 1)
        paths = [path for path in pages(first, preview) if not args.only or any(part in path for part in args.only.split(','))]
        first.close()
        # Six tabs: about a minute for every page.
        jobs = [(views, paths[start::3]) for views in VIEWS for start in range(3)]
        with ThreadPoolExecutor(6) as pool:
            lines = [line for lot in pool.map(lambda job: check(browser, preview, *job), jobs) for line in lot]
    finally:
        browser.close()
        preview.close()
    failed = 0
    for _path, label, problems, found in sorted(lines, key=lambda line: line[0]):
        failed += bool(problems)
        if problems:
            print('FAIL', label, *('\n     ' + problem for problem in dict.fromkeys(problems)))
        elif args.verbose:
            print('ok  ', label, '· behind « … »' if found.get('waiting') else '', '· filters scroll' if found.get('scrolls') else '')
    measured = len(set(line[0] for line in lines))
    skipped = sorted(set(paths) - set(line[0] for line in lines))
    if skipped:
        print('No strip or toolbar on:', ', '.join(skipped))
    print(f'{measured} pages, {len(lines)} measurements, {failed} with a problem; {len(skipped)} pages have no strip.')
    return 1 if failed or not lines else 0


if __name__ == '__main__':
    sys.exit(main())
