"""In-memory « RH › Employés » (#1368) for the loopback CRM Next preview. Synthetic data only: fictitious people,
numbers and documents.

Shapes follow EmployeeFiles and EmployeeDocuments through triplan_next_employees (list, read, save, salary, remove_salary, upload, remove):
list rows carry no private value, a read gives the whole file with its version, and every write names that version
(409 when stale). Values are kept as the server normalises them only loosely: this preview checks the interface, the
PHPUnit tests check the rules. « Youssef Test » left on 31/08/2025 (« Anciens », read only); « Nadia Test » leaves at the
end of her CDD (pending exit). An exit dated today or earlier closes the account at once (#1369).
"""
import copy
import hashlib
import json

CONTRACTS = {'cdi': 'CDI', 'cdd': 'CDD', 'freelance': 'Freelance', 'stage': 'Stage'}
KINDS = {'contract': 'Contrat signé', 'cin': 'CIN', 'rib': 'RIB', 'diploma': 'Diplôme', 'certificate': 'Attestation', 'other': 'Autre'}
ROLES = {'administrator': 'Administrateur', 'commercial': 'Commercial', 'organisateur': 'Organisateur', 'accompagnateur': 'Accompagnateur'}
STATUSES = {'team': 'Team', 'freelance': 'Freelance', 'former': 'Former', 'banned': 'Banned'}
REASONS = {'demission': 'Démission', 'fin_contrat': 'Fin de contrat', 'licenciement': 'Licenciement'}
TODAY = '2026-12-15'
SECTIONS = {'personal': ['cin', 'birth_date', 'address', 'emergency_name', 'emergency_phone'],
            'contract': ['type', 'job_title', 'start_date', 'end_date'],
            'tax': ['auto_entrepreneur', 'ice', 'tax_id'], 'pay': ['rib', 'cnss', 'daily_rate']}


def person(user_id, name, roles, status, contract=None, pay=None, personal=None, documents=(), exit=None, tax=None, salaries=()):
    empty = {key: {field: '' for field in fields} for key, fields in SECTIONS.items()}
    file = {'personal': {**empty['personal'], **(personal or {})}, 'contract': {**empty['contract'], **(contract or {})}, 'tax': {**empty['tax'], **(tax or {})}, 'pay': {**empty['pay'], **(pay or {})},
            'exit': {'date': '', 'reason': '', **(exit or {})}, 'salaries': [dict(zip(('from', 'amount'), row)) for row in salaries]}
    return {'id': user_id, 'name': name, 'roles': roles, 'status': status, 'file': file, 'documents': list(documents), 'updated_label': ''}


def document(doc_id, kind, name, size, day):
    return {'id': doc_id.ljust(48, '0'), 'kind': kind, 'name': name, 'size': size, 'uploaded_label': day, 'uploaded_by': 'Admin Test'}


def seed(state):
    if 'employees' not in state:
        state['employees'] = {'next': 1, 'people': {row['id']: row for row in [
            person(9101, 'Salma Test', ['accompagnateur'], 'freelance', {'type': 'freelance', 'job_title': 'Accompagnatrice', 'start_date': '2025-03-01'},
                   {'rib': '011780000012345678901234', 'cnss': '123456789', 'daily_rate': '450.00'},
                   {'cin': 'AB123456', 'birth_date': '1996-05-14', 'address': '12 rue Exemple\nCasablanca', 'emergency_name': 'Contact Test', 'emergency_phone': '+212 600 000 000'},
                   [document('a1', 'contract', 'contrat-salma-test.pdf', 245760, '02/03/2025'), document('a2', 'cin', 'cin-salma-test.png', 820000, '02/03/2025')],
                   tax={'auto_entrepreneur': 'yes', 'ice': '000000000000000', 'tax_id': '00000000'}),
            person(9102, 'Karim Test', ['commercial'], 'team', {'type': 'cdi', 'job_title': 'Commercial', 'start_date': '2024-09-01'}, salaries=[('', '7000.00'), ('2026-01-01', '8000.00'), ('2027-01-01', '8500.00')]),
            person(9103, 'Nadia Test', ['organisateur'], 'team', {'type': 'cdd', 'job_title': 'Organisatrice', 'start_date': '2026-01-05', 'end_date': '2026-12-31'},
                   exit={'date': '2026-12-31', 'reason': 'fin_contrat'}),
            person(9107, 'Lina Test', ['commercial'], 'freelance', {'type': 'freelance', 'job_title': 'Community manager', 'start_date': '2026-02-01'}),
            person(9104, 'Omar Test', ['accompagnateur'], 'team'),
            person(9105, 'Admin Test', ['administrator'], 'team', {'type': 'cdi', 'job_title': 'Direction', 'start_date': '2020-01-01'}),
            person(9106, 'Youssef Test', ['accompagnateur'], 'former', {'type': 'freelance', 'job_title': 'Accompagnateur', 'start_date': '2023-04-01', 'end_date': '2025-08-31'},
                   exit={'date': '2025-08-31', 'reason': 'demission'}),
        ]}}
    return state['employees']


def version(row):
    return hashlib.sha256(json.dumps([row['file'], row['documents']], sort_keys=True).encode('utf-8')).hexdigest()


def identity(row):
    return {'id': row['id'], 'name': row['name'], 'roles': row['roles'], 'role_labels': [ROLES.get(role, role) for role in row['roles']],
            'status': row['status'], 'status_label': STATUSES[row['status']], 'former': row['status'] in ('former', 'banned')}


