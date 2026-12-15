"""In-memory WhatsApp conversations (#977) for the loopback CRM Next preview. Synthetic data only; no Meta call.

Shapes follow Inbox::listing(), Inbox::thread(), Inbox::status() and Inbox::media(). Dates are relative to now, so the
24-hour window is open for recent conversations and closed for the others. Files are inline pictures (data URLs); one
photo is still waiting for its download (« Afficher » stores it) and one voice message is past Meta's 7 days.
Part 2: InboxReplies::reply(), templates() and sendTemplate(), simulated as off production: a reply joins the
conversation as « Non envoyé » (the preview never writes to anyone).
"""
import base64
import re
from datetime import datetime, timedelta

PAGE = 40
THREAD = 50
STATUSES = {'open': 'Ouverte', 'pending': 'En attente', 'resolved': 'Résolue'}
JOURNAL = {'received': 'Reçu', 'sent': 'Envoyé', 'delivered': 'Remis', 'read': 'Lu', 'failed': 'Échec', 'accepted': 'Accepté', 'skipped': 'Non envoyé'}
SIMULATED = 'Mode simulé : hors production, seuls les numéros de test (« Clés API ») reçoivent les réponses.'
COMPOSER = {'live': False, 'text_max': 4096, 'caption_max': 1024, 'upload_max': 1048576, 'simulated_note': SIMULATED, 'files': {
    'image': {'types': ['image/jpeg', 'image/png'], 'megabytes': 5}, 'video': {'types': ['video/mp4', 'video/3gpp'], 'megabytes': 16},
    'audio': {'types': ['audio/aac', 'audio/amr', 'audio/mpeg', 'audio/mp4', 'audio/ogg'], 'megabytes': 16},
    'document': {'types': ['application/pdf', 'text/plain'], 'megabytes': 100}}}


def variable(key, label, value='', example='', max_length=1024):
    slot, name = key.split(':')
    return {'key': key, 'slot': 'url' if slot == 'button' else slot, 'name': name if slot != 'button' else '1', 'index': int(name) if slot == 'button' else None,
            'label': label, 'value': value, 'example': example, 'max': max_length}


def templates(row):
    first = (row['contact'] or {}).get('name', '').split(' ')[0] if row['contact'] else ''
    return [
        {'id': '9901', 'name': 'suivi_reservation', 'language': 'fr', 'label': 'Suivi de réservation', 'category': 'UTILITY', 'category_label': 'Utilitaire',
         'header': 'Votre voyage', 'body': 'Bonjour {{first_name}}, votre réservation {{reference}} est confirmée. Retrouvez le programme en ligne.',
         'footer': 'Triplan', 'buttons': [{'type': 'URL', 'text': 'Voir mon voyage'}], 'blocked': '', 'variables': [
             variable('body:first_name', 'La variable {{first_name}} du message', first, 'Salma'),
             variable('body:reference', 'La variable {{reference}} du message', '', 'TR-2027-014'),
             variable('button:0', 'La fin du lien du bouton « Voir mon voyage »', '', 'tr2027014', 2000)]},
        {'id': '9902', 'name': 'relance_devis', 'language': 'fr', 'label': 'relance_devis', 'category': 'UTILITY', 'category_label': 'Utilitaire',
         'header': '', 'body': 'Bonjour {{1}}, avez-vous pu regarder notre devis ? Nous restons disponibles pour toute question.', 'footer': '',
         'buttons': [{'type': 'QUICK_REPLY', 'text': 'Je rappelle'}], 'blocked': '', 'variables': [variable('body:1', 'La variable {{1}} du message', first, 'Salma')]},
        {'id': '9903', 'name': 'promo_hiver', 'language': 'fr', 'label': 'Promo hiver', 'category': 'MARKETING', 'category_label': 'Marketing',
         'header': '', 'body': 'Bonjour {{1}}, -20 % sur nos voyages dans le désert cet hiver.', 'footer': 'Répondez STOP pour ne plus recevoir nos offres',
         'buttons': [{'type': 'QUICK_REPLY', 'text': 'STOP'}], 'blocked': 'Les envois marketing sont désactivés dans les réglages.',
         'variables': [variable('body:1', 'La variable {{1}} du message', first, 'Salma')]},
    ]


