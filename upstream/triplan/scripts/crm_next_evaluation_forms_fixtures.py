"""In-memory « Formulaires d’évaluation » (#650) for the loopback CRM Next preview. Synthetic data only.

Shapes follow CrmNextEvaluationForms (triplan_next_evaluation_forms: read) and the classic actions the page saves
through, with their checks: save_evaluation_form (EvaluationForms::save: texts required and bounded, 1 to 40 questions,
41 for group trips, legacy or custom_ identifiers, a question keeps its type, at least one shown, the team form keeps a
required rating per provider and per driver, the revision read must still be current or 409), save_evaluation_type_workflow
(activity, YouVIP, team: templates without points or none, both to enable), save_whatsapp_evaluation_workflow (group
trips: one template with or without points per step) and save_whatsapp_evaluation_schedule (HH:MM). A form title
containing « #echec » makes its save fail with 500. Nothing is sent.
"""
import copy
import datetime
import json
import re

TYPES = [('group_trip', 'Voyages de groupe'), ('activity', 'Activités'), ('youvip', 'YouVIP'), ('product', 'Produits'),
         ('team_building', 'Team Building'), ('team', 'Équipe terrain')]
AUTOMATIC = {'group_trip', 'activity', 'youvip', 'team'}
KPI = {'score_globale': 'Note globale du voyage', 'score_procedure': 'Procédure de réservation', 'score_accompagnateur': 'Travail de l’accompagnateur',
       'score_transport': 'Qualité du transport', 'score_food': 'Qualité de la nourriture', 'score_accomodation': 'Choix d’hébergement',
       'score_recommander': 'Probabilité de recommander'}
TEMPLATES = [('evaluation_request|fr', 'Évaluation voyage', 'fr', 'points'), ('evaluation_rappel|fr', 'Rappel évaluation voyage', 'fr', 'points'),
             ('experience_review|fr', 'Avis sur l’expérience', 'fr', 'no_points'), ('team_review|fr', 'Évaluation équipe terrain', 'fr', 'no_points'),
             ('phone_code|fr', 'Code de vérification', 'fr', 'otp')]
SITE = 'https://staging.triplan.ma'


def _questions(kind):
    noun = {'group_trip': 'voyage', 'activity': 'activité', 'youvip': 'voyage YouVIP', 'product': 'achat', 'team_building': 'Team Building'}[kind]
    rows = [('score_globale', 'rating', 'Comment évaluez-vous globalement votre '+noun+' ?', ''),
            ('score_procedure', 'rating', 'Votre retour d’expérience sur notre procédure de réservation ?', 'Site web, réactivité, confirmation, avance…'),
            ('notes_procedure', 'text', 'Axes / points à améliorer dans le processus de réservation ?', ''),
            ('score_accompagnateur', 'rating', 'Comment appréciez-vous le travail de l’accompagnateur ?', 'Respect du programme, communication, animation, réactivité…'),
            ('notes_accompagnateur', 'text', 'Axes / points à améliorer chez l’accompagnateur ?', ''),
            ('score_transport', 'rating', 'Votre avis sur la qualité du transport ?', 'Propreté, conduite du chauffeur, confort, climatisation…'),
            ('score_accomodation', 'rating', 'Comment jugez-vous notre choix d’hébergement ?', 'Accueil, propreté, confort…'),
            ('score_food', 'rating', 'Que pensez-vous de la qualité de la nourriture proposée ?', 'Délice, goût, variété…'),
            ('pros_trip', 'text', 'Quels étaient les points forts de votre '+noun+' ?', ''),
            ('cons_trip', 'text', 'Quels axes pourraient être améliorés pour rendre votre expérience meilleure ?', ''),
            ('score_recommander', 'rating', 'Quelle est la probabilité que vous recommandiez Triplan ?', 'Compte tenu de votre expérience avec nous'),
            ('futur_plans', 'text', 'Qu’aimeriez-vous découvrir avec Triplan prochainement ?', '')]
    hidden = {'activity': {'score_transport', 'score_accomodation', 'score_food'},
              'product': {'score_accompagnateur', 'notes_accompagnateur', 'score_transport', 'score_accomodation', 'score_food'}}.get(kind, set())
    questions = [{'name': name, 'type': kind_, 'label': label, 'hint': hint, 'required': kind_ == 'rating', 'enabled': name not in hidden,
                  'include_in_kpi': kind_ == 'rating' and name in KPI, 'kpi_label': KPI.get(name, label), 'allow_not_applicable': False,
                  'not_applicable_label': 'Non concerné(e)'} for name, kind_, label, hint in rows]
    if kind == 'group_trip':
        questions.insert(2, {'name': 'custom_prebooking_communication', 'type': 'rating', 'label': 'Comment évaluez-vous la communication avec notre équipe avant votre réservation ?',
                             'hint': '', 'required': True, 'enabled': True, 'include_in_kpi': True, 'kpi_label': 'Communication avant réservation',
                             'allow_not_applicable': True, 'not_applicable_label': 'Je n’ai eu aucun contact avec l’équipe avant ma réservation.'})
    return questions


