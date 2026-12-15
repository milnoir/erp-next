"""In-memory « Google Analytics 4 » and « Chargeur de campagnes Meta » (#666 part 2) for the loopback CRM Next preview.

Synthetic data only. Shapes follow the classic actions the pages call unchanged: triplan_ga4_loader (Ga4Loader::request:
status, save, test, start, cancel, resume, preview → config, job, last_sync, preview, test) and
triplan_meta_campaign_loader (MetaCampaignLoader::request: status, start, cancel → job, profiles). Refusals answer 400
with the classic messages. A load advances one step at each status read, like the background queue: GA4 publishes
monthly batches, Meta prepares its report (percent) then imports. The preview's today is fixed: 2026-12-14.
"""
import copy
import datetime
import json
import re

TODAY = datetime.date(2026, 12, 14)
YESTERDAY = (TODAY - datetime.timedelta(days=1)).isoformat()
KINDS = ('totals', 'acquisition', 'landing', 'devices', 'countries')
CONFIG = {'property_id': '412345678', 'stream_id': '7654321098', 'timezone': 'Africa/Casablanca', 'history_start': '2025-01-01',
          'hosts': ['triplan.ma', 'www.triplan.ma'], 'sync_enabled': True, 'dashboard_enabled': True, 'native_from': '2026-10-01',
          'native_visitors_factor': 2.35, 'native_views_factor': 1.8, 'revision': 'r1', 'owner_id': 1}
EMAIL = 'crm-reader@triplan-preview.iam.gserviceaccount.com'
PROFILES = [
    {'id': 'principal', 'label': 'Compte principal', 'account_id': 'act_1234567890', 'primary': True, 'configured': True},
    {'id': 'marque_b', 'label': 'Marque B', 'account_id': 'act_9876543210', 'primary': False, 'configured': True},
    {'id': 'a_completer', 'label': 'Nouveau compte', 'account_id': 'act_5550001111', 'primary': False, 'configured': False},
]


def page_config(page, nonce):
    """TriplanNextConfig.ga4Loader / metaLoader on their pages (Shell::ga4Loader, Shell::metaLoader)."""
    if page == 'ga4-loader':
        return {'ga4Loader': {'nonce': nonce, 'yesterday': YESTERDAY}}
    if page == 'meta-campaign-loader':
        return {'metaLoader': {'nonce': nonce, 'keysUrl': '/CRM/api-keys?tab=meta'}}
    return {}


def seed(state):
    if 'analytics_loaders' not in state:
        state['analytics_loaders'] = {'config': copy.deepcopy(CONFIG), 'secret': True, 'job': {
            'id': 'a1' * 16, 'status': 'completed', 'start': '2026-11-01', 'end': '2026-11-30', 'chunk_start': '2026-11-01', 'chunk_end': '2026-11-30',
            'kind': 'countries', 'processed': 4280, 'days': 30, 'missing': 1, 'limited': 0, 'detail_warnings': 0, 'automatic': True,
            'message': 'Chargement terminé. Les dates sans données et les restrictions restent signalées.', 'created_at': '2026-12-01 04:00:00', 'updated_at': '2026-12-01 04:12:00'},
            'last_sync': {'job_id': 'a1' * 16, 'start': '2026-11-01', 'end': '2026-11-30', 'at': '2026-12-01T04:12:00+00:00', 'missing': 1, 'limited': 0},
            'meta': {}, 'steps': 0}
    return state['analytics_loaders']


def _days(start, end):
    return (datetime.date.fromisoformat(end) - datetime.date.fromisoformat(start)).days + 1


def _active(job, states):
    return job.get('status') in states


def _ga4_state(store):
    job = store['job']
    public = {key: job[key] for key in ('id', 'status', 'start', 'end', 'chunk_start', 'chunk_end', 'kind', 'processed', 'days', 'missing', 'limited',
                                         'detail_warnings', 'message', 'created_at', 'updated_at', 'automatic') if key in job}
    public['active'] = _active(job, ('queued', 'running', 'retrying'))
    public['total_days'] = _days(job['start'], job['end']) if job.get('start') else 0
    config = dict(store['config'], configured=store['secret'], service_account_email=EMAIL if store['secret'] else '', profile_hash='preview')
    return {'config': config, 'job': public, 'last_sync': store['last_sync']}