def rendered(template, values):
    fill = lambda text, slot: re.sub(r'\{\{\s*([A-Za-z0-9_]+)\s*\}\}', lambda match: values.get(f'{slot}:{match.group(1)}', match.group(0)), text)
    parts = (['*' + fill(template['header'], 'header') + '*'] if template['header'] else []) + [fill(template['body'], 'body')]
    return '\n\n'.join(parts + (['_' + template['footer'] + '_'] if template['footer'] else []))


PHOTO = 'data:image/svg+xml;base64,' + base64.b64encode(
    b'<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320"><rect width="480" height="320" fill="#e8a75d"/>'
    b'<path d="M0 260 Q120 170 240 240 T480 220 V320 H0Z" fill="#c9783c"/><circle cx="380" cy="80" r="36" fill="#fff3c4"/></svg>').decode()


def stamp(moment):
    return moment.strftime('%Y-%m-%d %H:%M:%S')


def phone(address):
    if len(address) == 12 and address.startswith('212'):
        return '+212 ' + ' '.join([address[3], address[4:6], address[6:8], address[8:10], address[10:12]])
    return '+' + address


def media(media_id, kind, state, name='', size=0, error=''):
    labels = {'image': 'Photo', 'video': 'Vidéo', 'audio': 'Message vocal', 'document': 'Document', 'sticker': 'Autocollant'}
    states = {'pending': 'Téléchargement en cours', 'stored': 'Disponible', 'failed': 'Téléchargement impossible', 'expired': 'Plus disponible chez Meta (7 jours)'}
    inline = kind in ('image', 'sticker')
    return {'id': media_id, 'kind': kind, 'kind_label': labels[kind], 'mime': 'image/jpeg' if inline else 'application/pdf' if kind == 'document' else 'audio/ogg',
            'name': name or {'image': 'photo.jpg', 'audio': 'message-vocal.ogg'}.get(kind, 'document.pdf'), 'size': size, 'voice': kind == 'audio', 'state': state,
            'state_label': states[state], 'error': error, 'inline': inline or kind == 'audio',
            'url': (PHOTO if inline else 'data:application/pdf;base64,JVBERi0xLjQK') if state in ('stored', 'pending', 'failed') else ''}