def defaults(kind):
    if kind == 'team':
        team = [('team_notes', 'text', 'general', 'Comment s’est déroulée cette édition ?', 'Points forts et améliorations.', False),
                ('provider_score', 'rating', 'provider', 'Comment évaluez-vous ce prestataire ?', 'Qualité de service, fiabilité et respect des engagements.', True),
                ('driver_score', 'rating', 'driver', 'Comment évaluez-vous ce chauffeur ?', 'Conduite, ponctualité et relation avec l’équipe.', True),
                ('provider_notes', 'text', 'provider', 'Que souhaitez-vous partager sur ce prestataire ?', '', False)]
        return {'title': 'Retour de l’équipe terrain', 'intro': 'Partagez votre retour sur cette édition et ses prestataires confirmés.',
                'submit_label': 'Envoyer mon évaluation', 'success_message': 'Merci ! Votre évaluation a bien été enregistrée.',
                'footer': 'Vos réponses sont réservées à l’équipe Triplan.', 'revision': 0, 'question_features_version': 1,
                'questions': [{'name': name, 'type': kind_, 'scope': scope, 'label': label, 'hint': hint, 'required': required, 'enabled': True,
                               'include_in_kpi': False, 'kpi_label': label, 'allow_not_applicable': False, 'not_applicable_label': 'Non concerné(e)'}
                              for name, kind_, scope, label, hint, required in team]}
    noun = {'group_trip': 'voyage', 'activity': 'activité', 'youvip': 'voyage YouVIP', 'product': 'achat', 'team_building': 'Team Building'}[kind]
    return {'title': 'Évaluez votre '+noun+' avec Triplan', 'intro': 'Votre retour nous aide à améliorer chaque expérience. Comptez environ 2 minutes.',
            'submit_label': 'Envoyer mon évaluation', 'success_message': 'Merci ! Votre évaluation a bien été enregistrée.',
            'footer': 'Votre évaluation est confidentielle et utilisée pour améliorer nos expériences.', 'questions': _questions(kind),
            'revision': 3 if kind == 'group_trip' else 0, 'question_features_version': 1}


def seed(state):
    if 'evaluation_forms' in state:
        return
    state['evaluation_forms'] = {
        'forms': {key: defaults(key) for key, _ in TYPES},
        'workflow': {'enabled': True, 'first': 'evaluation_request|fr', 'reminder': 'evaluation_rappel|fr'},
        'workflows': {'activity': {'enabled': False, 'first': 'experience_review|fr', 'reminder': ''}, 'youvip': {'enabled': False, 'first': '', 'reminder': ''},
                      'team': {'enabled': True, 'first': 'team_review|fr', 'reminder': 'team_review|fr'}},
        'time': '10:00',
    }


def _stamp(moment):
    return moment.strftime('%d/%m/%Y %H:%M')


