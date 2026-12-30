"""In-memory account deletions (#1751) for the loopback CRM Next preview: « Suppressions de compte ». Synthetic data only.

Shapes follow DeletionOffice through triplan_next_account_deletions. The rules are kept only loosely: this preview checks the
interface, the PHPUnit tests check the rules. Every case is a row.
"""
from datetime import datetime, timedelta

ORDER = ('id', 'account', 'name', 'gone', 'door', 'asked', 'done')
DETAILS = {'progress': 0, 'blockers': [], 'settle': [], 'keeps': [], 'review': []}
STOPPED = False


def at(days, clock='10:12'):
    return (datetime.now() + timedelta(days)).strftime('%Y-%m-%d ') + clock


def seed(state):
    if 'ACCOUNT_DELETIONS' in state:
        return state['ACCOUNT_DELETIONS']
    leads, editions, providers = state['LEADS'], list(state['EDITIONS'].values()), [item['id'] for items in state['EDITION_PROVIDERS'].values() for item in items]
    lead = [row['id'] for row in leads[20:32]]
    contact = [row['contact_id'] for row in leads[20:32]]
    trip = editions[0]

    def row(row_id, name, situation, asked=-3, done='', door='app', gone=False, **details):
        return {'id': row_id, 'account': 10300 + row_id * 7, 'name': name, 'gone': gone, 'door': door, 'asked': at(asked), 'done': done and at(done), 'situation': situation, **DETAILS, **details}

    def conversation(item, last, days):
        return {'what': 'conversation', 'id': item, 'seen': None, 'channel': 'whatsapp', 'message': last, 'last': at(days, '18:40:00')}

    rows = [
        row(1, 'Salma Bennani', {'label': 'blocked', 'view': 'todo', 'why': 'work', 'count': 2, 'ready': False, 'step': 'contact'}, progress=2,
            blockers=[{'why': 'work', 'items': [{'id': providers[0], 'kind': 'provider', 'title': 'Transport Atlas Test'}, {'id': trip['id'], 'kind': 'edition', 'title': 'Imilchil · 12 décembre'}]}]),
        row(2, 'Omar Idrissi', {'label': 'error', 'view': 'todo', 'step': 'history', 'ready': True}, progress=2),
        row(3, '', {'label': 'settle', 'view': 'todo', 'why': 'refund', 'booking': lead[0], 'date': at(16), 'count': 2}, asked=-9, done=-8, gone=True, progress=4,
            settle=[{'why': 'refund', 'booking': lead[0], 'before': at(16)}, {'why': 'receipt', 'booking': lead[1], 'before': ''}], keeps=[{'booking': lead[0], 'until': at(16), 'blocked': True}]),
        row(4, '', {'label': 'review', 'view': 'todo', 'count': 3, 'seen': 0, 'conversations': 1, 'bookings': 0}, asked=-6, done=-5, door='site', gone=True, progress=4, review=[
            {'what': 'look_alike', 'id': contact[2], 'seen': None, 'bookings': 1, 'paid': 1}, {'what': 'other_record', 'id': contact[3], 'seen': None, 'bookings': 0, 'paid': 0}, conversation(4120, 901, -14)]),
        row(5, 'Yassine Amrani', {'label': 'blocked', 'view': 'todo', 'why': 'merged', 'count': 1, 'step': 'contact', 'date': at(0, '23:40'), 'tries': 3}, progress=2,
            blockers=[{'why': 'merged', 'items': [{'from': {'id': 88120, 'name': 'Yassine Amrani'}, 'into': {'id': contact[4], 'name': 'Karim Test'}, 'at': at(-1)}]}]),
        row(6, 'Nadia Tazi', {'label': 'late', 'view': 'todo', 'why': 'start', 'date': at(-7)}, asked=-20),
        row(7, 'Hicham Ouali', {'label': 'planned', 'view': 'todo', 'date': at(41), 'trip': 'Imilchil', 'why': 'work', 'count': 1}, asked=-1,
            blockers=[{'why': 'work', 'items': [{'id': providers[1], 'kind': 'provider', 'title': 'Auberge Test'}]}]),
        row(8, 'Meryem Chraibi', {'label': 'blocked', 'view': 'todo', 'why': 'booking', 'count': 1, 'booking': lead[5], 'step': 'contact', 'date': at(0, '23:40'), 'tries': 1}, progress=2,
            blockers=[{'why': 'booking', 'items': [{'id': lead[5], 'trash': False}]}]),
        row(9, '', {'label': 'settle', 'view': 'todo', 'why': 'bank', 'booking': lead[6], 'date': '', 'count': 1}, asked=-12, done=-11, gone=True, progress=4, settle=[{'why': 'bank', 'booking': lead[6], 'before': ''}]),
        row(10, 'Rachid Test', {'label': 'error', 'view': 'todo', 'step': 'sheets', 'ready': True}, asked=-4, progress=1),
        row(11, 'Imane Fassi', {'label': 'planned', 'view': 'waiting', 'date': at(26), 'trip': 'Imilchil', 'why': 'trip'}, asked=-2),
        row(12, 'Khalid Test', {'label': 'running', 'view': 'waiting', 'why': 'step', 'step': 'sheets', 'date': at(0, '23:40'), 'tries': 3}, asked=0, progress=1),
        row(13, '', {'label': 'done', 'view': 'waiting', 'why': 'kept', 'booking': lead[7], 'date': at(21)}, asked=-15, done=-14, gone=True, progress=4, keeps=[{'booking': lead[7], 'until': at(21), 'blocked': False}]),
        row(14, '', {'label': 'done', 'view': 'waiting', 'why': 'check', 'date': at(2)}, asked=-2, done=-1, gone=True, progress=4),
        row(15, '', {'label': 'done', 'view': 'done'}, asked=-60, done=-59, gone=True, progress=4),
        row(16, 'Zineb Alaoui', {'label': 'called_off', 'view': 'done'}, asked=-30),
    ]
    state['ACCOUNT_DELETIONS'] = {row['id']: row for row in rows}
    return state['ACCOUNT_DELETIONS']


