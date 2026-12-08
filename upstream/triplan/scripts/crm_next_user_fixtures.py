"""Loopback-only synthetic staff administration; never reads WordPress or sends mail."""
from copy import deepcopy
import hashlib
import json


def t(text, values=None, context=''):
    """CrmNextLocale::t(): the preview swaps in the served language (#1047); alone, the French source text."""
    return text


def shown_role(row):
    """CrmRoles::shown(): a built-in role keeps its name in the user's language until someone renames it."""
    return t(row['name']) if row.get('system') and row['name'] == ROLES.get(row['id']) else row['name']


ROLES = {'administrator': 'Administrateur', 'commercial': 'Commercial', 'organisateur': 'Organisateur',
         'accompagnateur': 'Accompagnateur', 'content_creator': 'Créateur de contenu', 'crm_photo': 'Photographe'}
STATUSES = {'team': 'Team', 'freelance': 'Freelance', 'former': 'Former', 'banned': 'Banned'}
ACTIONS = [(group + '.' + key, label, group) for group, values in {
    'lead': [('email', 'Emails des leads'), ('whatsapp', 'WhatsApp des leads'), ('sheet', 'Fiche du lead'), ('revisions', 'Révisions des leads'), ('trash', 'Corbeille des leads'), ('restore', 'Restaurer les leads')],
    'contact': [('revisions', 'Révisions des contacts'), ('trash', 'Corbeille des contacts'), ('restore', 'Restaurer les contacts')],
    'edition': [('trash', 'Corbeille des éditions'), ('restore', 'Restaurer les éditions')],
    'destination': [('trash', 'Corbeille des destinations')],
    'evaluation': [('revisions', 'Révisions des évaluations'), ('edit', 'Modifier les évaluations')],
    'user': [('edit', 'Modifier les utilisateurs'), ('archive', 'Archiver les utilisateurs'), ('password', 'Mots de passe des utilisateurs')],
    'role': [('edit', 'Modifier les rôles'), ('delete', 'Supprimer les rôles')],
}.items() for key, label in values]


def seed_users(stores):
    if 'NEXT_USERS' in stores:
        return
    stores['NEXT_USERS'] = {}
    for index in range(28):
        identifier = 81001 + index
        role = list(ROLES)[index % 5]
        stores['NEXT_USERS'][str(identifier)] = {
            'id': identifier, 'kind': 'user', 'name': f'Test Équipe {index + 1:02}',
            'first_name': 'Test', 'last_name': f'Équipe {index + 1:02}', 'username': f'test-staff-{index + 1:02}',
            'email': f'staff-{index + 1:02}@example.test', 'phone': f'+21260000{index:04}',
            'roles': [role], 'role': role, 'status': list(STATUSES)[index % 4],
            'avatar': '', 'last_login': 1795514400 - index * 86400,
            'last_login_label': f'{23 - index % 20:02}/11/2026 10:20',
            'is_self': index == 0, 'canEdit': True, 'can_edit': True,
            'can_archive': index != 0, 'can_reset_password': True, 'can_change_password': True,
            'detailsLoaded': True, '_revision': 1}
    stores['NEXT_ROLES'] = {slug: {
        'id': slug, 'kind': 'role', 'name': label, 'system': not slug.startswith('crm_'),
        'access': {'allowed': True, 'protected': slug == 'administrator'}, 'menu_id': 'staff',
        'edition_team': {'enabled': slug in ('accompagnateur', 'content_creator'), 'color': '#16803d' if slug == 'accompagnateur' else '#7c3aed', 'scoutColor': '#2563eb'},
        'action_permissions': {}, 'canEdit': True, 'can_delete': slug.startswith('crm_'),
        'detailsLoaded': True, '_revision': 1} for slug, label in ROLES.items()}
    stores['NEXT_MENU_LIBRARY'] = {'menus': [{'id': 'staff', 'name': 'Équipe', 'delete_protected': False,
        'surfaces': {'desktop': [{'title': 'Leads'}, {'title': 'Éditions'}, {'title': 'Utilisateurs'}]}},
        {'id': 'field', 'name': 'Terrain', 'delete_protected': False, 'surfaces': {'desktop': [{'title': 'Mon calendrier'}]}}],
        'revision': 1, 'preferences': {}, 'can_manage': True}


