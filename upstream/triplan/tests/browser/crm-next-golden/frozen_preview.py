"""Run scripts/preview-crm-next.py with a frozen wall clock.

Usage: python frozen_preview.py --epoch SECONDS --port-file PATH [--root CHECKOUT] [--server SCRIPT] [-- PREVIEW OPTIONS]
--server runs another preview script (default: scripts/preview-crm-next.py of --root); the options after --
reach the preview (for example --bundle DIR --app FILE, #1096).
The synthetic fixtures read date.today(), datetime.now() and time.time(); freezing them
makes every golden capture see the same data whatever day it runs. A longer listen
backlog stops Windows from refusing a page's burst of parallel asset requests (the
standard library default of 5 makes pages fail at random). The server binds a free port
itself and writes it to --port-file, so parallel runs never race for a port.
"""
import datetime as datetime_module
import runpy
import socketserver
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]


def main():
    args = sys.argv[1:]
    extra = args[args.index('--') + 1:] if '--' in args else []
    args = args[:args.index('--')] if '--' in args else args
    epoch = float(args[args.index('--epoch') + 1])
    port_file = Path(args[args.index('--port-file') + 1])
    root = Path(args[args.index('--root') + 1]) if '--root' in args else ROOT
    server = Path(args[args.index('--server') + 1]) if '--server' in args else root / 'scripts/preview-crm-next.py'
    real_date, real_datetime = datetime_module.date, datetime_module.datetime
    frozen = real_datetime.fromtimestamp(epoch, datetime_module.timezone.utc)

    class FrozenDate(real_date):
        @classmethod
        def today(cls):
            return real_date(frozen.year, frozen.month, frozen.day)

    class FrozenDateTime(real_datetime):
        @classmethod
        def now(cls, tz=None):
            # Naive "local" time is UTC, like the browser's emulated time zone.
            value = frozen.astimezone(tz) if tz else frozen.replace(tzinfo=None)
            return real_datetime(value.year, value.month, value.day, value.hour, value.minute, value.second, value.microsecond, value.tzinfo)

        @classmethod
        def utcnow(cls):
            return frozen.replace(tzinfo=None)

    socketserver.TCPServer.request_queue_size = 128
    original_bind = socketserver.TCPServer.server_bind

    def server_bind(server):
        original_bind(server)
        port_file.write_text(str(server.server_address[1]), encoding='ascii')

    socketserver.TCPServer.server_bind = server_bind
    datetime_module.date = FrozenDate
    datetime_module.datetime = FrozenDateTime
    time.time = lambda: epoch
    sys.argv = [server.name, '--port', '0', *extra]
    runpy.run_path(str(server), run_name='__main__')


if __name__ == '__main__':
    main()
