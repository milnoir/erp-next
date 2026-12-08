"""In-memory destination trash, restore, duplication and PDF export (#644) for the loopback CRM Next preview.
Synthetic data only; no WordPress write.

Shapes follow CatalogueDeletion (crm_trash_catalogue), CrmNextDestinations::restore (the record lease, the version and the
status recorded when the destination was trashed) and CreationAjax (triplan_creation_source, then triplan_create_object with
duplicate_source), where ObjectDuplication needs a new title and short title and CreationService keeps one receipt per key.
The PDF follows DestinationExpoPage::renderPdfSource (the classes the classic generator paginates) and DestinationPdfImages
(the source's own images as data URLs, never an arbitrary URL).
"""
import base64
from copy import deepcopy
from html import escape
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
PDF_LOGO = '/__test_pdf_logo__.png'


def _pdf_list(items, variant='dot', rich=False):
    rows = ''.join('<li><span class="tp-destination-pdf-list__chip" aria-hidden="true"></span><div>'
                   + (str(item) if rich else escape(str(item))) + '</div></li>' for item in items if str(item).strip())
    return f'<ul class="tp-destination-pdf-list tp-destination-pdf-list--{variant}">{rows}</ul>' if rows else ''


def _pdf_block(title, items, variant='dot'):
    rows = _pdf_list(items, variant)
    return f'<div class="tp-destination-pdf-block"><h2>{escape(title)}</h2>{rows}</div>' if rows else ''


def _pdf_page(label, body, url):
    return (f'<section class="tp-destination-pdf-page"><header class="tp-destination-pdf-header"><img src="{PDF_LOGO}" alt="Triplan">'
            f'<span>{escape(label)}</span></header><div class="tp-destination-pdf-content">{body}</div>'
            f'<footer class="tp-destination-pdf-footer"><a class="tp-destination-pdf-link" href="{escape(url)}" target="_blank" rel="noopener">'
            f'{escape(url)}</a></footer></section>')


def pdf_image_urls(row):
    """As DestinationExpoPage::pdfImageUrls: the logo, the hero and up to three images per programme day."""
    urls = [PDF_LOGO] + ([row['image']['url']] if (row.get('image') or {}).get('url') else [])
    for day in row['days']:
        urls += [image['url'] for image in [image for segment in day['segments'] for image in segment['images']][:3]]
    return list(dict.fromkeys(urls))


def pdf_source(row):
    """The classic PDF markup's structure and classes, filled with the synthetic destination."""
    title, url = escape(row['name']), 'https://staging.triplan.ma/destination/' + row['slug'] + '/'
    hero = row.get('image') or {}
    facts = ''.join(f'<div><span>{label}</span><strong>{escape(value)}</strong></div>' for label, value in
                    (('Prix', f"{row.get('price') or 0} MAD"), ('Duree', f"{row.get('duration') or 0} jours"), ('Dates', f"{len(row['editions'])} editions")))
    pages = [_pdf_page('Destination', f'<div class="tp-destination-pdf-hero"><div><span>Expo destination</span><h1>{title}</h1>'
                       f'<div class="tp-destination-pdf-intro">{row.get("shortDescription") or ""}</div></div>'
                       + (f'<img src="{escape(hero["url"])}" alt="{title}">' if hero.get('url') else '') + '</div>'
                       f'<div class="tp-destination-pdf-facts tp-destination-pdf-facts--count-3">{facts}</div>'
                       + _pdf_block('Pourquoi vous allez adorer', row['highlights']) + _pdf_block('Inclus', row['included'])
                       + _pdf_block('Non inclus', row['excluded']), url)]
    if row['days']:
        days = ''
        for index, day in enumerate(row['days']):
            images = [image for segment in day['segments'] for image in segment['images']][:3]
            days += (f'<article class="tp-destination-pdf-day"><div class="tp-destination-pdf-day__label">J{index + 1}</div>'
                     f'<div class="tp-destination-pdf-day__body"><h3>{escape(day["title"])}</h3>'
                     + _pdf_list([segment['activity'] for segment in day['segments']], 'program', rich=True)
                     + (('<div class="tp-destination-pdf-day__images">' + ''.join(f'<img src="{escape(image["url"])}" alt="{escape(image.get("alt") or day["title"])}">'
                        for image in images) + '</div>') if images else '') + '</div></article>')
        pages.append(_pdf_page('Programme', '<div class="tp-destination-pdf-section-title"><span>Programme</span><h2>Votre voyage jour par jour</h2></div>'
                               f'<div class="tp-destination-pdf-program">{days}</div>', url))
    qna = ''.join(f'<article><h3>{escape(item["question"].rstrip(" ?"))} ?</h3><div class="tp-destination-pdf-richtext">{item["answer"]}</div></article>'
                  for item in row['qna'][:5])
    pages.append(_pdf_page('Details pratiques', f'<div class="tp-destination-pdf-section-title"><span>Details pratiques</span><h2>{title}</h2></div>'
                           '<div class="tp-destination-pdf-two-cols">' + _pdf_block('Checklist', row['checklist'], 'checkbox') + '</div>'
                           + (f'<div class="tp-destination-pdf-block"><h2>Questions frequentes</h2><div class="tp-destination-pdf-qna">{qna}</div></div>' if qna else ''), url))
    slug = re.sub(r'[^a-z0-9]+', '-', row['slug'].lower()).strip('-') or 'destination'
    return (f'<div id="tp-destination-pdf-{row["id"]}" class="tp-destination-pdf-source" data-destination-pdf-source data-pdf-filename="triplan-{slug}.pdf" '
            f'data-pdf-destination="{row["id"]}" data-pdf-images-url="/wp-admin/admin-ajax.php" data-pdf-images-nonce="{{nonce}}">' + ''.join(pages) + '</div>')


