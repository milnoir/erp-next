"""In-memory « Sources explicites » (#635) and « Migrations & corrections techniques » (#668) for the loopback CRM Next
preview. Synthetic data only; no network or WordPress writes.

Shapes follow the classic handlers the pages call unchanged:
- data_recovery_explicit_sources (LeadExplicitSourceRecovery::ajax, LeadExplicitSourceHistory): list, preview, apply in
  batches, history (20 per page), history_details (50 per page), restore_preview, restore.
- data_recovery_evaluation_destinations / _editions (inspect, analyse) and data_recovery_evaluation_migration (inspect,
  analyse, correct, apply in batches of 20) for the historical evaluations. The preview discards uploaded file contents
  (it only sees their names and sizes), so each stage answers from its own synthetic report; reports are tiny real
  .xlsx files.
- data_recovery_edition_accommodation (catalog, dry, apply in batches of 10), data_recovery_lead_phones_* (dry in
  batches, export, apply) and data_recovery_contacts_* (dry, apply).
"""
import base64
import copy
import hashlib
import io
import json
import time
import uuid
import zipfile

ME = {'id': 999999, 'name': 'Test Agent'}
POST_ONLY = 'Test local : utiliser POST pour les modifications fictives.'
READS = {'list', 'preview', 'history', 'history_details', 'restore_preview', 'inspect', 'analyse', 'correct', 'catalog', 'dry'}


