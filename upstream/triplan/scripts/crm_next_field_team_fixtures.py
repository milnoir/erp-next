"""Accompagnateurs directory (#646) for the loopback CRM Next preview. Synthetic data only; no network or WordPress writes.

Shapes follow FieldTeamDirectory::request() (list, save, create, experience) over the users module's synthetic staff
(crm_next_user_fixtures): members hold the accompagnateur or content_creator role. Identity stays read-only; a member
holding another staff role, and the signed-in user, are read-only too. Experience (#1431) is made up from the member's id,
for the record's « Expérience » card and the personal operation my_experience (« Mon expérience »).
"""
from copy import deepcopy
import hashlib
import json

ROLES = {'accompagnateur': 'Accompagnateur', 'content_creator': 'Créateur de contenu'}
STATUSES = {'team': 'Team', 'freelance': 'Freelance', 'former': 'Former', 'banned': 'Banned'}
CREATED = ('Accompagnateur ajouté. Un compte existant conserve son mot de passe ; un nouveau membre peut le définir '
           'depuis la page de connexion.')


def version(row):
    """FieldTeamDirectory::version(): the roles and the status."""
    return 'field-' + hashlib.sha256(json.dumps([row['roles'], row['status']]).encode()).hexdigest()


def editable(row):
    return not row.get('is_self') and not set(row['roles']) - set(ROLES) - {'customer', 'subscriber'}


def present(row):
    keys = ('id', 'name', 'first_name', 'last_name', 'email', 'username', 'phone', 'status', 'last_login', 'last_login_label')
    return {**{key: row.get(key) for key in keys}, 'roles': [role for role in row['roles'] if role in ROLES],
            'can_edit': editable(row), 'identity_readonly': True, 'can_reset_password': False,
            'can_change_password': False, 'version': version(row)}


def members(state):
    return sorted((row for row in state['NEXT_USERS'].values() if set(row['roles']) & set(ROLES)), key=lambda row: row['name'])


DESTINATIONS = ('Toubkal Challenge', 'Désert de Merzouga', 'Chefchaouen & Akchour', 'Vallée des Roses', 'Cascades d’Ouzoud')


def experience(user_id):
    """Experience::of(): destinations with trips, repérages and the last departure, most trips first."""
    seed = int(hashlib.sha256(str(user_id).encode()).hexdigest(), 16)
    rows = []
    for index, name in enumerate(DESTINATIONS):
        trips, reperage = (seed >> (index * 4)) % 5, (seed >> (index * 4 + 20)) % 3 // 2
        if trips or reperage:
            rows.append({'destination': 100 + index, 'nom': name, 'trips': trips, 'reperage': reperage,
                         'last': '2026-%02d-%02d' % (1 + (seed >> index) % 11, 1 + (seed >> (index + 3)) % 27)})
    return sorted(rows, key=lambda row: (-row['trips'], -row['reperage'], row['nom']))


def handle(handler, params, state):
    if params.get('action') == 'triplan_next_personal' and params.get('operation') == 'my_experience':
        state['USER_FIXTURE'].seed_users(state)
        handler.send_json({'destinations': experience(next((row['id'] for row in state['NEXT_USERS'].values() if row.get('is_self')), 1))})
        return True
    if params.get('action') != 'triplan_field_team':
        return False
    state['USER_FIXTURE'].seed_users(state)
    error, operation = state['PreviewError'], params.get('operation', 'list')
    if operation == 'list':
        rows = members(state)
        handler.send_json({'users': [present(row) for row in rows], 'roles': ROLES,
                           'role_rows': [{'id': key, 'name': label, 'users_count': sum(key in row['roles'] for row in rows), 'access': {'allowed': True}} for key, label in ROLES.items()],
                           'statuses': STATUSES, 'can_manage_roles': False, 'phone_countries': deepcopy(state['APPLICATION']['phone_countries']), 'directory': True})
        return True
    if operation == 'experience':
        row = state['NEXT_USERS'].get(str(params.get('user_id', '')))
        if not row or not set(row['roles']) & set(ROLES):
            raise error('Ce membre n’est plus dans l’annuaire.', 422)
        handler.send_json({'id': row['id'], 'destinations': experience(row['id'])})
        return True
    if operation not in ('save', 'create'):
        raise error('Action invalide.', 422)
    if handler.command != 'POST':
        raise error('Test local : utiliser POST pour les modifications fictives.', 405)
    users = state['NEXT_USERS']
    if operation == 'save':
        row = users.get(str(params.get('user_id', '')))
        if not row or not set(row['roles']) & set(ROLES) or not editable(row):
            raise error('Ce compte ne peut pas être modifié depuis cette page.', 403)
        if params.get('version') != version(row):
            raise error('Ce compte a changé. Rechargez la fiche.', 409)
        roles = json.loads(params.get('roles') or '[]')
        if not isinstance(roles, list) or not roles or set(roles) - set(ROLES) or params.get('status') not in STATUSES:
            raise error('Rôles ou statut invalides.', 422)
        row['roles'] = [role for role in row['roles'] if role not in ROLES] + [role for role in ROLES if role in roles]
        row['role'], row['status'] = row['roles'][0], params['status']
        row['_revision'] = row.get('_revision', 1) + 1
        handler.send_json({'message': 'Affectation et statut enregistrés.'})
        return True
    first, last, email = (str(params.get(key, '')).strip() for key in ('first_name', 'last_name', 'email'))
    if not first or not last or '@' not in email or max(len(first), len(last), len(email)) > 100:
        raise error('Prénom, nom et email valides sont obligatoires.', 422)
    if any(row['email'].casefold() == email.casefold() for row in users.values()):
        raise error('Cette adresse email appartient déjà à un membre de l’équipe ou à un autre compte.', 422)
    identifier = max(int(key) for key in users) + 1
    row = deepcopy(next(iter(users.values())))
    row.update(id=identifier, name=first + ' ' + last, first_name=first, last_name=last, email=email,
               username=(first[:1] + last).lower().replace(' ', ''), phone='', roles=['accompagnateur'], role='accompagnateur',
               status='team', is_self=False, last_login=None, last_login_label='Non enregistrée', _revision=1)
    users[str(identifier)] = row
    handler.send_json({'id': identifier, 'message': CREATED})
    return True