def list_row(row):
    contract = row['file']['contract']
    return {**identity(row), 'job_title': contract['job_title'], 'contract_type': contract['type'], 'contract_label': CONTRACTS.get(contract['type'], ''),
            'start_date': contract['start_date'], 'end_date': contract['end_date'], 'has_rib': row['file']['pay']['rib'] != '', 'documents': len(row['documents']),
            'exit_date': row['file']['exit']['date']}


def exit_view(row):
    exit = row['file']['exit']
    reached, closed = exit['date'] != '' and exit['date'] <= TODAY, row['status'] in ('former', 'banned')
    state = 'none' if not exit['date'] else 'effective' if reached and closed else 'due' if reached else 'pending'
    return {'date': exit['date'], 'reason': exit['reason'], 'reason_label': REASONS.get(exit['reason'], ''), 'state': state,
            'can_change': state != 'effective' and 'administrator' not in row['roles'], 'today': TODAY}


def salaries_view(row):
    rows = sorted(row['file']['salaries'], key=lambda item: item['from'])
    started = [item['from'] for item in rows if item['from'] <= TODAY]
    return [{**item, 'state': 'coming' if item['from'] > TODAY else 'current' if item['from'] == started[-1] else 'past', 'added_label': '15/12/2026 · Admin Test' if item['from'] else ''} for item in reversed(rows)]


def record(row, state):
    documents = [{**item, 'kind_label': KINDS[item['kind']], 'url': '/wp-admin/admin-ajax.php?action=triplan_hr_document&user_id=%d&document_id=%s&nonce=preview' % (row['id'], item['id'])}
                 for item in reversed(row['documents'])]
    view = {**exit_view(row), 'equipment': EQUIPMENT.held_labels(state, row['id'])}
    return {'kind': 'employee', **identity(row), **copy.deepcopy(row['file']), 'salaries': salaries_view(row), 'exit': view, 'documents': documents, 'updated_label': row['updated_label'],
            'contracts': CONTRACTS, 'document_kinds': KINDS, 'exit_reasons': REASONS, 'version': version(row), 'canEdit': view['state'] != 'effective', 'detailsLoaded': True}


def handle(handler, params, state):
    if params.get('action') != 'triplan_next_employees':
        return False
    store, error, operation = seed(state), state['PreviewError'], params.get('operation')
    if operation == 'list':
        handler.send_json({'rows': [list_row(row) for row in store['people'].values()], 'roles': ROLES, 'statuses': STATUSES, 'contracts': CONTRACTS, 'document_kinds': KINDS})
        return True
    row = store['people'].get(int(params.get('user_id') or 0))
    if not row:
        raise error('Employé introuvable.', 404)
    if operation == 'read':
        handler.send_json(record(row, state))
        return True
    if handler.command != 'POST' or operation not in ('save', 'salary', 'remove_salary', 'upload', 'remove', 'exit'):
        raise error('Opération inconnue.', 422)
    if params.get('version') != version(row):
        raise error('Cette fiche a été modifiée entre-temps. Annulez puis relisez-la avant de réessayer.', 409)
    if exit_view(row)['state'] == 'effective':
        raise error('Fiche en lecture seule : départ effectif le %s.' % '/'.join(reversed(row['file']['exit']['date'].split('-'))), 409)
    if operation == 'exit':
        date, reason = params.get('exit_date') or '', params.get('exit_reason') or ''
        if (date or reason) and (len(date) != 10 or reason not in REASONS):
            raise error('Date ou motif du départ invalide.', 422)
        row['file']['exit'] = {'date': date, 'reason': reason}
        if date and date <= TODAY and row['status'] not in ('former', 'banned'):
            row['status'] = 'former'
    elif operation == 'save':
        section, values = params.get('section'), json.loads(params.get('values') or '{}')
        if section not in SECTIONS or sorted(values) != sorted(SECTIONS[section]):
            raise error('Modifications invalides.', 422)
        if section == 'pay' and values['rib'] and len(values['rib'].replace(' ', '')) != 24:
            raise error('Le RIB doit compter 24 chiffres.', 422)
        if section == 'tax' and values['auto_entrepreneur'] == 'yes' and not (values['ice'].strip() and values['tax_id'].strip()):
            raise error('Un auto-entrepreneur doit avoir un ICE et un IF.', 422)
        if section == 'tax' and values['auto_entrepreneur'] != 'yes':
            values = {**values, 'ice': '', 'tax_id': ''}
        row['file'][section] = {key: str(value).strip() for key, value in values.items()}
    elif operation in ('salary', 'remove_salary'):
        start, kept = params.get('from') or '', [item for item in row['file']['salaries'] if item['from'] != (params.get('from') or '')]
        if operation == 'salary':
            try:
                value = float((params.get('amount') or '').replace(' ', '').replace(',', '.'))
            except ValueError:
                raise error('Salaire de base : montant invalide (deux décimales au plus).', 422)
            if len(start) != 10:
                raise error('Date de début du salaire : obligatoire.', 422)
            kept.append({'from': start, 'amount': '%.2f' % value})
        row['file']['salaries'] = kept
    elif operation == 'upload':
        files = params.get('__files') or []
        if len(files) != 1 or params.get('document_kind') not in KINDS:
            raise error('Choisissez un document et son type.', 422)
        store['next'] += 1
        row['documents'].append(document('p%d' % store['next'], params['document_kind'], files[0]['name'], files[0]['size'], '15/12/2026'))
    else:
        kept = [item for item in row['documents'] if item['id'] != params.get('document_id')]
        if len(kept) == len(row['documents']):
            raise error('Document introuvable.', 404)
        row['documents'] = kept
    row['updated_label'] = '15/12/2026 10:30 · Admin Test'
    handler.send_json(record(row, state))
    return True