def xlsx(rows):
    """A minimal, valid one-sheet workbook (inline strings), base64-encoded like the classic reports."""
    def cell(value):
        text = str(value).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
        return f'<c t="inlineStr"><is><t>{text}</t></is></c>'
    sheet = ''.join(f'<row r="{index + 1}">' + ''.join(cell(value) for value in row) + '</row>' for index, row in enumerate(rows))
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as archive:
        archive.writestr('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                         '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
                         '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                         '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')
        archive.writestr('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                         '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        archive.writestr('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                         'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Rapport" sheetId="1" r:id="rId1"/></sheets></workbook>')
        archive.writestr('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                         '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
        archive.writestr('xl/worksheets/sheet1.xml', '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                         f'<sheetData>{sheet}</sheetData></worksheet>')
    return base64.b64encode(buffer.getvalue()).decode('ascii')


def at(offset=0):
    return time.strftime('%Y-%m-%dT%H:%M:%S+00:00', time.gmtime(1796600000 + offset))


def key(value):
    return hashlib.sha256(value.encode('utf-8')).hexdigest()


def sign(plan):
    return hashlib.sha256(('preview:' + plan).encode('utf-8')).hexdigest()


def seed(state):
    if 'DATA_RECOVERY' in state:
        return
    sources = {}
    values = [('Facebook', 14), ('facebook', 6), ('FB', 3), ('Instagram', 9), ('instagram ', 2), ('Bouche à oreille', 5), ('Bouche a oreille', 2),
              ('Google', 4), ('Salon <test>', 1)]
    lead = 7000
    for value, count in values:
        for _ in range(count):
            lead += 1
            sources[lead] = value
    for _ in range(4):
        lead += 1
        sources[lead] = ''
    history = []
    for index in range(23):
        batch = f'test-batch-{index:02d}'
        rows = [{'lead_id': 7900 + index * 3 + offset, 'before': ['Facebook ads' if offset else 'facebook ads'], 'after': 'Facebook', 'at': at(-86400 * (index + 1)),
                 'restored': ({'at': at(-3600 * index), 'actor': ME} if (index == 1 or (index == 2 and offset == 0)) else None)} for offset in range(3)]
        history.append({'id': batch, 'at': at(-86400 * (index + 1)), 'actor': ME if index % 2 else {'id': 8002, 'name': 'Test Collègue'}, 'target': 'Facebook', 'rows': rows})
    # One merge with more leads than a page of details (50).
    history[0]['rows'] = [{'lead_id': 8100 + offset, 'before': ['Insta'], 'after': 'Instagram', 'at': at(-3600), 'restored': None} for offset in range(57)]
    history[0]['target'] = 'Instagram'
    state['DATA_RECOVERY'] = {'sources': sources, 'history': history, 'plans': {}, 'evaluations': {}, 'accommodation': {'linked': set()}}


# ── Sources explicites ──
def catalog(data):
    groups = {}
    for value in data['sources'].values():
        if value.strip() == '':
            continue
        group = groups.setdefault(key(value), {'id': key(value), 'value': value, 'count': 0})
        group['count'] += 1
    rows = sorted(groups.values(), key=lambda group: (-group['count'], group['value']))
    return {'groups': rows, 'total': len(data['sources']), 'missing': sum(1 for value in data['sources'].values() if value.strip() == '')}


def explicit_sources(handler, params, data, error):
    mode = params.get('mode', '')
    if mode == 'list':
        return catalog(data)
    if mode == 'preview':
        try:
            selected = json.loads(params.get('sources') or '[]')
        except ValueError:
            raise error('Sélection invalide.')
        target = (params.get('target') or '').strip()
        if not target or len(target) > 255 or '<' in target:
            raise error('Saisissez une source de destination en texte simple (255 caractères maximum).')
        if not selected:
            raise error('Sélectionnez au moins une source à fusionner.')
        groups, rows, found = {}, [], set()
        for lead_id, value in data['sources'].items():
            if key(value) in selected and value.strip():
                found.add(key(value))
                if value == target:
                    continue
                rows.append(lead_id)
                groups.setdefault(key(value), {'value': value, 'count': 0})['count'] += 1
        if set(selected) - found:
            raise error('Une source sélectionnée n’existe plus. Actualisez la liste.')
        if not rows:
            raise error('Choisissez une source différente de la destination.')
        destination = sum(1 for value in data['sources'].values() if value == target)
        plan = json.dumps({'kind': 'merge', 'batch': str(uuid.uuid4()), 'target': target, 'rows': rows, 'before': {lead: data['sources'][lead] for lead in rows}})
        return {'plan': plan, 'signature': sign(plan), 'sources': list(groups.values()), 'target': target, 'affected': len(rows),
                'destination_count': destination, 'after_count': destination + len(rows)}
    if mode in ('apply', 'restore'):
        if params.get('confirmed') != '1':
            raise error('Vérifiez le récapitulatif avant d’appliquer la fusion.')
        plan_json = params.get('plan') or ''
        if sign(plan_json) != params.get('signature'):
            raise error('Récapitulatif invalide. Relancez la prévisualisation.')
        plan, cursor = json.loads(plan_json), int(params.get('cursor') or 0)
        chunk = plan['rows'][cursor:cursor + 4]
        updated = unchanged = skipped = 0
        skipped_ids = []
        if mode == 'apply':
            batch = next((item for item in data['history'] if item['id'] == plan['batch']), None)
            if not batch:
                batch = {'id': plan['batch'], 'at': at(), 'actor': ME, 'target': plan['target'], 'rows': []}
                data['history'].insert(0, batch)
            for lead in chunk:
                if data['sources'].get(lead) == plan['target']:
                    unchanged += 1
                    continue
                batch['rows'].append({'lead_id': lead, 'before': [data['sources'][lead]], 'after': plan['target'], 'at': at(), 'restored': None})
                data['sources'][lead] = plan['target']
                updated += 1
        else:
            batch = next(item for item in data['history'] if item['id'] == plan['batch'])
            for lead in chunk:
                row = next(row for row in batch['rows'] if row['lead_id'] == lead)
                row['restored'] = {'at': at(), 'actor': ME}
                if lead in data['sources']:
                    data['sources'][lead] = row['before'][0]
                updated += 1
        cursor += len(chunk)
        return {'updated': updated, 'unchanged': unchanged, 'skipped': skipped, 'skipped_ids': skipped_ids, 'cursor': cursor,
                'total': len(plan['rows']), 'complete': cursor >= len(plan['rows'])}
    if mode == 'history':
        status, search = params.get('status', ''), (params.get('search') or '').strip().lower()
        if status not in ('', 'active', 'partial', 'restored'):
            raise error('Filtres d’historique invalides.')
        items = []
        for batch in data['history']:
            if not batch['rows']:
                continue
            restored = sum(1 for row in batch['rows'] if row['restored'])
            state = 'active' if restored == 0 else 'restored' if restored == len(batch['rows']) else 'partial'
            if status and status != state:
                continue
            haystack = ' '.join([batch['target'], batch['actor']['name']] + [value for row in batch['rows'] for value in row['before']] + [str(row['lead_id']) for row in batch['rows']]).lower()
            if search and search not in haystack:
                continue
            counts = {}
            for row in batch['rows']:
                counts[row['before'][0]] = counts.get(row['before'][0], 0) + 1
            items.append({'id': batch['id'], 'at': batch['at'], 'actor': batch['actor'], 'target': batch['target'],
                          'sources': [{'value': value, 'count': count} for value, count in sorted(counts.items(), key=lambda item: -item[1])],
                          'affected': len(batch['rows']), 'restored': restored})
        pages = (len(items) + 19) // 20
        page = min(max(1, int(params.get('page') or 1)), max(1, pages))
        return {'items': items[(page - 1) * 20:page * 20], 'total': len(items), 'page': page, 'pages': pages}
    if mode in ('history_details', 'restore_preview'):
        batch = next((item for item in data['history'] if item['id'] == params.get('batch')), None)
        if not batch:
            raise error('Fusion introuvable.')
        if mode == 'history_details':
            pages = (len(batch['rows']) + 49) // 50
            page = min(max(1, int(params.get('page') or 1)), pages)
            return {'items': batch['rows'][(page - 1) * 50:page * 50], 'total': len(batch['rows']), 'page': page, 'pages': pages}
        eligible, skipped, restored = [], [], 0
        for row in batch['rows']:
            if row['restored']:
                restored += 1
            elif data['sources'].get(row['lead_id'], row['after']) != row['after']:
                skipped.append(row['lead_id'])
            else:
                eligible.append(row['lead_id'])
        plan = json.dumps({'kind': 'restore', 'batch': batch['id'], 'rows': eligible})
        return {'plan': plan, 'signature': sign(plan), 'affected': len(eligible), 'skipped': len(skipped), 'skipped_ids': skipped, 'restored': restored, 'total': len(batch['rows'])}
    raise error('Action inconnue.')


# ── Évaluations historiques ──
SHEETS = [{'index': 0, 'name': 'Réponses au formulaire 1', 'columns': [{'index': 0, 'label': 'A · Horodateur'}, {'index': 1, 'label': 'B · Nom du voyage'},
                                                                      {'index': 2, 'label': 'C · Date de départ'}, {'index': 3, 'label': 'D · Accompagnateur'}],
           'suggested_column': 1, 'suggested_date_column': 2},
          {'index': 1, 'name': 'Feuille 2', 'columns': [{'index': 0, 'label': 'A · Notes'}], 'suggested_column': 0, 'suggested_date_column': 0}]


def report(name, mappings, summary, message, **extra):
    rows = [list(mappings[0].keys())] + [[str(value) for value in row.values()] for row in mappings] if mappings else [['vide']]
    return {'xlsx': xlsx(rows), 'filename': name, 'summary': summary, 'mappings': mappings, 'message': message, **extra}


def require_file(params, error):
    files = params.get('__files') or []
    if not files or not files[0]['name'].lower().endswith('.xlsx'):
        raise error('Choisissez un fichier Excel .xlsx de 5 Mo maximum.')


def destinations(params, error):
    require_file(params, error)
    if params.get('mode') == 'inspect':
        return {'sheets': SHEETS, 'report': False}
    mappings = [
        {'state': 'matched', 'original_short_name': 'Merzouga', 'corrected_short_name': 'Merzouga', 'responses': 18, 'result': 'Destination trouvée · #5101', 'suggestions': ''},
        {'state': 'missing', 'original_short_name': 'Chefchaouen ', 'corrected_short_name': '', 'responses': 6, 'result': 'Nom à corriger', 'suggestions': 'Chefchaouen (#5102) · Chaouen Express (#5108)'},
        {'state': 'ambiguous', 'original_short_name': 'Ifrane', 'corrected_short_name': 'Ifrane', 'responses': 4, 'result': '2 destinations portent ce nom', 'suggestions': 'Ifrane (#5103) · Ifrane (#5109, brouillon)'},
        {'state': 'blank', 'original_short_name': '', 'response_reference': 'R-0042', 'corrected_short_name': '', 'responses': 1, 'result': 'Nom vide', 'suggestions': ''},
    ]
    return report('evaluations-noms-voyages.xlsx', mappings, {'responses': 29, 'names': 4, 'matched_names': 1, 'unresolved_names': 3, 'unresolved_responses': 11},
                  '29 réponses analysées : 3 noms à vérifier.')


def editions(params, error):
    require_file(params, error)
    if params.get('mode') == 'inspect':
        return {'raw': True, 'sheets': SHEETS, 'responses': 29, 'report': False}
    return editions_report({})


def editions_report(corrections):
    mappings = [
        {'mapping_id': 'm1', 'state': 'matched', 'corrected_short_name': 'Merzouga', 'corrected_departure_date': '2026-03-14', 'original_departure_date': '14/03/2026',
         'responses': 18, 'result': 'Édition trouvée', 'edition_id': 6201, 'choices': [], 'trip_choices': []},
        {'mapping_id': 'm2', 'state': 'missing', 'corrected_short_name': 'Chefchaouen', 'corrected_departure_date': '2026-04-02', 'original_departure_date': '02/04/2026',
         'responses': 6, 'result': 'Aucune édition à cette date', 'edition_id': 0,
         'choices': [{'value': '2026-04-03', 'label': '03/04/2026 (+1 j)'}, {'value': '2026-03-27', 'label': '27/03/2026 (−6 j)'}],
         'trip_choices': [{'value': 'Chefchaouen Express', 'label': 'Chefchaouen Express'}]},
        {'mapping_id': 'm3', 'state': 'invalid_date', 'corrected_short_name': 'Ifrane', 'corrected_departure_date': '', 'original_departure_date': '',
         'responses': 1, 'result': 'Date à corriger', 'edition_id': 0, 'choices': [], 'trip_choices': []},
    ]
    for row in mappings:
        date, trip = corrections.get('edition_date:' + row['mapping_id']), corrections.get('edition_trip:' + row['mapping_id'])
        if date is not None or trip is not None:
            row.update({'corrected_departure_date': date if date is not None else row['corrected_departure_date'], 'corrected_short_name': trip if trip is not None else row['corrected_short_name'],
                        'state': 'matched', 'result': 'Édition trouvée après correction', 'edition_id': 6203, 'choices': [], 'trip_choices': []})
    unresolved = [row for row in mappings if row['state'] != 'matched']
    summary = {'responses': 25, 'groups': 3, 'matched': 3 - len(unresolved), 'missing': sum(1 for row in unresolved if row['state'] == 'missing'), 'ambiguous': 0,
               'invalid_date': sum(1 for row in unresolved if row['state'] == 'invalid_date'), 'destination_unresolved': 0, 'unresolved_responses': sum(row['responses'] for row in unresolved)}
    message = f'25 réponses : {len(unresolved)} groupe(s) à vérifier.' if unresolved else '25 réponses : toutes les éditions sont reconnues.'
    return report('evaluations-editions.xlsx', mappings, summary, message, catalog_invalid=1)


def stage_report(stage, corrections=None):
    corrections = corrections or {}
    def fixed(kind, mapping_id, row, field):
        value = corrections.get(f'{kind}:{mapping_id}')
        if value is not None:
            row[field] = value
            row['result'] = 'Correction vérifiée'
        return row
    if stage == 'guides':
        mappings = [fixed('guide_name', 'g1', {'mapping_id': 'g1', 'original_name': 'Test Karim', 'corrected_names': 'Test Karim', 'responses': 12, 'result': 'Reconnu', 'guide_ids': '41', 'choices': []}, 'corrected_names'),
                    fixed('guide_name', 'g2', {'mapping_id': 'g2', 'original_name': 'Test Salma, Test Yassine', 'corrected_names': 'Test Salma, Test Yasine', 'responses': 5, 'result': '1 nom à corriger', 'guide_ids': '42',
                                               'choices': [{'part': 1, 'replacement': 'Test Yassine', 'value': 'Test Salma; Test Yassine', 'label': 'Test Yassine (#43)'}]}, 'corrected_names')]
        assignments = [{'edition_id': 6201, 'short_name': 'Merzouga', 'departure_date': '2026-03-14', 'current_names': '—', 'suggested_names': 'Test Karim', 'suggested_guide_ids': '41',
                        'responses': 12, 'existing_evaluations': 0, 'result': 'À valider', 'approved_guide_ids': corrections.get('guide_assignment:6201', ''), 'unresolved': False}]
        resolved = all(row['result'] != '1 nom à corriger' for row in mappings)
        return report('evaluations-accompagnateurs.xlsx', mappings, {'responses': 17, 'names': 2, 'unresolved_names_responses': 0 if resolved else 5, 'pending_assignments': 0 if assignments[0]['approved_guide_ids'] else 1},
                      'Accompagnateurs vérifiés.' if resolved else '1 nom reste à corriger.', assignments=assignments, ready=resolved, blockers=[] if resolved else ['Corrigez les noms non reconnus.'])
    if stage == 'questions':
        options = [{'value': 'q_overall', 'label': 'Note globale du voyage'}, {'value': 'q_guide', 'label': 'Note de l’accompagnateur'}, {'value': 'q_comment', 'label': 'Commentaire libre'}]
        mappings = [fixed('question', 4, {'column': 4, 'excel_question': 'Votre note globale', 'crm_question': 'Note globale du voyage', 'crm_field': 'q_overall', 'answer_type': 'Note 1–5', 'invalid_answers': 0, 'result': 'Associée',
                                          'choices': [{'value': 'q_overall', 'label': 'Note globale du voyage'}]}, 'crm_field'),
                    fixed('question', 5, {'column': 5, 'excel_question': 'Un mot pour l’équipe ?', 'crm_question': '', 'crm_field': '', 'answer_type': 'Texte', 'invalid_answers': 0, 'result': 'À associer',
                                          'choices': [{'value': 'q_comment', 'label': 'Commentaire libre'}]}, 'crm_field')]
        return report('evaluations-questions.xlsx', mappings, {'questions': 2, 'mapping_blockers': 0 if mappings[1]['crm_field'] else 1, 'invalid_responses': 0, 'ignored_columns': 1 if mappings[1]['crm_field'] == '@ignore' else 0},
                      'Questions vérifiées.', question_options=options, ready=bool(mappings[1]['crm_field']))
    if stage == 'import':
        mappings = [{'reference': f'R-{index:04d}', 'decision': 'include', 'short_name': 'Merzouga' if index % 3 else 'Chefchaouen', 'departure_date': '2026-03-14',
                     'edition_id': 6201 if index % 3 else 0, 'guide_ids': '41', 'result': 'À créer'} for index in range(1, 46)]
        mappings.append({'reference': 'R-0099', 'decision': '', 'short_name': 'Ifrane', 'departure_date': '', 'edition_id': 0, 'guide_ids': '', 'result': 'Bloquée : date manquante'})
        return report('evaluations-import.xlsx', mappings, {'responses': 46, 'to_create': 45, 'unlinked_to_create': 15, 'already_imported': 0, 'excluded': 0, 'blocked': 1},
                      'Plan final prêt : 45 évaluations à créer.', ready=True, plan=json.dumps({'stage': 'import', 'rows': [row['reference'] for row in mappings[:45]]}))
    mappings = [{'mapping_id': f'e{index}', 'short_name': 'Merzouga', 'departure_date': f'2026-0{index}-14', 'edition_id': 6200 + index, 'current_names': '—' if index > 1 else 'Test Karim',
                 'suggested_names': 'Test Karim', 'approved_names': 'Test Karim', 'approved_guide_ids': corrections.get(f'edition_assignment:e{index}', '41'), 'decision': corrections.get(f'edition_decision:e{index}', 'include'),
                 'responses': 4, 'result': 'Déjà correcte' if index == 1 else 'À corriger', 'choices': [{'value': '41', 'label': 'Test Karim (#41)'}]} for index in range(1, 4)]
    return report('editions-accompagnateurs.xlsx', mappings, {'editions': 3, 'to_update': 2, 'unchanged': 1, 'blocked': 0, 'excluded': 0, 'ignored_responses': 0},
                  'Corrections prêtes : 2 éditions.', ready=True, plan=json.dumps({'stage': 'assignments', 'rows': ['edition-6202', 'edition-6203']}))


def migration(params, data, error):
    stage, mode = params.get('stage', ''), params.get('mode', '')
    # The editions step verifies its in-page corrections here too (LegacyEvaluationMigration: correct + editions).
    if stage not in ('guides', 'questions', 'import', 'assignments') and not (mode == 'correct' and stage == 'editions'):
        raise error('Étape inconnue.')
    if mode == 'apply':
        if params.get('confirmed') != '1' or sign(params.get('plan') or '') != params.get('signature'):
            raise error('Plan invalide. Relancez le DRY.')
        rows, cursor = json.loads(params['plan'])['rows'], int(params.get('cursor') or 0)
        chunk = rows[cursor:cursor + 20]
        if stage == 'assignments':
            results = [{'reference': ref, 'status': 'updated', 'edition_id': ref.split('-')[1], 'before_names': '—', 'after_names': 'Test Karim', 'before_guide_ids': '', 'after_guide_ids': '41'} for ref in chunk]
        else:
            results = [{'reference': ref, 'status': 'created', 'evaluation_id': 9100 + cursor + index, 'edition_id': 6201} for index, ref in enumerate(chunk)]
        cursor += len(chunk)
        return {'results': results, 'cursor': cursor, 'complete': cursor >= len(rows)}
    require_file(params, error)
    if mode == 'inspect':
        return {'responses': 46, 'columns': SHEETS[0]['columns'], 'suggested_column': 3, 'timezone': 'Africa/Casablanca', 'locked_column': False}
    corrections = data['evaluations'].setdefault(stage, {})
    if mode == 'analyse':
        corrections.clear()
    elif mode == 'correct':
        try:
            changes = json.loads(params.get('changes') or '[]')
        except ValueError:
            raise error('Corrections invalides.')
        for change in changes:
            corrections[f'{change["kind"]}:{change["id"]}'] = change['value']
    else:
        raise error('Action inconnue.')
    result = editions_report(corrections) if stage == 'editions' else stage_report(stage, corrections)
    if result.get('plan'):
        result['signature'] = sign(result['plan'])
    return result


# ── Hébergements des éditions ──
DESTINATIONS = [{'id': 5101, 'name': 'Merzouga'}, {'id': 5102, 'name': 'Chefchaouen'}]
PROVIDERS = {5101: [{'id': 8301, 'name': 'Test Kasbah Erg', 'default': True, 'active': True, 'applicable': True},
                    {'id': 8302, 'name': 'Test Bivouac Dunes', 'default': False, 'active': False, 'applicable': True}],
             5102: [{'id': 8303, 'name': 'Test Riad Bleu', 'default': True, 'active': True, 'applicable': False}]}


def accommodation(params, data, error):
    try:
        values = json.loads(params.get('input') or '{}')
    except ValueError:
        raise error('Paramètres invalides.')
    mode = params.get('mode', '')
    if mode == 'catalog':
        return {'destinations': DESTINATIONS, 'providers': PROVIDERS.get(int(values.get('destination') or 0), [])}
    if mode == 'dry':
        destination, provider = int(values.get('destination') or 0), int(values.get('provider') or 0)
        provider_row = next((row for row in PROVIDERS.get(destination, []) if row['id'] == provider), None)
        if not provider_row or values.get('status') not in ('Non traité', 'En cours', 'Traité'):
            raise error('Choisissez une destination, un hébergement et un statut.')
        rows = []
        for index in range(32):
            edition = 6300 + index
            state = 'occupied' if index % 9 == 4 or edition in data['accommodation']['linked'] else 'canceled' if index == 7 else 'ready'
            rows.append({'id': edition, 'name': f'{next(row["name"] for row in DESTINATIONS if row["id"] == destination)} · groupe {index + 1}', 'date': f'2026-{(index % 12) + 1:02d}-{(index % 27) + 1:02d}',
                         'state': state, 'message': {'ready': 'Prête', 'occupied': 'Hébergement déjà lié', 'canceled': 'Édition annulée'}[state]})
        summary = {state: sum(1 for row in rows if row['state'] == state) for state in ('ready', 'occupied', 'canceled', 'invalid', 'filtered')}
        link = {'status': values['status'], 'capacity': values.get('capacity', ''), 'cost': values.get('cost', ''), 'perPerson': bool(values.get('perPerson'))}
        plan = json.dumps({'provider': provider, 'rows': [row['id'] for row in rows if row['state'] == 'ready']})
        return {'rows': rows, 'summary': summary, 'link': link, 'providerName': provider_row['name'], 'plan': plan, 'signature': sign(plan)}
    if mode == 'apply':
        if values.get('confirmed') is not True or sign(values.get('plan') or '') != values.get('signature'):
            raise error('Plan invalide. Relancez le DRY.')
        selected, cursor = [int(item) for item in values.get('selected') or []], int(values.get('cursor') or 0)
        chunk = selected[cursor:cursor + 10]
        results = []
        for edition in chunk:
            if edition in data['accommodation']['linked']:
                results.append({'id': edition, 'state': 'unchanged', 'message': 'Déjà appliqué dans ce Recovery'})
            else:
                data['accommodation']['linked'].add(edition)
                results.append({'id': edition, 'state': 'updated', 'message': 'Hébergement ajouté'})
        cursor += len(chunk)
        return {'rows': results, 'cursor': cursor, 'total': len(selected), 'complete': cursor >= len(selected)}
    raise error('Action inconnue.')


# ── Téléphones et statuts des contacts ──
def lead_phones(action, params, error):
    if action.endswith('_dry'):
        cursor = int(params.get('cursor') or 0)
        rows = [{'lead_id': 7400 + cursor * 3 + index, 'original_phone': '+212212612' + f'{345670 + index}', 'corrected_phone': '612' + f'{345670 + index}', 'corrected_code': '+212'} for index in range(3)]
        return {'cursor': cursor + 1, 'until': 7600, 'done': cursor >= 1, 'summary': {'scanned': 250, 'flagged': 3, 'suggested': 2, 'manual': 1}, 'rows': rows}
    if action.endswith('_export'):
        try:
            rows = json.loads(params.get('rows') or '[]')
        except ValueError:
            raise error('Rapport invalide.')
        table = [['lead_id', 'original_phone', 'corrected_phone', 'corrected_code']] + [[row['lead_id'], row['original_phone'], row['corrected_phone'], row['corrected_code']] for row in rows]
        return {'xlsx': xlsx(table), 'filename': 'leads-telephones-dry.xlsx'}
    if not (params.get('__files') or params.get('csv')):
        raise error('Choisissez le fichier corrigé.')
    table = [['lead_id', 'resultat'], ['7400', 'corrigé'], ['7401', 'corrigé'], ['7402', 'ignoré']]
    return {'summary': {'updated': 2, 'unchanged': 0, 'skipped': 1, 'invalid': 0}, 'message': 'Test local : 2 leads corrigés, 1 ignoré.', 'xlsx': xlsx(table), 'filename': 'leads-telephones-resultats.xlsx'}


def contacts(action, params, error):
    if action.endswith('_dry'):
        csv = 'contact_id,email_verified,predicted_status\n4101,1,client\n4102,0,interesse\n4103,0,nouveau\n'
        return {'summary': {'scanned': 3, 'flagged': 3}, 'filename': 'contacts-statuts-dry.csv', 'csv': csv}
    if not (params.get('csv') or '').strip():
        raise error('CSV vide.')
    lines = [line for line in params['csv'].splitlines()[1:] if line.strip()]
    return {'message': f'Test local : {len(lines)} contact(s) mis à jour.', 'summary': {'updated': len(lines), 'unchanged': 0}}


def handle(handler, params, state):
    action = params.get('action', '')
    if not action.startswith('data_recovery_') or action == 'data_recovery_client_duplicates':
        return False
    seed(state)
    error, data, mode = state['PreviewError'], state['DATA_RECOVERY'], params.get('mode', '')
    writes = mode not in READS or action.endswith('_apply') or (action == 'data_recovery_evaluation_migration' and mode == 'apply')
    if writes and handler.command != 'POST':
        raise error(POST_ONLY, 405)
    if action == 'data_recovery_explicit_sources':
        result = explicit_sources(handler, params, data, error)
    elif action == 'data_recovery_evaluation_destinations':
        result = destinations(params, error)
    elif action == 'data_recovery_evaluation_editions':
        result = editions(params, error)
    elif action == 'data_recovery_evaluation_migration':
        result = migration(params, data, error)
    elif action == 'data_recovery_edition_accommodation':
        result = accommodation(params, data, error)
    elif action.startswith('data_recovery_lead_phones_'):
        result = lead_phones(action, params, error)
    elif action.startswith('data_recovery_contacts_'):
        result = contacts(action, params, error)
    else:
        return False
    handler.send_json(copy.deepcopy(result))
    return True