def payload(state):
    seed(state)
    store = state['evaluation_forms']
    ended = datetime.datetime.now().replace(second=0, microsecond=0)
    hour, minute = map(int, store['time'].split(':'))
    due = ended.replace(hour=hour, minute=minute)
    if due < ended:
        due += datetime.timedelta(days=1)
    return {
        'canEdit': True, 'canEditTime': True,
        'types': [{'key': key, 'label': label, 'automatic': key in AUTOMATIC} for key, label in TYPES],
        'forms': copy.deepcopy(store['forms']),
        'workflow': dict(store['workflow']),
        'workflows': copy.deepcopy(store['workflows']),
        'templates': [{'key': key, 'label': label, 'language': language, 'format': fmt} for key, label, language, fmt in TEMPLATES],
        'schedule': {'time': store['time'], 'timezone': 'Africa/Casablanca', 'endedAt': _stamp(ended), 'dueAt': _stamp(due)},
        'links': {'responses': SITE+'/CRM/evaluations/', 'teamEvaluations': SITE+'/CRM/team-evaluations/', 'whatsappTemplates': SITE+'/CRM/whatsapp/#whatsapp-templates',
                  'emails': SITE+'/CRM/emails/', 'simulator': SITE+'/CRM/booking-simulator',
                  'preview': {key: SITE+('/CRM/team-evaluation/?preview=1' if key == 'team' else '/evaluation/?preview=1&type='+key) for key, _ in TYPES}},
    }


def _text(value):
    return re.sub(r'<[^>]*>', '', str(value)).strip()


def save_form(store, kind, raw, error):
    try:
        given = json.loads(raw or '')
    except ValueError:
        given = None
    if not isinstance(given, dict):
        raise error('Formulaire invalide.', 422)
    clean = {}
    for field, maximum in (('title', 200), ('intro', 1000), ('submit_label', 100), ('success_message', 1000), ('footer', 1000)):
        if not isinstance(given.get(field), str):
            raise error('Complétez les textes du formulaire.', 422)
        clean[field] = _text(given[field])
        if not clean[field] or len(clean[field]) > maximum:
            raise error('Un texte est vide ou trop long.', 422)
    rows, maximum = given.get('questions'), 41 if kind == 'group_trip' else 40
    if not isinstance(rows, list) or not 1 <= len(rows) <= maximum:
        raise error('Le formulaire doit contenir entre 1 et %d questions.' % maximum, 422)
    legacy = {question['name']: question['type'] for question in defaults(kind)['questions']}
    seen, questions = set(), []
    for row in rows:
        row = row if isinstance(row, dict) else {}
        name, kind_ = row.get('name', ''), row.get('type', '')
        if not isinstance(name, str) or (name not in legacy and not re.fullmatch(r'custom_[a-z0-9_]{1,48}', name)) or name in seen \
                or kind_ not in ('rating', 'text') or (name in legacy and legacy[name] != kind_):
            raise error('Identifiant ou type de question invalide.', 422)
        seen.add(name)
        label, hint = _text(row.get('label', '')), _text(row.get('hint', ''))
        if not label or len(label) > 500 or len(hint) > 1000:
            raise error('Vérifiez le libellé et l’aide de chaque question.', 422)
        allow = kind_ == 'rating' and bool(row.get('allow_not_applicable'))
        skip, kpi = _text(row.get('not_applicable_label', '')), _text(row.get('kpi_label', ''))
        if len(skip) > 500 or len(kpi) > 500 or (allow and not skip):
            raise error('Vérifiez le libellé KPI et celui de la case « Non applicable ».', 422)
        question = {'name': name, 'type': kind_, 'label': label, 'hint': hint, 'required': bool(row.get('required')), 'enabled': bool(row.get('enabled')),
                    'include_in_kpi': kind_ == 'rating' and bool(row.get('include_in_kpi')), 'kpi_label': kpi or label, 'allow_not_applicable': allow,
                    'not_applicable_label': skip}
        if kind == 'team':
            question['scope'] = row.get('scope') if row.get('scope') in ('provider', 'driver') else 'general'
        questions.append(question)
    for scope, message in (('driver', 'Conservez au moins une note obligatoire pour chaque chauffeur.'), ('provider', 'Conservez au moins une note obligatoire répétée pour chaque prestataire.')):
        if kind == 'team' and not any(q['scope'] == scope and q['type'] == 'rating' and q['enabled'] and q['required'] for q in questions):
            raise error(message, 422)
    if not any(question['enabled'] for question in questions):
        raise error('Activez au moins une question.', 422)
    previous = store['forms'][kind]
    if str(given.get('revision', '')) != str(previous['revision']):
        raise error('Ce formulaire a été modifié ailleurs. Rechargez la page avant de réessayer.', 409)
    types = {question['name']: question['type'] for question in previous['questions']}
    if any(types.get(question['name'], question['type']) != question['type'] for question in questions):
        raise error('Le type d’une question existante ne peut pas changer. Créez une nouvelle question.', 422)
    if '#echec' in clean['title']:
        raise error('Enregistrement impossible. Réessayez.', 500)
    clean.update(questions=questions, revision=int(previous['revision']) + 1, question_features_version=1)
    store['forms'][kind] = clean
    return clean


