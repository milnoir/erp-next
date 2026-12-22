"""In-memory « Tâches planifiées » (#668) for the loopback CRM Next preview. Synthetic data only; nothing runs.

Shapes follow CrmNextCronAudit (triplan_next_cron_audit: read, what the classic template prints from
ScheduledJobsAudit::snapshot()) and the classic run_scheduled_action_now action (mode job + action_key, or mode pending
+ action_id; ScheduledActionRunner's checks and wording). The registry covers every scheduler and runtime state, a
capped « 100+ » queue with queued arguments, every log tone and a job without history; the Action Scheduler queue has
copies that can and cannot be tested; the history and WP-Cron run over several pages. A successful run adds the
dispatch line to the history and the queued copy (group triplan-manual) to the queue, as the server does. Triggers:
« google_reviews_sync » and action #7104 answer a confirmed refusal (400), « seo_sitemap_generate » a server error
(500, an uncertain result). Opened with ?preview=lecture, the page reads as a person without manage_options: no run.
"""
import copy
import json
from datetime import datetime, timedelta

NOW = datetime(2026, 12, 15, 10, 30, 0)
BASE = int(datetime(2026, 12, 15, 9, 30, 0).timestamp())


def when(minutes):
    return (NOW + timedelta(minutes=minutes)).strftime('%d/%m/%Y %H:%M:%S')


def manual(mode, description):
    return {'mode': mode, 'description': description}


def job(key, label, scheduler, hook, cadence, owner, runtime, latest, manual_run, **extra):
    row = {'key': key, 'label': label, 'hook': hook, 'owner': owner, 'scheduler': scheduler, 'cadence': cadence,
           'runtime': {'status': '', 'next': '', 'message': '', 'pending': None, 'capped': False, 'samples': [], **runtime},
           'latest': latest, 'parameters': [], 'logic': '', 'logs': 'wp_triplan_cron_audit_logs via CronAuditLogStore.', 'sources': [], 'notes': '',
           'manual': manual_run}
    row.update(extra)
    return row


def latest(status, minutes, success, failed):
    return {'status': status, 'started': when(minutes), 'success': success, 'failed': failed}


START_HOOK, END_HOOK = 'triplan_lifecycle_edition_start', 'triplan_lifecycle_edition_end'
CLONE = 'Execute une copie immediate avec les memes arguments; les gardes temporelles restent actives.'


