"""In-memory team evaluations (#647, #648) for the loopback CRM Next preview. Synthetic data only; no network or WordPress writes.

Shapes follow CrmNextTeamEvaluation::form() for the read and TeamEvaluations::submit() for the answer.
7701 is pending, 7702 already submitted, 7703 gains a provider at its first submit (the server's 409), others are refused.
The office list (#648) follows TeamEvaluations::request() list, moderate and delete over TeamEvaluations::present() rows:
7711 and 7712 wait on the ended edition 3006 for the resend fixture's members 8001 and 8003, 7713 to 7715 are answered.
"""
from copy import deepcopy
import hashlib
import json

FORM = {'title': 'Retour de l’équipe terrain', 'intro': 'Partagez votre retour sur cette édition et ses prestataires confirmés.',
        'footer': 'Vos réponses restent internes à l’équipe Triplan.', 'submitLabel': 'Envoyer mon évaluation',
        'successMessage': 'Merci ! Votre évaluation a bien été enregistrée.',
        'questions': [
            {'name': 'team_score', 'label': 'Note globale de l’édition', 'hint': '', 'type': 'rating', 'required': True, 'scope': 'general'},
            {'name': 'team_notes', 'label': 'Commentaire sur l’édition', 'hint': 'Organisation, groupe, imprévus.', 'type': 'text', 'required': False, 'scope': 'general'},
            {'name': 'provider_score', 'label': 'Note du prestataire', 'hint': '', 'type': 'rating', 'required': True, 'scope': 'provider'},
            {'name': 'provider_notes', 'label': 'Commentaire', 'hint': '', 'type': 'text', 'required': False, 'scope': 'provider'},
            {'name': 'driver_score', 'label': 'Note du chauffeur', 'hint': '', 'type': 'rating', 'required': True, 'scope': 'driver'},
        ]}
PROVIDERS = [{'id': 8101, 'name': 'Test — Transport Atlas'}, {'id': 8102, 'name': 'Test — Riad Agafay'}]
DRIVERS = [{'key': '8101_5101', 'name': 'Test Chauffeur 01', 'provider': 'Test — Transport Atlas'}]
PARTICIPANTS = [{'id': 1001, 'name': 'Test Contact 01'}, {'id': 1002, 'name': 'Test Contact 02'}, {'id': 1003, 'name': 'Test Contact 03'}]


def seed(state):
    if 'TEAM_EVALUATIONS' in state:
        return
    state['TEAM_EVALUATIONS'] = {
        7701: {'edition': 'Test — Agafay · 28/11/2026', 'state': 'pending', 'providers': deepcopy(PROVIDERS), 'drivers': deepcopy(DRIVERS), 'changed': False},
        7702: {'edition': 'Test — Ifrane · 21/11/2026', 'state': 'submitted', 'providers': deepcopy(PROVIDERS), 'drivers': [], 'changed': False},
        7703: {'edition': 'Test — Merzouga · 14/11/2026', 'state': 'pending', 'providers': deepcopy(PROVIDERS[:1]), 'drivers': [], 'changed': True},
    }
    state['TEAM_EVALUATION_ANSWERS'] = {}


def form(state, value, preview=False):
    if preview:
        return {'id': 0, 'edition': 'Aperçu d’une édition', 'state': 'pending', 'preview': True, 'form': deepcopy(FORM),
                'providers': [{'id': 1, 'name': 'Prestataire confirmé A'}, {'id': 2, 'name': 'Prestataire confirmé B'}],
                'drivers': [{'key': '1_1', 'name': 'Chauffeur de démonstration', 'provider': 'Transport A'}],
                'participants': [{'id': 1, 'name': 'Participant de démonstration'}]}
    head = str(value or '').split('-', 1)[0]
    item = state['TEAM_EVALUATIONS'].get(int(head)) if head.isdigit() else None
    if not item:
        raise state['PreviewError']('Cette évaluation est réservée au membre affecté à cette édition.', 403)
    done = item['state'] == 'submitted'
    result = {'id': int(head), 'edition': item['edition'], 'state': item['state'], 'preview': False, 'form': deepcopy(FORM),
              'providers': [] if done else deepcopy(item['providers']), 'drivers': [] if done else deepcopy(item['drivers']),
              'participants': [] if done else deepcopy(PARTICIPANTS)}
    if done:
        result['form']['questions'] = []
    return result


