"""In-memory activity catalogue fixtures (#643) for the loopback CRM Next preview. Synthetic data only; no network or WordPress writes."""
from copy import deepcopy
import json


def _record(record_id, name, status, mode, price, options, **extra):
    row = {'id': record_id, 'name': name, 'slug': 'test-activite-' + str(record_id), 'status': status,
           'publicUrl': '/activite/test-activite-' + str(record_id) + '/', 'shortTitle': name.replace('Test — ', ''),
           'duration': 'Demi-journée', 'time': 'Chaque jour', 'location': 'Test — Agafay', 'price': price,
           'description': '<p>Test — Description <strong>fictive</strong> de l’activité.</p>',
           'departures': ['Marrakech'], 'types': ['Parapente'], 'included': ['Test — Encadrement', 'Test — Assurance'],
           'excluded': ['Test — Repas'], 'highlights': ['Test — Vue sur l’Atlas'],
           'pricingMode': mode, 'unitLabel': '', 'per': 'personne', 'multiActivated': True,
           'image': 7001, 'popularImage': None, 'popularTitle': '',
           'seo': {'title': '', 'description': '', 'ogImage': '', 'canonical': '', 'noindex': False},
           'options': options, 'qna': [{'question': 'Test — Faut-il réserver ?', 'answer': '<p>Test — Oui, la veille.</p>'}],
           'days': [{'title': 'Test — Déroulé', 'segments': [{'activity': '<p>Test — Accueil et briefing.</p>', 'images': [7002, 7003]},
                                                            {'activity': '<p>Test — Vol et retour.</p>', 'images': []}]}],
           'providers': [{'id': 8101, 'name': 'Test — Atlas Transport', 'group': 'Transport', 'checked': True, 'mode': 'selected', 'active': True}],
           'canEdit': True, 'canManage': True, 'canTrash': True}
    row.update(extra)
    return row


def seed(state):
    """The lead booking activities (4001-4003) are the catalogue, so leads and the catalogue agree."""
    if 'ACTIVITY_RECORDS' in state:
        return
    names = state['ACTIVITIES']
    records = {
        4001: _record(4001, names[4001][0], 'publish', 'per_person', 900.0,
                      [{'title': 'Tandem', 'description': '<p>Test — Vol accompagné.</p>', 'price': 900.0},
                       {'title': 'Solo', 'description': '', 'price': 1200.0}]),
        4002: _record(4002, names[4002][0], 'draft', 'forfait', 1500.0,
                      [{'title': 'Initiation', 'description': '', 'price': 1500.0}], types=['Paddle Surf'], departures=['Rabat']),
        4003: _record(4003, names[4003][0], 'pending', 'custom_unit', 700.0, [], unitLabel='quad', types=['Karting'], providers=[], days=[], qna=[]),
    }
    for record_id in records:
        if record_id in state['REVISIONS']:
            raise RuntimeError('Test local : identifiant d’activité déjà utilisé.')
        state['REVISIONS'][record_id] = 1
    state['ACTIVITY_RECORDS'] = records


def blank(record_id, title):
    """A new activity: a draft with its title as short title, as CreationService."""
    row = _record(record_id, title, 'draft', 'per_person', None, [], description='', departures=[], types=[], included=[], excluded=[],
                  highlights=[], image=None, qna=[], days=[], providers=[], duration='', time='', location='', per='', multiActivated=False)
    row['shortTitle'] = title
    return row


CHOICES = {'departures': ['Marrakech', 'Casablanca', 'Rabat', 'Benslimane'],
           'types': ['Air Ballooning', 'Parapente', 'Karting', 'Paddle Surf', 'Kayak']}
# Synthetic providers and their applicability rules (PrestataireApplicability), stored on each provider.
# The destination records of the preview (#644) read and write the same rules.
PROVIDERS = [
    {'id': 8101, 'name': 'Test — Atlas Transport', 'group': 'Transport', 'active': True, 'rules': {'mode': 'selected', 'targets': ['activity:4001', 'destination:9001'], 'exclusions': []}},
    {'id': 8102, 'name': 'Test — Riad Agafay', 'group': 'Hébergement', 'active': True, 'rules': {'mode': 'all', 'targets': [], 'exclusions': ['activity:4003']}},
    {'id': 8103, 'name': 'Test — Guide Toubkal', 'group': 'Guides', 'active': False, 'rules': {'mode': 'selected', 'targets': [], 'exclusions': []}},
]


def provider_rows(state, record_id, kind='activity'):
    """PrestataireApplicability::providers for one product target (activity or destination)."""
    target = kind + ':' + str(record_id)
    rules = state.setdefault('ACTIVITY_PROVIDER_RULES', {row['id']: deepcopy(row['rules']) for row in PROVIDERS})
    result = []
    for row in PROVIDERS:
        rule = rules[row['id']]
        checked = target not in rule['exclusions'] if rule['mode'] == 'all' else target in rule['targets']
        result.append({'id': row['id'], 'name': row['name'], 'group': row['group'], 'active': row['active'], 'checked': checked,
                       'mode': rule['mode'], 'version': json.dumps(rule, sort_keys=True)})
    return result