def registry():
    return [
        job('lead_confirmed_to_current', 'Leads confirmes vers voyage en cours', 'server_cron', '', 'Selon le cron serveur externe.', 'Cycle de vie leads',
            {'status': 'external', 'message': 'Cron serveur externe.'}, latest('success', -30, 12, 0), manual('none', 'Robot historique retire.'),
            sources=['includes/Functions/leads-loop.php', 'includes/Models/Lead.php'],
            logic='Parcourt les leads confirmes dont la date de depart est atteinte, puis les bascule vers le statut voyage en cours.',
            notes='Remplace par des actions exactes et un reconciliateur borne.'),
        job('edition_lifecycle_start', 'Demarrage exact d une edition', 'action_scheduler', START_HOOK, 'Action unique a la date de depart de chaque edition.',
            'Cycle de vie voyages de groupe', {'status': 'queued', 'next': when(45), 'message': 'File Action Scheduler.', 'pending': 100, 'capped': True,
                                               'samples': ['{"edition_id":208470,"expected_timestamp":1765836000}', '{"edition_id":208471,"expected_timestamp":1765922400}',
                                                           '{"edition_id":208472,"expected_timestamp":1766008800}']},
            latest('success', -55, 3, 0), manual('clone', CLONE),
            parameters=[{'name': 'edition_id', 'description': 'Edition a valider et faire avancer.'},
                        {'name': 'expected_timestamp', 'description': 'Version temporelle qui invalide une ancienne action apres modification.'}],
            logic='Valide la date courante, passe l edition en cours puis synchronise les leads confirmes rattaches. Une action ancienne ou precoce ne force jamais la transition.',
            logs='Action Scheduler et wp_triplan_cron_audit_logs.', sources=['includes/Scheduling/LifecycleScheduler.php', 'includes/Models/Edition.php'],
            notes='Action idempotente, unique et groupee par cycle de vie booking.'),
        job('edition_lifecycle_end', 'Cloture exacte d une edition', 'action_scheduler', END_HOOK, 'Action unique a la date de retour de chaque edition.',
            'Cycle de vie voyages de groupe', {'status': 'queued', 'next': when(180), 'message': 'File Action Scheduler.', 'pending': 4,
                                               'samples': ['{"edition_id":208470,"expected_timestamp":1766095200}']},
            latest('partial', -240, 5, 1), manual('clone', 'Execute une copie immediate sans contourner la date de fin.'),
            parameters=[{'name': 'edition_id', 'description': 'Edition a cloturer.'}], logic='Passe l edition en voyage termine puis met a jour les leads.'),
        job('whatsapp_evaluation_reminder', 'Rappel évaluation WhatsApp à 24 h', 'action_scheduler', 'triplan_whatsapp_evaluation_reminder', '24 h apres le premier envoi.',
            'Evaluations', {'status': 'empty', 'message': 'File Action Scheduler.', 'pending': 0}, latest('failed', -600, 0, 2),
            manual('clone', 'Les mêmes contrôles et la date d’échéance restent obligatoires.'), logic='Relance une seule fois un voyageur sans reponse.'),
        job('email_outbox_sweep', 'Envoi des emails dus', 'action_scheduler', 'triplan_email_outbox_sweep', 'Chaque minute.', 'Emails',
            {'status': 'queued', 'next': when(1), 'message': 'File Action Scheduler.', 'pending': 1}, latest('success', -1, 8, 0),
            manual('job', 'Lance un lot borne de messages dus; le verrou par ligne evite un double envoi.'), logic='Envoie les messages dus de l outbox, par lots bornes.'),
        job('google_reviews_sync', 'Synchronisation des avis Google', 'wp_cron', 'triplan_google_reviews_sync', 'Hebdomadaire.', 'Site public',
            {'status': 'scheduled', 'next': when(2880), 'message': 'File WP-Cron.', 'pending': 1}, latest('skipped', -10080, 0, 0),
            manual('job', 'Lance une recuperation Google Places immediate via la file.'), logic='Recupere les avis Google Places et met a jour le cache.'),
        job('seo_sitemap_generate', 'Generation des sitemaps', 'wp_cron', 'triplan_seo_sitemap_generate', 'Quotidienne.', 'SEO',
            {'status': 'empty', 'message': 'File WP-Cron.', 'pending': 0}, None,
            manual('job', 'Regenerera les sitemaps et llms.txt via le hook de production.'), logic='Regenere les sitemaps XML et llms.txt.'),
        job('meta_ads_daily_sync', 'Synchronisation des dépenses Meta Ads', 'action_scheduler', 'triplan_meta_ads_daily_sync', 'Toutes les heures, tous les jours, toutes les semaines ou tous les 30 jours.', 'Marketing',
            {'status': 'not_available', 'message': 'API Action Scheduler indisponible.'}, latest('running', -45, 0, 0),
            manual('job', 'Lance une synchronisation Meta Ads immediate via la file.'), logic='Synchronise la depense publicitaire par campagne et par jour.'),
        job('manual_scheduled_action_dispatch', 'Lancement manuel depuis le CRM', 'crm_manual', '', 'A la demande d un administrateur.', 'Audit CRM',
            {'status': 'manual', 'message': 'Declenchement manuel CRM.'}, latest('success', -120, 1, 0), manual('none', 'Entree d audit interne.'),
            logic='Trace chaque mise en file manuelle depuis cette page.'),
        job('legacy_lead_followup', 'Relance leads (legacy)', 'legacy_disabled', 'triplan_async_lead_followup_legacy', 'Retire.', 'Leads',
            {'status': 'disabled', 'message': 'Action legacy desactivee.', 'pending': 2, 'samples': ['{"lead_id":4512,"email":"[masque]"}']}, None,
            manual('none', 'Robot historique retire.'), logic='Ancien robot de relance, remplace par les workflows.'),
        job('contact_denorm_backfill', 'Rattrapage des contacts', 'server_cron_fallback', '', 'Toutes les 10 minutes tant qu il reste des lots.', 'Contacts',
            {'status': 'external', 'message': 'Fallback cron serveur borne.'}, latest('success', -10, 200, 0),
            manual('none', 'Le backfill chaine ses propres lots et requiert un offset controle.'), logic='Recopie les champs de contact denormalises par lots.'),
        job('request_shutdown_flush', 'Envoi en fin de requete', 'request_shutdown', 'shutdown', 'A chaque requete concernee.', 'Integrations',
            {'status': 'request', 'message': 'Execution en fin de requete, sans file durable.'}, latest('sent', -3, 1, 0),
            manual('none', 'Mecanisme interne de fin de requete.'), logic='Vide la file en memoire a la fin de la requete.'),
        job('github_backup', 'Sauvegarde quotidienne', 'github_actions', 'schedule 0 4 * * *', 'Chaque jour a 4 h.', 'Exploitation',
            {'status': 'external', 'message': 'Planification geree par GitHub Actions.'}, latest('delivered', -390, 1, 0),
            manual('none', 'Execution geree dans GitHub Actions.'), logic='Sauvegarde la base et les fichiers.'),
        job('async_lead_followup', 'Suivi asynchrone des leads', 'action_scheduler', 'triplan_async_lead_followup', 'A la creation de chaque lead.', 'Leads',
            {'status': 'queued', 'next': when(-20), 'message': 'File Action Scheduler.', 'pending': 3, 'samples': ['{"lead_id":4519,"phone":"[masque]"}']},
            latest('success', -20, 1, 0), manual('none', 'Risque de renvoyer des donnees client et de dupliquer les integrations.'),
            logic='Envoie les integrations du lead (Sheets, CAPI) apres la reponse.'),
        job('cron_audit_prune', 'Nettoyage du journal', 'action_scheduler', 'triplan_cron_audit_prune', 'Quotidienne.', 'Audit CRM',
            {'status': 'empty', 'message': 'File Action Scheduler.', 'pending': 0}, latest('cancelled', -1440, 0, 0),
            manual('none', 'Nettoyage destructif soumis a la retention quotidienne.'), logic='Supprime les lignes de journal de plus de 90 jours.'),
        job('undeclared_job', '', '', '', '', '', {'status': 'not_available'}, None, manual('none', 'Execution manuelle non declaree.')),
    ]