def seed(state):
    if 'INBOX' in state:
        return
    now = datetime.now().replace(microsecond=0)
    ago = lambda **delta: stamp(now - timedelta(**delta))
    rows, messages = [], {}
    next_message = [7700]

    def add(conversation, direction, at, text='', title='', status='', template='', source='', item=None, error=''):
        next_message[0] += 1
        status = status or ('received' if direction == 'in' else 'read')
        messages.setdefault(conversation, []).append({
            'id': next_message[0], 'channel': 'whatsapp', 'direction': direction, 'lead_id': 0, 'title': title or ('Message' if direction == 'in' else template),
            'text': text, 'source': source, 'source_label': {'automation': 'Automatique', 'crm_manual': 'CRM manuel', 'whatsapp_incoming': 'Message reçu'}.get(source, ''),
            'status': status, 'status_label': JOURNAL.get(status, status), 'error': error, 'created_at': at, 'status_at': at, 'template': template, 'media': item})

    def conversation(cid, address, status, unread, last_in, contact=None, lead=None):
        rows.append({'id': cid, 'channel': 'whatsapp', 'address': address, 'phone': phone(address), 'name': contact[1] if contact else phone(address),
                     'contact': {'id': contact[0], 'name': contact[1], 'url': f'crm-contacts?contact_id={contact[0]}'} if contact else None,
                     'lead': {'id': lead[0], 'label': lead[1], 'url': f'leads?lead_id={lead[0]}'} if lead else None,
                     'status': status, 'status_label': STATUSES[status], 'unread': unread, 'last_in_at': last_in})

    conversation(9701, '212612345678', 'open', 2, ago(minutes=5), (5001, 'Salma Bennani'), (1001, 'Test — Atlas · Salma Bennani'))
    add(9701, 'out', ago(days=2, hours=3), template='relance_devis', source='automation', title='relance_devis')
    add(9701, 'in', ago(days=2, hours=1), 'Merci, je regarde avec mon mari et je reviens vers vous.', source='whatsapp_incoming')
    add(9701, 'in', ago(minutes=9), 'Bonjour, il reste des places pour *Merzouga* ce week-end ? Le lien : https://triplan.ma/voyage/merzouga', source='whatsapp_incoming')
    add(9701, 'in', ago(minutes=5), 'Notre groupe l’an dernier', title='Photo', source='whatsapp_incoming', item=media(301, 'image', 'stored', size=182000))
    conversation(9702, '212698765432', 'open', 1, ago(hours=3))
    add(9702, 'in', ago(hours=3), 'Bonjour, c’est pour un devis team building pour 25 personnes en mars.', source='whatsapp_incoming')
    conversation(9703, '212655512345', 'pending', 0, ago(days=2), (5003, 'Yassine Alaoui'), (1003, 'Test — Côte Atlantique · Yassine Alaoui'))
    add(9703, 'in', ago(days=2, hours=2), 'Voici le programme que mon entreprise a validé.', source='whatsapp_incoming')
    add(9703, 'in', ago(days=2), '', title='Document', source='whatsapp_incoming', item=media(302, 'document', 'stored', 'Programme séminaire 2027.pdf', 1450000))
    add(9703, 'out', ago(days=1, hours=20), template='confirmation_reservation', source='crm_manual', title='confirmation_reservation', status='failed',
        error='meta_whatsapp_http_400: code_131047: Re-engagement message')
    conversation(9704, '212661234567', 'open', 1, ago(minutes=40), (5004, 'Imane Tazi'))
    add(9704, 'in', ago(minutes=40), '', title='Photo', source='whatsapp_incoming', item=media(303, 'image', 'pending'))
    conversation(9705, '212677788899', 'resolved', 0, ago(days=10), (5005, 'Karim Idrissi'), (1005, 'Test — Circuit du Nord · Karim Idrissi'))
    add(9705, 'out', ago(days=11), template='evaluation_request', source='automation', title='evaluation_request', status='delivered')
    add(9705, 'in', ago(days=10), '', title='Message vocal', source='whatsapp_incoming', item=media(304, 'audio', 'expired'))
    add(9705, 'in', ago(days=10), 'Super voyage, merci à toute l’équipe 🙏', source='whatsapp_incoming')
    for index in range(44):
        cid = 9800 + index
        conversation(cid, '2126000%05d' % index, 'resolved', 0, ago(days=12 + index), (6000 + index, 'Contact test %02d' % (index + 1)))
        add(cid, 'in', ago(days=12 + index), 'Merci pour les informations.', source='whatsapp_incoming')
    for row in rows:
        last = messages[row['id']][-1]
        row['last_at'] = last['created_at']
        row['last_message_id'] = last['id']
    state['INBOX'] = rows
    state['INBOX_MESSAGES'] = messages


def window(row):
    ends = datetime.strptime(row['last_in_at'], '%Y-%m-%d %H:%M:%S') + timedelta(hours=24) if row['last_in_at'] else None
    return {'open': bool(ends and ends > datetime.now()), 'ends_at': stamp(ends) if ends else ''}


def view(row, state):
    last = state['INBOX_MESSAGES'][row['id']][-1]
    preview = {'direction': last['direction'], 'text': last['text'][:140], 'title': last['title'], 'status': last['status']}
    return {**row, 'window': window(row), 'preview': preview}


def find(state, params):
    cid = int(params.get('id') or 0)
    for row in state['INBOX']:
        if row['id'] == cid:
            return row
    raise state['PreviewError']('Conversation introuvable.', 404)