def _row(kind, identifier, stores):
    if kind == 'role' and identifier == 'new':
        row = {'id': 'new', 'kind': 'role', 'name': t('Nouveau rôle'), 'system': False, 'users_count': 0,
               'active_users_count': 0, 'access': {'allowed': False, 'protected': False}, 'menu_id': '',
               'edition_team': {'enabled': False, 'color': '#7c3aed', 'scoutColor': '#2563eb'},
               'action_permissions': {}, 'canEdit': True, 'can_delete': False, 'detailsLoaded': True, '_revision': 1}
    else:
        row = deepcopy(stores['NEXT_USERS' if kind == 'user' else 'NEXT_ROLES'].get(identifier))
    if row is None:
        raise stores['PreviewError']('Test local : fiche introuvable.', 404)
    if kind == 'role':
        row['name'] = shown_role(row)
        row['users_count'] = sum(identifier in user['roles'] for user in stores['NEXT_USERS'].values())
        row['active_users_count'] = row['users_count']
        row['can_delete'] = not row['system'] and row['users_count'] == 0 and identifier != 'new'
        row['menu_revision'] = stores['NEXT_MENU_LIBRARY']['revision']
    row['version'] = 'test-' + hashlib.sha256(json.dumps(row, sort_keys=True).encode()).hexdigest()
    row.pop('_revision', None)
    return row


