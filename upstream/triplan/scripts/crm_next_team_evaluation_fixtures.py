"""In-memory team evaluations (#647) for the loopback CRM Next preview. Synthetic data only; no network or WordPress writes.

Shapes follow CrmNextTeamEvaluation::form() for the read and TeamEvaluations::submit() for the answer.
7701 is pending, 7702 already submitted, 7703 gains a provider at its first submit (the server's 409), others are refused.
"""
from copy import deepcopy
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


def handle(handler, params, state):
    action = params.get('action')
    if action not in ('triplan_next_team_evaluation', 'triplan_team_evaluations'):
        return False
    seed(state)
    error = state['PreviewError']
    operation = params.get('operation', '')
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