def queue():
    rows = [
        (7101, START_HOOK, 'triplan-booking-lifecycle', 45, 'pending', '{"edition_id":208470,"expected_timestamp":1765836000}', True, CLONE),
        (7102, START_HOOK, 'triplan-booking-lifecycle', -50, 'failed', '{"edition_id":208468,"expected_timestamp":1765746000}', True, CLONE),
        (7103, START_HOOK, 'triplan-booking-lifecycle', -1, 'in-progress', '{"edition_id":208469,"expected_timestamp":1765790000}', False, ''),
        (7104, END_HOOK, 'triplan-booking-lifecycle', 180, 'pending', '{"edition_id":208470,"expected_timestamp":1766095200}', True,
         'Execute une copie immediate sans contourner la date de fin.'),
        (7105, 'triplan_async_lead_followup', 'triplan-leads', -20, 'pending', '{"lead_id":4519,"phone":"[masque]"}', False, ''),
        (7106, 'woocommerce_cleanup_sessions', '', 300, 'pending', '[arguments masques: hook non Triplan]', False, ''),
        (7107, 'triplan_email_outbox_sweep', 'triplan-emails', 1, 'pending', '', False, ''),
    ]
    return [{'id': id_, 'next': when(minutes) if minutes is not None else '', 'status': status, 'hook': hook, 'group': group, 'args': args,
             'canClone': can, 'description': description} for id_, hook, group, minutes, status, args, can, description in rows]


def wp_cron():
    hooks = [('wp_version_check', 'twicedaily', 43200), ('wp_update_plugins', 'twicedaily', 43200), ('triplan_google_reviews_sync', 'weekly', 604800),
             ('wp_scheduled_delete', 'daily', 86400), ('delete_expired_transients', 'daily', 86400), ('action_scheduler_run_queue', 'every_minute', 60)]
    rows = []
    for index in range(62):
        hook, schedule, interval = hooks[index % len(hooks)]
        rows.append({'next': when(index * 7), 'hook': hook, 'schedule': schedule if index % 9 else 'single', 'interval': interval if index % 9 else 0,
                     'args': '{"site":"staging"}' if index % 5 == 0 else ''})
    return rows


def history():
    keys = [('email_outbox_sweep', 'action_scheduler', 'success'), ('edition_lifecycle_start', 'action_scheduler', 'success'),
            ('edition_lifecycle_end', 'action_scheduler', 'partial'), ('whatsapp_evaluation_reminder', 'action_scheduler', 'failed'),
            ('lead_confirmed_to_current', 'server_cron', 'success'), ('meta_ads_daily_sync', 'action_scheduler', 'running'),
            ('google_reviews_sync', 'wp_cron', 'skipped'), ('manual_scheduled_action_dispatch', 'crm_manual', 'success')]
    rows = []
    for index in range(128):
        key, scheduler, status = keys[index % len(keys)]
        failed = 2 if status == 'failed' else 1 if status == 'partial' else 0
        diagnostic = ('Meta a refuse le modele: template_not_approved (lead 4519, edition 208470). Nouvelle tentative a la prochaine echeance.' if status == 'failed'
                      else '{"processed":6,"skipped":1,"reason":"edition_already_current"}' if status == 'partial' else '')
        rows.append({'started': when(-index * 11), 'action': key, 'scheduler': scheduler, 'status': status, 'success': 0 if status == 'failed' else 4,
                     'failed': failed, 'duration': '%s s' % ('{:.2f}'.format((index % 17) * 0.37).replace('.', ',')), 'diagnostic': diagnostic})
    return rows