def _apply(state, item, section, patch):
    """CrmNextActivities::validate/save, reduced to the shapes the editor sends."""
    error = state['PreviewError']
    allowed = {'identity': {'name', 'shortTitle', 'location', 'departures', 'types', 'duration', 'time', 'imageId', 'popularImageId', 'popularTitle'},
               'offer': {'pricingMode', 'unitLabel', 'price', 'per', 'multiActivated'}, 'options': {'options'},
               'content': {'description', 'highlights', 'included', 'excluded'}, 'program': {'days'}, 'faq': {'qna'},
               'seo': {'seoTitle', 'seoDescription', 'seoImage', 'seoCanonical', 'seoNoindex'}}
    if section not in allowed or not patch or set(patch) - allowed[section]:
        raise error('Champs d’activité incomplets ou non autorisés.', 422)
    for key, value in patch.items():
        if key in ('name', 'shortTitle', 'location', 'duration', 'time') and not str(value).strip():
            raise error('Ce champ est obligatoire.', 422)
        if key == 'price' and (not isinstance(value, (int, float)) or isinstance(value, bool) or value < 0):
            raise error('Saisissez un montant positif ou nul.', 422)
        if key == 'options':
            for option in value:
                if not str(option.get('title', '')).strip():
                    raise error('Chaque option a besoin d’un titre de 200 caractères au plus.', 422)
                if not isinstance(option.get('price'), (int, float)) or isinstance(option.get('price'), bool) or option['price'] < 0:
                    raise error('Prix invalide pour l’option « ' + str(option['title']) + ' ».', 422)
        if key in ('departures', 'types') and not value:
            raise error('Au moins un choix est obligatoire.', 422)
    seo = {'seoTitle': 'title', 'seoDescription': 'description', 'seoImage': 'ogImage', 'seoCanonical': 'canonical', 'seoNoindex': 'noindex'}
    for key, value in patch.items():
        if key in seo:
            item['seo'][seo[key]] = value
        elif key == 'imageId':
            item['image'] = value or None
        elif key == 'popularImageId':
            item['popularImage'] = value or None
        elif key == 'days':
            item['days'] = [{'title': day['title'], 'segments': [{'activity': segment['activity'], 'images': list(segment['images'])} for segment in day['segments']]} for day in value]
        elif key == 'qna':
            item['qna'] = [row for row in value if row['question'].strip() or row['answer'].strip()]
        else:
            item[key] = value


def _media(state, value):
    item = state['MEDIA_FIXTURE'].ITEMS.get(int(value)) if value else None
    return {'id': item['id'], 'url': item['url']} if item else None


def row(state, record_id):
    records = state['ACTIVITY_RECORDS']
    if record_id not in records:
        raise state['PreviewError']('Test local : activité absente.', 404)
    item = deepcopy(records[record_id])
    item['image'], item['popularImage'] = _media(state, item['image']), _media(state, item['popularImage'])
    for day in item['days']:
        for segment in day['segments']:
            segment['images'] = [image for image in (_media(state, value) for value in segment['images']) if image]
    if item['status'] == 'trash':
        item['canEdit'] = False
    item['canDuplicate'] = item['status'] in ('publish', 'draft', 'private', 'pending')
    item['canEditSeo'] = item['canEditProviders'] = item['canEdit']
    item['choices'] = {'departures': list(CHOICES['departures']), 'types': list(CHOICES['types'])}
    item['providers'] = [{**provider, 'checked': True} for provider in provider_rows(state, record_id) if provider['checked'] and provider['active']]
    item['version'] = f'test-activity-{record_id}-{state["REVISIONS"][record_id]}'
    item['revisions'] = {str(record_id): state['REVISIONS'][record_id]}
    return item


def collection(state):
    labels = {'publish': '', 'draft': 'Brouillon', 'pending': 'En attente'}
    rows = []
    for record_id in sorted(state['ACTIVITY_RECORDS'], key=lambda key: state['ACTIVITY_RECORDS'][key]['name']):
        item = state['ACTIVITY_RECORDS'][record_id]
        if item['status'] not in labels:
            continue
        rows.append({'id': record_id, 'can_delete': True, 'title': item['name'], 'status_label': labels[item['status']],
                     'post_status': item['status'], 'short_title': item['shortTitle'], 'types': item['types'], 'price': item['price'],
                     'duration': item['duration'], 'location': item['location'], 'options_count': len(item['options']),
                     'public_url': item['publicUrl'], 'edit_url': '/CRM/activities?activity_id=' + str(record_id), 'can_edit': True})
    return {'rows': rows, 'total': len(rows), 'canCreate': True, 'canDuplicate': True}