def handle(handler, params, state):
    action = params.get('action')
    if action not in ('triplan_next_evaluation_forms', 'save_evaluation_form', 'save_evaluation_type_workflow', 'save_whatsapp_evaluation_workflow',
                      'save_whatsapp_evaluation_schedule'):
        return False
    seed(state)
    error, store = state['PreviewError'], state['evaluation_forms']
    if action == 'triplan_next_evaluation_forms':
        if (params.get('operation') or 'read') != 'read':
            raise error('Action inconnue.', 422)
        handler.send_json(payload(state))
        return True
    if handler.command != 'POST':
        raise error('Action inconnue.', 422)
    templates = {key: fmt for key, _label, _language, fmt in TEMPLATES}
    if action == 'save_evaluation_form':
        kind = params.get('type', '')
        if kind not in dict(TYPES):
            raise error('Type de formulaire invalide.', 422)
        form = save_form(store, kind, params.get('form'), error)
        handler.send_json({'form': copy.deepcopy(form), 'message': 'Formulaire enregistré. Les nouvelles réponses utiliseront cette version.'})
        return True
    if action == 'save_evaluation_type_workflow':
        kind = params.get('type', '')
        if kind not in ('activity', 'youvip', 'team'):
            raise error('Workflow non disponible pour ce type.', 422)
        choices = {step: str(params.get(step, '')) for step in ('first', 'reminder')}
        if any(value and templates.get(value) != 'no_points' for value in choices.values()):
            raise error('Choisissez un modèle sans points de fidélité pour ce parcours.', 422)
        enabled = params.get('enabled') == '1'
        if enabled and not all(choices.values()):
            raise error('Choisissez les deux modèles pour activer le rappel.', 422)
        store['workflows'][kind] = {**choices, 'enabled': enabled}
        handler.send_json({'workflow': {**choices, 'enabled': enabled, 'enabled_at': 0},
                           'message': 'Workflow enregistré. Les demandes en attente seront reprises par le planificateur.'})
        return True
    if action == 'save_whatsapp_evaluation_workflow':
        choices = {step: str(params.get(step, '')) for step in ('first', 'reminder')}
        if any(templates.get(value) not in ('points', 'no_points') for value in choices.values()):
            raise error('Choisissez un modèle disponible pour chaque étape. Actualisez la page si la bibliothèque a changé.', 400)
        store['workflow'] = {**choices, 'enabled': params.get('enabled') == '1'}
        handler.send_json({'message': 'Workflow WhatsApp enregistré.', 'settings': {**store['workflow'], 'enabled_at': 0, 'workflows': copy.deepcopy(store['workflows'])}})
        return True
    time = str(params.get('send_time', ''))
    if not re.fullmatch(r'([01]\d|2[0-3]):[0-5]\d', time):
        raise error('Renseignez une heure valide au format HH:MM.', 400)
    changed = time != store['time']
    store['time'] = time
    handler.send_json({'message': 'Heure quotidienne WhatsApp enregistree.' if changed else 'L heure quotidienne WhatsApp est deja a jour.',
                       'schedule': {'changed': changed, 'processed_count': 2 if changed else 0, 'rescheduled_count': 2 if changed else 0, 'cancelled_count': 0, 'failed_count': 0}})
    return True