def submit(state, identifier, payload):
    error = state['PreviewError']
    item = state['TEAM_EVALUATIONS'].get(identifier)
    if not item:
        raise error('Cette évaluation est réservée au membre affecté à cette édition.', 403)
    if item['state'] == 'submitted':
        return {'id': identifier, 'state': 'submitted'}
    if item['changed']:
        item['changed'] = False
        item['providers'].append({'id': 8103, 'name': 'Test — Guide Toubkal'})
        raise error('Les prestataires de cette édition ont changé. Actualisez le formulaire pour les évaluer.', 409)
    if sorted(map(str, payload.get('providers', {}))) != sorted(str(row['id']) for row in item['providers']):
        raise error('Les prestataires de cette édition ont changé. Actualisez le formulaire pour les évaluer.', 409)
    if sorted(payload.get('drivers', {})) != sorted(row['key'] for row in item['drivers']):
        raise error('Les chauffeurs affectés ont changé. Actualisez le formulaire.', 409)
    scale = {str(number) for number in range(1, 11)}
    if payload.get('answers', {}).get('team_score') not in scale:
        raise error('Merci de répondre : Note globale de l’édition', 422)
    for row in item['providers']:
        if payload['providers'][str(row['id'])].get('provider_score') not in scale:
            raise error('Attribuez une note à ' + row['name'] + '.', 422)
    for row in item['drivers']:
        if payload['drivers'][row['key']].get('driver_score') not in scale:
            raise error('Attribuez une note au chauffeur ' + row['name'] + '.', 422)
    blacklist = payload.get('blacklist') or {}
    if blacklist.get('enabled'):
        if not str(blacklist.get('reason', '')).strip():
            raise error('Indiquez une raison (5 000 caractères maximum) pour la demande de blacklist.', 422)
        leads = blacklist.get('lead_ids') or []
        if not leads or any(lead not in {row['id'] for row in PARTICIPANTS} for lead in leads):
            raise error('Sélectionnez au moins un participant.', 422)
    item['state'] = 'submitted'
    state['TEAM_EVALUATION_ANSWERS'][identifier] = deepcopy(payload)
    return {'id': identifier, 'state': 'submitted'}


OFFICE_FORM = {'questions': [dict(question, enabled=True) for question in FORM['questions']]
                + [{'name': 'retired', 'label': 'Question retirée', 'type': 'text', 'scope': 'general', 'enabled': False}]}
OFFICE_DRIVERS = [{'key': '8101_5101', 'provider_id': 8101, 'contact_id': 5101, 'name': 'Test Chauffeur 01', 'provider': 'Test — Transport Atlas'}]


def _office_row(edition, user, member, state, **data):
    row = {'edition_id': edition, 'user_id': user, 'member': member, 'state': state, 'form': deepcopy(OFFICE_FORM),
           'providers': deepcopy(PROVIDERS), 'drivers': deepcopy(OFFICE_DRIVERS), 'answers': {}, 'provider_answers': {}, 'driver_answers': {},
           'scores': {}, 'driver_scores': {}, 'ignored': False, 'ignored_providers': [], 'ignored_drivers': [], 'submitted_at': 0, 'messages': {}}
    row.update(data)
    return row


def _answered(team, provider, driver, notes, at, **extra):
    return dict(answers={'team_score': str(team), 'team_notes': notes}, scores={'8101': provider[0], '8102': provider[1]},
                provider_answers={'8101': {'provider_score': str(provider[0]), 'provider_notes': 'Test — ponctuel.'},
                                  '8102': {'provider_score': str(provider[1]), 'provider_notes': ''}},
                driver_scores={'8101_5101': driver}, driver_answers={'8101_5101': {'driver_score': str(driver)}}, submitted_at=at, **extra)


