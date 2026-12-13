"""Call the portable handler inside one browser worker. No listening socket or shared database."""
from io import BytesIO
import importlib.util
import json
from types import SimpleNamespace

spec = importlib.util.spec_from_file_location('preview', 'scripts/preview-crm-next.py')
preview = importlib.util.module_from_spec(spec)
spec.loader.exec_module(preview)

# Creation from the dashboard navigates to a new document before opening the record.
# Carry only these synthetic stores across pages in this tab. No login, upload or lease data.
STORES = ('CONTACTS_MODULE', 'CONTACTS_MODULE_NEXT', 'CONTACTS_MODULE_REQUESTS', 'REVISIONS',
          'CALENDAR_EVENTS', 'CALENDAR_NEXT', 'CALENDAR_REQUESTS', 'ASSIGNMENT_STORE', 'TASK_STORE',
          'DASHBOARD_PREFERENCES', 'MENU_LIBRARY', 'NEXT_USERS', 'NEXT_ROLES', 'NEXT_MENU_LIBRARY',
          'COMMENTS', 'WORKSPACE_SECTIONS', 'TABLE_PREFS')


def restore(snapshot):
    data = json.loads(snapshot)
    for key in ('CONTACTS_MODULE', 'CALENDAR_EVENTS', 'REVISIONS'):
        if key in data:
            data[key] = {int(k): v for k, v in data[key].items()}
    if 'ASSIGNMENT_STORE' in data:
        store = data['ASSIGNMENT_STORE']
        for key in ('tasks', 'capacities'):
            store[key] = {int(k): v for k, v in store[key].items()}
        store['receipts'] = {tuple(row) for row in store['receipts']}
    for key in STORES:
        if key in data:
            setattr(preview, key, data[key])


class Request(preview.Handler):
    def __init__(self, method, path, mime, content):
        self.command, self.path = method, path
        self.headers = {'Content-Length': str(len(content)), 'Content-Type': mime}
        self.rfile, self.wfile = BytesIO(content), BytesIO()
        self.server = SimpleNamespace(record_delay_ms=0)
        self.response = {'headers': {}}

    def send_response(self, status):
        self.response['status'] = status

    def send_header(self, key, value):
        self.response['headers'][key] = value

    def end_headers(self):
        pass

    def dispatch_api(self, params):
        super().dispatch_api(params)
        if self.command == 'POST' and self.response['status'] == 200 and params.get('action') != 'triplan_record_presence':
            self.response['snapshot'] = json.dumps({k: vars(preview)[k] for k in STORES if k in vars(preview)}, default=list)
        if params.get('action') == 'triplan_next_personal' and params.get('operation') == 'locale':
            self.response['locale'] = preview.LOCALE_CHOICE.get('value')


def handle(method, path, mime, body, locale):
    preview.SERVED_LOCALE['value'] = locale
    request = Request(method, path, mime, bytes(body.to_py()))
    if method == 'GET':
        request.do_GET()
    else:
        request.do_POST()
    request.response['body'] = request.wfile.getvalue().decode()
    return json.dumps(request.response)
