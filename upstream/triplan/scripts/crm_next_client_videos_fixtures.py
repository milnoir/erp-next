"""In-memory « Bibliothèque vidéos » (#1851) for the loopback CRM Next preview. Synthetic data only; no file is kept.

Operations and answers follow CrmNextClientVideos: every one returns the whole library, and `uses` counts the
destinations that chose the video themselves.
"""
from copy import deepcopy

ACTION = 'triplan_next_client_videos'
VIDEOS = []


def reset():
    VIDEOS[:] = [{'id': f'00000000-0000-4000-8000-{index:012d}', 'name': f'test-avis-{index}.mp4', 'common': index < 4,
                  'cover': f'/__test_media__/{index}.jpg'} for index in range(1, 6)]


reset()


def known(ids):
    present = {video['id'] for video in VIDEOS}
    return [value for value in ids or [] if value in present]


def handle(handler, params, state):
    if params.get('action') != ACTION:
        return False
    error, operation = state['PreviewError'], params.get('operation')
    if handler.command != 'POST':
        raise error('Test local : utiliser POST pour les modifications fictives.', 405)
    index = next((position for position, video in enumerate(VIDEOS) if video['id'] == params.get('id')), None)
    if operation not in ('list', 'save') and index is None or params.get('id') and index is None:
        raise error('Cette vidéo n’est plus dans la bibliothèque.', 422)
    if operation == 'save':
        names = [item['name'] for item in params.get('__files') or []]
        video = next((name for name in names if name.endswith('.mp4')), None)
        if index is None:
            if len(names) != 2 or not video:
                raise error('Choisissez une vidéo.', 422)
            number = len(VIDEOS) + 1
            VIDEOS.append({'id': f'00000000-0000-4000-9000-{number:012d}', 'name': video, 'common': params.get('common') == '1', 'cover': '/__test_media__/1.jpg'})
        elif video:
            VIDEOS[index]['name'] = video
    elif operation == 'delete':
        VIDEOS.pop(index)
    elif operation in ('share', 'unshare'):
        VIDEOS.append({**VIDEOS.pop(index), 'common': operation == 'share'})
    elif operation in ('up', 'down'):
        order = [position for position, video in enumerate(VIDEOS) if video['common']]
        target = order.index(index) + (-1 if operation == 'up' else 1) if index in order else -1
        if 0 <= target < len(order):
            VIDEOS[index], VIDEOS[order[target]] = VIDEOS[order[target]], VIDEOS[index]
    elif operation != 'list':
        raise error('Action inconnue.', 422)
    chosen = [value for row in state['DESTINATIONS'].values() for value in known(row.get('clientVideos'))]
    handler.send_json({'videos': [{**deepcopy(video), 'uses': chosen.count(video['id'])} for video in VIDEOS], 'maxBytes': 104857600})
    return True
