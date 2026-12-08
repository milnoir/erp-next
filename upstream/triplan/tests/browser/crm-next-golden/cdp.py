"""Minimal Chrome DevTools Protocol client using only the Python standard library.

It launches a local headless Chrome or Edge, speaks the browser WebSocket endpoint and
multiplexes page sessions (flattened targets). Only what the golden capture needs.
"""
import base64
import json
import os
import shutil
import socket
import struct
import subprocess
import tempfile
import threading
import time
from pathlib import Path
from urllib.parse import urlsplit

BROWSER_CANDIDATES = [
    os.environ.get('CRM_NEXT_GOLDEN_BROWSER', ''),
    r'C:\Program Files\Google\Chrome\Application\chrome.exe',
    r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',
    r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
    r'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'google-chrome', 'chromium', 'chromium-browser',
]


def find_browser():
    for candidate in BROWSER_CANDIDATES:
        if not candidate:
            continue
        if Path(candidate).is_file():
            return candidate
        found = shutil.which(candidate)
        if found:
            return found
    raise SystemExit('No Chrome/Edge found; set CRM_NEXT_GOLDEN_BROWSER to its executable.')


class CDPError(RuntimeError):
    pass


class WebSocket:
    """RFC 6455 client: text frames, masking, fragmentation and ping replies."""

    def __init__(self, url):
        parts = urlsplit(url)
        self.sock = socket.create_connection((parts.hostname, parts.port), timeout=30)
        key = base64.b64encode(os.urandom(16)).decode()
        request = (f'GET {parts.path} HTTP/1.1\r\nHost: {parts.hostname}:{parts.port}\r\nUpgrade: websocket\r\n'
                   f'Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n')
        self.sock.sendall(request.encode())
        header = b''
        while b'\r\n\r\n' not in header:
            chunk = self.sock.recv(1)
            if not chunk:
                raise CDPError('WebSocket handshake closed')
            header += chunk
        if b' 101 ' not in header.split(b'\r\n', 1)[0]:
            raise CDPError('WebSocket handshake refused: ' + header.decode(errors='replace'))
        self.sock.settimeout(None)
        self.lock = threading.Lock()

    def _read(self, size):
        data = b''
        while len(data) < size:
            chunk = self.sock.recv(size - len(data))
            if not chunk:
                raise CDPError('WebSocket closed')
            data += chunk
        return data

    def send(self, text):
        payload = text.encode('utf-8')
        header = bytearray([0x81])
        length = len(payload)
        if length < 126:
            header.append(0x80 | length)
        elif length < 65536:
            header.append(0x80 | 126)
            header += struct.pack('>H', length)
        else:
            header.append(0x80 | 127)
            header += struct.pack('>Q', length)
        mask = os.urandom(4)
        masked = bytes(byte ^ mask[index % 4] for index, byte in enumerate(payload))
        with self.lock:
            self.sock.sendall(bytes(header) + mask + masked)

    def _send_control(self, opcode, payload=b''):
        mask = os.urandom(4)
        masked = bytes(byte ^ mask[index % 4] for index, byte in enumerate(payload))
        with self.lock:
            self.sock.sendall(bytes([0x80 | opcode, 0x80 | len(payload)]) + mask + masked)

    def receive(self):
        message = b''
        while True:
            first, second = self._read(2)
            opcode, length = first & 0x0F, second & 0x7F
            if length == 126:
                length = struct.unpack('>H', self._read(2))[0]
            elif length == 127:
                length = struct.unpack('>Q', self._read(8))[0]
            mask = self._read(4) if second & 0x80 else None
            payload = self._read(length)
            if mask:
                payload = bytes(byte ^ mask[index % 4] for index, byte in enumerate(payload))
            if opcode == 0x9:
                self._send_control(0xA, payload)
                continue
            if opcode == 0x8:
                raise CDPError('WebSocket closed by browser')
            if opcode in (0x1, 0x2, 0x0):
                message += payload
                if first & 0x80:
                    return message.decode('utf-8')

    def close(self):
        try:
            self._send_control(0x8)
        except OSError:
            pass
        self.sock.close()


