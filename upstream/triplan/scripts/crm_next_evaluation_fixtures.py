"""Loopback-only evaluation examples. No WordPress, network or customer writes."""
from copy import deepcopy
from datetime import date, timedelta
from math import sqrt
import json
import unicodedata

SCORES = {
    'score_globale': 'Évaluation globale du voyage', 'score_procedure': 'Procédure de réservation',
    'score_accompagnateur': 'Travail de l’accompagnateur', 'score_transport': 'Qualité du transport',
    'score_food': 'Qualité de la nourriture', 'score_accomodation': 'Choix de l’hébergement',
    'score_recommander': 'Recommanderait Triplan',
}
TEXT = {'notes_procedure': 'Réservation', 'notes_accompagnateur': 'Accompagnateur',
        'pros_trip': 'Points forts', 'cons_trip': 'Améliorations', 'futur_plans': 'Destinations souhaitées'}
MONTHS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']


def seed_evaluations(stores):
    if 'EVALUATIONS' in stores:
        return
    today = date.fromisoformat(stores.get('EVALUATION_TODAY', date.today().isoformat()))
    rows = {}
    trips = stores.get('TRIPS', ['Atlas', 'Désert', 'Littoral'])
    for index in range(28):
        identifier, edition = 120001 + index, 3001 + index % 3
        departure = today - timedelta(days=2 + index % 3 * 7)
        legacy = index % 7 == 0
        row = {'id': identifier, 'title': f'Test évaluation {index + 1}', 'full_name': f'Test Voyageur {index + 1:02}',
               'name': f'Test Voyageur {index + 1:02}', 'lead_id': 1001 + index % 10, 'leadId': 1001 + index % 10,
               'editionId': edition, 'destinationId': 9001 + index % 3, 'destination': 'Test · ' + trips[index % len(trips)],
               'date_key': departure.isoformat(), 'date': f'{departure.day} {MONTHS[departure.month - 1].lower()} {departure.year}',
               'source_label': 'Legacy' if legacy else 'CRM', 'item_type': 'activity' if index == 27 else 'group_trip',
               'item_type_label': 'Activités' if index == 27 else 'Voyages de groupe',
               'edition_link_label': '#' + str(edition), 'accompagnateurs': 'Test Guide Atlas' if index % 3 == 1 else 'Test Guide Nord',
               'guide_id': 502 if index % 3 == 1 else 501, 'ignored': index == 3, 'can_edit': True, 'canEdit': True,
               'canManage': True, 'readOnly': False, 'detailsLoaded': True, 'survey_answers': []}
        for offset, (name, label) in enumerate(SCORES.items()):
            skipped = name in {'score_food', 'score_accomodation'} and index % 4 == 0
            value = '' if skipped else str(5 + (index + offset) % 6)
            row[name] = value
            row['survey_answers'].append({'name': name, 'label': label, 'type': 'rating', 'value': value,
                                          'not_applicable': skipped, 'allow_not_applicable': name in {'score_food', 'score_accomodation'},
                                          'not_applicable_label': 'Non concerné(e)'})
        for name, label in TEXT.items():
            value = 'Test local : commentaire synthétique du voyageur.' if index % 3 else ''
            row[name] = value
            row['survey_answers'].append({'name': name, 'label': label, 'type': 'text', 'value': value,
                                          'not_applicable': False, 'allow_not_applicable': False, 'not_applicable_label': ''})
        rows[identifier] = row
    stores['EVALUATIONS'] = rows
    stores.setdefault('REVISIONS', {}).update({identifier: 1 for identifier in rows})


def _row(identifier, stores):
    row = deepcopy(stores['EVALUATIONS'].get(identifier))
    if row is None:
        raise stores['PreviewError']('Test local : évaluation introuvable.', 404)
    revision = stores['REVISIONS'][identifier]
    row.update(version=f'test-evaluation-{identifier}-{revision}', edit_fingerprint=f'test-evaluation-{identifier}-{revision}',
               revisions={str(identifier): revision}, kpi_status='Ignorée' if row['ignored'] else 'Incluse')
    return row