def office_seed(state):
    if 'TEAM_EVALUATION_ROWS' in state:
        return
    state['TEAM_EVALUATION_ROWS'] = {
        7711: _office_row(3006, 8001, 'Test — Salma', 'pending', messages={'first': {'phase': 'accepted'}}),
        7712: _office_row(3006, 8003, 'Test — Nadia', 'pending'),
        7713: _office_row(3006, 8002, 'Test — Karim', 'submitted', **_answered(9, (8, 6), 9, 'Test — groupe agréable.', 1793440800)),
        7714: _office_row(3001, 8001, 'Test — Salma', 'submitted', **_answered(7, (7, 4), 8, '', 1795600800, ignored_providers=[8102])),
        7715: _office_row(3002, 8003, 'Test — Nadia', 'submitted', **_answered(3, (3, 2), 2, 'Test — retards répétés.', 1795687200, ignored=True)),
    }


def _edition_label(state, edition):
    row = state.get('EDITIONS', {}).get(edition)
    return f"{row['short_title']} · {row['start'][8:10]}/{row['start'][5:7]}/{row['start'][:4]}" if row else f'Test — Édition #{edition}'


def present(state, identifier):
    row = state['TEAM_EVALUATION_ROWS'].get(identifier)
    if not row or row['state'] == 'deleted':
        raise state['PreviewError']('Évaluation introuvable.', 404)
    data = {key: deepcopy(value) for key, value in row.items() if key not in ('edition_id', 'user_id', 'member')}
    version = hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
    return {'id': identifier, 'edition_id': row['edition_id'], 'edition': _edition_label(state, row['edition_id']), 'member': row['member'],
            'user_id': row['user_id'], 'version': version, 'url': f'http://127.0.0.1/CRM/team-evaluation?evaluation_id={identifier}-test', **data}


def office(handler, params, state, operation):
    error = state['PreviewError']
    office_seed(state)
    if operation == 'list':
        rows = [present(state, key) for key in sorted(state['TEAM_EVALUATION_ROWS'], reverse=True) if state['TEAM_EVALUATION_ROWS'][key]['state'] != 'deleted']
        handler.send_json({'rows': rows, 'can_moderate': True})
        return
    if handler.command != 'POST':
        raise error('Test local : utiliser POST pour les modifications fictives.', 405)
    identifier, payload = int(params.get('id') or 0), json.loads(params.get('payload') or '{}')
    row = state['TEAM_EVALUATION_ROWS'].get(identifier)
    if operation == 'delete':
        if row and row['state'] == 'deleted':
            handler.send_json({'deleted': True})
            return
        if present(state, identifier)['version'] != str(payload.get('version', '')):
            raise error('Cette évaluation a changé. Actualisez la liste.', 409)
        row['state'] = 'deleted'
        handler.send_json({'deleted': True})
        return
    current = present(state, identifier)
    if row['state'] != 'submitted':
        raise error('Cette évaluation n’a pas encore été remplie.', 409)
    if current['version'] != str(payload.get('version', '')):
        raise error('Cette évaluation a changé. Rechargez-la.', 409)
    providers = sorted({int(value) for value in payload.get('ignored_providers') or []})
    if set(providers) - {item['id'] for item in row['providers']}:
        raise error('Prestataire invalide.', 422)
    drivers = sorted({str(value) for value in payload.get('ignored_drivers') or []})
    if set(drivers) - {item['key'] for item in row['drivers']}:
        raise error('Chauffeur invalide.', 422)
    row.update(ignored=bool(payload.get('ignored')), ignored_providers=providers, ignored_drivers=drivers)
    handler.send_json(present(state, identifier))


def handle(handler, params, state):
    action = params.get('action')
    if action not in ('triplan_next_team_evaluation', 'triplan_team_evaluations'):
        return False
    seed(state)
    error = state['PreviewError']
    operation = params.get('operation', '')
    if action == 'triplan_team_evaluations' and operation in ('list', 'moderate', 'delete'):
        office(handler, params, state, operation)
        return True
    if action == 'triplan_next_team_evaluation':
        if operation != 'read':
            raise error('Action inconnue.', 422)
        handler.send_json(form(state, params.get('id', ''), params.get('preview') == '1'))
        return True
    if operation != 'submit':
        raise error('Test local : seul l’envoi d’une évaluation est simulé.', 422)
    if handler.command != 'POST':
        raise error('Test local : utiliser POST pour les modifications fictives.', 405)
    payload = json.loads(params.get('payload') or '{}')
    if not isinstance(payload, dict):
        raise error('Réponses invalides.', 422)
    handler.send_json(submit(state, int(params.get('id') or 0), payload))
    return True
