"""Shared harness: frozen preview server, deterministic tabs and settling."""
import http.client
import os
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

from cdp import Browser, CDPError, Page

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
# 2026-12-04 09:00 UTC, the day the reference was first recorded. The browser runs in UTC:
# Africa/Casablanca would depend on each Chrome's tzdata (Morocco moved to permanent UTC+0
# in tzdata 2026c), and the same instant must render the same text on every machine.
EPOCH = 1796374800
TIMEZONE = 'UTC'
LOCALE = 'fr-FR'
# Portable (#1096): another CRM Next application runs its own preview script (default: the checkout's
# scripts/preview-crm-next.py) with its own options (for example --bundle and --app), and waits for its own page.
SERVER = None
SERVER_ARGS = []
READY = '/CRM/leads/'
VIEWPORTS = {
    'desktop': {'width': 1440, 'height': 900, 'mobile': False},
    'laptop': {'width': 1024, 'height': 768, 'mobile': False},
    'tablet': {'width': 768, 'height': 1024, 'mobile': True},
    'mobile': {'width': 375, 'height': 812, 'mobile': True},
}


class Preview:
    """A fresh synthetic preview per scenario: leases and edits never leak between scenarios."""

    def __init__(self, root=ROOT):
        # The server logs every request: a file, never an unread pipe that would fill and block it.
        self.log = tempfile.TemporaryFile()
        handle, name = tempfile.mkstemp(prefix='crm-next-golden-port-')
        os.close(handle)
        self.port_file = Path(name)
        self.port_file.write_text('', encoding='ascii')
        command = [sys.executable, str(HERE / 'frozen_preview.py'), '--epoch', str(EPOCH), '--port-file', str(self.port_file), '--root', str(root)]
        command += ['--server', str(SERVER)] if SERVER else []
        command += ['--', *SERVER_ARGS] if SERVER_ARGS else []
        self.process = subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=self.log)
        deadline = time.monotonic() + 30
        while True:
            if self.process.poll() is not None:
                self.log.seek(0)
                raise SystemExit('Preview server failed: ' + self.log.read().decode(errors='replace')[-2000:])
            if time.monotonic() > deadline:
                raise SystemExit('Preview server did not start')
            text = self.port_file.read_text(encoding='ascii').strip()
            if text:
                self.port = int(text)
                try:
                    urllib.request.urlopen(self.url(READY), timeout=2).read()
                    return
                except (OSError, http.client.HTTPException):
                    pass
            time.sleep(0.1)

    def url(self, path):
        return f'http://127.0.0.1:{self.port}{path}'

    def close(self):
        self.process.terminate()
        try:
            self.process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            self.process.kill()
        self.log.close()
        self.port_file.unlink(missing_ok=True)


def open_tab(browser, viewport, seed, theme='light'):
    context = browser.send('Target.createBrowserContext', {'disposeOnDetach': False})['browserContextId']
    page = Page(browser, context)
    page.context = context
    size = VIEWPORTS[viewport]
    page.send('Emulation.setDeviceMetricsOverride', {'width': size['width'], 'height': size['height'], 'deviceScaleFactor': 1, 'mobile': size['mobile']})
    if size['mobile']:
        page.send('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5})
    page.send('Emulation.setTimezoneOverride', {'timezoneId': TIMEZONE})
    page.send('Emulation.setLocaleOverride', {'locale': LOCALE})
    page.send('Emulation.setFocusEmulationEnabled', {'enabled': True})
    page.send('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': 'reduce'},
                                                          {'name': 'prefers-color-scheme', 'value': 'light'}]})
    source = (HERE / 'page-init.js').read_text(encoding='utf-8').replace('__EPOCH_MS__', str(EPOCH * 1000)).replace('__SEED__', str(seed))
    if theme == 'dark':
        source = "try{localStorage.setItem('triplan-next-theme','dark')}catch{}\n" + source
    page.send('Page.addScriptToEvaluateOnNewDocument', {'source': source})
    return page


def navigate(page, url):
    page.expected_path = url.split('://', 1)[-1].split('/', 1)[-1].split('?')[0].rstrip('/')
    page.send('Page.navigate', {'url': url})


def settle(page, quiet=0.7, timeout=20):
    """Wait until the network and the DOM have both been quiet for `quiet` seconds.

    A visible toast (app.js notify(), 3.5 s) is waited out: whether it is still on screen
    would depend on the machine's speed. Its message stays in #toast, so the DOM still has it.
    """
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        time.sleep(0.1)
        try:
            state = page.evaluate('({ready: document.readyState, fonts: document.fonts.status, path: location.pathname,'
                                  ' quiet: globalThis.__golden ? performance.now() - __golden.lastMutation : 0,'
                                  ' toast: !!document.querySelector("#toast.visible")})', timeout=10)
        except CDPError:
            continue
        expected = getattr(page, 'expected_path', '')
        if expected and state['path'].strip('/') != expected.strip('/'):
            continue
        network_quiet = not page.inflight and time.monotonic() - page.last_network > quiet
        if state['ready'] == 'complete' and state['fonts'] == 'loaded' and network_quiet and state['quiet'] > quiet * 1000                 and not state['toast']:
            return True
    return False