def handle(handler, params, state):
    if params.get('action') != 'triplan_marketing_inbox':
        return False
    seed(state)
    operation = params.get('operation', 'list')
    rows = state['INBOX']
    now = stamp(datetime.now())
    if operation == 'list':
        selected = params.get('filter') if params.get('filter') in ('open', 'pending', 'resolved', 'all') else 'open'
        search = (params.get('search') or '').strip().lower()
        digits = ''.join(c for c in search if c.isdigit()).lstrip('0')
        found = [row for row in rows if (selected == 'all' or row['status'] == selected)
                 and (not search or search in row['name'].lower() or (digits and digits in row['address']))]
        found.sort(key=lambda row: (row['last_at'], row['id']), reverse=True)
        after = params.get('after') or ''
        if after:
            at, cid = after.split('|')
            found = [row for row in found if (row['last_at'], row['id']) < (at, int(cid))]
        page = found[:PAGE]
        counts = {key: sum(1 for row in rows if row['status'] == key) for key in STATUSES}
        counts['unread'] = sum(1 for row in rows if row['status'] != 'resolved' and row['unread'] > 0)
        counts['all'] = len(rows)
        handler.send_json({'conversations': [view(row, state) for row in page], 'next': f"{page[-1]['last_at']}|{page[-1]['id']}" if len(found) > PAGE else '',
                           'filter': selected, 'counts': counts, 'statuses': STATUSES, 'window_hours': 24, 'now': now})
        return True
    if operation == 'thread':
        row = find(state, params)
        if params.get('read') == '1':
            row['unread'] = 0
        thread = state['INBOX_MESSAGES'][row['id']]
        before = params.get('before') or ''
        if before:
            at, mid = before.split('|')
            thread = [message for message in thread if (message['created_at'], message['id']) < (at, int(mid))]
        page = thread[-THREAD:]
        handler.send_json({'conversation': view(row, state), 'messages': page,
                           'before': f"{page[0]['created_at']}|{page[0]['id']}" if len(thread) > THREAD else '', 'now': now, 'composer': COMPOSER})
        return True
    if operation == 'templates':
        row = find(state, params)
        handler.send_json({'templates': templates(row), 'hidden': 2, 'live': False,
                           'note': '2 modèles avec image, vidéo, document, carrousel ou bouton spécial s’enverront avec les campagnes.'})
        return True
    if operation in ('reply', 'template') and handler.command == 'POST':
        row = find(state, params)
        files = params.get('__files') or []
        if operation == 'reply':
            if not window(row)['open']:
                raise state['PreviewError']('La fenêtre de 24 heures est fermée : envoyez un modèle approuvé.', 422)
            text = (params.get('text') or '').replace('\r\n', '\n').strip()
            if not text and not files:
                raise state['PreviewError']('Écrivez un message ou joignez un fichier.', 422)
            template, item = None, None
            if files:
                kind = 'image' if files[0]['name'].lower().endswith(('.png', '.jpg', '.jpeg')) else 'document'
                item = media(9900 + len(state['INBOX_MESSAGES'][row['id']]), kind, 'stored', files[0]['name'], files[0]['size'])
        else:
            template = next((item for item in templates(row) if item['id'] == params.get('template')), None)
            if template is None or template['blocked']:
                raise state['PreviewError'](template['blocked'] if template else 'Modèle indisponible. Synchronisez les modèles et réessayez.', 422)
            values = {variable['key']: (params.get('values[' + variable['key'] + ']') or '').strip() for variable in template['variables']}
            missing = next((variable for variable in template['variables'] if not values[variable['key']]), None)
            if missing:
                raise state['PreviewError']('Remplissez ' + missing['label'][0].lower() + missing['label'][1:] + '.', 422)
            text, item = rendered(template, values), None
        thread = state['INBOX_MESSAGES'][row['id']]
        sent = {'id': max(message['id'] for message in thread) + 1000, 'channel': 'whatsapp', 'direction': 'out', 'lead_id': 0,
                'title': template['name'] if template else '', 'text': text, 'source': 'inbox', 'source_label': 'Boîte de réception', 'status': 'skipped',
                'status_label': 'Non envoyé', 'error': SIMULATED, 'created_at': now, 'status_at': now, 'template': template['name'] if template else '', 'media': item}
        thread.append(sent)
        row['last_at'], row['last_message_id'] = now, sent['id']
        handler.send_json({'message': sent, 'notice': 'Non envoyé : mode simulé hors production.', 'sent': False})
        return True
    if operation == 'status' and handler.command == 'POST':
        row = find(state, params)
        if params.get('status') not in STATUSES:
            raise state['PreviewError']('Statut inconnu.', 422)
        row['status'] = params['status']
        row['status_label'] = STATUSES[row['status']]
        handler.send_json({'conversation': view(row, state)})
        return True
    if operation == 'media' and handler.command == 'POST':
        media_id = int(params.get('media_id') or 0)
        for thread in state['INBOX_MESSAGES'].values():
            for message in thread:
                item = message.get('media')
                if item and item['id'] == media_id:
                    if item['state'] in ('pending', 'failed'):
                        item.update(media(media_id, item['kind'], 'stored', item['name'], 96000))
                    handler.send_json({'media': item})
                    return True
        raise state['PreviewError']('Fichier introuvable.', 404)
    return False
