"""Explicit local test media. No network, WordPress, OAuth or real attachment writes."""
from copy import deepcopy
import json
import hashlib
from pathlib import Path
import re
from threading import RLock

ROOT = Path(__file__).resolve().parents[1]
# Existing repository illustration bytes, served only by the loopback QA server.
IMAGES = [path for path in (ROOT / 'assets/argon/img/curved-images').glob('*.jpg') if path.is_file()][:6]
LOCK = RLock()
FOLDERS = [{'id': 100, 'name': 'Test — Destinations', 'parent': 0},
           {'id': 101, 'name': 'Test — Programme', 'parent': 100},
           {'id': 102, 'name': 'Test — Dossier vide', 'parent': 0}]
ITEMS = {}


def reset_media():
    with LOCK:
        ITEMS.clear()
        for index in range(40):
            item_id = 7001 + index
            ITEMS[item_id] = {'id': item_id, 'title': f'Test — Image {index + 1:02}',
                'alt': f'Image synthétique de contrôle {index + 1}', 'caption': 'Test — Légende locale',
                'description': 'Test — Métadonnées fictives, conservées seulement dans ce processus.',
                'url': f'/__test_media__/{index % max(1, len(IMAGES))}.jpg',
                'width': 0, 'height': 0, 'mime': 'image/jpeg', 'folders': [100] if index % 2 else [101] if index % 3 else [],
                'version': 'test-media-v1', 'canEdit': True,
                'lastUpdate': {'at': '2026-11-23T13:30:00Z', 'formatted': '23/11/2026 14:30',
                               'editor': {'id': 1, 'name': 'Test — Agent'}} if index % 3 else
                              {'at': '2026-11-18T10:00:00Z', 'formatted': '18/11/2026 11:00', 'editor': None}}


reset_media()


def folder_state():
    rows = deepcopy(FOLDERS)
    for row in rows:
        row['count'] = sum(row['id'] in item['folders'] for item in ITEMS.values())
    version = hashlib.sha256(json.dumps(FOLDERS, sort_keys=True).encode()).hexdigest()
    return {'folders': rows, 'foldersVersion': version,
            'folderTotals': {'all': len(ITEMS), 'unfiled': sum(not item['folders'] for item in ITEMS.values())}}


def media_image(path):
    match = re.fullmatch(r'/__test_media__/(\d+)\.jpg', path)
    if not match or int(match[1]) >= len(IMAGES):
        return None
    return 'image/jpeg', IMAGES[int(match[1])].read_bytes()


def handle_media(params):
    """Return actual endpoint-shaped data; caller owns local nonce/error envelope."""
    operation = params.get('operation', 'list')
    with LOCK:
        if operation == 'list':
            page = max(1, int(params.get('page', 1)))
            folder = int(params.get('folder', 0))
            search = params.get('search', '').casefold()
            rows = [row for row in ITEMS.values() if search in row['title'].casefold()
                    and (not folder or folder in row['folders'] or folder == -1 and not row['folders'])]
            return {'items': deepcopy(rows[(page - 1) * 36:page * 36]), 'total': len(rows),
                    'pages': (len(rows) + 35) // 36, 'page': page, **folder_state(),
                    'canUpload': True, 'canOrganize': True,
                    'drive': {'configured': False, 'canConfigure': True, 'clientId': '', 'developerKey': '', 'appId': '',
                              'missing': ['clientId', 'developerKey', 'appId']}}
        if operation == 'items':
            ids = json.loads(params.get('ids', '[]'))
            if not isinstance(ids, list) or len(ids) > 100 or any(int(value) not in ITEMS for value in ids):
                raise ValueError('Test — Image inconnue.')
            return {'items': [deepcopy(ITEMS[int(value)]) for value in ids]}
        if operation == 'save':
            item_id = int(params.get('id', 0))
            data = json.loads(params.get('input', '{}'))
            if item_id not in ITEMS or data.get('version') != ITEMS[item_id]['version']:
                raise ValueError('Test — Cette image a changé. Relisez ses informations.')
            if set(data) != {'title', 'alt', 'caption', 'description', 'folder', 'version'}:
                raise ValueError('Test — Champs de média invalides.')
            folder = int(data['folder'])
            if folder and folder not in [row['id'] for row in FOLDERS]:
                raise ValueError('Test — Dossier inconnu.')
            for key, limit in [('title', 200), ('alt', 1000), ('caption', 4000), ('description', 10000)]:
                if not isinstance(data[key], str) or len(data[key]) > limit:
                    raise ValueError('Test — Métadonnée invalide.')
            changed = deepcopy(ITEMS[item_id])
            changed.update({key: data[key] for key in ['title', 'alt', 'caption', 'description']})
            changed['folders'] = [folder] if folder else []
            changed['version'] += '-saved'
            changed['lastUpdate'] = {'at': '2026-11-23T13:31:00Z', 'formatted': '23/11/2026 14:31',
                                     'editor': {'id': 1, 'name': 'Test — Agent'}}
            ITEMS[item_id] = changed
            return {'item': deepcopy(changed)}
        if operation == 'folder':
            name, parent = params.get('name', '').strip(), int(params.get('parent', 0))
            if not name or len(name) > 80 or parent and parent not in [row['id'] for row in FOLDERS]:
                raise ValueError('Test — Dossier invalide.')
            found = next((row for row in FOLDERS if row['name'] == name and row['parent'] == parent), None)
            if not found:
                found = {'id': max(row['id'] for row in FOLDERS) + 1, 'name': name, 'parent': parent}
                FOLDERS.append(found)
            return {'id': found['id'], **folder_state()}
        if operation == 'folder_move':
            data = json.loads(params.get('input', '{}'))
            if data.get('version') != folder_state()['foldersVersion']:
                raise ValueError('Test — Les dossiers ont changé.')
            item_id, parent, before = (int(data.get(key, -1)) for key in ('id', 'parent', 'before'))
            by_id = {row['id']: row for row in FOLDERS}
            if item_id not in by_id or parent and parent not in by_id or before and (before not in by_id or by_id[before]['parent'] != parent) or item_id == before:
                raise ValueError('Test — Position invalide.')
            parents = {row['id']: row['parent'] for row in FOLDERS}
            parents[item_id] = parent
            for node in parents:
                seen = set()
                while node:
                    if node in seen or len(seen) >= 8:
                        raise ValueError('Test — Cycle ou profondeur excessive.')
                    seen.add(node)
                    node = parents[node]
            row = by_id[item_id]
            FOLDERS.remove(row)
            row['parent'] = parent
            index = next((i for i, value in enumerate(FOLDERS) if value['id'] == before), len(FOLDERS))
            FOLDERS.insert(index, row)
            return folder_state()
        if operation in {'drive', 'drive_config_save'}:
            raise ValueError('Test local — Aucune connexion Google réelle ni import Drive dans cette prévisualisation.')
        if operation == 'upload':
            raise ValueError('Test local — Téléversement non disponible dans cette prévisualisation. Aucun fichier enregistré.')
        raise ValueError('Test — Action média inconnue.')