class Browser:
    def __init__(self, executable=None):
        self.profile = tempfile.mkdtemp(prefix='crm-next-golden-')
        self.process = subprocess.Popen([
            executable or find_browser(), '--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + self.profile,
            '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking',
            '--disable-component-update', '--disable-sync', '--hide-scrollbars', '--mute-audio', '--force-color-profile=srgb',
            '--font-render-hinting=none', '--disable-gpu', '--disable-lcd-text', '--disable-renderer-backgrounding',
            '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', 'about:blank',
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        port_file = Path(self.profile) / 'DevToolsActivePort'
        deadline = time.monotonic() + 30
        while not port_file.is_file() or len(port_file.read_text().splitlines()) < 2:
            if time.monotonic() > deadline:
                raise CDPError('Browser did not expose a DevTools port')
            time.sleep(0.05)
        port, path = port_file.read_text().splitlines()[:2]
        self.ws = WebSocket(f'ws://127.0.0.1:{port}{path}')
        self.next_id = 0
        self.pending = {}
        self.listeners = []
        self.state = threading.Condition()
        self.reader = threading.Thread(target=self._read_loop, daemon=True)
        self.reader.start()

    def _read_loop(self):
        while True:
            try:
                message = json.loads(self.ws.receive())
            except (CDPError, OSError, ValueError):
                with self.state:
                    for slot in self.pending.values():
                        slot.setdefault('error', {'message': 'browser connection closed'})
                    self.state.notify_all()
                return
            if 'id' in message:
                with self.state:
                    slot = self.pending.get(message['id'])
                    if slot is not None:
                        slot.update(message)
                        slot['done'] = True
                        self.state.notify_all()
                continue
            for listener in list(self.listeners):
                listener(message)

    def send(self, method, params=None, session=None, timeout=60):
        with self.state:
            self.next_id += 1
            ident = self.next_id
            slot = self.pending[ident] = {}
        payload = {'id': ident, 'method': method, 'params': params or {}}
        if session:
            payload['sessionId'] = session
        self.ws.send(json.dumps(payload))
        deadline = time.monotonic() + timeout
        with self.state:
            while not slot.get('done') and 'error' not in slot:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise CDPError(f'{method} timed out')
                self.state.wait(remaining)
            del self.pending[ident]
        if 'error' in slot:
            raise CDPError(f"{method}: {slot['error'].get('message')} {slot['error'].get('data', '')}".strip())
        return slot.get('result', {})

    def close(self):
        try:
            self.send('Browser.close', timeout=5)
        except (CDPError, OSError):
            pass
        try:
            self.process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            self.process.kill()
        self.ws.close()
        shutil.rmtree(self.profile, ignore_errors=True)


class Page:
    """One tab in its own browser context, with network accounting for settling."""

    def __init__(self, browser, context):
        self.browser = browser
        target = browser.send('Target.createTarget', {'url': 'about:blank', 'browserContextId': context})['targetId']
        self.target = target
        self.session = browser.send('Target.attachToTarget', {'targetId': target, 'flatten': True})['sessionId']
        self.inflight = set()
        self.last_network = time.monotonic()
        self.errors = []
        self.dialogs = []
        browser.listeners.append(self._event)
        for domain in ('Page.enable', 'Network.enable', 'Runtime.enable'):
            self.send(domain)

    def _event(self, message):
        if message.get('sessionId') != self.session:
            return
        method, params = message.get('method'), message.get('params', {})
        if method == 'Network.requestWillBeSent':
            self.inflight.add(params['requestId'])
            self.last_network = time.monotonic()
        elif method in ('Network.loadingFinished', 'Network.loadingFailed'):
            self.inflight.discard(params['requestId'])
            self.last_network = time.monotonic()
        elif method == 'Runtime.exceptionThrown':
            details = params.get('exceptionDetails', {})
            self.errors.append((details.get('exception', {}) or {}).get('description') or details.get('text', 'exception'))
        elif method == 'Page.javascriptDialogOpening':
            self.dialogs.append(params.get('message', ''))
            threading.Thread(target=lambda: self.send('Page.handleJavaScriptDialog', {'accept': True}), daemon=True).start()

    def send(self, method, params=None, timeout=60):
        return self.browser.send(method, params, self.session, timeout)

    def evaluate(self, expression, timeout=60):
        result = self.send('Runtime.evaluate', {'expression': expression, 'awaitPromise': True, 'returnByValue': True,
                                                'userGesture': True}, timeout)
        if 'exceptionDetails' in result:
            details = result['exceptionDetails']
            raise CDPError('Page script failed: ' + ((details.get('exception') or {}).get('description') or details.get('text', '')))
        return result.get('result', {}).get('value')

    def close(self):
        if self._event in self.browser.listeners:
            self.browser.listeners.remove(self._event)
        try:
            self.browser.send('Target.closeTarget', {'targetId': self.target}, timeout=10)
        except CDPError:
            pass