def _normalize(value):
    return ''.join(character for character in unicodedata.normalize('NFD', str(value).casefold()) if unicodedata.category(character) != 'Mn')


def _listing(params, stores):
    rows = [_row(identifier, stores) for identifier in stores['EVALUATIONS']]
    total = len(rows)
    search = _normalize(params.get('search', '')).strip()
    if search:
        rows = [row for row in rows if search in _normalize(json.dumps(row, ensure_ascii=False))]
    for key, raw in params.items():
        if not key.startswith('col_filter_') or not raw:
            continue
        name = key[len('col_filter_'):]
        criteria = json.loads(raw)
        if criteria.get('type') == 'date-range':
            low, high = criteria.get('start', ''), criteria.get('end', '')
            rows = [row for row in rows if (not low or row.get('date_key', '') >= low) and (not high or row.get('date_key', '') <= high)]
        else:
            values = [_normalize(value) for value in criteria.get('values', [])]
            if criteria.get('type') == 'multi-select':
                rows = [row for row in rows if any(value in [_normalize(part.strip()) for part in str(row.get(name, '')).split(',')] for value in values)]
            else:
                rows = [row for row in rows if any(value in _normalize(row.get(name, '')) for value in values)]
    order = params.get('order_col') or 'id'
    if order == 'date':
        order = 'date_key'
    rows.sort(key=lambda row: (row.get(order) is None, row.get(order, '')), reverse=params.get('order_dir', 'desc').lower() == 'desc')
    start, length = max(0, int(params.get('start', 0))), int(params.get('length', 20))
    return {'rows': rows[start:start + max(1, min(200, length))] if length != -1 else rows[start:], 'total': total, 'filtered': len(rows)}


def _catalog(rows):
    editions = {}
    for row in rows:
        key = row['editionId']
        if key not in editions:
            departure = date.fromisoformat(row['date_key'])
            editions[key] = {'edition': str(key), 'destination': str(row['destinationId']), 'destination_label': row['destination'],
                             'year': str(departure.year), 'month': str(departure.month), 'date': row['date_key'],
                             'edition_label': row['date'] + ' — ' + row['destination'], 'guide': [], 'guide_labels': {}}
        guide = str(row['guide_id'])
        if guide not in editions[key]['guide']:
            editions[key]['guide'].append(guide)
            editions[key]['guide_labels'][guide] = row['accompagnateurs']
    return sorted(editions.values(), key=lambda row: row['date'], reverse=True)


def _report(params, stores):
    source = params.get('source', 'all')
    rows = [row for row in stores['EVALUATIONS'].values() if row['item_type'] == 'group_trip' and not row['ignored']
            and (source == 'all' or row['source_label'].lower() == source)]
    catalog = _catalog(rows)
    selected = catalog
    for key in ('year', 'month', 'guide', 'destination', 'edition'):
        values = [value.strip() for value in str(params.get(key, '')).split(',') if value.strip()]
        if values:
            selected = [row for row in selected if set(values).intersection(row['guide'] if key == 'guide' else [row[key]])]
    editions = {int(row['edition']) for row in selected}
    rows = [row for row in rows if row['editionId'] in editions]
    legacy = sum(row['source_label'] == 'Legacy' for row in rows)
    website = len({row['leadId'] for row in rows if row['source_label'] == 'CRM'})
    travelers = len(editions) * 12
    today = date.fromisoformat(stores.get('EVALUATION_TODAY', date.today().isoformat()))
    result = {'current_period': {'year': str(today.year), 'month': str(today.month)},
              'edition_count': len(editions), 'evaluations_count': len(rows), 'legacy_count': legacy,
              'website_evaluations_count': website, 'completion_rate': None if source == 'legacy' or not travelers else round(100 * website / travelers)}
    if params.get('include_catalog'):
        result['catalog'] = catalog
    if params.get('guides') == '1':
        guides = {}
        for row in rows:
            identifier, score = row['guide_id'], row['score_accompagnateur']
            if not score:
                continue
            group = guides.setdefault(identifier, {'id': identifier, 'label': row['accompagnateurs'], 'scores': {str(n): 0 for n in range(1, 11)}, 'total': 0})
            group['scores'][str(score)] += 1
            group['total'] += 1
        for group in guides.values():
            group['overall'] = round(100 * (group['scores']['9'] + group['scores']['10']) / group['total'])
            n, z = group['total'], 1.959963984540054
            p = (group['scores']['9'] + group['scores']['10']) / n
            group['confidence_score'] = max(0, 100 * (p + z*z/(2*n) - z*sqrt((p*(1-p) + z*z/(4*n))/n)) / (1 + z*z/n))
        result.update(guides=list(guides.values()), unassigned_count=0, shared_guide_count=0)
    else:
        questions, csat = [], {}
        for index, (name, label) in enumerate(SCORES.items(), 1):
            scores = {str(n): 0 for n in range(1, 11)}
            skipped = 0
            for row in rows:
                answer = next(field for field in row['survey_answers'] if field['name'] == name)
                if answer['not_applicable']:
                    skipped += 1
                elif str(answer['value']) in scores:
                    scores[str(answer['value'])] += 1
            questions.append({'id': name, 'label': label, 'scores': scores, 'total': sum(scores.values()), 'not_applicable_count': skipped})
            csat['qst_' + str(index)] = scores
        result.update(questions=questions, csat=csat, leads_count=travelers)
    return result