def line(row):
    return {**{key: row[key] for key in ORDER}, **row['situation']}


def page():
    return {'stopped': STOPPED, 'admin': True, 'now': datetime.now().strftime('%Y-%m-%d %H:%M')}


def record(row):
    return {**page(), **line(row), **{key: row[key] for key in DETAILS}}


def count(row):
    """After a line was judged: what the list says of it."""
    left = [item for item in row['review'] if not (item['seen'] or {}).get('deleted')]
    seen = sum(1 for item in left if item['seen'])
    row['situation'] = {'label': 'done', 'view': 'done'} if seen == len(left) else {
        'label': 'review', 'view': 'todo', 'count': len(left), 'seen': seen, 'conversations': sum(item['what'] == 'conversation' for item in left), 'bookings': 0}


def handle(handler, params, state):
    if params.get('action') != 'triplan_next_account_deletions':
        return False
    rows, error, operation = seed(state), state['PreviewError'], params.get('operation')
    if operation == 'board':
        handler.send_json({**page(), 'rows': [line(row) for row in rows.values()]})
        return True
    row = rows.get(int(params.get('deletion_id') or 0))
    if not row:
        raise error('Suppression introuvable.', 404)
    if operation == 'restart':
        if row['situation'].get('ready') is not True:
            raise error('Cette suppression a déjà été relancée. La liste est à jour.', 409)
        row['situation'] = {'label': 'running', 'view': 'waiting', 'why': '', 'step': '', 'date': at(0, '23:40'), 'tries': 0}
    elif operation in ('seen', 'unseen', 'delete_conversation'):
        what = 'conversation' if operation == 'delete_conversation' else params.get('what')
        item = next((one for one in row['review'] if (one['what'], str(one['id'])) == (what, params.get('item'))), None)
        if not item:
            raise error('Cette ligne n’est plus à vérifier. La liste est à jour.', 409)
        item['seen'] = None if operation == 'unseen' else {'by': 'Sara Test', 'at': at(0), 'deleted': operation == 'delete_conversation'}
        count(row)
    elif operation != 'read':
        raise error('Opération inconnue.', 422)
    # The two items are corrected in another tab: the third reading finds one done, the fourth both.
    if operation == 'read' and row['id'] == 1 and row['blockers']:
        row['reads'] = row.get('reads', 0) + 1
        if row['reads'] in (3, 4):
            row['blockers'][0]['items'] = row['blockers'][0]['items'][1:]
            row['situation'] = {**row['situation'], 'count': len(row['blockers'][0]['items'])}
        if not row['blockers'][0]['items']:
            row['blockers'], row['situation'] = [], {'label': 'blocked', 'view': 'todo', 'why': 'fixed', 'ready': True, 'step': 'contact'}
    handler.send_json(record(row))
    return True
