"""« Mes évaluations » (#649) for the loopback CRM Next preview. Synthetic data only; no network or WordPress writes.

Shapes follow MyEvaluations::request(): `list` returns the anonymous rows of the signed-in accompagnateur's editions, newest
departure first; `detail` takes a row's opaque key (64 hex characters) and returns the same projection. The preview's
keys are fixed hashes: they only need the server's shape.
"""
import hashlib

QUESTIONS = [
    ('score_globale', 'rating', 'Comment évaluez-vous globalement votre voyage ?'),
    ('score_procedure', 'rating', 'Votre retour d’expérience sur notre procédure de réservation ?'),
    ('notes_procedure', 'text', 'Axes / points à améliorer dans le processus de réservation ?'),
    ('score_accompagnateur', 'rating', 'Comment appréciez-vous le travail de l’accompagnateur ?'),
    ('notes_accompagnateur', 'text', 'Axes / points à améliorer chez l’accompagnateur ?'),
    ('score_transport', 'rating', 'Votre avis sur la qualité du transport ?'),
    ('score_accomodation', 'rating', 'Comment jugez-vous notre choix d’hébergement ?'),
    ('score_food', 'rating', 'Que pensez-vous de la qualité de la nourriture proposée ?'),
    ('pros_trip', 'text', 'Quels étaient les points forts de votre voyage ?'),
    ('cons_trip', 'text', 'Quels axes pourraient être améliorés pour rendre votre expérience meilleure ?'),
    ('score_recommander', 'rating', 'Quelle est la probabilité que vous recommandiez Triplan ?'),
    ('futur_plans', 'text', 'Qu’aimeriez-vous découvrir avec Triplan prochainement ?'),
]
# A custom question's column is a stable hash, as MyEvaluations::row() does.
AMBIANCE = 'question_' + hashlib.sha256(b'ambiance:rating').hexdigest()


def key(number):
    return hashlib.sha256(('my-evaluations:preview:%d' % number).encode()).hexdigest()


def answers(values, skipped=(), custom=None):
    rows = [{'key': name, 'label': label, 'type': kind, 'value': values.get(name, ''), 'not_applicable': name in skipped,
             'not_applicable_label': 'Pas de transport pendant ce voyage' if name in skipped else 'Non concerné(e)'}
            for name, kind, label in QUESTIONS]
    if custom is not None:
        rows.append({'key': AMBIANCE, 'label': 'Ambiance du groupe', 'type': 'rating', 'value': custom, 'not_applicable': False,
                     'not_applicable_label': 'Non concerné(e)'})
    return rows


def summary(number, trip, date, ignored=False, legacy=False):
    day, month, year = date.split('/')
    return {'key': key(number), 'trip': trip, 'date': date, 'date_key': '%s-%s-%s' % (year, month, day),
            'source_label': 'Legacy' if legacy else 'CRM', 'item_type_label': 'Voyage en groupe',
            'accompagnateurs': 'Test Accompagnateur, Test Second', 'ignored': ignored, 'kpi_status': 'Ignorée' if ignored else 'Incluse'}


def rows():
    full = {'score_globale': '9', 'score_procedure': '8', 'notes_procedure': 'Confirmation rapide, merci.', 'score_accompagnateur': '10',
            'notes_accompagnateur': '', 'score_accomodation': '7', 'score_food': '6', 'pros_trip': 'Test — les paysages et le rythme.',
            'cons_trip': 'Le retour était long. Contact : [masqué]', 'score_recommander': '9', 'futur_plans': 'Le désert'}
    return [
        {**summary(1, 'Test — Atlas Imlil – Toubkal', '06/12/2026'), 'answers': answers(full, skipped=('score_transport',), custom='8')},
        {**summary(2, 'Test — Atlas Imlil – Toubkal', '06/12/2026', ignored=True),
         'answers': answers({'score_globale': '3', 'score_accompagnateur': '4', 'cons_trip': 'Test — trop de marche.'}, custom='5')},
        {**summary(3, 'Test — Chefchaouen & Akchour', '15/11/2026'),
         'answers': answers({'score_globale': '7', 'score_transport': '8', 'score_recommander': '6', 'pros_trip': 'Test — la cascade.'})},
        {**summary(4, 'Test — Merzouga', '02/03/2025', legacy=True),
         'answers': answers({'score_globale': '10', 'score_accompagnateur': '9', 'pros_trip': 'Test — la nuit sous les étoiles.'})},
    ]


def handle(handler, params, state):
    if params.get('action') != 'triplan_my_evaluations':
        return False
    error, operation = state['PreviewError'], params.get('operation', 'list')
    listed = rows()
    if operation == 'list':
        handler.send_json({'rows': listed})
        return True
    requested = params.get('key')
    if operation != 'detail' or not isinstance(requested, str) or len(requested) != 64 or set(requested) - set('0123456789abcdef'):
        raise error('Demande invalide.', 400)
    row = next((item for item in listed if item['key'] == requested), None)
    if not row:
        raise error('Évaluation indisponible.', 404)
    handler.send_json(row)
    return True