def handle(handler, params, state):
    action = params.get('action')
    if action not in {'triplan_next_activity_collection', 'triplan_next_activity', 'crm_trash_catalogue', 'triplan_prestataire_applicability'}:
        return False
    seed(state)
    error = state['PreviewError']
    if action == 'triplan_prestataire_applicability':
        kind, _, number = str(params.get('target', '')).partition(':')
        records = {'activity': state['ACTIVITY_RECORDS'], 'destination': state['DESTINATIONS']}.get(kind)
        if records is None or not number.isdigit() or int(number) not in records:
            return False
        record_id = int(number)
        if params.get('operation') == 'list':
            handler.send_json({'rows': provider_rows(state, record_id, kind)})
            return True
        if params.get('operation') != 'set' or params.get('checked') not in ('0', '1') or handler.command != 'POST':
            raise error('Modification invalide.', 400)
        provider_id = int(params.get('provider_id') or 0)
        current = next((row for row in provider_rows(state, record_id, kind) if row['id'] == provider_id), None)
        if not current:
            raise error('Prestataire introuvable.', 404)
        if params.get('version') != current['version']:
            raise error('L’applicabilité a changé. Rechargez la liste avant de réessayer.', 409)
        rule = state['ACTIVITY_PROVIDER_RULES'][provider_id]
        key, target = 'exclusions' if rule['mode'] == 'all' else 'targets', kind + ':' + str(record_id)
        rule[key] = sorted(set(rule[key]) - {target})
        if (params['checked'] == '1') == (key == 'targets'):
            rule[key] = sorted(set(rule[key]) | {target})
        updated = next(row for row in provider_rows(state, record_id, kind) if row['id'] == provider_id)
        handler.send_json({'checked': updated['checked'], 'mode': updated['mode'], 'version': updated['version']})
        return True
    if action == 'triplan_next_activity_collection':
        if params.get('operation', 'list') != 'list':
            raise error('Test local : cette liste est en lecture seule.', 422)
        handler.send_json(collection(state))
        return True
    if action == 'triplan_next_activity':
        record_id = int(params.get('id') or 0)
        operation = params.get('operation', 'read')
        if operation == 'save':
            if handler.command != 'POST':
                raise error('Test local : utiliser POST pour les modifications fictives.', 405)
            current = row(state, record_id)
            if not current['canEdit']:
                raise error('Cette activité est en consultation uniquement.', 403)
            state['verify_claims'](params, [record_id])
            if params.get('version') != current['version']:
                raise error('L’activité a changé. Relisez-la avant de réessayer.', 409, 'record_presence_conflict')
            _apply(state, state['ACTIVITY_RECORDS'][record_id], str(params.get('section', '')), json.loads(params.get('patch') or '{}'))
            revisions = state['touch']([record_id])
            handler.send_json({'activity': row(state, record_id)}, revisions=revisions)
            return True
        if operation != 'read':
            raise error('Test local : action d’activité non raccordée.', 405)
        item = row(state, record_id)
        handler.send_json({'activity': item}, revisions=item['revisions'])
        return True
    # crm_trash_catalogue: CatalogueDeletion, guarded by the record lease as on the server.
    if params.get('kind') != 'activity':
        raise error('Test local : seule la corbeille des activités est simulée.', 405)
    if handler.command != 'POST':
        raise error('Test local : utiliser POST pour les modifications fictives.', 405)
    record_id = int(params.get('id') or 0)
    item = state['ACTIVITY_RECORDS'].get(record_id)
    if not item or item['status'] == 'trash':
        raise error('Suppression non autorisée pour cette fiche.', 403)
    state['verify_claims'](params, [record_id])
    item['status'] = 'trash'
    handler.send_json({'message': 'Test local — activité mise à la corbeille.'}, revisions=state['touch']([record_id]))
    return True


def duplicate(state, payload, record_id):
    """ObjectDuplication: a new title, every saved field copied, the source's publication status restored."""
    error = state['PreviewError']
    seed(state)
    source = state['ACTIVITY_RECORDS'].get(int(payload.get('duplicate_source') or 0))
    if not source or source['status'] not in ('publish', 'draft', 'private', 'pending'):
        raise error('La fiche à dupliquer est introuvable ou indisponible.', 422)
    title = str(payload.get('title', '')).strip()
    if not title or len(title) > 200:
        raise error('Renseignez un nouveau titre (200 caractères maximum).', 422)
    if title == source['name'].strip():
        raise error('Le nouveau titre doit être différent de l’original.', 422)
    copy = deepcopy(source)
    copy.update(id=record_id, name=title, slug='test-activite-' + str(record_id), publicUrl='/activite/test-activite-' + str(record_id) + '/', providers=[])
    return copy


def create(state, payload, record_id):
    seed(state)
    if 'duplicate_source' in payload:
        item = duplicate(state, payload, record_id)
    else:
        title = str(payload.get('title', '')).strip()
        if not title:
            raise state['PreviewError']('Test local : titre requis.', 422)
        item = blank(record_id, title)
    state['ACTIVITY_RECORDS'][record_id] = item
    state['REVISIONS'][record_id] = 1
    return json.loads(json.dumps(item))
