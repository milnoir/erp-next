"""Synthetic menu library for the local CRM Next preview of the live menu editor (#660).

Shapes follow CrmMenus::payload(); the real server validates every save. In-memory only.

The menus and the catalogue are neutral (#1303); an application replaces them with configure() in the preview
(Triplan's: scripts/crm_next_triplan_samples.py).
"""
from copy import deepcopy
from datetime import datetime, timezone
import json
from pathlib import Path
import re


def t(text, values=None, context=''):
    """CrmNextLocale::t(): the preview swaps in the served language (#1047); alone, the French source text."""
    return re.sub(r'\{(\w+)\}', lambda match: str(values[match[1]]) if match[1] in values else match[0], text) if values else text


ROOT =Path(__file__).resolve().parents[1]
ADMIN = 'legacy-administrator'


def item(identifier, title, icon, kind='url', target='', children=None, show=True):
    return {'id': identifier, 'title': title, 'show_title': show, 'icon': 'fa-solid fa-' + icon, 'type': kind,
            'target': target, 'children': children or []}


def surfaces():
    """The sample menus' entries: the administrator's, then the sales team's."""
    admin = {'header': [item('create', 'Créer', 'plus', 'action', 'create'), item('navigation', 'Menu', 'bars', 'action', 'toggle-nav', show=False)],
             'desktop': [
                 item('crm', 'Relation client', 'users', 'submenu', children=[
                     item('contacts', 'Contacts', 'address-book', target='/CRM/contacts')]),
                 item('organisation', 'Organisation', 'calendar-days', 'submenu', children=[
                     item('agenda', 'Agenda', 'calendar-week', target='/CRM/agenda'), item('tasks', 'Tâches', 'list-check', target='/CRM/tasks')]),
                 item('settings', 'Configuration', 'sliders', 'submenu', children=[
                     item('users', 'Utilisateurs', 'users', target='/CRM/users'),
                     item('menu-builder', 'Menus', 'bars-staggered', target='/CRM/menu-builder')])],
             'mobile': [item('home', 'Accueil', 'house', target='/CRM/home'), item('agenda', 'Agenda', 'calendar-week', target='/CRM/agenda'),
                        item('create', 'Créer', 'plus', 'action', 'create', show=False), item('tasks', 'Tâches', 'list-check', target='/CRM/tasks'),
                        item('more', 'Menu', 'bars', 'action', 'toggle-nav', show=False)]}
    sales = {'header': [item('create', 'Créer', 'plus', 'action', 'create')],
             'desktop': [item('contacts', 'Contacts', 'address-book', target='/CRM/contacts'), item('tasks', 'Tâches', 'list-check', target='/CRM/tasks')],
             'mobile': [item('contacts', 'Contacts', 'address-book', target='/CRM/contacts')]}
    return admin, sales


def library():
    admin, sales = surfaces()
    now = '2026-12-01T10:00:00+00:00'
    menus = [{'id': ADMIN, 'name': 'Administrateur', 'surfaces': admin, 'delete_protected': True, 'roles': [{'id': 'administrator', 'name': 'Administrateur'}]},
             {'id': 'menu-sales', 'name': 'Commercial', 'surfaces': sales, 'delete_protected': False, 'roles': [{'id': 'commercial', 'name': 'Commercial'}]},
             {'id': 'menu-spare', 'name': 'Réserve', 'surfaces': {'header': [], 'desktop': [], 'mobile': []}, 'delete_protected': False, 'roles': []}]
    for menu in menus:
        menu.update({'created_at': now, 'updated_at': now, 'creator': 'Test Agent', 'duplicate_surfaces': deepcopy(menu['surfaces'])})
    return {'menus': menus, 'revision': 1, 'preferences': {}, 'can_manage': True}


# The catalogue's pages, and the record kinds of its « Créer : … » actions: (kind, label, icon).
PAGES = [('Accueil', '/CRM/home'), ('Contacts', '/CRM/contacts'), ('Agenda', '/CRM/agenda'), ('Tâches', '/CRM/tasks'),
         ('Utilisateurs', '/CRM/users'), ('Menus', '/CRM/menu-builder')]
CREATIONS = [('task', 'Tâche', 'list-check')]


def catalogue():
    icons = json.loads((ROOT / 'assets/data/menu-icons.json').read_text(encoding='utf-8'))
    pages = [{'title': title, 'url': url} for title, url in PAGES]
    actions = [{'value': 'create', 'label': t('Ouvrir le menu de création'), 'icon': 'fa-solid fa-plus'},
               *({'value': 'create:' + kind, 'label': t('Créer : {label}', {'label': t(label)}), 'icon': 'fa-solid fa-' + icon} for kind, label, icon in CREATIONS),
               {'value': 'toggle-nav', 'label': t('Ouvrir / réduire le menu'), 'icon': 'fa-solid fa-bars'},
               {'value': 'logout', 'label': t('Se déconnecter'), 'icon': 'fa-solid fa-right-from-bracket'}]
    return {'icons': icons, 'pages': pages, 'actions': actions}


def payload(store):
    """CrmMenus::payload(): the system menu's name and the administrator role in the user's language (#1047)."""
    result = deepcopy(store)
    for menu in result['menus']:
        if menu['id'] == ADMIN and menu['name'] == 'Administrateur':
            menu['name'] = t(menu['name'])
        menu['roles'] = [dict(role, name=t(role['name'])) if role == {'id': 'administrator', 'name': 'Administrateur'} else role for role in menu['roles']]
    return result


def handle_menus(params, stores):
    store = stores.setdefault('MENU_LIBRARY', library())
    action = params.get('action')
    error = stores['PreviewError']
    if action == 'crm_menus_list':
        result = payload(store)
        if params.get('catalogue') == '1':
            result['catalogue'] = catalogue()
        return result
    if str(store['revision']) != params.get('revision'):
        raise error('Les menus ont été modifiés ailleurs. Rechargez la page.', 409)
    if action == 'crm_menus_save':
        value = json.loads(params.get('menu') or '{}')
        name = str(value.get('name') or '').strip()
        if value.get('id') == ADMIN and name == t('Administrateur'):
            name = 'Administrateur'  # The system menu's translated name sent back unchanged keeps its default.
        if not name:
            raise error('Saisissez un nom de menu (80 caractères maximum).')
        if any(menu['id'] != value.get('id') and menu['name'].lower() == name.lower() for menu in store['menus']):
            raise error('Un menu porte déjà ce nom.')
        menu = next((row for row in store['menus'] if row['id'] == value.get('id')), None)
        if menu is None:
            menu = {'id': 'menu-' + str(len(store['menus']) + 1), 'roles': [], 'delete_protected': False, 'creator': 'Test Agent',
                    'created_at': datetime.now(timezone.utc).isoformat()}
            store['menus'].append(menu)
        menu.update({'name': name, 'surfaces': value['surfaces'], 'duplicate_surfaces': deepcopy(value['surfaces']),
                     'updated_at': datetime.now(timezone.utc).isoformat()})
        store['revision'] += 1
        return payload(store) | {'saved_id': menu['id'], 'message': 'Modifications enregistrées.'}
    if action == 'crm_menus_delete':
        menu = next((row for row in store['menus'] if row['id'] == params.get('id')), None)
        if menu is None or menu['id'] == ADMIN or menu['roles']:
            raise error('Ce menu ne peut pas être supprimé.')
        store['menus'].remove(menu)
        store['revision'] += 1
        return payload(store) | {'message': 'Modifications enregistrées.'}
    raise error('Test local : action de menu inconnue.')