def _ga4_advance(store):
    job = store['job']
    if not _active(job, ('queued', 'running', 'retrying')):
        return
    total = _days(job['start'], job['end'])
    step = min(total - job['days'], 31)
    job['days'] += step
    job['processed'] += step * 140
    job['status'] = 'running'
    job['message'] = 'Import des rapports GA4 : ' + job['start'] + ' → ' + job['end'] + '.'
    if job['days'] >= total:
        job['status'] = 'completed'
        job['message'] = 'Chargement terminé. Les dates sans données et les restrictions restent signalées.'
        store['last_sync'] = {'job_id': job['id'], 'start': job['start'], 'end': job['end'], 'at': TODAY.isoformat() + 'T08:00:00+00:00', 'missing': job['missing'], 'limited': 0}


def _ga4_preview(store, kind, start, end, offset):
    if kind not in KINDS:
        raise ValueError('Rapport inconnu.')
    first, last = datetime.date.fromisoformat(start), datetime.date.fromisoformat(min(end, store['last_sync']['end']))
    days = [(first + datetime.timedelta(days=n)).isoformat() for n in range(max(0, (last - first).days + 1))]
    rows = []
    for index, day in enumerate(days):
        base = 120 + (index * 37) % 90
        if kind == 'totals':
            rows.append({'dimensions': {'date': day}, 'metrics': {'totalUsers': base, 'activeUsers': base - 8, 'newUsers': base // 2, 'sessions': base + 40, 'screenPageViews': base * 3}})
        else:
            values = {'acquisition': [('sessionDefaultChannelGroup', 'Organic Search'), ('sessionDefaultChannelGroup', 'Paid Social')],
                      'landing': [('landingPage', '/destinations/merzouga'), ('landingPage', '/')], 'devices': [('deviceCategory', 'mobile'), ('deviceCategory', 'desktop')],
                      'countries': [('country', 'Morocco'), ('country', 'France')]}[kind]
            for position, (dimension, value) in enumerate(values):
                rows.append({'dimensions': {'date': day, dimension: value}, 'metrics': {'totalUsers': base // (position + 1), 'sessions': (base + 30) // (position + 1)}})
    missing = ['2026-11-17'] if start <= '2026-11-17' <= end else []
    return {'total': len(rows), 'rows': rows[offset:offset + 100], 'flags': [], 'missing_dates': missing}


def _ga4(handler, params, store, error):
    operation = params.get('operation') or 'status'
    job, config = store['job'], store['config']
    extra = {}
    if operation == 'status':
        _ga4_advance(store)
    elif operation == 'save':
        if params.get('revision') != config['revision']:
            raise error('La configuration a changé ailleurs. Rechargez la page avant d’enregistrer vos modifications.', 400)
        if not re.fullmatch(r'[0-9]{6,12}', params.get('property_id', '')):
            raise error('ID de propriété GA4 invalide.', 400)
        hosts = [host.strip().lower() for host in params.get('hosts', '').split(',') if host.strip()]
        if not hosts:
            raise error('Indiquez au moins un domaine public.', 400)
        secret = params.get('service_account_json', '').strip()
        if secret:
            try:
                if not json.loads(secret).get('client_email'):
                    raise ValueError
            except (ValueError, AttributeError):
                raise error('Compte de service JSON invalide.', 400)
            store['secret'] = True
        config.update({key: params.get(key, config[key]) for key in ('property_id', 'stream_id', 'timezone', 'history_start')})
        config.update({'hosts': hosts, 'sync_enabled': params.get('sync_enabled') == '1', 'dashboard_enabled': params.get('dashboard_enabled') == '1',
                       'revision': 'r' + str(int(config['revision'][1:]) + 1)})
    elif operation == 'test':
        if not store['secret']:
            raise error('Configurez le compte de service GA4.', 400)
        extra['test'] = {'message': 'Connexion GA4 confirmée : propriété ' + config['property_id'] + ' lisible.', 'flags': []}
    elif operation == 'start':
        start, end = params.get('start', ''), params.get('end', '')
        if _active(job, ('queued', 'running', 'retrying')):
            raise error('Un chargement GA4 est déjà actif.', 400)
        if not (re.fullmatch(r'\d{4}-\d{2}-\d{2}', start) and re.fullmatch(r'\d{4}-\d{2}-\d{2}', end)) or start > end:
            raise error('Période invalide.', 400)
        if start < config['history_start'] or end >= TODAY.isoformat():
            raise error('La période doit commencer après le début de collecte et se terminer au plus tard hier.', 400)
        store['steps'] += 1
        store['job'] = {'id': 'b%031d' % store['steps'], 'status': 'queued', 'start': start, 'end': end, 'chunk_start': start, 'chunk_end': end, 'kind': 'totals',
                        'processed': 0, 'days': 0, 'missing': 0, 'limited': 0, 'detail_warnings': 0, 'automatic': False,
                        'message': 'Chargement planifié. Vous pouvez quitter cette page.', 'created_at': TODAY.isoformat() + ' 09:00:00', 'updated_at': TODAY.isoformat() + ' 09:00:00'}
    elif operation == 'cancel':
        if params.get('job_id') != job.get('id'):
            raise error('Ce chargement a été remplacé.', 400)
        if _active(job, ('queued', 'running', 'retrying')):
            job.update(status='cancelled', message='Chargement arrêté. Les lots terminés restent disponibles; le lot incomplet reste invisible.')
    elif operation == 'resume':
        if params.get('job_id') != job.get('id') or job.get('status') != 'failed':
            raise error('Ce chargement ne peut pas être repris.', 400)
        job['status'] = 'queued'
    elif operation == 'preview':
        try:
            extra['preview'] = _ga4_preview(store, params.get('kind', 'totals'), params.get('start', ''), params.get('end', ''), max(0, int(params.get('offset') or 0)))
        except ValueError as problem:
            raise error(str(problem) or 'Période invalide.', 400)
    else:
        raise error('Opération inconnue.', 400)
    handler.send_json(dict(_ga4_state(store), **extra))


def _meta_state(store):
    job = store['meta']
    public = {key: job[key] for key in ('id', 'status', 'label', 'account_id', 'created_at', 'updated_at', 'inserted', 'skipped', 'current_day_skipped',
                                         'processed', 'pages', 'percent', 'message', 'first_date', 'last_date') if key in job}
    public['campaigns'] = len(job.get('campaigns', []))
    public['active'] = _active(job, ('queued', 'creating', 'waiting', 'importing', 'retrying'))
    return {'job': public, 'profiles': copy.deepcopy(PROFILES)}


def _meta_advance(store):
    job = store['meta']
    if not _active(job, ('queued', 'creating', 'waiting', 'importing', 'retrying')):
        return
    if job['status'] in ('queued', 'creating', 'waiting') and job['percent'] < 100:
        job.update(status='waiting', percent=min(100, job['percent'] + 40), message='Meta prépare le rapport des dépenses quotidiennes.')
    elif job['status'] != 'importing':
        job.update(status='importing', message='Import des journées manquantes.', first_date='2024-03-01', last_date=YESTERDAY,
                   processed=1840, inserted=212, skipped=1628, pages=4, campaigns=['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'], current_day_skipped=3)
    else:
        job.update(status='completed', message='Chargement terminé : 212 journées ajoutées, 1 628 déjà présentes.')


def _meta(handler, params, store, error):
    operation = params.get('operation') or 'status'
    job = store['meta']
    if operation == 'status':
        _meta_advance(store)
    elif operation == 'start':
        if _active(job, ('queued', 'creating', 'waiting', 'importing', 'retrying')):
            raise error('Un chargement est déjà en cours. Attendez ou arrêtez-le avant d’en lancer un autre.', 400)
        profile = next((row for row in PROFILES if row['id'] == params.get('profile_id') and row['configured']), None)
        if not profile:
            raise error('Choisissez une clé Meta configurée.', 400)
        store['steps'] += 1
        store['meta'] = {'id': 'm%031d' % store['steps'], 'status': 'queued', 'label': profile['label'], 'account_id': profile['account_id'],
                         'created_at': TODAY.isoformat() + ' 09:00:00', 'updated_at': TODAY.isoformat() + ' 09:00:00', 'inserted': 0, 'skipped': 0,
                         'current_day_skipped': 0, 'processed': 0, 'pages': 0, 'percent': 0, 'campaigns': [], 'message': 'Chargement planifié. Vous pouvez quitter cette page.'}
    elif operation == 'cancel':
        if params.get('job_id') != job.get('id'):
            raise error('Ce chargement a été remplacé.', 400)
        if _active(job, ('queued', 'creating', 'waiting', 'importing', 'retrying')):
            job.update(status='cancelled', message='Chargement arrêté. Les journées déjà importées restent disponibles.')
    else:
        raise error('Opération inconnue.', 400)
    handler.send_json(_meta_state(store))


def handle(handler, params, state):
    action = params.get('action')
    if action not in ('triplan_ga4_loader', 'triplan_meta_campaign_loader'):
        return False
    store = seed(state)
    error = state['PreviewError']
    if handler.command != 'POST':
        raise error('Action inconnue.', 400)
    (_ga4 if action == 'triplan_ga4_loader' else _meta)(handler, params, store, error)
    return True