def handle_users(params, stores):
    seed_users(stores)
    action, operation = params.get('action', ''), params.get('operation', '')
    if action == 'crm_invite_user':
        email, role = params.get('email', ''), params.get('role', '')
        if '@' not in email or role not in stores['NEXT_ROLES'] or not stores['NEXT_ROLES'][role]['access']['allowed']:
            raise stores['PreviewError']('Test local : email ou rôle invalide.', 422)
        if any(user['email'] == email for user in stores['NEXT_USERS'].values()):
            raise stores['PreviewError']('Test local : email déjà utilisé.', 422)
        identifier = max(int(key) for key in stores['NEXT_USERS']) + 1
        row = deepcopy(next(iter(stores['NEXT_USERS'].values())))
        row.update(id=identifier, name=' '.join([params.get('first_name', 'Test'), params.get('last_name', 'Invité')]).strip() or email,
                   first_name=params.get('first_name', ''), last_name=params.get('last_name', ''), email=email,
                   username=email, roles=[role], role=role, status='team', is_self=False, can_archive=True,
                   last_login=None, last_login_label=t('Non enregistrée'), phone='', _revision=1)
        stores['NEXT_USERS'][str(identifier)] = row
        return {'user': _row('user', str(identifier), stores), 'message': 'Invitation simulée localement. Aucun email envoyé.'}
    if action == 'crm_menus_conflicts':
        return {'conflicts': []}
    if action == 'crm_menus_resolve':
        raise stores['PreviewError']('Test local : aucun conflit à résoudre.', 422)
    if operation == 'context':
        roles = {key: shown_role(row) for key, row in stores['NEXT_ROLES'].items()}
        return {'users': [_row('user', key, stores) for key in stores['NEXT_USERS']],
                'role_rows': [_row('role', key, stores) for key in stores['NEXT_ROLES']],
                'roles': roles, 'statuses': STATUSES, 'can_manage_roles': True, 'can_invite': True,
                'invite_roles': [{'value': key, 'label': value} for key, value in roles.items() if stores['NEXT_ROLES'][key]['access']['allowed']],
                'phone_countries': [{'code': '+212', 'country': 'Maroc'}, {'code': '+33', 'country': 'France'}, {'code': '+39', 'country': 'Italie'}],
                'menu_library': deepcopy(stores['NEXT_MENU_LIBRARY']), 'menu_conflicts': [],
                'action_catalog': [{'key': key, 'label': label, 'group': group} for key, label, group in ACTIONS]}
    kind, identifier = params.get('kind', 'user'), str(params.get('id', ''))
    if kind not in ('user', 'role'):
        raise stores['PreviewError']('Test local : type inconnu.', 422)
    current = _row(kind, identifier, stores)
    if operation == 'read':
        return current
    patch = json.loads(params.get('patch', '{}'))
    if patch.get('version') != current['version']:
        raise stores['PreviewError']('Test local : fiche modifiée. Relisez les données.', 409)
    bucket = stores['NEXT_USERS' if kind == 'user' else 'NEXT_ROLES']
    if operation in ('archive', 'delete'):
        if not current.get('can_archive' if kind == 'user' else 'can_delete'):
            raise stores['PreviewError']('Test local : suppression protégée.', 403)
        del bucket[identifier]
        return {'removed': True, 'kind': kind, 'id': current['id']}
    if operation in ('reset', 'password') and kind == 'user':
        if operation == 'password' and len(patch.get('password', '')) < 12:
            raise stores['PreviewError']('Test local : 12 caractères minimum.', 422)
        bucket[identifier]['_revision'] += 1
        return {'record': _row(kind, identifier, stores), 'message': 'Action simulée localement. Aucun email ou mot de passe réel modifié.'}
    if operation != 'save':
        raise stores['PreviewError']('Test local : opération inconnue.', 422)
    section, values = patch.get('section'), deepcopy(patch.get('values', {}))
    row = deepcopy(bucket.get(identifier, current))
    if kind == 'user':
        if section == 'identity':
            row.update(values)
            row['name'] = (row['first_name'] + ' ' + row['last_name']).strip() or row['username']
        elif section == 'access':
            if not values.get('roles') or any(role not in stores['NEXT_ROLES'] for role in values['roles']) or values.get('status') not in STATUSES:
                raise stores['PreviewError']('Test local : accès invalides.', 422)
            if row['is_self'] and ('administrator' not in values['roles'] or values['status'] in ('former', 'banned')):
                raise stores['PreviewError']('Test local : votre accès est protégé.', 403)
            row.update(values)
        else:
            raise stores['PreviewError']('Test local : section inconnue.', 422)
    elif section == 'identity':
        name = values.get('name', '').strip()
        if row.get('system') and name == t(ROLES.get(identifier, '')):
            name = ROLES[identifier]  # CrmRoles::saveName(): the translated default sent back unchanged stays the default.
        if not name or any(other['name'].casefold() == name.casefold() and key != identifier for key, other in bucket.items()):
            raise stores['PreviewError']('Test local : nom de rôle requis et unique.', 422)
        if identifier == 'new':
            identifier = 'crm_test_' + str(len(bucket) + 1)
            row['id'] = identifier
        row['name'] = name
    elif section == 'team':
        row['edition_team'] = values
    elif section in ('access', 'menu', 'actions'):
        if row['access'].get('protected'):
            raise stores['PreviewError']('Test local : Administrateur protégé.', 403)
        if section == 'access':
            row['access'].update(values)
        elif section == 'menu':
            if values.get('menu_revision') != stores['NEXT_MENU_LIBRARY']['revision']:
                raise stores['PreviewError']('Test local : menu modifié.', 409)
            row['menu_id'] = values['menu_id']
            stores['NEXT_MENU_LIBRARY']['revision'] += 1
        else:
            if set(values.get('action_permissions', {})) - {key for key, _, _ in ACTIONS}:
                raise stores['PreviewError']('Test local : action inconnue.', 422)
            row['action_permissions'] = values['action_permissions']
    else:
        raise stores['PreviewError']('Test local : section inconnue.', 422)
    row['_revision'] = row.get('_revision', 1) + 1
    bucket[identifier] = row
    return _row(kind, identifier, stores)
