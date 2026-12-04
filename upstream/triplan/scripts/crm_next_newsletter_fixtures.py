"""In-memory newsletter sign-ups (#633) for the loopback CRM Next preview. Synthetic data only; no network or WordPress writes.

Shapes follow CrmNextNewsletter::listing() and ::unsubscribe(); the real server reads ColdLeadStore::query().
"""

SOURCES = {'site_footer': 'Newsletter du site', 'elementor_newsletter': 'Formulaire newsletter', 'legacy_newsletter': 'Newsletter historique'}
UNSUBSCRIBED = 'Désinscription enregistrée. Cette adresse est exclue des exports de campagnes.'
FAILED = 'La désinscription n’a pas pu être enregistrée. Réessayez.'


def seed(state):
    if 'NEWSLETTER_ROWS' in state:
        return
    sources = ['site_footer', 'elementor_newsletter', 'legacy_newsletter']
    rows = []
    for index in range(1, 31):
        rows.append({'id': 8000 + index, 'email': f'abonne{index:02d}@example.test', 'source': sources[index % 3],
                     'date': f'2026-{(index % 11) + 1:02d}-{(index % 27) + 1:02d} {(index % 23):02d}:{(index * 7) % 60:02d}:00',
                     'status': 'unsubscribed' if index % 7 == 0 else 'subscribed'})
    state['NEWSLETTER_ROWS'] = sorted(rows, key=lambda row: (row['date'], row['id']), reverse=True)


def _label(date):
    day, time = date.split(' ')
    year, month, number = day.split('-')
    return f'{number}/{month}/{year} · {time[:5]}'


def _filters(params):
    result = {key: str(params.get(key, ''))[:254] for key in ('search', 'status', 'source', 'from', 'to')}
    if result['status'] not in ('', 'subscribed', 'unsubscribed'):
        result['status'] = ''
    if result['source'] not in ('', *SOURCES):
        result['source'] = ''
    return result


def listing(state, params, start=0, length=25):
    filters = _filters(params)

    def keep(row):
        if filters['status'] and row['status'] != filters['status']:
            return False
        if filters['source'] and row['source'] != filters['source']:
            return False
        if filters['search'] and filters['search'].lower() not in row['email']:
            return False
        day = row['date'][:10]
        return not (filters['from'] and day < filters['from']) and not (filters['to'] and day > filters['to'])

    matches = [row for row in state['NEWSLETTER_ROWS'] if keep(row)]
    length = max(1, min(500, length))
    page = matches[(max(0, start) // length) * length:][:length]
    return {'data': [{**row, 'sourceLabel': SOURCES[row['source']], 'dateLabel': _label(row['date'])} for row in page],
            'recordsTotal': len(matches), 'recordsFiltered': len(matches), 'filters': filters, 'importing': False,
            'exportUrl': '/wp-admin/admin-post.php?action=triplan_cold_leads_export&_wpnonce=LOCAL-SYNTHETIC-TEST-ONLY'}


def unsubscribe(state, subscriber_id):
    row = next((item for item in state['NEWSLETTER_ROWS'] if item['id'] == subscriber_id), None)
    if not row:
        raise state['PreviewError'](FAILED, 422)
    # As ColdLeadStore::unsubscribe(): every record of the address.
    for item in state['NEWSLETTER_ROWS']:
        if item['email'] == row['email']:
            item['status'] = 'unsubscribed'
    return {'id': subscriber_id, 'message': UNSUBSCRIBED}


def handle(handler, params, state):
    if params.get('action') != 'triplan_next_newsletter':
        return False
    seed(state)
    error = state['PreviewError']
    operation = params.get('operation', 'list')
    if operation == 'list':
        try:
            start, length = int(params.get('start') or 0), int(params.get('length') or 25)
        except ValueError as exception:
            raise error('Demande invalide.', 422) from exception
        handler.send_json(listing(state, params, start, length))
        return True
    if operation != 'unsubscribe':
        raise error('Action inconnue.', 422)
    if handler.command != 'POST':
        raise error('Test local : utiliser POST pour les modifications fictives.', 405)
    try:
        subscriber_id = int(params.get('subscriber_id') or 0)
    except ValueError as exception:
        raise error(FAILED, 422) from exception
    if subscriber_id <= 0:
        raise error(FAILED, 422)
    handler.send_json(unsubscribe(state, subscriber_id))
    return True