def handle_evaluations(params, stores):
    seed_evaluations(stores)
    operation = params.get('operation')
    if operation == 'list':
        return _listing(params, stores)
    if operation == 'options':
        return {key: [{'value': value, 'label': value} for value in sorted({row[column] for row in stores['EVALUATIONS'].values()})]
                for key, column in [('destinations', 'destination'), ('accompagnateurs', 'accompagnateurs')]}
    if operation == 'report':
        return _report(params, stores)
    if operation == 'annual':
        year = int(stores.get('EVALUATION_TODAY', date.today().isoformat())[:4])
        evaluations = [sum(not row['ignored'] and row['item_type'] == 'group_trip' and row['date_key'].startswith(f'{year}-{month:02}') for row in stores['EVALUATIONS'].values()) for month in range(1, 13)]
        travelers = [count + 12 if count else 0 for count in evaluations]
        return {'year': year, 'labels': MONTHS, 'rates': [round(100 * n / d, 1) if d else None for n, d in zip(evaluations, travelers)],
                'evaluations': evaluations, 'travelers': travelers}
    identifier = int(params.get('id', 0))
    current = _row(identifier, stores)
    if operation == 'read':
        return current
    if operation != 'save':
        raise stores['PreviewError']('Test local : opération inconnue.', 422)
    patch = json.loads(params.get('patch', '{}'))
    if not isinstance(patch, dict) or set(patch) != {'answers', 'ignored', 'version'} or not isinstance(patch['answers'], dict) or type(patch['ignored']) is not bool:
        raise stores['PreviewError']('Test local : réponses invalides.', 422)
    stores['verify_claims'](params, [identifier])
    if patch['version'] != current['version']:
        raise stores['PreviewError']('Test local : évaluation modifiée, relisez la fiche.', 409)
    row = deepcopy(stores['EVALUATIONS'][identifier])
    fields = {field['name']: field for field in row['survey_answers']}
    for name, value in patch['answers'].items():
        field = fields.get(name)
        if field is None or value is None and not field['allow_not_applicable']:
            raise stores['PreviewError']('Test local : question invalide.', 422)
        if field['type'] == 'rating' and value not in (None, '') and str(value) not in [str(n) for n in range(1, 11)]:
            raise stores['PreviewError']('Test local : note de 1 à 10 attendue.', 422)
        if field['type'] == 'text' and (not isinstance(value, str) or len(value) > 5000):
            raise stores['PreviewError']('Test local : commentaire invalide.', 422)
        field.update(value='' if value is None else value, not_applicable=value is None)
        row[name] = '' if value is None else value
    row['ignored'] = patch['ignored']
    stores['EVALUATIONS'][identifier] = row
    stores['touch']([identifier])
    return _row(identifier, stores)