def seed(state):
    if 'cron_audit' not in state:
        state['cron_audit'] = {'jobs': registry(), 'actionScheduler': queue(), 'wpCron': wp_cron(), 'logs': history(), 'next_id': 7200}
    return state['cron_audit']


def metrics(store):
    events = store['actionScheduler']
    return {'documented_jobs': len(store['jobs']), 'pending_actions': sum(job['runtime']['pending'] or 0 for job in store['jobs']),
            'wp_cron_events': len(store['wpCron']), 'action_scheduler_events': len(events),
            'failures_24h': sum(1 for log in store['logs'] if log['status'] in ('failed', 'partial')), 'stale_running': 1,
            'failed_actions': sum(1 for event in events if event['status'] == 'failed'), 'overdue_actions': 2}


def read_only(handler):
    headers = getattr(handler, 'headers', None)
    return 'preview=lecture' in str(headers.get('Referer', '') if headers else '')


def payload(store, can_run=True):
    return {'canRun': can_run, 'metrics': metrics(store), **copy.deepcopy({key: store[key] for key in ('jobs', 'wpCron', 'actionScheduler', 'logs')})}


def dispatch(store, key, hook, context):
    """ScheduledActionRunner::auditDispatch: the queued copy and its audit line."""
    action_id = store['next_id'] = store['next_id'] + 1
    store['actionScheduler'].insert(0, {'id': action_id, 'next': when(0), 'status': 'pending', 'hook': hook, 'group': 'triplan-manual',
                                        'args': context.pop('args', ''), 'canClone': False, 'description': ''})
    line = {**context, 'requested_action_key': key, 'hook': hook, 'queued_action_id': action_id, 'requested_by': 1}
    store['logs'].insert(0, {'started': when(0), 'action': 'manual_scheduled_action_dispatch', 'scheduler': 'crm_manual', 'status': 'success', 'success': 1,
                             'failed': 0, 'duration': '0,04 s', 'diagnostic': json.dumps(line, separators=(',', ':'))})
    return {'action_id': action_id, 'action_key': key, 'hook': hook, 'message': 'Action mise en file. Le resultat apparaitra dans l historique.'}


def run(store, params, error):
    mode = str(params.get('mode') or '')
    if mode == 'job':
        key = str(params.get('action_key') or '')
        found = next((item for item in store['jobs'] if item['key'] == key), None)
        if not found:
            raise error('Job planifie inconnu.', 400)
        if found['manual']['mode'] != 'job':
            raise error(found['manual']['description'] or 'Ce job ne peut pas etre lance manuellement.', 400)
        if key == 'google_reviews_sync':
            raise error('Action Scheduler a refuse la mise en file.', 400)
        if key == 'seo_sitemap_generate':
            raise error('Erreur serveur.', 500)
        return dispatch(store, key, found['hook'], {'source': 'registry'})
    if mode == 'pending':
        try:
            action_id = int(params.get('action_id') or 0)
        except ValueError:
            action_id = 0
        event = next((item for item in store['actionScheduler'] if item['id'] == action_id), None)
        if not event:
            raise error('Action planifiee introuvable.', 400)
        if not event['canClone'] or action_id == 7104:
            raise error('Cette action ne peut pas etre relancee depuis son statut actuel.', 400)
        found = next(item for item in store['jobs'] if item['hook'] == event['hook'])
        return dispatch(store, found['key'], event['hook'], {'source': 'pending_action', 'source_action_id': action_id, 'args': event['args']})
    raise error('Mode de déclenchement invalide.', 400)


def handle(handler, params, state):
    action = params.get('action')
    if action not in ('triplan_next_cron_audit', 'run_scheduled_action_now'):
        return False
    store = seed(state)
    error = state['PreviewError']
    if handler.command != 'POST':
        raise error('Action inconnue.', 422)
    if action == 'triplan_next_cron_audit':
        if (params.get('operation') or 'read') != 'read':
            raise error('Action inconnue.', 422)
        handler.send_json(payload(store, not read_only(handler)))
        return True
    if read_only(handler):
        raise error('Accès refusé.', 403)
    handler.send_json(run(store, params, error))
    return True