def _data_url(url, state):
    if url == PDF_LOGO:
        # A repository illustration stands in for the Triplan logo in the synthetic header.
        return 'data:image/png;base64,' + base64.b64encode((ROOT / 'assets/argon/img/logo-ct-dark.png').read_bytes()).decode('ascii')
    match = re.fullmatch(r'/__test_media__/(\d+)\.jpg', url)
    images = state['MEDIA_FIXTURE'].IMAGES
    if not match or int(match.group(1)) >= len(images):
        raise state['PreviewError']('Une image du PDF est indisponible. Réessayez.', 502)
    return 'data:image/jpeg;base64,' + base64.b64encode(images[int(match.group(1))].read_bytes()).decode('ascii')


def _post(handler, state):
    if handler.command != 'POST':
        raise state['PreviewError']('Test local : utiliser POST pour les modifications fictives.', 405)


def handle(handler, params, state):
    action, error, rows = params.get('action'), state['PreviewError'], state['DESTINATIONS']
    if action == 'triplan_next_destination' and params.get('operation') == 'pdf':
        row = state['destination_row'](int(params.get('id') or 0))
        if not row['canExportPdf']:
            raise error('Export PDF indisponible pour cette destination.', 403)
        handler.send_json({'html': pdf_source(row).replace('{nonce}', state['NONCE'])})
        return True
    if action == 'triplan_destination_pdf_images':
        _post(handler, state)
        row = state['destination_row'](int(params.get('destination_id') or 0))
        if not row['canExportPdf']:
            raise error('Destination inaccessible.', 403)
        handler.send_json({'images': {url: _data_url(url, state) for url in pdf_image_urls(row)}})
        return True
    if action == 'crm_trash_catalogue' and params.get('kind') == 'destination':
        _post(handler, state)
        record_id = int(params.get('id') or 0)
        state['verify_claims'](params, [record_id])
        row = rows.get(record_id)
        if not row:
            raise error('Suppression non autorisée pour cette fiche.', 403)
        if row['status'] != 'trash':
            row.update(trashStatus=row['status'], status='trash', canEdit=False)
            state['touch']([record_id])
        handler.send_json({'message': 'Fiche déplacée dans la corbeille.'})
        return True
    if action == 'triplan_next_destination' and params.get('operation') == 'restore':
        _post(handler, state)
        record_id = int(params.get('id') or 0)
        row = state['destination_row'](record_id)
        state['verify_claims'](params, [record_id])
        if row['status'] != 'trash':
            raise error('Cette destination est déjà restaurée.', 409, 'record_presence_conflict')
        if params.get('version') != row['version']:
            raise error('La destination a changé. Relisez-la avant de réessayer.', 409, 'record_presence_conflict')
        if row.get('trashStatus') not in ('publish', 'private', 'draft'):
            raise error('Le statut avant suppression est indisponible. La restauration n’a pas été effectuée.', 409, 'record_presence_conflict')
        rows[record_id].update(status=row['trashStatus'], trashStatus='', canEdit=True)
        revisions = state['touch']([record_id])
        handler.send_json({'destination': state['destination_row'](record_id)}, revisions=revisions)
        return True
    if action == 'triplan_creation_source' and params.get('type') == 'destination':
        row = rows.get(int(params.get('source') or 0))
        if not row or row['status'] not in ('publish', 'draft', 'private', 'pending'):
            raise error('La fiche à dupliquer est introuvable ou indisponible.', 422)
        handler.send_json({'id': row['id'], 'title': row['name'], 'short_title': row['shortTitle'], 'date': '', 'featured': False})
        return True
    if action != 'triplan_create_object' or params.get('type') != 'destination':
        return False
    payload = json.loads(params.get('payload') or '{}')
    if 'duplicate_source' not in payload:
        return False
    _post(handler, state)
    request_id = params.get('request_id', '')
    if not 20 <= len(request_id) <= 80:
        raise error('Identifiant de création invalide.', 422)
    receipts = state.setdefault('DESTINATION_CREATIONS', {})
    signature = json.dumps(payload, sort_keys=True)
    if request_id in receipts:
        previous, result = receipts[request_id]
        if signature != previous:
            raise error('Cette demande a déjà été envoyée. Vérifiez sa création avant de recommencer.', 409)
        handler.send_json(result)
        return True
    source = rows.get(int(payload.get('duplicate_source') or 0))
    if not source or source['status'] not in ('publish', 'draft', 'private', 'pending'):
        raise error('La fiche à dupliquer est introuvable ou indisponible.', 422)
    for key, original, label in (('title', source['name'], ''), ('short_title', source['shortTitle'], ' court')):
        value = str(payload.get(key) or '').strip()
        if not value or len(value) > 200:
            raise error(f'Renseignez un nouveau titre{label} (200 caractères maximum).', 422)
        if value == original.strip():
            raise error(f'Le nouveau titre{label} doit être différent de l’original.', 422)
    # ObjectDuplication keeps the saved configuration and the status; the editions stay on the original.
    record_id = max(rows) + 1
    rows[record_id] = {**deepcopy(source), 'id': record_id, 'name': payload['title'].strip(), 'shortTitle': payload['short_title'].strip(),
                       'slug': 'test-local-destination-' + str(record_id), 'trashStatus': ''}
    state['REVISIONS'][record_id] = 1
    result = {'id': record_id, 'type': 'destination', 'message': 'Destination créée.', 'duplicated_from': source['id']}
    receipts[request_id] = (signature, result)
    handler.send_json(result)
    return True
