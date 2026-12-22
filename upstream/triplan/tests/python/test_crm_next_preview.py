"""Exercise only the loopback preview's synthetic in-memory editing contracts."""
import base64
from datetime import date, timedelta
import importlib.util
import io
import json
from html.parser import HTMLParser
from pathlib import Path
import unittest


class PreviewTest(unittest.TestCase):
    def setUp(self):
        source = Path(__file__).resolve().parents[2] / 'scripts/preview-crm-next.py'
        spec = importlib.util.spec_from_file_location('crm_next_preview_test', source)
        self.preview = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.preview)
        self.handler = object.__new__(self.preview.Handler)
        self.handler.command = 'POST'
        self.responses = []
        self.handler.send_json = lambda data, status=200, success=True, **kwargs: self.responses.append((data, status, success, kwargs))

    def acquire(self, token='test-tab-one', ids=(1001, 2001)):
        claims = {}
        for record_id in ids:
            record = self.preview.presence({'operation': 'acquire', 'object_id': record_id, 'token': token})['record']
            self.assertTrue(record['owned'])
            claims[str(record_id)] = {'token': token, 'revision': record['revision']}
        return json.dumps(claims)

    def edition_request(self, action, **values):
        self.handler.dispatch_api({'action': action, 'nonce': self.preview.NONCE, **values})
        return self.responses[-1][0]

    def test_destination_collection_projects_current_records_and_exact_counts(self):
        self.preview.DESTINATIONS[9001]['price'] = 0
        self.preview.DESTINATIONS[9002]['status'] = 'private'
        result = self.edition_request('triplan_next_destination_collection', operation='list')
        self.assertEqual(result['total'], len(result['rows']))
        first = next(row for row in result['rows'] if row['id'] == 9001)
        self.assertEqual(first['price'], 0)
        self.assertEqual(first['editions_total'], self.preview.destination_row(9001)['editionCounts']['all'])
        self.assertEqual(next(row for row in result['rows'] if row['id'] == 9002)['post_status'], 'private')
        self.assertTrue(result['canCreate'])
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_destination_collection', operation='save')

    def test_agenda_adds_the_tasks_and_the_accounts_editions_read_only(self):
        """The agenda's sources in Triplan (#1116): the tasks module's, « Mes éditions », then the absences (#1377), each opening its page."""
        config = self.edition_request('crm_next_calendar', operation='config')
        self.assertEqual(['events', 'tasks', 'editions', 'absences'], [source['key'] for source in config['sources']])
        first = date.today().replace(day=1)
        items = self.edition_request('crm_next_calendar', operation='range', start=first.isoformat(), end=(first + timedelta(days=41)).isoformat(),
                                     sources='editions')['items']
        expected = sorted(self.preview.PERSONAL_EDITIONS.values(), key=lambda row: (row['start'], row['title']))
        self.assertEqual([(f'editions:{row["id"]}', row['start'], row['end'], f'calendar?edition_id={row["id"]}') for row in expected],
                         [(item['id'], item['start'], item['end'], item['url']) for item in items])
        self.assertTrue(all(item['allDay'] and not item['editable'] for item in items))
        tasks = self.edition_request('crm_next_calendar', operation='range', start=first.isoformat(), end=(first + timedelta(days=41)).isoformat(),
                                     sources='tasks')['items']
        self.assertTrue(tasks)
        self.assertTrue(all(item['url'] == 'tasks?task_id=' + item['id'].split(':')[1] and not item['allDay'] for item in tasks))
        # Colleagues see who is absent and when, never the kind or the reason.
        absences = self.edition_request('crm_next_calendar', operation='range', start=f'{first.year}-08-01', end=f'{first.year}-08-31', sources='absences')['items']
        self.assertEqual([(f'{first.year}-08-03', f'{first.year}-08-08')], [(item['start'], item['end']) for item in absences])
        self.assertTrue(all(item['title'].startswith('Absent · ') and item['allDay'] and not item['editable'] and not item['details'] for item in absences))

    def test_edition_range_and_presence_read_use_canonical_synthetic_values(self):
        rows = self.edition_request('get_editions_by_date_range', start_date='2026-11-24', end_date='2026-11-24')
        self.assertEqual([row['id'] for row in rows], [3001, 3004, 3005])
        record = self.preview.presence({'operation': 'edition', 'object_id': 3001, 'token': 'test-reader'})
        self.assertEqual(record['edition']['places'], 24)
        self.assertEqual(record['edition']['teamAssignments']['accompagnateur'], [8001])
        self.assertEqual(record['revision'], 1)
        self.assertFalse(record['record']['owned'])
        self.assertEqual(self.preview.LEASES, {})
        travelers = self.edition_request('get_leads_for_edition', edition_id='3001')['leads']
        self.assertTrue(travelers)
        self.assertTrue(all(set(row) == {'id', 'full_name'} for row in travelers))

    def test_edition_preload_and_scalar_save_require_claims_and_revisions(self):
        preload = self.edition_request('triplan_edition_table_context', operation='preload', input='{"ids":[3001]}')
        self.assertEqual(len(preload['contexts']), 10)
        context = next(item for item in preload['contexts'] if item['field'] == 'places')
        request = {'id': '3001', 'field': 'places', 'operation': 'save',
                   'input': json.dumps({'value': '30', 'version': context['version']})}
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_edition_table', **request)
        request['_crm_presence'] = self.acquire(ids=(3001,))
        result = self.edition_request('triplan_edition_table', **request)
        self.assertEqual(result['editions'][0]['places'], 30)
        self.assertEqual(result['editions'][0]['available'], 12)
        self.assertEqual(result['revisions'], {'3001': 2})
        self.assertNotEqual(result['context']['version'], context['version'])
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_edition_table', **request)
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError) as caught:
            self.edition_request('triplan_edition_table', **request)
        self.assertEqual(caught.exception.status, 405)

    def test_edition_team_move_checks_every_affected_lease_before_mutating(self):
        context = self.preview.edition_context(3004, 'team')
        person = next(person for person in context['options'] if person['id'] == 8001)
        self.assertEqual([row['id'] for row in person['busy']], [3001])
        request = {'id': '3004', 'field': 'team', 'operation': 'save',
                   'input': json.dumps({'action': 'add', 'role': 'accompagnateur', 'user': 8001,
                                        'confirmed': True, 'editionIds': [3001], 'version': context['version']}),
                   '_crm_presence': self.acquire(ids=(3004,))}
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_edition_table', **request)
        self.assertEqual(self.preview.EDITIONS[3001]['teamAssignments']['accompagnateur'], [8001])
        self.assertEqual(self.preview.EDITIONS[3004]['teamAssignments']['accompagnateur'], [])
        request['_crm_presence'] = self.acquire(ids=(3001, 3004))
        saved = self.edition_request('triplan_edition_table', **request)
        self.assertEqual(saved['revisions'], {'3004': 2, '3001': 2})
        self.assertEqual(self.preview.EDITIONS[3001]['teamAssignments']['accompagnateur'], [])
        self.assertEqual(self.preview.EDITIONS[3004]['teamAssignments']['accompagnateur'], [8001])

    def test_edition_provider_wizard_saves_actual_assignment_flags(self):
        context = self.preview.edition_context(3001, 'transport')
        self.assertEqual(context['options'][0]['capacityQuotes']['24']['amount'], 2200)
        drivers = self.edition_request('triplan_provider_drivers', provider_id='8101')['drivers']
        result = self.edition_request('triplan_edition_table', id='3001', field='transport', operation='save',
                                     _crm_presence=self.acquire(ids=(3001,)),
                                     input=json.dumps({'action': 'update', 'index': 0, 'version': context['version'],
                                                       'capacity': '30', 'cost': '2600', 'status': 'Traité',
                                                       'organizerNote': 'Test — provider draft', 'teamIds': [8001],
                                                       'driverId': drivers[0]['contact_id'], 'shareDriver': True}))
        row = result['editions'][0]['transports'][0]
        self.assertEqual((row['capacity'], row['cost'], row['status']), (30, 2600, 'Traité'))
        self.assertTrue(row['shareDriver'])
        self.assertEqual(row['driverId'], 8401)
        self.assertEqual(row['organizerNote'], 'Test — provider draft')

    def test_edition_settings_planning_and_whatsapp_keep_versioned_boundaries(self):
        settings = self.edition_request('triplan_next_edition', id='3002', operation='settings_context')
        self.assertEqual(settings['affectedIds'], [3001])
        result = self.edition_request('triplan_next_edition', id='3002', operation='settings_save',
                                     _crm_presence=self.acquire(ids=(3001, 3002)),
                                     input=json.dumps({'version': settings['version'], 'featured': True,
                                                       'payment_config_mode': 'override', 'payment_methods': ['transfer'],
                                                       'bank_transfer_mode': 'manual_followup', 'custom_option_values': {'room_type': ['Twin']}}))
        self.assertEqual(result['revisions'], {'3002': 2, '3001': 2})
        self.assertFalse(self.preview.EDITIONS[3001]['featured'])
        self.assertEqual(self.preview.EDITIONS[3002]['customOptions'][0]['values'], ['Twin'])
        row = self.preview.edition_row(3002)
        self.edition_request('triplan_next_edition', id='3002', operation='planning', published='1',
                             version=row['teamPlanning']['version'], _crm_presence=self.acquire(ids=(3002,)))
        self.assertTrue(self.preview.EDITIONS[3002]['teamPlanning']['published'])
        context = self.edition_request('triplan_wa_group_read', record_id='3002')
        result = self.edition_request('triplan_wa_group_action', record_id='3002', operation='save_link',
                                     expected=context['overview']['version'], link='https://chat.whatsapp.com/TEST-LOCAL-ONLY',
                                     _crm_presence=self.acquire(ids=(3002,)))
        self.assertEqual(result['overview']['link'], 'https://chat.whatsapp.com/TEST-LOCAL-ONLY')
        with self.assertRaises(self.preview.PreviewError) as caught:
            self.edition_request('triplan_wa_group_action', record_id='3002', operation='invite', _crm_presence=self.acquire(ids=(3002,)))
        self.assertEqual(caught.exception.status, 422)

    def test_edition_bulk_actions_follow_the_signed_preview_contract(self):
        bulk = lambda **values: self.edition_request('triplan_editions_bulk', **values)
        preview = bulk(operation='preview', bulk_action='off_sale', edition_ids='[3001, 3005, 3006, 3008]')
        states = {row['id']: (row['state'], row['message']) for row in preview['rows']}
        self.assertEqual(states[3001], ('ready', 'Prête'))
        self.assertEqual(states[3005], ('skipped', 'Déjà hors vente.'))
        self.assertEqual(states[3006][0], 'skipped')
        first, interrupted = (next(row for row in preview['rows'] if row['id'] == record_id) for record_id in (3001, 3008))
        self.assertEqual(bulk(operation='execute', payload=first['payload'], signature=first['signature'])['phase'], 'done')
        self.assertEqual(self.preview.EDITIONS[3001]['sale_status'], 'unavailable')
        # The simulated lost answer happens once; replaying the same signed row then applies it.
        with self.assertRaises(self.preview.PreviewError) as caught:
            bulk(operation='execute', payload=interrupted['payload'], signature=interrupted['signature'])
        self.assertEqual(caught.exception.status, 503)
        bulk(operation='execute', payload=interrupted['payload'], signature=interrupted['signature'])
        self.assertEqual(self.preview.EDITIONS[3008]['sale_status'], 'unavailable')
        with self.assertRaises(self.preview.PreviewError) as caught:
            bulk(operation='execute', payload=first['payload'], signature='tampered')
        self.assertEqual(caught.exception.status, 403)
        evaluation = bulk(operation='preview', bulk_action='evaluation', edition_ids='[3002]')['rows']
        self.assertEqual([(row['recipient'], row['state']) for row in evaluation], [('Test — Salma', 'ready'), ('Test — Karim', 'skipped')])
        sent = bulk(operation='execute', payload=evaluation[0]['payload'], signature=evaluation[0]['signature'])
        self.assertEqual(sent, bulk(operation='execute', payload=evaluation[0]['payload'], signature=evaluation[0]['signature']))
        self.assertEqual(sent['phase'], 'accepted')
        published = bulk(operation='preview', bulk_action='publish', edition_ids='[3002]')['rows'][0]
        bulk(operation='execute', payload=published['payload'], signature=published['signature'])
        self.assertTrue(self.preview.edition_row(3002)['teamPlanning']['published'])
        self.assertEqual(bulk(operation='preview', bulk_action='publish', edition_ids='[3002]')['rows'][0]['message'], 'Planning déjà publié.')
        with self.assertRaises(self.preview.PreviewError):
            bulk(operation='preview', bulk_action='publish', edition_ids=json.dumps(list(range(1, 202))))
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError) as caught:
            bulk(operation='preview', bulk_action='publish', edition_ids='[3002]')
        self.assertEqual(caught.exception.status, 405)

    def test_edition_whatsapp_group_matches_the_manual_panel_contract(self):
        group = self.edition_request('triplan_wa_group_read', record_id='3001')
        overview = group['overview']
        self.assertEqual((group['kind'], group['status']['state'], overview['ready']), ('edition', 'ready', True))
        self.assertEqual(overview['customer']['counts']['total'], len(overview['customer']['people']))
        self.assertTrue(overview['customer']['people'])
        self.assertEqual((len(group['logs']['rows']), group['logs']['has_more']), (5, True))
        older = self.edition_request('triplan_wa_group_read', record_id='3001', before=str(group['logs']['before']))
        self.assertEqual((len(older['logs']['rows']), older['logs']['has_more']), (2, False))
        with self.assertRaises(self.preview.PreviewError) as caught:
            self.edition_request('triplan_wa_group_organiser', record_id='3001', organiser_id='4', expected='3')
        self.assertEqual(caught.exception.status, 409)
        claims = self.acquire(ids=(3001,))
        result = self.edition_request('triplan_wa_group_organiser', record_id='3001', organiser_id='4', expected='3', _crm_presence=claims)
        self.assertEqual(result['organiser']['id'], 4)
        invited = self.edition_request('triplan_wa_group_action', record_id='3001', operation='invite_customer', expected=result['overview']['token'],
                                       _crm_presence=self.acquire(ids=(3001,)))
        counts = invited['overview']['customer']['counts']
        self.assertEqual(counts['accepted'], counts['total'])
        self.assertTrue(invited['overview']['late_invitations']['enabled'])
        lead = invited['overview']['customer']['people'][-1]
        # A per-lead write needs no edition lease and passes while nobody holds the lead.
        self.edition_request('triplan_wa_group_action', record_id=str(lead['id']), operation='joined', expected=invited['overview']['version'])
        after = self.edition_request('triplan_wa_group_read', record_id='3001')
        confirmed = next(row for row in after['overview']['customer']['people'] if row['id'] == lead['id'])
        self.assertEqual((confirmed['ok'], confirmed['label']), (True, 'Présence confirmée manuellement'))
        self.acquire(token='test-tab-two', ids=(lead['id'],))
        with self.assertRaises(self.preview.PreviewError) as caught:
            self.edition_request('triplan_wa_group_action', record_id=str(lead['id']), operation='absent', expected=invited['overview']['version'])
        self.assertEqual(caught.exception.status, 409)

    def test_activity_catalogue_reads_duplicates_and_trashes_with_claims(self):
        result = self.edition_request('triplan_next_activity_collection', operation='list')
        self.assertEqual(result['total'], len(result['rows']))
        self.assertEqual({row['post_status'] for row in result['rows']}, {'publish', 'draft', 'pending'})
        record = self.edition_request('triplan_next_activity', operation='read', id='4001')['activity']
        self.assertEqual(record['pricingMode'], 'per_person')
        self.assertEqual([row['price'] for row in record['options']], [900.0, 1200.0])
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_activity', operation='save', id='4001')
        create = lambda token, payload: self.edition_request('triplan_next_creation', type='activity', operation='create', request_id=token, payload=json.dumps(payload))
        with self.assertRaises(self.preview.PreviewError):
            create('test-local-activity-dup-000001', {'duplicate_source': 4001, 'title': record['name']})
        copy = create('test-local-activity-dup-000002', {'duplicate_source': 4001, 'title': 'Test — Copie'})
        duplicated = self.edition_request('triplan_next_activity', operation='read', id=str(copy['id']))['activity']
        # Applicability is stored on providers: only those applying everywhere cover the copy.
        self.assertEqual((duplicated['status'], [row['id'] for row in duplicated['providers']], duplicated['options']), ('publish', [8102], record['options']))
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('crm_trash_catalogue', kind='activity', id=str(copy['id']))
        self.edition_request('crm_trash_catalogue', kind='activity', id=str(copy['id']), _crm_presence=self.acquire(ids=(copy['id'],)))
        rows = self.edition_request('triplan_next_activity_collection')['rows']
        self.assertNotIn(copy['id'], [row['id'] for row in rows])

    def test_newsletter_filters_pages_and_unsubscribes_every_record_of_an_address(self):
        result = self.edition_request('triplan_next_newsletter', operation='list', length='20')
        self.assertEqual((result['recordsTotal'], len(result['data'])), (30, 20))
        self.assertEqual(result['data'][0]['dateLabel'][2], '/')
        dates = [row['date'] for row in result['data']]
        self.assertEqual(dates, sorted(dates, reverse=True))
        self.assertTrue(result['exportUrl'].startswith('/wp-admin/admin-post.php?action=triplan_cold_leads_export'))
        page = self.edition_request('triplan_next_newsletter', operation='list', start='20', length='20')
        self.assertEqual(len(page['data']), 10)
        filtered = self.edition_request('triplan_next_newsletter', operation='list', status='unsubscribed', source='bogus', search='abonne')
        self.assertEqual(filtered['filters'], {'search': 'abonne', 'status': 'unsubscribed', 'source': '', 'from': '', 'to': ''})
        self.assertTrue(filtered['data'] and all(row['status'] == 'unsubscribed' for row in filtered['data']))
        dated = self.edition_request('triplan_next_newsletter', operation='list', **{'from': '2026-09-01', 'to': '2026-10-31'})['data']
        self.assertTrue(dated and all('2026-09-01' <= row['date'][:10] <= '2026-10-31' for row in dated))
        subscribed = self.edition_request('triplan_next_newsletter', operation='list', status='subscribed')['data'][0]
        done = self.edition_request('triplan_next_newsletter', operation='unsubscribe', subscriber_id=str(subscribed['id']))
        self.assertEqual(done['message'], 'Désinscription enregistrée. Cette adresse est exclue des exports de campagnes.')
        rows = {row['id']: row['status'] for row in self.edition_request('triplan_next_newsletter', operation='list', length='500')['data']}
        self.assertEqual(rows[subscribed['id']], 'unsubscribed')
        for values in ({'operation': 'delete', 'subscriber_id': '8001'}, {'operation': 'unsubscribe', 'subscriber_id': '0'}, {'operation': 'unsubscribe', 'subscriber_id': '1'}):
            with self.assertRaises(self.preview.PreviewError):
                self.edition_request('triplan_next_newsletter', **values)
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_newsletter', operation='unsubscribe', subscriber_id='8001')

    def test_email_outbox_filters_counts_resends_cancels_and_switches_sends(self):
        result = self.edition_request('triplan_next_emails', operation='list')
        self.assertEqual((result['recordsTotal'], len(result['data']), result['enabled']), (40, 25, True))
        stamps = [row['updatedAt'] for row in result['data']]
        self.assertEqual(stamps, sorted(stamps, reverse=True))
        self.assertEqual(result['summary']['total'], sum(result['summary'][key] for key in ('queued', 'retrying', 'sent', 'dead', 'canceled')))
        dead = self.edition_request('triplan_next_emails', operation='list', status='dead', search='client')
        self.assertTrue(dead['data'] and all(row['status'] == 'dead' and row['tone'] == 'danger' for row in dead['data']))
        self.assertEqual(dead['summary']['total'], 40, 'the counts ignore the status chosen')
        lead = next(row['leadId'] for row in result['data'] if row['leadId'])
        self.assertEqual([row['leadId'] for row in self.edition_request('triplan_next_emails', operation='list', lead=str(lead))['data']], [lead])
        queued = self.edition_request('triplan_next_emails', operation='list', status='queued')['data'][0]
        self.assertTrue(queued['live'])
        message = self.edition_request('triplan_email_message_body', id=str(queued['id']))
        self.assertIn('Bonjour', message['body_html'])
        self.assertEqual(message['meta']['recipient_email'], queued['recipient'])
        self.assertEqual(self.edition_request('triplan_email_outbox_cancel', id=str(queued['id']))['message'], 'Envoi annulé.')
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_email_outbox_cancel', id=str(queued['id']))
        self.assertEqual(self.edition_request('triplan_email_outbox_retry', id=str(queued['id']))['status'], 'sent')
        self.assertFalse(self.edition_request('triplan_next_emails', operation='system', enabled='0')['enabled'])
        self.assertFalse(self.edition_request('triplan_next_emails', operation='list')['enabled'])
        for values in ({'operation': 'system', 'enabled': 'yes'}, {'operation': 'purge'}):
            with self.assertRaises(self.preview.PreviewError):
                self.edition_request('triplan_next_emails', **values)
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_emails', operation='system', enabled='1')

    def test_whatsapp_templates_appear_after_a_sync_and_a_refused_token_keeps_the_list(self):
        first = self.edition_request('triplan_marketing_whatsapp_templates', operation='list')
        self.assertEqual((first['templates'], first['stale'], first['connection']['checked']), ([], True, False))
        synced = self.edition_request('triplan_marketing_whatsapp_templates', operation='sync')
        self.assertTrue(synced['connection']['ok'])
        self.assertEqual(len(synced['templates']), 8)
        self.assertEqual([row['name'] for row in synced['templates'] if row['declared']], ['evaluation_request', 'rappel_paiement'])
        refused = self.edition_request('triplan_marketing_whatsapp_templates', operation='sync')
        self.assertEqual((refused['connection']['problem'], len(refused['templates'])), ('token_invalid', 8))
        self.assertEqual(refused['synced_at'], synced['synced_at'])
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_marketing_whatsapp_templates', operation='create')
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_marketing_whatsapp_templates', operation='sync')

    def test_whatsapp_costs_and_quality_show_and_the_rates_change_in_the_preview(self):
        # #969: the month's costs, the dialog per month (Meta refused in November), the rates form and the number's health.
        action = 'triplan_marketing_whatsapp_templates'
        listed = self.edition_request(action, operation='list')
        self.assertEqual((listed['costs']['month'], listed['costs']['service']['used'], listed['quality']['phone']['quality']), ('2026-12', 1120, 'YELLOW'))
        self.assertEqual(len(listed['quality']['alerts']), 2)
        december = self.edition_request(action, operation='costs', month='2026-12')
        self.assertEqual((december['report']['service']['billed'], december['ads']['total'], december['meta']['ok']), (120, 2, True))
        self.assertEqual([row['label'] for row in december['history']][-1], 'Décembre 2026')
        self.assertFalse(self.edition_request(action, operation='costs', month='2026-11')['meta']['ok'])
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request(action, operation='pricing', month='2026-12', pricing=json.dumps({'from': '2027-01', 'rates': {'212': {'marketing': '12'}}}))
        saved = self.edition_request(action, operation='pricing', month='2026-12', pricing=json.dumps({'from': '2027-01', 'currency': 'USD', 'free_service': '1000',
            'rates': {'212': {'marketing': '0,05', 'utility': '0.02'}}}))
        self.assertEqual((saved['message'], saved['pricing']['verified'], [period['from'] for period in saved['pricing']['periods']]), ('Tarifs enregistrés.', True, ['2026-10', '2027-01']))
        self.assertEqual(saved['pricing']['periods'][1]['rates']['212']['marketing'], 0.05)

    def test_the_email_reputation_reads_each_sending_domain_over_a_period(self):
        # #972: synthetic rates per sub-domain; the period falls back to 30 days and only « read » exists.
        action = 'triplan_marketing_email_reputation'
        view = self.edition_request(action, operation='read', days='7')
        self.assertEqual((view['days'], [entry['domain'] for entry in view['domains']]), (7, ['notifications.triplan.ma', 'news.triplan.ma']))
        news = view['domains'][1]
        self.assertEqual(news['totals']['sent'], sum(day['sent'] for day in news['days']))
        self.assertEqual((news['tones']['bounce'], news['auth']['mail_from']['state']), ('watch', 'ok'))
        # The DMARC reports of the period: one line per sender, failures first, their messages summed.
        reports = view['dmarc_reports']
        self.assertEqual([source['status'] for source in reports['sources']], ['bad', 'watch', 'good', 'good', 'good'])
        self.assertEqual((reports['messages'], reports['passed']), (sum(s['messages'] for s in reports['sources']), sum(s['passed'] for s in reports['sources'])))
        self.assertEqual(self.edition_request(action, operation='read', days='12')['days'], 30)
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request(action, operation='write')

    def test_the_inbox_lists_conversations_opens_one_and_changes_its_status(self):
        # #977: synthetic WhatsApp conversations; the 24-hour window follows the last message received.
        action = 'triplan_marketing_inbox'
        listed = self.edition_request(action, operation='list', filter='open')
        self.assertEqual(listed['counts']['open'], 3)
        self.assertEqual(len(listed['conversations']), 3)
        self.assertTrue(listed['conversations'][0]['window']['open'])
        everything = self.edition_request(action, operation='list', filter='all')
        self.assertEqual((len(everything['conversations']), bool(everything['next'])), (40, True))
        more = self.edition_request(action, operation='list', filter='all', after=everything['next'])
        self.assertEqual(len(everything['conversations']) + len(more['conversations']), everything['counts']['all'])
        self.assertEqual([row['name'] for row in self.edition_request(action, operation='list', filter='all', search='0612 345 678')['conversations']], ['Salma Bennani'])
        thread = self.edition_request(action, operation='thread', id='9701', read='1')
        self.assertEqual((thread['conversation']['unread'], [item['direction'] for item in thread['messages']]), (0, ['out', 'in', 'in', 'in']))
        self.assertEqual(thread['messages'][-1]['media']['state'], 'stored')
        resolved = self.edition_request(action, operation='thread', id='9705')
        self.assertFalse(resolved['conversation']['window']['open'])
        self.assertEqual(resolved['messages'][1]['media']['state'], 'expired')
        pending = self.edition_request(action, operation='thread', id='9704')['messages'][0]['media']
        self.assertEqual(self.edition_request(action, operation='media', media_id=str(pending['id']))['media']['state'], 'stored')
        changed = self.edition_request(action, operation='status', id='9702', status='pending')
        self.assertEqual(changed['conversation']['status_label'], 'En attente')
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request(action, operation='status', id='9702', status='archived')
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request(action, operation='thread', id='1')

    def test_the_inbox_replies_in_simulation_text_inside_the_window_and_templates_at_any_time(self):
        # #977 part 2: like staging, the preview keeps replies « Non envoyé »; a closed window takes only a template.
        action = 'triplan_marketing_inbox'
        thread = self.edition_request(action, operation='thread', id='9701')
        self.assertEqual((thread['composer']['live'], thread['composer']['text_max']), (False, 4096))
        sent = self.edition_request(action, operation='reply', id='9701', text='Oui, il reste 3 places.')
        self.assertEqual((sent['sent'], sent['message']['status_label'], sent['message']['text']), (False, 'Non envoyé', 'Oui, il reste 3 places.'))
        self.assertEqual(self.edition_request(action, operation='thread', id='9701')['messages'][-1]['id'], sent['message']['id'])
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request(action, operation='reply', id='9705', text='Bonjour')
        offer = self.edition_request(action, operation='templates', id='9705')
        self.assertEqual([row['name'] for row in offer['templates']], ['suivi_reservation', 'relance_devis', 'promo_hiver'])
        self.assertEqual(offer['templates'][0]['variables'][0]['value'], 'Karim')
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request(action, operation='template', id='9705', template='9901', **{'values[body:first_name]': 'Karim'})
        template = self.edition_request(action, operation='template', id='9705', template='9901',
                                        **{'values[body:first_name]': 'Karim', 'values[body:reference]': 'TR-7', 'values[button:0]': 'tr7'})
        self.assertTrue(template['message']['text'].startswith('*Votre voyage*\n\nBonjour Karim, votre réservation TR-7 est confirmée.'))
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request(action, operation='template', id='9705', template='9903', **{'values[body:1]': 'Karim'})

    def test_whatsapp_templates_are_created_changed_and_deleted_in_simulation(self):
        # #966 part 2: the preview, like staging, keeps every write here; a synchronisation simulates Meta's approval.
        action = 'triplan_marketing_whatsapp_templates'
        self.edition_request(action, operation='sync')
        draft = {'name': 'promo_automne', 'language': 'fr', 'category': 'MARKETING', 'label': 'Promo automne', 'header': {'format': '', 'text': ''},
                 'body': 'Bonjour {{1}}, nos départs sont ouverts.', 'footer': '', 'buttons': [{'type': 'URL', 'text': 'Voir', 'url': 'https://triplan.ma/{{1}}'}, {'type': 'OPT_OUT'}],
                 'variables': [{'slot': 'body', 'number': 1, 'index': 0, 'source': 'first_name', 'value': '', 'example': 'Salma'}]}
        created = self.edition_request(action, operation='create', template=json.dumps(draft))
        self.assertEqual((created['can_manage'], created['simulated']), (True, True))
        self.assertIn('mode simulé', created['message'])
        row = next(row for row in created['templates'] if row['name'] == 'promo_automne')
        self.assertEqual((row['status'], row['crm']['simulated'], row['crm']['editable']), ('PENDING', True, False))
        self.assertEqual([button['type'] for button in row['buttons']], ['QUICK_REPLY', 'URL'], 'quick replies first, as Meta')
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request(action, operation='create', template=json.dumps(draft))
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request(action, operation='create', template=json.dumps({**draft, 'name': 'debut', 'body': '{{1}}, bonjour'}))
        approved = self.edition_request(action, operation='sync')
        self.assertEqual(next(item for item in approved['templates'] if item['id'] == row['id'])['status'], 'APPROVED')
        opened = self.edition_request(action, operation='draft', id=row['id'])
        self.assertEqual((opened['editable'], opened['draft']['label']), (True, 'Promo automne'))
        edited = self.edition_request(action, operation='edit', id=row['id'], template=json.dumps({**draft, 'body': 'Bonjour {{1}}, dernières places.'}))
        changed = next(item for item in edited['templates'] if item['id'] == row['id'])
        self.assertEqual((changed['body'], changed['status']), ('Bonjour {{1}}, dernières places.', 'PENDING'))
        declared = next(item for item in edited['templates'] if item['declared'])
        self.assertFalse(declared['crm']['deletable'])
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request(action, operation='delete', id=declared['id'])
        deleted = self.edition_request(action, operation='delete', id=row['id'])
        self.assertNotIn(row['id'], [item['id'] for item in deleted['templates']])

    def test_whatsapp_carousels_take_one_sample_per_card_and_keep_their_cards_in_simulation(self):
        # #967: a carousel is the message, then cards sharing one structure; each card needs its sample.
        action = 'triplan_marketing_whatsapp_templates'
        listed = self.edition_request(action, operation='sync')
        self.assertEqual((listed['editor']['formats']['CAROUSEL'], listed['editor']['limits']['card_body']), ('Carrousel', 160))
        cards = [{'examples': {'body': [place], 'buttons': ['https://triplan.ma/voyage/' + place.lower()]}} for place in ('Merzouga', 'Chefchaouen')]
        draft = {'name': 'prochains_departs', 'language': 'fr', 'category': 'MARKETING', 'label': 'Prochains départs', 'format': 'CAROUSEL', 'body': 'Bonjour {{1}}, nos départs :',
                 'variables': [{'slot': 'body', 'number': 1, 'index': 0, 'source': 'first_name', 'value': '', 'example': 'Salma'}],
                 'carousel': {'media': 'IMAGE', 'count': 2, 'body': 'Départ {{1}} ce mois-ci.', 'buttons': [{'type': 'URL', 'text': 'Réserver', 'url': 'https://triplan.ma/voyage/{{1}}', 'phone': ''}],
                              'cards': cards}}
        files = [{'name': 'merzouga.png', 'size': 2048}, {'name': 'chefchaouen.png', 'size': 2048}]
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request(action, operation='create', template=json.dumps(draft), __files=files[:1])
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request(action, operation='create', template=json.dumps({**draft, 'carousel': {**draft['carousel'], 'buttons': []}}), __files=files)
        created = self.edition_request(action, operation='create', template=json.dumps(draft), __files=files)
        row = next(row for row in created['templates'] if row['name'] == 'prochains_departs')
        self.assertEqual((row['cards'], [card['examples'] for card in row['carousel']['cards']], row['crm']['simulated']), (2, [['Merzouga'], ['Chefchaouen']], True))
        self.edition_request(action, operation='sync')
        opened = self.edition_request(action, operation='draft', id=row['id'])
        self.assertEqual((opened['editable'], opened['draft']['format'], opened['draft']['carousel']['count']), (True, 'CAROUSEL', 2))
        # A change keeps the number of cards.
        changed = self.edition_request(action, operation='edit', id=row['id'], template=json.dumps({**draft, 'carousel': {**draft['carousel'], 'count': 4}}), __files=files)
        self.assertEqual(next(item for item in changed['templates'] if item['id'] == row['id'])['cards'], 2)
        # A carousel Meta holds opens with each card's examples.
        held = next(item for item in changed['templates'] if item['name'] == 'carrousel_destinations')
        self.assertEqual(self.edition_request(action, operation='draft', id=held['id'])['draft']['carousel']['cards'][1]['examples']['body'], ['Chefchaouen', '990'])

    def test_email_templates_read_save_with_their_version_customize_levels_and_send_tests(self):
        # « Modèles » (#657 part 2): the classic navigation, root saves, levels and test sends; nothing leaves the preview.
        catalogue = self.edition_request('triplan_next_emails', operation='templates')
        self.assertEqual((catalogue['audience'], catalogue['group']['key']), ('client', 'booking'))
        self.assertEqual([group['key'] for category in catalogue['categories'] for group in category['groups']], ['booking', 'payment', 'customer_welcome'])
        root = catalogue['editors'][0]
        self.assertEqual((root['eventKey'], root['layer']['isRoot'], root['layer']['customized']), ('booking_customer', True, 1))
        self.assertIn('{first_name}', root['placeholders'])
        team = self.edition_request('triplan_next_emails', operation='templates', audience='team')
        self.assertEqual((team['editors'][0]['eventKey'], team['editors'][0]['layer']), ('booking_team', None))
        level = self.edition_request('triplan_next_emails', operation='template', group='booking', scope_type='destination', scope_key='41')['editors'][0]
        self.assertEqual([crumb['label'] for crumb in level['layer']['breadcrumbs']], ['Commun', 'Voyage de groupe', 'National', 'Merzouga'])
        self.assertEqual((level['layer']['hasLocal'], level['layer']['parentLabel']), (False, 'National'))
        values = {'event_key': 'booking_customer', 'scope_type': 'destination', 'scope_key': '41', 'body_template': level['body'], 'layout_key': level['layoutKey']}
        saved = self.edition_request('triplan_next_emails', operation='save_layer', version=level['version'], subject_template='Merzouga {lead_id}', **values)
        self.assertEqual((saved['message'], saved['editor']['layer']['fields']['subject'], saved['editor']['layer']['fields']['body']), ('Personnalisation enregistrée.', True, False))
        with self.assertRaises(self.preview.PreviewError) as stale:
            self.edition_request('triplan_next_emails', operation='reset_layer', version=level['version'], **values)
        self.assertEqual(stale.exception.status, 409)
        reset = self.edition_request('triplan_next_emails', operation='reset_layer', version=saved['editor']['version'], **values)
        self.assertFalse(reset['editor']['layer']['hasLocal'])
        welcome = self.edition_request('triplan_next_emails', operation='template', group='customer_welcome')['editors'][0]
        fields = {'event_key': 'customer_welcome', 'subject_template': 'Bienvenue', 'body_template': welcome['body'], 'layout_key': 'business', 'enabled': '1', 'allow_manual_send': '0', 'sections[bonus]': ''}
        stored = self.edition_request('triplan_next_emails', operation='save', version=welcome['version'], **fields)['editor']
        self.assertEqual((stored['subject'], stored['layoutKey'], stored['allowManual'], stored['sections']), ('Bienvenue', 'business', False, [{'key': 'bonus', 'html': ''}]))
        with self.assertRaises(self.preview.PreviewError) as refused:
            self.edition_request('triplan_next_emails', operation='test', event_key='customer_welcome', recipient='qa@example.test')
        self.assertEqual(refused.exception.status, 422)
        sent = self.edition_request('triplan_next_emails', operation='test', event_key='booking_customer', recipient='qa@example.test')
        self.assertEqual(sent['message'], 'Test envoyé à qa@example.test.')
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_emails', operation='save', version=stored['version'], **fields)

    def test_email_layouts_create_save_with_their_version_and_delete_only_unused_ones(self):
        # « Mise en page » (#657 part 3): the default first, a copy, a versioned save, the usage that blocks a deletion.
        view = self.edition_request('triplan_next_emails', operation='layouts')
        self.assertEqual([item['key'] for item in view['layouts']], ['global_default', 'business'])
        self.assertEqual((view['layout']['key'], view['layout']['isDefault']), ('global_default', True))
        self.assertIn('Confirmation de réservation client', view['layout']['usage'])
        self.assertIn('Ceci est un apercu du contenu principal.', view['layout']['preview'])
        self.assertEqual(view['layout']['placeholders'][0], '{{content}}')
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_emails', operation='create_layout', name=' ')
        copy = self.edition_request('triplan_next_emails', operation='create_layout', name='Été', source_key='business')['layout']
        self.assertEqual((copy['html'], copy['usage']), (self.edition_request('triplan_next_emails', operation='layouts', layout='business')['layout']['html'], []))
        values = {'layout_key': copy['key'], 'name': 'Été 2027', 'description': '', 'html_wrapper': '<main>{{content}}</main>', 'enabled': '1'}
        saved = self.edition_request('triplan_next_emails', operation='save_layout', version=copy['version'], **values)['layout']
        self.assertEqual((saved['name'], saved['html']), ('Été 2027', '<main>{{content}}</main>'))
        for refused, status in (({'version': copy['version']}, 409), ({'version': saved['version'], 'html_wrapper': '<main></main>'}, 422)):
            with self.assertRaises(self.preview.PreviewError) as error:
                self.edition_request('triplan_next_emails', operation='save_layout', **{**values, **refused})
            self.assertEqual(error.exception.status, status)
        welcome = self.edition_request('triplan_next_emails', operation='template', group='customer_welcome')['editors'][0]
        self.edition_request('triplan_next_emails', operation='save', event_key='customer_welcome', version=welcome['version'], subject_template=welcome['subject'],
                             body_template=welcome['body'], layout_key=copy['key'], enabled='1', allow_manual_send='1')
        used = self.edition_request('triplan_next_emails', operation='layouts', layout=copy['key'])['layout']
        self.assertEqual(used['usage'], ['Bienvenue client'])
        with self.assertRaises(self.preview.PreviewError) as blocked:
            self.edition_request('triplan_next_emails', operation='delete_layout', layout_key=copy['key'], version=used['version'])
        self.assertEqual(blocked.exception.status, 422)
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_emails', operation='delete_layout', layout_key='global_default', version=view['layout']['version'])
        deleted = self.edition_request('triplan_next_emails', operation='delete_layout', layout_key='business', version=self.edition_request('triplan_next_emails', operation='layouts', layout='business')['layout']['version'])
        self.assertEqual((deleted['message'], deleted['layout']['key'], [item['key'] for item in deleted['layouts']]), ('Mise en page supprimée.', 'global_default', ['global_default', copy['key']]))
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_emails', operation='create_layout', name='Hiver')

    def test_whatsapp_resends_preview_then_start_once_per_request_and_report_their_jobs(self):
        # « WhatsApp » (#658 part 2): select, preview, start and jobs of the classic whatsapp_log_recovery; nothing is sent.
        failed = json.dumps({'type': 'multi-select', 'values': ['failed']})
        selected = self.edition_request('whatsapp_log_recovery', op='select', filters=json.dumps({'col_filter_status': failed}))
        logs = {row['id']: row for row in self.preview.WHATSAPP_LOGS}
        self.assertTrue(selected['ids'] and all(logs[log_id]['status'] == 'failed' for log_id in selected['ids']))
        everything = self.edition_request('whatsapp_log_recovery', op='select', filters='{}')
        self.assertEqual(everything['total'], len(logs))
        preview = self.edition_request('whatsapp_log_recovery', op='preview', ids=json.dumps([str(log_id) for log_id in everything['ids']]))
        leads = [item['lead_id'] for item in preview['items']]
        self.assertTrue(leads and len(leads) == len(set(leads)))
        self.assertEqual(len(preview['items']) + len(preview['excluded']), len(logs))
        reasons = {item['reason'] for item in preview['excluded']}
        self.assertIn('Ce lead est déjà inclus : un seul message sera renvoyé', reasons)
        self.assertIn('Message de test ou autre type : aucune relance client', reasons)
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('whatsapp_log_recovery', op='preview', ids='["0"]')
        start = {'op': 'start', 'payload': preview['payload'], 'signature': preview['signature'], 'request_id': 'abcdef0123456789abcd'}
        job = self.edition_request('whatsapp_log_recovery', **start)
        self.assertEqual((job['total'], job['finished']), (len(leads), False))
        self.assertEqual(self.edition_request('whatsapp_log_recovery', **start)['id'], job['id'])
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('whatsapp_log_recovery', **{**start, 'request_id': 'ffffffffffffffff0000'})
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('whatsapp_log_recovery', **{**start, 'signature': 'forged'})
        self.edition_request('whatsapp_log_recovery', op='jobs')
        jobs = self.edition_request('whatsapp_log_recovery', op='jobs')['jobs']
        self.assertEqual(len(jobs), 1)
        self.assertTrue(jobs[0]['finished'] and {item['state'] for item in jobs[0]['items']} <= {'sent', 'failed'})

    def test_whatsapp_templates_follow_the_classic_library_rules_and_usages(self):
        # « Modèles » (#658 part 3): manage_whatsapp_templates under its revision, and the three usages; nothing reaches Meta.
        library = self.preview.WHATSAPP_FIXTURE.page_config(vars(self.preview), {})['library']
        self.assertIn('driver_contact|fr', library['templates'])
        mapping = json.dumps([{'component': 'body', 'variable': '1', 'source': 'first_name'}, {'component': 'button', 'index': '0', 'variable': '1', 'source': 'lead_id'}])
        added = self.edition_request('manage_whatsapp_templates', operation='add', name='welcome', language='fr', label='Bienvenue', parameter_format='positional', mapping=mapping, revision=library['revision'])
        self.assertEqual(added['settings']['templates']['welcome|fr']['body_format'], 'no_points')
        self.assertNotEqual(added['settings']['revision'], library['revision'])
        refusals = [
            dict(operation='add', name='welcome', language='fr', mapping=mapping),  # already in the library
            dict(operation='edit', key='welcome|fr', name='welcome', language='fr', mapping=mapping, revision=library['revision']),  # stale revision
            dict(operation='add', name='Bad Name', language='fr', mapping='[]'),
            dict(operation='add', name='gaps', language='fr', parameter_format='positional', mapping=json.dumps([{'component': 'body', 'variable': '2', 'source': 'first_name'}])),
            dict(operation='delete', key='driver_contact|fr'),  # used by the driver sharing
            dict(operation='assign_phone', key='welcome|fr'),  # not an OTP template
        ]
        for refusal in refusals:
            with self.subTest(refusal=refusal), self.assertRaises(self.preview.PreviewError):
                self.edition_request('manage_whatsapp_templates', **refusal)
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_driver_sharing_settings', template='welcome|fr')
        self.assertEqual(self.edition_request('triplan_driver_sharing_settings', template='')['template'], '')
        self.assertEqual(self.edition_request('manage_whatsapp_templates', operation='delete', key='driver_contact|fr')['message'], 'Modèle retiré de la bibliothèque CRM.')
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_edition_groups', operation='save', customer_template='welcome|fr')  # its button is not the invitation link
        saved = self.edition_request('triplan_edition_groups', operation='save', customer_template='group_invite|fr', customer_approved='1')
        self.assertEqual(saved['settings']['customer_template'], 'group_invite|fr')
        self.assertTrue(self.preview.WHATSAPP_FIXTURE.page_config(vars(self.preview), {})['groups']['approved'])

    def test_whatsapp_test_send_follows_the_classic_checks_and_lands_in_the_journal(self):
        # « Test d’envoi » (#658 part 4): test_evaluation_whatsapp, hello_world and template modes; nothing reaches Meta.
        sent = self.edition_request('test_evaluation_whatsapp', test_mode='hello_world', recipient_phone='06 12 34 56 78')
        self.assertEqual((sent['recipient_phone'], sent['message']), ('212612345678', 'Message hello_world accepte par Meta.'))
        journal = self.edition_request('whatsapp_logs_datatable', draw='1', start='0', length='20')
        first = journal['data'][0]
        self.assertEqual((first['trigger_source'], first['provider_message_id'], first['lead_url'], first['departure_date']), ('crm_test', sent['provider_message_id'], '', ''))
        refusals = [
            dict(test_mode='flood', recipient_phone='0612345678'),
            dict(test_mode='hello_world', recipient_phone='123'),
            dict(test_mode='template', recipient_phone='0612345678', template_key='missing|fr'),
            dict(test_mode='template', recipient_phone='0612345678', template_key='phone_otp|fr', test_variables='{"otp":"12"}'),
            dict(test_mode='template', recipient_phone='0612345678', template_key='phone_otp|fr', test_variables='{"unknown":"x"}'),
        ]
        for refusal in refusals:
            with self.subTest(refusal=refusal), self.assertRaises(self.preview.PreviewError):
                self.edition_request('test_evaluation_whatsapp', **refusal)
        accepted = self.edition_request('test_evaluation_whatsapp', test_mode='template', recipient_phone='+212 611 22 33 44', template_key='phone_otp|fr', test_variables='{"otp":"123456"}')
        self.assertEqual(accepted['message'], 'Message de test accepté par Meta.')

    def test_website_content_saves_only_registered_fields_and_resets_a_page(self):
        # « Contenu du site » (#665 part 1): triplan_next_website_content read, save and reset; images as the classic upload.
        def value(data, page, key):
            return next(field['value'] for item in data['pages'] if item['key'] == page for section in item['sections'] for field in section['fields'] if field['key'] == key)
        data = self.edition_request('triplan_next_website_content', operation='read')
        self.assertEqual([page['key'] for page in data['pages']][:2], ['home_v5', 'group_trips'])
        self.assertTrue(data['canEdit'])
        saved = self.edition_request('triplan_next_website_content', operation='save', **{'content[header][nav_home]': ' <b>Bienvenue</b> ', 'content[home_v5][hero_cta]': '',
                                                                                           'content[home_v5][desconnu]': 'x', 'content[home_v5][business_url]': 'javascript:alert(1)'})
        self.assertEqual(saved['message'], 'Le contenu du site a été enregistré et le cache public a été purgé.')
        self.assertEqual((value(saved, 'home_v5', 'nav_home'), value(saved, 'header', 'nav_home'), value(saved, 'home_v5', 'hero_cta'), value(saved, 'home_v5', 'business_url')), ('Bienvenue', 'Bienvenue', '', ''))
        for refusal in ({'content[home_v5][hero_cta]': 'Partir #echec'}, {'content[header][desktop_menu]': '[{"label":"Menu","href":"javascript:x"}]'}):
            with self.subTest(refusal=refusal), self.assertRaises(self.preview.PreviewError):
                self.edition_request('triplan_next_website_content', operation='save', **refusal)
        reset = self.edition_request('triplan_next_website_content', operation='reset', page='home_v5')
        self.assertEqual((value(reset, 'home_v5', 'hero_cta'), value(reset, 'header', 'nav_home')), ('Voir les voyages', 'Bienvenue'))
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_website_content', operation='reset', page='home')
        image = self.edition_request('triplan_upload_website_image', __files=[{'name': 'mobile.webp', 'size': 2048}])
        self.assertTrue(image['url'].startswith('/__test_media__/'))
        for files in ([{'name': 'logo.gif', 'size': 10}], [{'name': 'big.png', 'size': 9000000}], []):
            with self.subTest(files=files), self.assertRaises(self.preview.PreviewError):
                self.edition_request('triplan_upload_website_image', __files=files)

    def test_website_content_rich_editors_save_menu_cards_and_logos(self):
        # « Contenu du site » (#665 part 2): the menu, the cards and the logos save as the classic form posts them.
        def field(data, page, key):
            return next(item for entry in data['pages'] if entry['key'] == page for section in entry['sections'] for item in section['fields'] if item['key'] == key and item['page'] == page)
        data = self.edition_request('triplan_next_website_content', operation='read')
        self.assertEqual((len(field(data, 'header', 'desktop_menu')['items']), field(data, 'header', 'desktop_menu')['max']), (7, 20))
        self.assertEqual(field(data, 'about', 'team_cards')['images'][0]['image'], '/__test_media__/1.jpg')
        self.assertEqual((len(data['logos']['items']), data['logos']['limit'], data['logos']['items'][2]['available']), (3, 24, False))
        menu = json.dumps([{'label': 'Contact', 'href': '/contact/', 'new_tab': True}])
        saved = self.edition_request('triplan_next_website_content', operation='save', **{
            'content[header][desktop_menu]': menu, 'content[team_building][activity_cards]': json.dumps([{'image': '9', 'title': ' Kayak ', 'description': 'x'}]),
            'content[about][values_cards]': '{"broken"', 'b2b_logos_present': '1', 'b2b_logos[0][value]': '5', 'b2b_logos[0][title]': 'Client Beta', 'b2b_logos[0][description]': '',
            'b2b_logos[1][value]': 'javascript:x', 'b2b_logos[1][title]': 'Refusé'})
        self.assertEqual(field(saved, 'header', 'desktop_menu')['items'], [{'label': 'Contact', 'href': '/contact/', 'new_tab': True}])
        self.assertEqual(field(saved, 'team_building', 'activity_cards')['items'], [{'image': '9', 'title': 'Kayak', 'description': 'x'}])
        self.assertEqual(len(field(saved, 'about', 'values_cards')['items']), 2, 'an invalid collection is left out')
        self.assertEqual([logo['title'] for logo in saved['logos']['items']], ['Client Beta'])
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_website_content', operation='save', **{'content[header][desktop_menu]': json.dumps([{'label': '', 'href': '/'}])})
        reset = self.edition_request('triplan_next_website_content', operation='reset', page='header')
        self.assertEqual((len(field(reset, 'header', 'desktop_menu')['items']), len(reset['logos']['items'])), (7, 1), 'reset leaves the logos')
        logo = self.edition_request('triplan_upload_b2b_logo', __files=[{'name': 'client-gamma.png', 'size': 1024}])
        self.assertEqual((logo['title'], logo['url'].startswith('/__test_media__/')), ('client-gamma', True))
        for files in ([{'name': 'logo.gif', 'size': 10}], [{'name': 'big.png', 'size': 2097153}], []):
            with self.subTest(files=files), self.assertRaises(self.preview.PreviewError):
                self.edition_request('triplan_upload_b2b_logo', __files=files)

    def test_analytics_loaders_follow_the_classic_ga4_and_meta_actions(self):
        # « Google Analytics 4 » and « Chargeur de campagnes Meta » (#666 part 2): the classic actions, their refusals and
        # their background steps; each page gets its nonce from the shell.
        loaders = self.preview.ANALYTICS_LOADERS_FIXTURE
        self.assertEqual(loaders.page_config('ga4-loader', 'n'), {'ga4Loader': {'nonce': 'n', 'yesterday': '2026-12-13'}})
        self.assertEqual(loaders.page_config('meta-campaign-loader', 'n')['metaLoader']['keysUrl'], '/CRM/api-keys?tab=meta')
        self.assertEqual(loaders.page_config('seo', 'n'), {})
        ga4 = lambda **values: self.edition_request('triplan_ga4_loader', **values)
        state = ga4(operation='status')
        self.assertEqual((state['config']['configured'], state['job']['active'], state['job']['total_days']), (True, False, 30))
        self.assertNotIn('service_account_json', state['config'])
        for values in ({'operation': 'save', 'revision': 'stale'}, {'operation': 'start', 'start': '2024-01-01', 'end': '2024-01-31'},
                       {'operation': 'start', 'start': '2026-12-01', 'end': '2026-12-14'}, {'operation': 'resume', 'job_id': state['job']['id']}, {'operation': 'nope'}):
            with self.subTest(values=values), self.assertRaises(self.preview.PreviewError):
                ga4(**values)
        saved = ga4(operation='save', revision='r1', property_id='412345679', stream_id='1', timezone='Africa/Casablanca', history_start='2025-01-01',
                    hosts='Triplan.ma, ', sync_enabled='1', service_account_json='')
        self.assertEqual((saved['config']['revision'], saved['config']['hosts'], saved['config']['sync_enabled'], saved['config']['dashboard_enabled']), ('r2', ['triplan.ma'], True, False))
        self.assertIn('lisible', ga4(operation='test')['test']['message'])
        started = ga4(operation='start', start='2026-06-01', end='2026-12-13')
        self.assertTrue(started['job']['active'])
        with self.assertRaises(self.preview.PreviewError):
            ga4(operation='start', start='2026-06-01', end='2026-12-13')
        followed = ga4(operation='status')
        self.assertEqual((followed['job']['status'], followed['job']['days']), ('running', 31))
        stopped = ga4(operation='cancel', job_id=started['job']['id'])
        self.assertEqual((stopped['job']['status'], stopped['job']['active']), ('cancelled', False))
        preview = ga4(operation='preview', kind='devices', start='2026-11-01', end='2026-11-30', offset='50')
        self.assertEqual((preview['preview']['total'], len(preview['preview']['rows']), preview['preview']['missing_dates']), (60, 10, ['2026-11-17']))
        meta = lambda **values: self.edition_request('triplan_meta_campaign_loader', **values)
        state = meta(operation='status')
        self.assertEqual((state['job']['active'], [(row['id'], row['configured']) for row in state['profiles']][2]), (False, ('a_completer', False)))
        with self.assertRaises(self.preview.PreviewError):
            meta(operation='start', profile_id='a_completer')
        started = meta(operation='start', profile_id='marque_b')
        self.assertEqual((started['job']['status'], started['job']['label']), ('queued', 'Marque B'))
        self.assertEqual(meta(operation='status')['job']['percent'], 40)
        for _ in range(3):
            last = meta(operation='status')
        self.assertEqual((last['job']['status'], last['job']['campaigns'], last['job']['inserted']), ('importing', 7, 212))
        self.assertEqual(meta(operation='cancel', job_id=started['job']['id'])['job']['status'], 'cancelled')

    def test_tracking_simulator_answers_the_classic_diagnostics_and_simulation(self):
        # « Simulateur de tracking » (#667): the classic snapshot (nine nodes in the map's order) and simulation (eight
        # steps; since #1324 Meta's two steps are checks, so ok, error and idle), POST only; nothing leaves the preview.
        # « panne » answers a server error.
        nodes = self.edition_request('tracking_diagnostics')['nodes']
        self.assertEqual([node['key'] for node in nodes], list(self.preview.TRACKING_SIMULATOR_FIXTURE.NODE_ORDER))
        self.assertEqual({node['status'] for node in nodes}, {'active', 'warning', 'idle'})
        visits = next(node['detail'] for node in nodes if node['key'] == 'visit')
        steps = self.edition_request('tracking_simulate', utm_source='', utm_campaign='rafting_2026')['steps']
        self.assertEqual(len(steps), 8)
        self.assertEqual(steps[0]['detail'], 'utm_source=simulation, utm_campaign=rafting_2026')
        self.assertEqual({step['status'] for step in steps}, {'ok', 'error', 'idle'})
        self.assertEqual([step['label'] for step in steps[4:7]], ['CAPI Meta · Pixel', 'CAPI Meta · Jeton', 'CAPI TikTok · Lead'])
        self.assertEqual(self.edition_request('tracking_simulate', utm_source=' meta ')['steps'][0]['detail'], 'utm_source=meta')
        self.assertNotEqual(next(node['detail'] for node in self.edition_request('tracking_diagnostics')['nodes'] if node['key'] == 'visit'), visits)
        with self.assertRaises(self.preview.PreviewError) as raised:
            self.edition_request('tracking_simulate', utm_source='panne')
        self.assertEqual(raised.exception.status, 500)
        self.handler.command = 'GET'
        for action in ('tracking_diagnostics', 'tracking_simulate'):
            with self.subTest(action=action), self.assertRaises(self.preview.PreviewError):
                self.edition_request(action)

    def test_cron_audit_reads_the_snapshot_and_runs_through_the_classic_action(self):
        # « Tâches planifiées » (#668): what the classic template prints, every scheduler and runtime state, then
        # run_scheduled_action_now as ScheduledActionRunner answers it; nothing runs. Two jobs and one action refuse
        # (400), one job answers a server error (500).
        data = self.edition_request('triplan_next_cron_audit', operation='read')
        self.assertTrue(data['canRun'])
        jobs = {job['key']: job for job in data['jobs']}
        self.assertEqual({job['scheduler'] for job in data['jobs']}, {'server_cron', 'action_scheduler', 'wp_cron', 'crm_manual', 'legacy_disabled',
                                                                       'server_cron_fallback', 'request_shutdown', 'github_actions', ''})
        self.assertEqual({job['runtime']['status'] for job in data['jobs']}, {'external', 'queued', 'empty', 'scheduled', 'not_available', 'manual', 'disabled', 'request'})
        self.assertEqual({job['manual']['mode'] for job in data['jobs']}, {'job', 'clone', 'none'})
        self.assertEqual((jobs['edition_lifecycle_start']['runtime']['pending'], jobs['edition_lifecycle_start']['runtime']['capped']), (100, True))
        self.assertIsNone(jobs['seo_sitemap_generate']['latest'])
        self.assertEqual(data['metrics']['documented_jobs'], len(data['jobs']))
        self.assertGreater(len(data['logs']), 100)
        self.assertGreater(len(data['wpCron']), 50)
        self.assertEqual([event['id'] for event in data['actionScheduler'] if event['canClone']], [7101, 7102, 7104])

        queued = self.edition_request('run_scheduled_action_now', mode='job', action_key='email_outbox_sweep')
        self.assertEqual((queued['action_key'], queued['hook'], queued['message']), ('email_outbox_sweep', 'triplan_email_outbox_sweep',
                                                                                     'Action mise en file. Le resultat apparaitra dans l historique.'))
        copied = self.edition_request('run_scheduled_action_now', mode='pending', action_id='7102')
        after = self.edition_request('triplan_next_cron_audit')
        self.assertEqual([(row['id'], row['group']) for row in after['actionScheduler'][:2]], [(copied['action_id'], 'triplan-manual'), (queued['action_id'], 'triplan-manual')])
        self.assertEqual([row['action'] for row in after['logs'][:2]], ['manual_scheduled_action_dispatch'] * 2)
        self.assertIn('"source_action_id":7102', after['logs'][0]['diagnostic'])
        self.assertEqual(after['metrics']['action_scheduler_events'], len(data['actionScheduler']) + 2)

        for values, status in (({'mode': 'job', 'action_key': 'google_reviews_sync'}, 400), ({'mode': 'job', 'action_key': 'seo_sitemap_generate'}, 500),
                               ({'mode': 'job', 'action_key': 'cron_audit_prune'}, 400), ({'mode': 'pending', 'action_id': '7104'}, 400),
                               ({'mode': 'pending', 'action_id': '7103'}, 400), ({'mode': 'nope'}, 400)):
            with self.subTest(values=values), self.assertRaises(self.preview.PreviewError) as raised:
                self.edition_request('run_scheduled_action_now', **values)
            self.assertEqual(raised.exception.status, status)
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_cron_audit', operation='save')
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_cron_audit')

    def test_push_settings_read_save_remove_and_test_as_the_classic_page(self):
        # « Notifications push » (#659): the users with their devices, then the classic saves; nothing is sent.
        data = self.edition_request('triplan_next_push_settings', operation='read')
        self.assertEqual((data['canEdit'], [kind['key'] for kind in data['types']]), (True, ['group_trip', 'activity', 'product', 'youvip', 'team_building']))
        leila = next(user for user in data['users'] if user['id'] == 13)
        self.assertEqual((leila['subscribed'], [device['id'] for device in leila['devices']]), (['group_trip', 'product', 'team_building'], [504, 505]))
        self.assertEqual([user['devices'] for user in data['users'] if user['id'] in (15, 16)], [[], []])
        self.assertNotIn('token', str(data).lower())
        saved = self.edition_request('triplan_set_user_subscriptions', user_id='13', **{'subscribed_types[0]': 'youvip', 'subscribed_types[1]': 'nope', 'subscribed_types[2]': 'activity'})
        self.assertEqual(saved, {'subscribed_types': ['activity', 'youvip'], 'updated_rows': 2})
        leila = next(user for user in self.edition_request('triplan_next_push_settings')['users'] if user['id'] == 13)
        self.assertEqual([device['types'] for device in leila['devices']], [['activity', 'youvip'], ['activity', 'youvip']])
        self.assertEqual(self.edition_request('triplan_set_user_subscriptions', user_id='13')['subscribed_types'], [])
        self.assertEqual(self.edition_request('triplan_send_test_push', device_id='504'), {'sent': True})
        self.assertEqual(self.edition_request('triplan_remove_device', device_id='504'), {'deleted': 1})
        leila = next(user for user in self.edition_request('triplan_next_push_settings')['users'] if user['id'] == 13)
        self.assertEqual([device['id'] for device in leila['devices']], [505])
        for action, values in (('triplan_send_test_push', {'device_id': '504'}), ('triplan_send_test_push', {'device_id': '506'}), ('triplan_send_test_push', {}),
                               ('triplan_set_user_subscriptions', {'user_id': 'x'}), ('triplan_next_push_settings', {'operation': 'save'})):
            with self.subTest(action=action, values=values), self.assertRaises(self.preview.PreviewError):
                self.edition_request(action, **values)

    def test_finance_page_config_and_classic_save_keep_crm_finance_config_rules(self):
        # « Finance » (#662): the rows as CrmFinanceConfig exports them, then save_crm_finance_config as the classic action.
        page = self.preview.APPLICATION['page_config']('finance', {})
        self.assertEqual(page['financeEditor'], {'canEdit': True})
        self.assertFalse(self.preview.APPLICATION['page_config']('finance', {'preview': 'lecture'})['financeEditor']['canEdit'])
        self.assertNotIn('financeEditor', self.preview.APPLICATION['page_config']('api-keys', {}))
        methods, targets = page['finance']['methods'], page['finance']['targets']
        self.assertEqual(list(methods), ['online', 'cash', 'transfer', 'check', 'other'])
        self.assertEqual((methods['check']['label'], methods['check']['enabled']), ('Chèque', False))
        self.assertEqual(list(targets), ['triplan', 'associe_a', 'associe_b', 'reliquat', 'caisse'])
        self.assertEqual(list(targets['triplan']), ['slug', 'label', 'icon', 'enabled', 'order', 'aliases'])
        save = lambda payload: self.edition_request('save_crm_finance_config', finance=json.dumps(payload))
        # A removed default comes back with its default values; an added row stays; the order sorts; a blank slug takes the label.
        config = save({'methods': {'cash': {'slug': 'cash', 'label': 'Espèces', 'icon': 'fa-coins', 'enabled': 0, 'order': 5},
                                   '': {'slug': '', 'label': 'Bon Cadeau', 'icon': '', 'enabled': 1, 'order': '-3'}}, 'targets': {}})['config']
        self.assertEqual(list(config['methods']), ['bon-cadeau', 'cash', 'online', 'transfer', 'check', 'other'])
        self.assertEqual(config['methods']['bon-cadeau'], {'slug': 'bon-cadeau', 'label': 'Bon Cadeau', 'icon': 'fa-circle-question', 'enabled': True, 'order': 0, 'aliases': []})
        self.assertEqual((config['methods']['cash']['enabled'], config['methods']['cash']['aliases']), (False, ['cod', 'especes']))
        self.assertEqual(config['methods']['check']['label'], 'Cheque')
        self.assertEqual(list(config['targets']), ['triplan', 'associe_a', 'associe_b', 'reliquat'])
        self.assertEqual(self.preview.APPLICATION['page_config']('finance', {})['finance'], config)
        reset = save({})['config']
        self.assertEqual([row['label'] for row in reset['methods'].values()], ['En ligne', 'Especes', 'Virement', 'Cheque', 'Autre'])
        self.handler.command = 'GET'
        for values in ({'finance': '{}'},):
            with self.subTest(command='GET'), self.assertRaises(self.preview.PreviewError):
                self.edition_request('save_crm_finance_config', **values)
        self.handler.command = 'POST'
        for raw, status in (('pas du json', 400), ('"texte"', 400), (json.dumps({'targets': {'x': {'label': '#refus'}}}), 403), (json.dumps({'methods': {'x': {'label': '#echec'}}}), 500)):
            with self.subTest(raw=raw):
                with self.assertRaises(self.preview.PreviewError) as caught:
                    self.edition_request('save_crm_finance_config', finance=raw)
                self.assertEqual(caught.exception.status, status)
        self.assertEqual(list(self.preview.APPLICATION['page_config']('finance', {})['finance']['methods']), ['online', 'cash', 'transfer', 'check', 'other'])

    def test_seo_reads_lists_objects_and_saves_as_the_classic_page(self):
        # « Référencement (SEO) » (#665 part 3): the overview, one page of a type, then the classic meta and reading saves.
        data = self.edition_request('triplan_next_seo', operation='read')
        self.assertEqual((len(data['pages']), data['canEdit'], data['sitemap']['total'] > 0), (12, True, True))
        self.assertEqual([(kind['key'], kind['total'], kind['missing']) for kind in data['types']], [('destination', 25, 16), ('activite', 6, 4), ('product', 4, 2), ('post', 0, 0)])
        second = self.edition_request('triplan_next_seo', operation='objects', object_type='destination', paged='2')
        self.assertEqual((second['total'], second['total_pages'], second['paged'], len(second['items'])), (25, 2, 2, 5))
        found = self.edition_request('triplan_next_seo', operation='objects', object_type='destination', search='merzouga')
        self.assertEqual([item['title'] for item in found['items']], ['Merzouga en groupe'])
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_seo', operation='objects', object_type='voyage')
        self.edition_request('triplan_seo_save_meta', kind='page', page_key='faq', title=' FAQ ', description='Réponses.', canonical='javascript:x', og_image='https://staging.triplan.ma/a.jpg', noindex='1')
        faq = next(page for page in self.edition_request('triplan_next_seo', operation='read')['pages'] if page['key'] == 'faq')
        self.assertEqual(faq['seo'], {'title': 'FAQ', 'description': 'Réponses.', 'canonical': '', 'og_image': 'https://staging.triplan.ma/a.jpg', 'noindex': True})
        item = second['items'][0]
        self.edition_request('triplan_seo_save_meta', kind='object', id=str(item['id']), title='Titre', description='', noindex='0')
        again = self.edition_request('triplan_next_seo', operation='objects', object_type='destination', paged='2')['items'][0]
        self.assertEqual((again['has_title'], again['has_description'], again['noindex']), (True, False, False))
        for values in ({'kind': 'page', 'page_key': 'nope'}, {'kind': 'object', 'id': '1'}, {'kind': 'x'}, {'kind': 'page', 'page_key': 'faq', 'description': '#echec'}):
            with self.subTest(values=values), self.assertRaises(self.preview.PreviewError):
                self.edition_request('triplan_seo_save_meta', **values)
        saved = self.edition_request('triplan_seo_kpi_save', snapshot_date='2026-12-11', clicks='510', impressions='14200', ctr='3.59', avg_position='15.2')
        replaced = self.edition_request('triplan_seo_kpi_save', snapshot_date='2026-12-11', clicks='520')
        self.assertEqual((len(replaced['snapshots']), replaced['snapshots'][-1]['clicks']), (len(saved['snapshots']), 520))
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_seo_kpi_save', snapshot_date='11/12/2026')

    def test_seo_sitemap_backlinks_and_ai_save_as_the_classic_page(self):
        # « Référencement (SEO) » (#665 part 4): the Sitemap, Backlinks and IA / LLM tabs through the classic actions.
        data = self.edition_request('triplan_next_seo', operation='read')
        self.assertEqual((data['sitemap']['frequency'], [kind['key'] for kind in data['sitemap']['types'] if kind['enabled']], data['sitemap']['total']),
                         ('weekly', ['pages', 'destinations', 'activites', 'produits', 'articles'], 47))
        self.assertEqual((data['backlinks']['total'], data['backlinks']['live'], data['backlinks']['pending'], data['backlinks']['lost'], len(data['backlinks']['items'])), (9, 6, 2, 1, 9))
        self.assertEqual((len(data['ai']['stats']['daily']), data['ai']['llms']['generatedAt'], sum(bot['allowed'] for bot in data['ai']['bots'])), (31, '10/12/2026 08:30', 14))
        status = self.edition_request('triplan_seo_sitemap_settings', frequency='monthly', types='pages,destinations')['status']
        self.assertEqual((status['frequency'], status['counts'], status['total']), ('monthly', {'pages': 12, 'destinations': 25}, 37))
        self.assertRegex(self.edition_request('triplan_seo_sitemap_regenerate')['status']['generated_at'], r'^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$')
        saved = self.edition_request('triplan_seo_backlink_save', source_url='https://nouveau.example/a', anchor='<b>Triplan</b>', target_url='javascript:x', type='inconnu', status='live', domain_rating='140', discovered_at='')
        added = saved['items'][0]
        self.assertEqual((added['source_url'], added['anchor'], added['target_url'], added['type'], added['domain_rating'], added['discovered_at'], saved['summary']['live']),
                         ('https://nouveau.example/a', 'Triplan', '', 'other', 100, '2026-12-11', 7))
        edited = self.edition_request('triplan_seo_backlink_save', id=str(added['id']), source_url='https://nouveau.example/a', status='lost', domain_rating='')
        self.assertEqual((edited['summary']['total'], edited['summary']['lost'], edited['items'][0]['domain_rating']), (10, 2, None))
        removed = self.edition_request('triplan_seo_backlink_delete', id=str(added['id']))
        self.assertEqual(removed['summary']['total'], 9)
        for action, values in (('triplan_seo_backlink_save', {'source_url': 'blog.example'}), ('triplan_seo_backlink_save', {'source_url': 'https://a.example', 'notes': '#echec'}),
                               ('triplan_seo_backlink_delete', {'id': str(added['id'])}), ('triplan_llms_regenerate', {'intro': '#echec'})):
            with self.subTest(action=action, values=values), self.assertRaises(self.preview.PreviewError):
                self.edition_request(action, **values)
        llms = self.edition_request('triplan_llms_regenerate', intro='')['status']
        self.assertGreater(llms['bytes'], 2400)
        policy = self.edition_request('triplan_ai_policy_save', allowed='gptbot,perplexitybot')['policy']
        self.assertEqual(sorted(key for key, allowed in policy.items() if allowed), ['gptbot', 'perplexitybot'])
        self.assertEqual(sum(bot['allowed'] for bot in self.edition_request('triplan_next_seo', operation='read')['ai']['bots']), 2)

    def test_evaluation_forms_read_and_save_as_the_classic_page(self):
        # « Formulaires d’évaluation » (#650): the six forms, the WhatsApp workflows and the send time through the classic actions.
        data = self.edition_request('triplan_next_evaluation_forms', operation='read')
        self.assertEqual([kind['key'] for kind in data['types'] if kind['automatic']], ['group_trip', 'activity', 'youvip', 'team'])
        self.assertEqual((data['canEdit'], data['schedule']['time'], data['workflow']['enabled'], data['workflows']['team']['enabled']), (True, '10:00', True, True))
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_evaluation_forms', operation='save')
        form = data['forms']['activity']
        form['title'] = 'Votre avis sur l’activité'
        saved = self.edition_request('save_evaluation_form', type='activity', form=json.dumps(form))['form']
        self.assertEqual((saved['title'], saved['revision']), ('Votre avis sur l’activité', form['revision'] + 1))
        self.assertEqual(self.edition_request('triplan_next_evaluation_forms', operation='read')['forms']['activity']['title'], 'Votre avis sur l’activité')
        stale = dict(form, title='Ancienne version')
        empty = dict(saved, questions=[dict(question, enabled=False) for question in saved['questions']])
        for values in ({'type': 'activity', 'form': json.dumps(stale)}, {'type': 'activity', 'form': json.dumps(empty)}, {'type': 'voyage', 'form': json.dumps(saved)},
                       {'type': 'activity', 'form': json.dumps(dict(saved, title='#echec'))}):
            with self.subTest(values=values['type']), self.assertRaises(self.preview.PreviewError):
                self.edition_request('save_evaluation_form', **values)
        workflow = self.edition_request('save_evaluation_type_workflow', type='activity', first='experience_review|fr', reminder='experience_review|fr', enabled='1')['workflow']
        self.assertEqual((workflow['enabled'], workflow['reminder']), (True, 'experience_review|fr'))
        for values in ({'type': 'youvip', 'first': 'experience_review|fr', 'reminder': '', 'enabled': '1'}, {'type': 'youvip', 'first': 'evaluation_request|fr'},
                       {'type': 'product', 'first': ''}):
            with self.subTest(values=values), self.assertRaises(self.preview.PreviewError):
                self.edition_request('save_evaluation_type_workflow', **values)
        group = self.edition_request('save_whatsapp_evaluation_workflow', first='evaluation_request|fr', reminder='experience_review|fr', enabled='0')['settings']
        self.assertEqual((group['enabled'], group['reminder']), (False, 'experience_review|fr'))
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('save_whatsapp_evaluation_workflow', first='phone_code|fr', reminder='evaluation_rappel|fr', enabled='1')
        schedule = self.edition_request('save_whatsapp_evaluation_schedule', send_time='18:30')['schedule']
        self.assertEqual((schedule['changed'], schedule['rescheduled_count']), (True, 2))
        self.assertEqual(self.edition_request('triplan_next_evaluation_forms', operation='read')['schedule']['time'], '18:30')
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('save_whatsapp_evaluation_schedule', send_time='25:00')

    def test_lifecycles_read_save_publish_journal_and_cancel_as_the_classic_page(self):
        # « Cycles de vie et workflows » (#664 part 1): the read endpoint, then the classic triplan_journey operations.
        data = self.edition_request('triplan_next_lifecycles', operation='read', type='group_trip')
        journey = data['journey']
        self.assertEqual((data['type'], data['canEdit'], data['staging'], journey['revision'], len(data['types'])), ('group_trip', True, True, 4, 6))
        self.assertNotEqual(journey['draft'], journey['published'])
        self.assertIn('email_hold', [item['key'] for item in data['native']])
        self.assertEqual(self.edition_request('triplan_next_lifecycles', operation='read', type='voyage')['type'], 'group_trip')
        product = self.edition_request('triplan_next_lifecycles', operation='read', type='product')
        self.assertEqual(('send_whatsapp' in product['catalog']['actions'], 'evaluation_request' in product['catalog']['emails']), (False, False))
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_lifecycles', operation='save', type='group_trip')

        document = journey['draft']
        document['states'].append({'slug': 'custom_group_trip_a1b2c3', 'label': 'À rappeler', 'enabled': True, 'show_in_filters': True, 'show_in_editor': True,
                                   'show_in_pipeline': True, 'order': len(document['states'])})
        draft = self.edition_request('triplan_journey', operation='save', type='group_trip', document=json.dumps(document), revision='4', publish='0')['journey']
        self.assertEqual((draft['revision'], draft['draft']['states'][-1]['label'], draft['published'], draft['published_at']),
                         (5, 'À rappeler', journey['published'], journey['published_at']))
        # A stale revision is a conflict; a used status cannot be switched off on publication.
        for values, status in (({'revision': '4'}, 409), ({'revision': '5', 'publish': '1', 'document': json.dumps({**document, 'states': [{**row, 'enabled': row['slug'] != 'confirmed'} for row in document['states']]})}, 422),
                               ({'revision': '5', 'document': json.dumps({**document, 'states': document['states'][1:]})}, 422)):
            with self.subTest(values=values), self.assertRaises(self.preview.PreviewError) as caught:
                self.edition_request('triplan_journey', **{'operation': 'save', 'type': 'group_trip', 'document': json.dumps(document), 'publish': '0', **values})
            self.assertEqual(caught.exception.status, status)
        published = self.edition_request('triplan_journey', operation='save', type='group_trip', document=json.dumps(draft['draft']), revision='5', publish='1')['journey']
        self.assertEqual((published['revision'], published['published'], published['draft']), (6, draft['draft'], draft['draft']))
        self.assertGreater(published['published_at'], journey['published_at'])

        first = self.edition_request('triplan_journey', operation='history', type='group_trip', lead_id='', before='0')['runs']
        older = self.edition_request('triplan_journey', operation='history', type='group_trip', lead_id='', before=str(first[-1]['id']))['runs']
        self.assertEqual((len(first), len(older), first[0]['id'] > first[-1]['id'] > older[0]['id']), (50, 10, True))
        lead = self.edition_request('triplan_journey', operation='history', type='group_trip', lead_id='4103', before='0')['runs']
        self.assertTrue(lead and all(run['lead_id'] == 4103 for run in lead))
        self.assertEqual([run['id'] for run in self.edition_request('triplan_journey', operation='history', type='activity', lead_id='', before='0')['runs']], [1200])
        waiting = next(run for run in first if run['status'] == 'waiting')
        self.edition_request('triplan_journey', operation='cancel', type='group_trip', run_id=str(waiting['id']))
        again = next(run for run in self.edition_request('triplan_journey', operation='history', type='group_trip', lead_id='', before='0')['runs'] if run['id'] == waiting['id'])
        self.assertEqual(again['status'], 'canceled')
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_journey', operation='cancel', type='group_trip', run_id=str(waiting['id']))

    def test_lifecycles_workflow_checks_and_simulation_as_the_classic_engine(self):
        # « Cycles de vie et workflows » (#664 part 2): workflows checked on save, simulated on a lead without effect.
        document = self.edition_request('triplan_next_lifecycles', operation='read', type='group_trip')['journey']['draft']
        flow = document['workflows'][0]
        trace = self.edition_request('triplan_journey', operation='simulate', type='group_trip', document=json.dumps(document), workflow_id=flow['id'], lead_id='4101')
        self.assertEqual((trace['eligible'], [step['message'] for step in trace['trace']], [step['minutes'] for step in trace['trace']]),
                         (True, ['Statut modifié', 'Attendre 1440 min', 'Statut du paiement ≠ paid → Oui', 'Ajouter une note commerciale · Relancer le client pour l’avance.'], [0, 1440, 1440, 1440]))
        self.assertTrue(trace['message'].startswith('Simulation uniquement.'))
        self.assertEqual(self.edition_request('triplan_journey', operation='simulate', type='group_trip', document=json.dumps(document), workflow_id=flow['id'], lead_id='4102'),
                         {'eligible': False, 'trace': [], 'message': 'Le statut actuel ne permet pas le démarrage.'})
        email = {**flow, 'statuses': [], 'nodes': [{**flow['nodes'][0], 'next': {'next': 'mail'}}, {'id': 'mail', 'kind': 'action', 'data': {'action': 'send_email', 'value': 'booking_customer'}, 'next': {}, 'x': 360, 'y': 100}]}
        skipped = self.edition_request('triplan_journey', operation='simulate', type='group_trip', document=json.dumps({**document, 'workflows': [email]}), workflow_id=flow['id'], lead_id='4102')
        self.assertEqual(skipped['trace'][-1]['message'], 'Envoyer un email · booking_customer · ignoré : Email manquant')
        loop = {**flow, 'nodes': [*flow['nodes'][:-1], {**flow['nodes'][-1], 'next': {'next': 'paid'}}]}
        detached = {**flow, 'nodes': [{**flow['nodes'][0], 'next': {}}, *flow['nodes'][1:]]}
        for values, message in (({'lead_id': '5203'}, 'Choisissez un lead de ce type.'), ({'lead_id': 'x'}, 'Choisissez un lead de ce type.'), ({'workflow_id': 'wf_absent'}, 'Workflow introuvable.'),
                                ({'document': json.dumps({**document, 'workflows': [loop]})}, 'Les boucles ne sont pas autorisées dans un workflow.'),
                                ({'document': json.dumps({**document, 'workflows': [detached]})}, 'Reliez toutes les étapes au déclencheur avant de publier.')):
            with self.subTest(values=values), self.assertRaises(self.preview.PreviewError) as caught:
                self.edition_request('triplan_journey', **{'operation': 'simulate', 'type': 'group_trip', 'document': json.dumps(document), 'workflow_id': flow['id'], 'lead_id': '4101', **values})
            self.assertEqual((caught.exception.status, str(caught.exception)), (422, message))
        # A detached draft saves; it cannot be published while active.
        saved = self.edition_request('triplan_journey', operation='save', type='group_trip', document=json.dumps({**document, 'workflows': [detached]}), revision='4', publish='0')['journey']
        self.assertEqual(saved['draft']['workflows'][0]['nodes'][0]['next'], {})
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_journey', operation='save', type='group_trip', document=json.dumps({**document, 'workflows': [detached]}), revision='5', publish='1')
        self.assertEqual(self.edition_request('triplan_next_lifecycles', operation='read', type='group_trip')['journey']['revision'], 5)

    def test_api_keys_read_hides_secrets_saves_as_the_classic_form_and_tests_payzone(self):
        # « Clés API & intégrations » (#666 part 1): the read never carries a secret; the save refuses as ApiKeysAdmin does.
        data = self.edition_request('triplan_next_api_keys', operation='read')
        fields = {field['key']: field for provider in data['providers'] for section in provider['sections'] for field in section['fields']}
        self.assertTrue(all('value' not in field for field in fields.values() if field['secret']))
        self.assertNotIn('META_ADS_ACCESS_TOKEN', fields)
        save = lambda form: self.edition_request('triplan_next_api_keys', operation='save', payload=json.dumps(form))
        saved = save({'keys': {'GOOGLE_ANALYTICS_MEASUREMENT_ID': 'g-new3', 'PAYZONE_API_URL': 'https://payment-sandbox.payzone.ma/'}, 'meta_keys_revision': data['metaAds']['revision'],
                      'meta_profiles': {'k1': {'label': 'Compte', 'account_id': '42', 'token': 'jeton'}}, 'meta_primary': 'k1', 'tp_google_action': 'test'})
        fields = {field['key']: field for provider in saved['state']['providers'] for section in provider['sections'] for field in section['fields']}
        self.assertEqual((fields['GOOGLE_ANALYTICS_MEASUREMENT_ID']['value'], fields['PAYZONE_API_URL']['value']), ('G-NEW3', 'https://payment-sandbox.payzone.ma'))
        self.assertEqual([(key['id'], key['account_id'], key['primary']) for key in saved['state']['metaAds']['keys']], [('k1', 'act_42', True)])
        self.assertGreater(saved['tested'], 0)
        for form, field in (({'keys': {'GOOGLE_ANALYTICS_MEASUREMENT_ID': 'XYZ'}}, 'GOOGLE_ANALYTICS_MEASUREMENT_ID'), ({'keys': {'PAYZONE_API_URL': 'https://payment.payzone.ma'}}, 'PAYZONE_API_URL'),
                            ({'meta_keys_revision': 'stale', 'meta_profiles': {}}, 'meta')):
            with self.subTest(field=field):
                answer = save(form)
                self.assertEqual((self.responses[-1][1], answer['field']), (422, field))
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_api_keys', operation='save', payload='pas du json')
        tested = self.edition_request('triplan_test_payzone_connection')
        self.assertIn(tested['connected'], (True, False))
        save({'keys': {'PAYZONE_API_CALLER': 'caller', 'PAYZONE_API_SECRET': 'secret'}})
        self.assertTrue(self.edition_request('triplan_test_payzone_connection')['connected'])
        save({'keys': {}, 'keys_clear': {'PAYZONE_API_SECRET': '1'}})
        self.assertFalse(self.edition_request('triplan_test_payzone_connection')['connected'])

    def test_docs_serves_the_real_guides_from_their_classic_partials(self):
        # « Docs » (#668): the registry's guides in order; each body is its classic partial with only the PHP replaced.
        listed = self.edition_request('triplan_next_docs', operation='read')['guides']
        self.assertEqual([guide['slug'] for guide in listed], ['scheduled-jobs', 'tracking-system', 'google-search-console', 'llm-optimization'])
        self.assertIn("l'extraction", listed[3]['summary'])
        for slug in [guide['slug'] for guide in listed]:
            with self.subTest(slug=slug):
                guide = self.edition_request('triplan_next_docs', operation='read', doc=slug)['guide']
                self.assertTrue(guide['html'].startswith('<div class="crm-doc">'))
                self.assertNotIn('<?', guide['html'])
        seo = self.edition_request('triplan_next_docs', doc='google-search-console')['guide']['html']
        self.assertIn('href="/CRM/seo"', seo)
        self.assertIn('https://staging.triplan.ma/sitemap.xml', seo)
        self.assertIn('<code>lead_confirmed_to_current</code>', self.edition_request('triplan_next_docs', doc='scheduled-jobs')['guide']['html'])
        # The SEO page's guide links (#665) name real guides; an unknown slug gives the list, as the classic page.
        self.assertIn('guides', self.edition_request('triplan_next_docs', doc='nope'))
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_docs', operation='save')
        docs = next(group for group in self.preview.navigation()['desktop'] if group['title'] == 'Docs')
        self.assertEqual([item['href'] for item in docs['children']], ['/CRM/docs?doc=' + guide['slug'] for guide in listed])

    def test_triplan_options_read_saves_the_message_and_posts_the_classic_forms(self):
        # « Options Triplan » (#663): the read, the classic WhatsApp message save, and the four classic forms posted with the
        # read's hidden fields, each answered like its admin-post handler (a redirect with its flag, or nothing saved).
        data = self.edition_request('triplan_next_triplan_options', operation='read')
        self.assertEqual((data['payment']['singleSupplement'], data['payment']['avance'], data['payment']['avanceInternational']), ('350', '500', ''))
        self.assertEqual(data['payment']['bank']['iban'], 'MA00000111222333444555666777')
        self.assertEqual([part['fields']['action'] for part in (data['payment'], data['variables'], data['terms'], data['legal'])],
                         ['triplan_save_booking_advance_options', 'triplan_save_site_variables', 'triplan_save_booking_terms', 'triplan_save_legal_notice'])
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_triplan_options', operation='save')
        self.assertEqual(self.edition_request('triplan_wa_group_message', message='  Salut {lead_first_name} : {group_link}  ')['message'], 'Salut {lead_first_name} : {group_link}')
        for message in ('Sans lien', 'Salut {inconnu} {group_link}'):
            with self.subTest(message=message), self.assertRaises(self.preview.PreviewError) as refused:
                self.edition_request('triplan_wa_group_message', message=message)
            self.assertEqual(refused.exception.status, 422)
        sent = []
        self.handler.send_response = lambda status: sent.append(('status', status))
        self.handler.send_header = lambda name, value: sent.append((name, value))
        self.handler.end_headers = lambda: None
        self.handler.wfile = io.BytesIO()

        def post(part, **values):
            sent.clear()
            self.handler.dispatch_api({**data[part]['fields'], **values})
            return dict(sent)

        bank = {'bank_transfer[' + key + ']': value for key, value in data['payment']['bank'].items()}
        answer = post('payment', **{'payment_methods[1]': 'transfer', 'bank_transfer_mode': 'manual_followup', 'group_trip_single_supplement': '0', 'avance': '600',
                                    'avance_international': '250', **bank, 'bank_transfer[iban]': ''})
        self.assertEqual((answer['status'], answer['Location']), (302, '/CRM/triplan-options?booking_advance_saved=1'))
        payment = self.edition_request('triplan_next_triplan_options', operation='read')['payment']
        self.assertEqual((payment['methods'], payment['transferMode'], payment['singleSupplement'], payment['avance'], payment['avanceInternational']),
                         (['transfer'], 'manual_followup', '0', '600', '250'))
        self.assertEqual(payment['bank']['iban'], 'MA00000111222333444555666777')
        self.assertEqual(post('payment', avance='')['Location'], '/CRM/triplan-options?booking_advance_error=invalid')
        self.assertEqual(post('payment', avance='700', group_trip_single_supplement='-5')['status'], 500)
        self.assertEqual(post('payment', avance='700', _wpnonce='expiré')['status'], 403)
        self.assertEqual(self.edition_request('triplan_next_triplan_options', operation='read')['payment']['avance'], '600')
        self.assertEqual(post('variables', **{'vars[company_name]': ' Triplan SA '})['Location'], '/CRM/triplan-options?site_variables_saved=1')
        self.assertEqual(post('terms', triplan_booking_terms_cgv='<p>CGV</p>')['Location'], '/CRM/triplan-options?booking_terms_saved=1')
        self.assertEqual(post('legal', triplan_legal_notice='<p>Mentions</p>')['Location'], '/CRM/triplan-options?legal_notice_saved=1')
        after = self.edition_request('triplan_next_triplan_options', operation='read')
        fields = {field['key']: field['value'] for group in after['variables']['groups'] for field in group['fields']}
        self.assertEqual((fields['company_name'], fields['company_email']), ('Triplan SA', 'contact@example.test'))
        self.assertEqual((after['terms']['content'], after['legal']['content']), ('<p>CGV</p>', '<p>Mentions</p>'))

    def test_whatsapp_journal_filters_sorts_and_keeps_an_excel_filter(self):
        # « WhatsApp » (#658 part 1): the classic journal endpoint, its column filters and the Excel filter; nothing is sent.
        result = self.edition_request('whatsapp_logs_datatable', start='0', length='20')
        self.assertEqual((result['recordsTotal'], len(result['data'])), (36, 20))
        stamps = [row['created_at'] for row in result['data']]
        self.assertEqual(stamps, sorted(stamps, reverse=True))
        self.assertTrue(all(row['recipient_phone'].startswith('*') for row in result['data']))
        failed = self.edition_request('whatsapp_logs_datatable', col_filter_status=json.dumps({'type': 'multi-select', 'values': ['failed']}))
        self.assertTrue(failed['data'] and all(row['status'] == 'failed' and row['error_message'] for row in failed['data']))
        period = self.edition_request('whatsapp_logs_datatable', length='500', col_filter_created_at=json.dumps({'type': 'date-range', 'start': '2026-12-02', 'end': '2026-12-03'}))
        self.assertTrue(period['data'] and all('2026-12-02' <= row['created_at'][:10] <= '2026-12-03' for row in period['data']))
        ascending = self.edition_request('whatsapp_logs_datatable', order_col='id', order_dir='ASC')['data']
        self.assertEqual([row['id'] for row in ascending], sorted(row['id'] for row in ascending))
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('whatsapp_logs_datatable', col_filter_created_at=json.dumps({'start': '2026-12-09', 'end': '2026-12-01'}))
        self.edition_request('whatsapp_log_recovery', op='import', __files=[{'name': 'rapport.xlsx', 'size': 120}])
        token = self.responses[-1][0]['token']
        excel = self.edition_request('whatsapp_logs_datatable', length='500', wa_excel=token)
        self.assertEqual({row['lead_id'] for row in excel['data']}, {5001, 5002, 5003})
        self.assertEqual(self.preview.WHATSAPP_FIXTURE.page_config(vars(self.preview), {'wa_excel': token})['excel']['label'], 'rapport.xlsx · 3 IDs uniques')
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('whatsapp_logs_datatable', wa_excel='00000000-0000-0000-0000-000000000000')
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('whatsapp_log_recovery', op='import', __files=[{'name': 'notes.csv', 'size': 12}])
        days = self.edition_request('whatsapp_departure_calendar', calendar_start='2026-11-01', calendar_end='2026-12-31')['dates']
        self.assertEqual(sorted(days), ['2026-11-14', '2026-11-21', '2026-11-28', '2026-12-05'])
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('whatsapp_logs_datatable')

    def test_blacklist_requests_decide_with_their_version_and_blacklist_approved_contacts(self):
        result = self.edition_request('triplan_blacklist_requests', operation='list')
        self.assertEqual((result['can_review'], result['can_delete']), (True, True))
        self.assertEqual([row['status'] for row in result['rows']].count('pending'), 5)
        pending = next(row for row in result['rows'] if row['status'] == 'pending' and len(row['participants']) == 2)
        self.assertEqual(pending['names'], ', '.join(person['name'] for person in pending['participants']))
        with self.assertRaises(self.preview.PreviewError) as stale:
            self.edition_request('triplan_blacklist_requests', operation='decide', id=str(pending['id']), decision='approved', version='old')
        self.assertEqual(stale.exception.status, 409)
        approved = self.edition_request('triplan_blacklist_requests', operation='decide', id=str(pending['id']), decision='approved', version=pending['version'])
        self.assertEqual((approved['status'], approved['reviewer']), ('approved', 'Test Agent'))
        self.assertNotEqual(approved['version'], pending['version'])
        for person in pending['participants']:
            self.assertTrue(self.preview.CONTACTS[person['contact_id']]['blacklist'])
        # A replayed answer returns the decision already taken.
        self.assertEqual(self.edition_request('triplan_blacklist_requests', operation='decide', id=str(pending['id']), decision='approved', version=pending['version'])['status'], 'approved')
        removed = self.edition_request('triplan_blacklist_requests', operation='delete', id=str(pending['id']), version=approved['version'])
        self.assertEqual(removed, {'deleted': True})
        self.assertNotIn(pending['id'], [row['id'] for row in self.edition_request('triplan_blacklist_requests', operation='list')['rows']])
        for values in ({'operation': 'decide', 'id': '1', 'decision': 'approved', 'version': 'x'}, {'operation': 'decide', 'id': str(result['rows'][0]['id']), 'decision': 'maybe', 'version': 'x'}, {'operation': 'publish'}):
            with self.assertRaises(self.preview.PreviewError):
                self.edition_request('triplan_blacklist_requests', **values)
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_blacklist_requests', operation='delete', id=str(result['rows'][0]['id']), version=result['rows'][0]['version'])

    def test_edition_cancellation_and_duplication_follow_the_classic_contracts(self):
        cancel = lambda **values: self.edition_request('triplan_cancel_edition', **values)
        preview = cancel(id='3001', operation='preview')
        self.assertEqual((preview['canceled'], preview['completed'], preview['leads'], preview['confirmed']), (False, False, 18, 12))
        with self.assertRaises(self.preview.PreviewError) as refused:
            cancel(id='3001', operation='cancel', version='stale', confirmed='1')
        self.assertEqual(refused.exception.status, 409)
        with self.assertRaises(self.preview.PreviewError):
            cancel(id='3001', operation='cancel', version=preview['version'])
        done = cancel(id='3001', operation='cancel', version=preview['version'], confirmed='1')
        self.assertEqual((done['canceled'], done['completed'], done['moved'], done['confirmed']), (True, True, 12, 0))
        self.assertEqual(self.preview.EDITIONS[3001]['lifecycle_status'], 'canceled')
        self.assertTrue(cancel(id='3001', operation='preview')['completed'])
        source = self.edition_request('triplan_creation_source', type='edition', source='3001')
        self.assertEqual((source['date'], source['featured']), ('2026-11-24', True))
        create = lambda key, payload: self.edition_request('triplan_create_object', type='edition', request_id=key, payload=json.dumps(payload))
        with self.assertRaises(self.preview.PreviewError):
            create('local-duplicate-key-0001', {'duplicate_source': 3001, 'date': '2026-11-24'})
        copy = create('local-duplicate-key-0002', {'duplicate_source': 3001, 'date': '2027-01-09'})
        row = self.preview.EDITIONS[copy['id']]
        self.assertEqual((copy['duplicated_from'], row['start'], row['end'], row['featured'], row['reservations']), (3001, '2027-01-09', '2027-01-11', False, 0))
        # ObjectDuplication keeps the saved status: a cancelled edition's copy stays cancelled.
        self.assertEqual(row['lifecycle_status'], 'canceled')
        # The same key replays the receipt; another payload under it is refused.
        self.assertEqual(create('local-duplicate-key-0002', {'duplicate_source': 3001, 'date': '2027-01-09'}), copy)
        with self.assertRaises(self.preview.PreviewError) as reused:
            create('local-duplicate-key-0002', {'duplicate_source': 3001, 'date': '2027-01-16'})
        self.assertEqual(reused.exception.status, 409)
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError):
            create('local-duplicate-key-0003', {'duplicate_source': 3001, 'date': '2027-01-16'})

    def test_team_evaluation_resend_previews_an_ended_edition_then_replays_each_send(self):
        resend = lambda **values: self.edition_request('triplan_team_evaluation_resend', **values)
        with self.assertRaises(self.preview.PreviewError) as upcoming:
            resend(operation='preview', edition_id='3001')
        self.assertEqual(upcoming.exception.status, 422)
        preview = resend(operation='preview', edition_id='3006')
        self.assertEqual(([item['user_id'] for item in preview['items']], [item['reason'] for item in preview['excluded']]), ([8001, 8003], ['Évaluation déjà remplie']))
        send = lambda member, signature=preview['signature']: resend(operation='send', payload=preview['payload'], signature=signature, user_id=str(member))
        first = send(8001)
        self.assertEqual(first['phase'], 'accepted')
        self.assertEqual(send(8001), first)
        self.assertEqual(len(self.preview.EVALUATION_RESENDS), 1)
        for member, signature in ((8002, preview['signature']), (8003, 'forged')):
            with self.assertRaises(self.preview.PreviewError) as refused:
                send(member, signature)
            self.assertEqual(refused.exception.status, 403)

    def test_rooming_cleans_the_rooms_like_the_server_and_requires_the_edition_claim(self):
        rooming = lambda record='3001': self.edition_request('get_edition_rooming', edition_id=record)
        first = rooming()
        confirmed = first['rooming']['confirmed_lead_ids']
        self.assertEqual(len(confirmed), 3)
        self.assertEqual((first['rooming']['rooms'], first['rooming']['unassigned_lead_ids']), ([], confirmed))
        self.assertEqual({tuple(sorted(row)) for row in first['leads']}, {('age', 'first_name', 'id', 'last_name', 'sex')})
        with self.assertRaises(self.preview.PreviewError) as missing:
            rooming('9999')
        self.assertEqual(missing.exception.status, 404)
        rooms = json.dumps([{'id': 'room_a', 'title': ' ', 'capacity': 1, 'lead_ids': confirmed + [9999]},
                            {'id': 'room_a', 'title': 'Suite', 'capacity': 80, 'color': 'red', 'position': 5, 'lead_ids': confirmed},
                            {'id': 'room_b', 'title': 'Vide', 'capacity': 0, 'lead_ids': []}])
        with self.assertRaises(self.preview.PreviewError) as unclaimed:
            self.edition_request('save_edition_rooming', edition_id='3001', rooms=rooms)
        self.assertEqual(unclaimed.exception.status, 409)
        saved = self.edition_request('save_edition_rooming', edition_id='3001', rooms=rooms, _crm_presence=self.acquire(ids=(3001,)))['rooming']
        self.assertEqual([(room['id'], room['title'], room['capacity'], room['color'], room['position'], room['lead_ids']) for room in saved['rooms']],
                         [('room_a', 'Chambre 1', 1, '#dbeafe', 0, confirmed[:1]), ('room_a_x', 'Suite', 50, '#dcfce7', 5, confirmed[1:])])
        self.assertEqual(saved['unassigned_lead_ids'], [])
        self.assertEqual(self.responses[-1][3]['revisions'], {'3001': 2})
        self.assertEqual(rooming()['rooming'], saved)

    def test_client_duplicates_review_apply_retry_history_and_restore(self):
        call = lambda **values: self.edition_request('data_recovery_client_duplicates', **values)
        mine, other = 'a' * 32, 'b' * 32
        dry = lambda **values: call(mode='dry', tab_id=mine, distance='1', **values)
        listed = lambda report: {(pair['target'], pair['source']): pair['match']['level'] for pair in report['pairs']}
        report = dry()
        pairs = listed(report)
        self.assertEqual((pairs[(3001, 3002)], pairs[(3004, 3005)], pairs[(3006, 3007)]), ('high', 'high', 'low'))
        self.assertEqual(len(pairs), 29)
        self.assertNotIn((3201, 3202), pairs)
        # Names only: the shared phone no longer raises the swapped pair, and the pair without a last name leaves.
        names_only = listed(dry(test_email='0'))
        self.assertEqual(names_only[(3004, 3005)], 'medium')
        self.assertNotIn((3006, 3007), names_only)
        self.assertEqual([item['contact_id'] for item in report['reservations']], [3008, 3009])
        with self.assertRaises(self.preview.PreviewError) as held:
            call(mode='review', tab_id=mine, target='3008', source='3009')
        self.assertEqual((held.exception.status, held.exception.code), (409, 'reservation_lost'))
        with self.assertRaises(self.preview.PreviewError):
            call(mode='dry', tab_id='short', distance='1')
        review = call(mode='review', tab_id=mine, target='3001', source='3002')
        self.assertTrue(review['same_email'])
        self.assertEqual(len(review['fields']), 17)
        self.assertEqual([item['mine'] for item in review['reservations'] if item['contact_id'] in (3001, 3002)], [True, True])
        # Another tab sees the pair as reserved and cannot use this tab's plan.
        with self.assertRaises(self.preview.PreviewError):
            call(mode='review', tab_id=other, target='3001', source='3003')
        credentials = {'plan': review['plan'], 'signature': review['signature']}
        with self.assertRaises(self.preview.PreviewError):
            call(mode='apply', tab_id=other, decision='merge', choices='{}', confirmed='1', **credentials)
        self.assertTrue(call(mode='presence', tab_id=mine, **credentials)['reservation_valid'])
        merge = dict(mode='apply', tab_id=mine, decision='merge', choices=json.dumps({'birthday': 'source', 'city': 'source'}), confirmed='1', **credentials)
        result = call(**merge)
        self.assertEqual((result['removed_contact_id'], result['replayed']), (3002, False))
        self.assertEqual(self.preview.CLIENT_DUPLICATES['contacts'][3001]['birthday'], '12/03/1990')
        # A lost response is retried with the same payload; another choice is refused.
        self.assertTrue(call(**merge)['replayed'])
        with self.assertRaises(self.preview.PreviewError):
            call(**{**merge, 'choices': '{}'})
        self.assertNotIn(3002, [contact['id'] for contact in dry()['contacts']])
        self.assertIsNone(self.preview.CLIENT_DUPLICATES['leases'].get(3001))
        # The non-owner marker belongs to an ignored pair only.
        ignored = call(mode='review', tab_id=mine, target='3006', source='3007')
        ignore = dict(mode='apply', tab_id=mine, decision='ignore', choices='{}', confirmed='1', plan=ignored['plan'], signature=ignored['signature'])
        with self.assertRaises(self.preview.PreviewError):
            call(**{**ignore, 'decision': 'merge', 'email_not_owner_id': '3007'})
        self.assertEqual(call(**ignore)['removed_contact_id'], 0)
        self.assertNotIn((3006, 3007), listed(dry()))
        history = call(mode='history', tab_id=mine)
        self.assertEqual([(item['decision'], item['restore']['available']) for item in history['items']], [('ignore', True), ('merge', True), ('ignore', True), ('merge', False)])
        self.assertEqual(history['items'][1]['before'][1]['reservations'][0]['destination'], 'Test Destination 1')
        self.assertEqual(call(mode='history', tab_id=mine, decision='merge', search='leïla')['total'], 0)
        with self.assertRaises(self.preview.PreviewError):
            call(mode='restore_preview', history_id='1')
        merged = str(history['items'][1]['id'])
        preview = call(mode='restore_preview', history_id=merged)
        self.assertEqual((preview['contact_ids'], preview['moved_reservations']), ([3001, 3002], 1))
        with self.assertRaises(self.preview.PreviewError):
            call(mode='restore', history_id=merged)
        self.assertFalse(call(mode='restore', history_id=merged, confirmed='1')['replayed'])
        self.assertEqual(self.preview.CLIENT_DUPLICATES['contacts'][3001]['birthday'], '')
        self.assertIn((3001, 3002), listed(dry()))
        self.assertTrue(call(mode='restore', history_id=merged, confirmed='1')['replayed'])
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError):
            call(mode='review', tab_id=mine, target='3004', source='3005')

    def test_explicit_sources_merge_in_batches_then_restore_from_the_history(self):
        """« Sources explicites » (#635): list, preview, apply by cursor, history and its details, restore."""
        call = lambda **values: self.edition_request('data_recovery_explicit_sources', **values)
        catalog = call(mode='list')
        self.assertEqual((catalog['total'], catalog['missing']), (50, 4))
        groups = {group['value']: group for group in catalog['groups']}
        self.assertEqual(groups['Facebook']['count'], 14)
        with self.assertRaises(self.preview.PreviewError):
            call(mode='preview', sources=json.dumps([groups['facebook']['id']]), target='<b>Facebook</b>')
        plan = call(mode='preview', sources=json.dumps([groups['facebook']['id'], groups['FB']['id']]), target='Facebook')
        self.assertEqual((plan['affected'], plan['destination_count'], plan['after_count']), (9, 14, 23))
        with self.assertRaises(self.preview.PreviewError):
            call(mode='apply', plan=plan['plan'], signature=plan['signature'], cursor='0')
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError) as refused:
            call(mode='apply', plan=plan['plan'], signature=plan['signature'], cursor='0', confirmed='1')
        self.assertEqual(refused.exception.status, 405)
        self.handler.command = 'POST'
        cursor, complete, updated = 0, False, 0
        while not complete:
            result = call(mode='apply', plan=plan['plan'], signature=plan['signature'], cursor=str(cursor), confirmed='1')
            self.assertGreater(result['cursor'], cursor)
            cursor, complete, updated = result['cursor'], result['complete'], updated + result['updated']
        self.assertEqual(updated, 9)
        self.assertEqual({group['value']: group['count'] for group in call(mode='list')['groups']}['Facebook'], 23)
        history = call(mode='history', page='1')
        self.assertEqual((history['total'], history['pages'], len(history['items'])), (24, 2, 20))
        latest = history['items'][0]
        self.assertEqual((latest['target'], latest['affected'], latest['restored']), ('Facebook', 9, 0))
        self.assertEqual(call(mode='history', status='restored')['items'][0]['id'], 'test-batch-01')
        self.assertEqual(call(mode='history', status='partial')['items'][0]['id'], 'test-batch-02')
        self.assertEqual(call(mode='history_details', batch='test-batch-00', page='2')['items'][0]['lead_id'], 8150)
        review = call(mode='restore_preview', batch=latest['id'])
        self.assertEqual((review['affected'], review['restored']), (9, 0))
        cursor, complete = 0, False
        while not complete:
            result = call(mode='restore', plan=review['plan'], signature=review['signature'], cursor=str(cursor), confirmed='1')
            cursor, complete = result['cursor'], result['complete']
        self.assertEqual({group['value']: group['count'] for group in call(mode='list')['groups']}['Facebook'], 14)
        self.assertEqual(call(mode='history', page='1')['items'][0]['restored'], 9)

    def test_data_recovery_tools_answer_with_the_classic_shapes(self):
        """« Migrations & corrections techniques » (#668): evaluations, accommodation, phones and contacts."""
        workbook = [{'name': 'evaluations.xlsx', 'size': 2048}]
        self.assertIn(('data_recovery_evaluation_migration', None), self.preview.UPLOADS)
        inspect = self.edition_request('data_recovery_evaluation_destinations', mode='inspect', __files=workbook)
        self.assertEqual(inspect['sheets'][0]['suggested_column'], 1)
        names = self.edition_request('data_recovery_evaluation_destinations', mode='analyse', sheet='0', column='1', __files=workbook)
        self.assertTrue(base64.b64decode(names['xlsx']).startswith(b'PK'))
        self.assertEqual(names['summary']['unresolved_names'], 3)
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('data_recovery_evaluation_editions', mode='inspect', __files=[{'name': 'notes.csv', 'size': 12}])
        editions = self.edition_request('data_recovery_evaluation_editions', mode='analyse', column='2', __files=workbook)
        self.assertEqual([row['state'] for row in editions['mappings']], ['matched', 'missing', 'invalid_date'])
        verified = self.edition_request('data_recovery_evaluation_migration', stage='editions', mode='correct', __files=workbook,
                                        changes=json.dumps([{'kind': 'edition_date', 'id': 'm2', 'value': '2026-04-03'}]))
        self.assertEqual((verified['mappings'][1]['state'], verified['summary']['missing']), ('matched', 0))
        migration = lambda **values: self.edition_request('data_recovery_evaluation_migration', **values)
        guides = migration(stage='guides', mode='analyse', column='3', __files=workbook)
        self.assertFalse(guides['ready'])
        corrected = migration(stage='guides', mode='correct', changes=json.dumps([{'kind': 'guide_name', 'id': 'g2', 'value': 'Test Salma; Test Yassine'}]), __files=workbook)
        self.assertTrue(corrected['ready'])
        final = migration(stage='import', mode='analyse', allow_unlinked_editions='1', __files=workbook)
        cursor, complete, created = 0, False, 0
        while not complete:
            result = migration(stage='import', mode='apply', confirmed='1', plan=final['plan'], signature=final['signature'], cursor=str(cursor))
            cursor, complete, created = result['cursor'], result['complete'], created + len(result['results'])
        self.assertEqual(created, final['summary']['to_create'])
        accommodation = lambda mode, **values: self.edition_request('data_recovery_edition_accommodation', mode=mode, input=json.dumps(values))
        self.assertEqual(len(accommodation('catalog', destination=5101)['providers']), 2)
        dry = accommodation('dry', destination=5101, provider=8301, status='Traité', capacity='', cost='', perPerson=True)
        ready = [row['id'] for row in dry['rows'] if row['state'] == 'ready']
        first = accommodation('apply', plan=dry['plan'], signature=dry['signature'], selected=ready, cursor=0, confirmed=True)
        self.assertEqual((first['cursor'], first['complete'], first['rows'][0]['state']), (10, False, 'updated'))
        phones = self.edition_request('data_recovery_lead_phones_dry', cursor='0', until='0', format='xlsx')
        self.assertFalse(phones['done'])
        self.assertTrue(self.edition_request('data_recovery_lead_phones_dry', cursor='1', until='7600', format='xlsx')['done'])
        self.assertIn('xlsx', self.edition_request('data_recovery_lead_phones_export', rows=json.dumps(phones['rows'])))
        self.assertEqual(self.edition_request('data_recovery_lead_phones_apply', __files=workbook)['summary']['updated'], 2)
        report = self.edition_request('data_recovery_contacts_dry')
        self.assertEqual(self.edition_request('data_recovery_contacts_apply', csv=report['csv'])['summary']['updated'], 3)

    def test_contact_duplicates_merge_and_unlink_under_both_contact_leases(self):
        tables = self.edition_request('get_single_contact_tables', contact_id='2001')
        self.assertEqual([(row['id'], row['match_score']) for row in tables['duplicates']], [(2901, 96.4), (2902, 88.0)])
        self.assertEqual(tables['duplicates_count'], 2)
        first = tables['duplicates'][0]
        self.assertEqual((first['status_label'], first['city'], first['reward_points'], first['lead_count']), ('Nouveau', 'Test — Casablanca', 120, 0))
        claims = self.acquire(ids=(2001,))
        # RecordPresence: a duplicate held elsewhere refuses the write.
        self.preview.presence({'operation': 'acquire', 'object_id': 2901, 'token': 'other-tab'})
        with self.assertRaises(self.preview.PreviewError) as held:
            self.edition_request('merge_contact_duplicate', contact_id='2001', duplicate_id='2901', choices='{}', _crm_presence=claims)
        self.assertEqual(held.exception.status, 409)
        self.preview.presence({'operation': 'release', 'object_id': 2901, 'token': 'other-tab'})
        merged = self.edition_request('merge_contact_duplicate', contact_id='2001', duplicate_id='2901', choices=json.dumps({'city': 'source', 'email': 'target'}), _crm_presence=claims)
        self.assertEqual((merged['message'], merged['contact_id'], merged['removed_contact_id']), ('Contacts fusionnes', 2001, 2901))
        person = self.preview.CONTACTS[2001]
        self.assertEqual((person['city'], person['email'], person['reward_points']), ('Test — Casablanca', 'contact-01@example.test', 195))
        self.assertNotIn(2901, self.preview.CONTACTS)
        fresh = json.dumps({'2001': {'token': 'test-tab-one', 'revision': self.preview.REVISIONS[2001]}})
        unlinked = self.edition_request('unlink_contact_duplicate', contact_id='2001', duplicate_id='2902', _crm_presence=fresh)
        self.assertEqual(unlinked['message'], 'La paire sera ignoree par la detection de doublons')
        self.assertEqual(self.edition_request('get_single_contact_tables', contact_id='2001')['duplicates'], [])
        self.assertEqual(self.edition_request('get_single_contact_tables', contact_id='2902')['duplicates'], [])
        # Contacts nobody holds merge without a lease; the duplicate's bookings follow the kept contact.
        self.edition_request('merge_contact_duplicate', contact_id='2903', duplicate_id='2005', choices='{}')
        self.assertEqual(next(row for row in self.preview.LEADS if row['id'] == 1005)['contact_id'], 2903)
        for values, status in (({'contact_id': '2001', 'duplicate_id': '2001'}, 400), ({'contact_id': '2001', 'duplicate_id': '9999'}, 404)):
            with self.assertRaises(self.preview.PreviewError) as refused:
                self.edition_request('unlink_contact_duplicate', **values)
            self.assertEqual(refused.exception.status, status)
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('unlink_contact_duplicate', contact_id='2001', duplicate_id='2902')

    def test_contact_loyalty_wallet_is_read_and_written_as_data(self):
        # The classic panel HTML is never served; CRM Next asks for the wallet as data (#637).
        self.assertNotIn('loyalty', self.edition_request('get_single_contact_tables', contact_id='2001'))
        wallet = self.edition_request('get_single_contact_tables', contact_id='2001', loyalty_view='data')['loyalty']
        self.assertEqual((wallet['balance'], [offer['cost'] for offer in wallet['offers']]), (12400, [5000, 10000]))
        self.assertEqual([(row['id'], row['available'], row['can_cancel']) for row in wallet['coupons']], [(9101, True, True), (9102, False, False)])
        self.assertEqual([row['cancel'] for row in wallet['events']], [{'event_id': 'lot:a'}, None, {'event_id': 'lot:c'}, {'coupon_id': 9101}])
        revision = self.preview.REVISIONS[2001]
        unlocked = self.edition_request('tp_loyalty_manage', operation='unlock', contact_id='2001', offer='5000', view='data')['contact']
        self.assertEqual((unlocked['balance'], unlocked['coupons'][-1]['label'], unlocked['events'][-1]['points']), (7400, 'Parapente', -5000))
        self.assertGreater(self.preview.REVISIONS[2001], revision)
        coupon = unlocked['coupons'][-1]['id']
        auto = self.edition_request('tp_loyalty_manage', operation='auto', contact_id='2001', coupon_id=str(coupon), enabled='1', view='data')['contact']
        self.assertTrue(auto['coupons'][-1]['auto_use'])
        # One request id adds the points once, as RewardManager::addManualPoints.
        for _ in range(2):
            added = self.edition_request('tp_loyalty_manage', operation='add_points', contact_id='2001', points='250', request_id='req-1', view='data')['contact']
        self.assertEqual(added['balance'], 7650)
        restored = self.edition_request('tp_loyalty_manage', operation='cancel_unlock', contact_id='2001', coupon_id=str(coupon), reason='Test — erreur', view='data')['contact']
        self.assertEqual((restored['balance'], restored['coupons'][-1]['available'], restored['coupons'][-1]['can_cancel']), (12650, False, False))
        event = next(row for row in restored['events'] if row['points'] == 250)['cancel']['event_id']
        canceled = self.edition_request('tp_loyalty_manage', operation='cancel_points', contact_id='2001', event_id=event, reason='Test — doublon', view='data')
        self.assertEqual((canceled['contact']['balance'], canceled['balance'], self.preview.CONTACTS[2001]['reward_points']), (12400, 12400, 12400))
        self.assertNotIn('contact', self.edition_request('tp_loyalty_manage', operation='refresh', contact_id='2001'))
        for values, status in (({'operation': 'unlock', 'offer': '30000'}, 422), ({'operation': 'add_points', 'points': '0'}, 422),
                               ({'operation': 'cancel_points', 'event_id': 'lot:a', 'reason': ''}, 422), ({'operation': 'auto', 'coupon_id': '1'}, 422),
                               ({'operation': 'unlock', 'offer': '5000', 'contact_id': '9999'}, 403)):
            with self.assertRaises(self.preview.PreviewError) as refused:
                self.edition_request('tp_loyalty_manage', **{'contact_id': '2001', **values})
            self.assertEqual(refused.exception.status, status)
        # Applying a coupon on a booking stays with the lead fixture (#632).
        self.assertEqual(self.edition_request('tp_loyalty_manage', operation='apply', contact_id=str(next(row for row in self.preview.LEADS if row['id'] == 1001)['contact_id']), lead_id='1001', coupon_id='77')['message'], 'Fidélité mise à jour.')
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('tp_loyalty_manage', operation='refresh', contact_id='2001')

    def test_wishlists_list_by_stage_and_only_ask_or_cancel_a_removal_request(self):
        result = self.edition_request('triplan_next_wishlists', operation='list')
        self.assertEqual([(stage['value'], stage['count']) for stage in result['stages']], [('all', 4), ('never', 2), ('travelled', 2), ('removed', 1)])
        self.assertEqual([row['action'] for row in result['data']], ['cancel', 'ask', 'reask', 'ask'])
        self.assertEqual(result['data'][0]['request']['label'], 'Demandé le 02/12/2026 (automatique, voyage en cours)')
        self.assertEqual((result['data'][2]['trip']['label'], result['data'][3]['client']), ('Confirmé ×2', 'Compte #7003'))
        self.assertEqual([(entry['id'], entry['count']) for entry in result['destinations']], [(9001, 2), (9002, 2)])
        removed = self.edition_request('triplan_next_wishlists', operation='list', stage='removed')['data']
        self.assertEqual([(row['destination_id'], row['action']) for row in removed], [(9003, '')])
        page = self.edition_request('triplan_next_wishlists', operation='list', destination='9002', search='contact 01', length='1')
        self.assertEqual((page['recordsFiltered'], [row['id'] for row in page['data']]), (1, ['7001-9002']))
        asked = self.edition_request('triplan_next_wishlists', operation='ask', user_id='7001', destination_id='9002')
        self.assertEqual((asked['done'], asked['message']), (True, 'Demande envoyée : le client la voit dans « Mes favoris ».'))
        self.assertFalse(self.edition_request('triplan_next_wishlists', operation='ask', user_id='7001', destination_id='9002')['done'])
        self.assertTrue(self.edition_request('triplan_next_wishlists', operation='cancel', user_id='7001', destination_id='9001')['done'])
        self.assertFalse(self.edition_request('triplan_next_wishlists', operation='ask', user_id='7004', destination_id='9003')['done'])
        rows = {row['id']: row['action'] for row in self.edition_request('triplan_next_wishlists', operation='list')['data']}
        self.assertEqual((rows['7001-9001'], rows['7001-9002']), ('ask', 'cancel'))
        for values in ({'operation': 'remove', 'user_id': '7001', 'destination_id': '9001'}, {'operation': 'ask', 'user_id': '0', 'destination_id': '9001'}):
            with self.assertRaises(self.preview.PreviewError):
                self.edition_request('triplan_next_wishlists', **values)
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_wishlists', operation='ask', user_id='7001', destination_id='9001')

    def test_provider_directory_reads_every_type_and_trashes_with_claims(self):
        result = self.edition_request('triplan_next_provider_collection', operation='list')
        self.assertEqual(result['total'], len(result['rows']))
        self.assertEqual([row['value'] for row in result['types']], ['hebergement', 'transport', 'activite', 'restaurant', 'guide'])
        self.assertIn(False, [row['active'] for row in result['rows']])
        record = self.edition_request('triplan_next_provider', operation='read', id='8101')['provider']
        self.assertEqual((record['typeLabel'], record['contacts'][0]['id'], record['revisions']), ('Transport', 3201, {'8101': 1}))
        # The linked contact is a synthetic prestataire contact the preview can open.
        self.assertIn(3201, self.preview.CONTACTS)
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_provider', operation='save', id='8101')
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('delete_prestataire', id='8105')
        self.edition_request('delete_prestataire', id='8105', _crm_presence=self.acquire(ids=(8105,)))
        rows = self.edition_request('triplan_next_provider_collection')['rows']
        self.assertNotIn(8105, [row['id'] for row in rows])
        with self.assertRaises(self.preview.PreviewError) as caught:
            self.edition_request('triplan_next_provider', operation='read', id='8105')
        self.assertEqual(caught.exception.status, 404)

    def test_provider_sections_save_with_claims_and_creation_search_and_comments_follow_the_classic_contracts(self):
        record = self.edition_request('triplan_next_provider', operation='read', id='8101')['provider']
        self.assertEqual([row['value'] for row in record['choices']['types']][:2], ['hebergement', 'transport'])
        self.assertIn('Chauffeur', record['choices']['roles'])
        patch = json.dumps({'name': 'Test — Atlas Transport 2', 'phone': '0661234567'})
        claims = self.acquire(ids=(8101,))
        with self.assertRaises(self.preview.PreviewError) as caught:
            self.edition_request('triplan_next_provider', operation='save', id='8101', section='identity', patch=patch, version=record['version'], _crm_presence=claims)
        self.assertIn('indicatif', str(caught.exception))
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_provider', operation='save', id='8101', section='identity', patch=json.dumps({'contacts': []}), version=record['version'], _crm_presence=claims)
        saved = self.edition_request('triplan_next_provider', operation='save', id='8101', section='identity', version=record['version'], _crm_presence=claims,
                                     patch=json.dumps({'name': 'Test — Atlas Transport 2', 'phone': '+212661234567'}))['provider']
        self.assertEqual((saved['name'], saved['phone'], saved['revisions']), ('Test — Atlas Transport 2', '+212661234567', {'8101': 2}))
        # The previous version cannot land again.
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_provider', operation='save', id='8101', section='identity', patch=patch, version=record['version'], _crm_presence=self.acquire(ids=(8101,)))
        found = self.edition_request('prestataire_search_contacts', q='hassan')['contacts']
        self.assertIn(3201, [row['contact_id'] for row in found])
        self.assertEqual(self.edition_request('prestataire_search_contacts', q='h')['contacts'], [])
        comments = self.edition_request('triplan_prestataire_comments', id='8101', operation='create', text='<p>Test — tarif confirmé</p>', request_key='provider-comment-key-1')
        self.assertEqual(comments['count'], 1)
        receipt = {'type': 'provider', 'operation': 'create', 'request_id': 'next-create-provider-000000000001',
                   'payload': json.dumps({'name': 'Test — Nouveau guide', 'type': 'guide', 'city': 'test — imlil'})}
        self.assertEqual(self.edition_request('triplan_next_creation', type='provider', operation='config')['places'][:1], ['Test — Agafay'])
        created = self.edition_request('triplan_next_creation', **receipt)
        provider = self.edition_request('triplan_next_provider', operation='read', id=str(created['id']))['provider']
        self.assertEqual((provider['name'], provider['type'], provider['city']), ('Test — Nouveau guide', 'guide', 'Test — Imlil'))

    def test_provider_pricing_and_applicability_keep_the_classic_shapes_and_catalogue(self):
        record = self.edition_request('triplan_next_provider', operation='read', id='8101')['provider']
        self.assertEqual(set(record['edit']), {'applicability', 'pricing'})
        self.assertIn('destination:11', [row['id'] for row in self.edition_request('triplan_prestataire_applicability', operation='catalog')['rows']])
        pricing = dict(record['edit']['pricing'], capacities=record['edit']['pricing']['capacities'] + [99], destinationDefaults={'destination:10': {'capacity': 5}})
        pricing.pop('maxCapacity')
        claims = self.acquire(ids=(8101,))
        for section, bad in (('pricing', {'invoice': '1'}), ('pricing', {'pricing': dict(pricing, fixed='12.345')}), ('pricing', {'applicability': {'mode': 'all'}}), ('applicability', {'applicability': 'all'})):
            with self.assertRaises(self.preview.PreviewError):
                self.edition_request('triplan_next_provider', operation='save', id='8101', section=section, patch=json.dumps(bad), version=record['version'], _crm_presence=claims)
        saved = self.edition_request('triplan_next_provider', operation='save', id='8101', section='pricing', version=record['version'], _crm_presence=claims,
                                     patch=json.dumps({'pricing': pricing, 'invoice': False}))['provider']
        # An absent maximum capacity is kept and destination defaults stay server-side, as in the classic save.
        self.assertEqual((saved['pricing']['capacities'][-1], saved['pricing']['maxCapacity'], saved['invoice']), (99, record['pricing']['maxCapacity'], False))
        self.assertEqual(saved['edit']['pricing']['destinationDefaults'], {})
        rules = self.edition_request('triplan_next_provider', operation='save', id='8101', section='applicability', version=saved['version'], _crm_presence=self.acquire(ids=(8101,)),
                                     patch=json.dumps({'applicability': {'mode': 'selected', 'targets': ['destination:11'], 'exclusions': []}}))['provider']
        self.assertEqual(([row['name'] for row in rules['applicability']['targets']], rules['edit']['applicability']['targets']), (['Test — Merzouga'], ['destination:11']))

    def test_activity_sections_save_with_claims_and_providers_toggle_one_at_a_time(self):
        record = self.edition_request('triplan_next_activity', operation='read', id='4003')['activity']
        patch = json.dumps({'price': 0, 'pricingMode': 'forfait'})
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_activity', operation='save', id='4003', section='offer', patch=patch, version=record['version'])
        claims = self.acquire(ids=(4003,))
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_activity', operation='save', id='4003', section='identity', patch=patch, version=record['version'], _crm_presence=claims)
        saved = self.edition_request('triplan_next_activity', operation='save', id='4003', section='offer', patch=patch, version=record['version'], _crm_presence=claims)['activity']
        self.assertEqual((saved['price'], saved['pricingMode']), (0, 'forfait'))
        self.assertNotEqual(saved['version'], record['version'])
        riad = next(row for row in self.edition_request('triplan_prestataire_applicability', operation='list', target='activity:4003')['rows'] if row['id'] == 8102)
        self.assertFalse(riad['checked'])
        result = self.edition_request('triplan_prestataire_applicability', operation='set', target='activity:4003', provider_id='8102', checked='1', version=riad['version'])
        self.assertTrue(result['checked'])
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_prestataire_applicability', operation='set', target='activity:4003', provider_id='8102', checked='0', version=riad['version'])
        self.assertIn(8102, [row['id'] for row in self.edition_request('triplan_next_activity', operation='read', id='4003')['activity']['providers']])

    def test_destination_provider_applicability_shares_the_provider_rules(self):
        # #644: a destination reads and writes the same synthetic provider rules as the activities.
        destination = self.edition_request('triplan_next_destination', operation='read', id='9002')['destination']
        self.assertTrue(destination['canEditProviders'])
        self.assertEqual([row['id'] for row in destination['providers']], [8102])
        atlas = next(row for row in self.edition_request('triplan_prestataire_applicability', operation='list', target='destination:9002')['rows'] if row['id'] == 8101)
        self.assertFalse(atlas['checked'])
        result = self.edition_request('triplan_prestataire_applicability', operation='set', target='destination:9002', provider_id='8101', checked='1', version=atlas['version'])
        self.assertTrue(result['checked'])
        self.assertEqual([row['id'] for row in self.edition_request('triplan_next_destination', operation='read', id='9002')['destination']['providers']], [8101, 8102])
        self.assertIn(8101, [row['id'] for row in self.edition_request('triplan_next_activity', operation='read', id='4001')['activity']['providers']])
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_prestataire_applicability', operation='set', target='destination:9002', provider_id='8101', checked='0', version=atlas['version'])

    def test_edition_creation_is_idempotent_and_trash_restore_keeps_existing_record(self):
        destinations = self.edition_request('triplan_creation_lookup', type='edition', search='Atlas')['items']
        self.assertEqual(len(destinations), 1)
        payload = {'destination': destinations[0]['id'], 'date': '2026-12-20', 'places': '18', 'price': '950', 'mode': 'single'}
        request = {'type': 'edition', 'request_id': 'test-local-edition-create-00001', 'payload': json.dumps(payload)}
        result = self.edition_request('triplan_create_object', **request)
        repeated = self.edition_request('triplan_create_object', **request)
        self.assertEqual(repeated['id'], result['id'])
        self.assertEqual(len(self.preview.EDITIONS), 11)
        record_id = result['id']
        self.assertEqual(self.preview.EDITIONS[record_id]['places'], 18)
        self.assertEqual(self.preview.EDITIONS[record_id]['price'], 950)
        for operation, status in [('trash', 'trash'), ('restore', 'publish')]:
            context = self.edition_request('triplan_next_edition', id=str(record_id), operation='trash_context')
            result = self.edition_request('triplan_next_edition', id=str(record_id), operation=operation, version=context['version'],
                                         _crm_presence=self.acquire(ids=(record_id,)))
            self.assertEqual(result['editions'][0]['post_status'], status)
        changed = {**payload, 'places': '20'}
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_create_object', **{**request, 'payload': json.dumps(changed)})

    def test_combined_pricing_fixture_preserves_zero_inheritance_and_atomic_validation(self):
        context = self.preview.edition_settings(3002)
        self.assertEqual(context['pricing']['advance'], {'override': False, 'value': None, 'inherited': 350})
        self.assertEqual(context['affectedEditions'], [{'id': 3001, 'title': 'Test — Atlas', 'date': '2026-11-24'}])
        request = {'id': '3002', 'operation': 'settings_save', '_crm_presence': self.acquire(ids=(3002,))}
        result = self.edition_request('triplan_next_edition', **request, input=json.dumps({
            'version': context['version'], 'pricing': {'price': {'override': True, 'value': 950.555},
                                                     'advance': {'override': True, 'value': 0},
                                                     'singleSupplement': {'override': True, 'value': 0}}}))
        self.assertEqual(result['context']['pricing']['price']['value'], 950.56)
        self.assertEqual(result['context']['pricing']['advance']['value'], 0)
        self.assertEqual(result['editions'][0]['singleSupplement'], 0)
        before = self.preview.edition_row(3002)
        request['_crm_presence'] = self.acquire(ids=(3001, 3002))
        for bad in ({'override': True, 'value': -1}, {'override': True, 'value': 'NaN'},
                    {'override': False, 'value': 0}, {'override': True, 'value': 1.5}, {'override': True, 'value': 1000000000}):
            with self.assertRaises(self.preview.PreviewError):
                self.edition_request('triplan_next_edition', **request, input=json.dumps({
                    'version': result['context']['version'], 'featured': True,
                    'pricing': {'price': {'override': True, 'value': 1000}, 'advance': bad}}))
            self.assertEqual(self.preview.edition_row(3002), before)
            self.assertTrue(self.preview.EDITIONS[3001]['featured'])
        cleared = self.edition_request('triplan_next_edition', **request, input=json.dumps({
            'version': result['context']['version'], 'pricing': {key: {'override': False, 'value': None} for key in ('price', 'advance', 'singleSupplement')}}))
        self.assertTrue(all(not value['override'] and value['value'] is None for value in cleared['context']['pricing'].values()))
        self.assertEqual(cleared['editions'][0]['price'], 850)
        self.assertEqual(self.preview.EDITIONS[3002]['advanceOverride'], '')

    def test_payment_settings_expose_actual_inherited_and_effective_choices(self):
        context = self.preview.edition_settings(3002)
        inherited = context['paymentInherited']
        self.assertEqual(inherited['methods'], ['online', 'transfer'])
        self.assertEqual(inherited['bank_transfer_mode'], 'instant')
        self.assertEqual(context['paymentEffective'], inherited)
        request = {'id': '3002', 'operation': 'settings_save', '_crm_presence': self.acquire(ids=(3002,))}
        result = self.edition_request('triplan_next_edition', **request, input=json.dumps({
            'version': context['version'], 'payment_config_mode': 'override',
            'payment_methods': ['transfer'], 'bank_transfer_mode': 'manual_followup'}))
        self.assertEqual(result['context']['paymentInherited'], inherited)
        self.assertEqual(result['context']['paymentEffective']['methods'], ['transfer'])
        self.assertEqual(result['context']['paymentEffective']['bank_transfer_mode'], 'manual_followup')
        request['_crm_presence'] = self.acquire(ids=(3002,))
        reset = self.edition_request('triplan_next_edition', **request, input=json.dumps({
            'version': result['context']['version'], 'payment_config_mode': 'inherit',
            'payment_methods': inherited['methods'], 'bank_transfer_mode': inherited['bank_transfer_mode']}))
        self.assertEqual(reset['context']['paymentEffective'], inherited)

    def test_destination_fixture_is_readable_and_scoped_saves_preserve_offer(self):
        row = self.edition_request('triplan_next_destination', id='9001', operation='read')['destination']
        self.assertTrue(row['name'].startswith('Test'))
        self.assertEqual(row['advance'], 350)
        self.assertEqual(row['revisions'], {'9001': 1})
        self.assertTrue(row['days'])
        self.assertEqual(self.preview.LEASES, {})
        request = {'id': '9001', 'operation': 'save', 'section': 'identity', 'version': row['version'],
                   'patch': json.dumps({'shortTitle': 'Test — Nouveau titre'})}
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_destination', **request)
        request['_crm_presence'] = self.acquire(ids=(9001,))
        saved = self.edition_request('triplan_next_destination', **request)['destination']
        self.assertEqual(saved['shortTitle'], 'Test — Nouveau titre')
        self.assertEqual(saved['revisions'], {'9001': 2})
        for key in ('price', 'advance', 'payment', 'form', 'days', 'editions'):
            self.assertEqual(saved[key], row[key])
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_destination', **request)
        request.update(version=saved['version'], _crm_presence=self.acquire(ids=(9001,)))
        for section, patch in [('identity', {'name': 'Test', 'price': 1}), ('content', {'notes': []}),
                               ('lists', {'highlights': [[]]}), ('identity', {'color': 'red'})]:
            with self.assertRaises(self.preview.PreviewError):
                self.edition_request('triplan_next_destination', **{**request, 'section': section, 'patch': json.dumps(patch)})
            self.assertEqual(self.preview.destination_row(9001), saved)
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError) as caught:
            self.edition_request('triplan_next_destination', **request)
        self.assertEqual(caught.exception.status, 405)

    def test_payment_history_identifies_the_requested_synthetic_lead(self):
        self.handler.dispatch_api({'action': 'get_lead_transactions', 'nonce': self.preview.NONCE,
                                   'lead_id': '1001', 'limit': '50'})
        data, status, success, _ = self.responses[-1]
        self.assertTrue(success)
        self.assertEqual(status, 200)
        self.assertEqual(data['lead_id'], 1001)
        self.assertIsInstance(data['transactions'], list)

    def test_payzone_visual_fixture_has_realistic_allocations_without_provider_writes(self):
        for lead_id in (1002, 1006):
            self.handler.dispatch_api({'action': 'get_lead_payzone_refunds', 'nonce': self.preview.NONCE,
                                       'lead_id': str(lead_id), 'include_payment': '1'})
            data, status, success, _ = self.responses[-1]
            self.assertTrue(success)
            self.assertEqual(status, 200)
            charge = data['context']['charges'][0]
            self.assertEqual(charge['id'], 'TEST-LOCAL-PAYZONE-CHARGE')
            self.assertEqual([item['lead_id'] for item in charge['leads'] if item['current']], [lead_id])
            self.assertEqual([item['available'] for item in charge['leads']], [500, 500])
            self.assertEqual(data['payment']['transactions'][0]['provider'], 'payzone')
            self.assertIn('TEST LOCAL', charge['requests'][0]['message'])
        self.handler.dispatch_api({'action': 'get_lead_payzone_refunds', 'nonce': self.preview.NONCE,
                                   'lead_id': '1001'})
        self.assertEqual(self.responses[-1][0]['context']['charges'], [])
        self.assertEqual(self.preview.PAYMENT_REQUESTS, {})
        self.assertTrue(all(revision == 1 for revision in self.preview.REVISIONS.values()))

    def test_lead_save_persists_nested_projection_and_advances_revisions(self):
        claims = self.acquire()
        self.handler.dispatch_api({'action': 'save_lead', 'nonce': self.preview.NONCE, 'lead_id': '1001',
                                   'notes': 'TEST — brouillon enregistré', '_crm_presence': claims})
        data, status, success, headers = self.responses[-1]
        self.assertTrue(success)
        self.assertEqual(headers['revisions'], {'1001': 2, '2001': 2})
        self.handler.dispatch_api({'action': 'get_single_lead', 'nonce': self.preview.NONCE, 'lead_id': '1001'})
        loaded = self.responses[-1][0]['lead']
        self.assertEqual(loaded['lead_data']['table']['sales_note'], 'TEST — brouillon enregistré')
        self.assertEqual(loaded['lead_data']['values']['first_name'], 'Test')
        self.assertIn('cancelation_reason', loaded)
        with self.assertRaises(self.preview.PreviewError) as caught:
            self.preview.save_lead({'lead_id': '1001', 'notes': 'stale', '_crm_presence': claims})
        self.assertEqual(caught.exception.code, 'record_presence_conflict')
        self.assertEqual(self.preview.LEADS[0]['sales_note'], 'TEST — brouillon enregistré')

    def test_takeover_poll_and_release_preserve_tab_ownership(self):
        self.acquire()
        denied = self.preview.presence({'operation': 'acquire', 'object_id': 1001, 'token': 'second'})
        self.assertFalse(denied['record']['owned'])
        taken = self.preview.presence({'operation': 'takeover', 'object_id': 1001, 'token': 'second'})
        self.assertTrue(taken['record']['owned'])
        polled = self.preview.presence({'operation': 'poll', 'ids': '[1001]', 'renew': '[1001]', 'token': 'test-tab-one'})
        self.assertFalse(polled['records']['1001']['owned'])
        self.preview.presence({'operation': 'release', 'object_id': 1001, 'token': 'test-tab-one'})
        self.assertTrue(self.preview.public_presence(1001, 'second')['owned'])
        self.preview.presence({'operation': 'release', 'object_id': 1001, 'token': 'second'})
        self.assertEqual(self.preview.public_presence(1001, 'second')['owner_id'], 0)

    def test_contact_save_refreshes_identity_and_rejects_get_mutation(self):
        claims = self.acquire(ids=(2001,))
        saved, revisions = self.preview.save_contact({'contact_id': '2001', 'first_name': 'Test modifié',
                                                      'phone': '612345678', 'country_code': '+212', '_crm_presence': claims})
        self.assertEqual(saved['contact']['phone'], '+212612345678')
        self.assertEqual(self.preview.LEADS[0]['first_name'], 'Test modifié')
        self.assertEqual(revisions, {'2001': 2})
        self.handler.command = 'GET'
        self.handler.api({'action': 'save_contact', 'nonce': self.preview.NONCE, 'contact_id': '2001'})
        self.assertEqual(self.responses[-1][1], 405)

    def test_synthetic_payment_retry_reuses_one_receipt(self):
        claims = self.acquire()
        request = {'action': 'record_lead_payment_transaction', 'nonce': self.preview.NONCE,
                   'lead_id': '1001', 'request_id': 'local-only-request-123', 'amount': '125.00',
                   'direction': 'in', 'payment_method': 'cash', 'target_account': 'triplan',
                   '_crm_presence': claims}
        self.handler.dispatch_api(request)
        receipt = self.responses[-1][0]
        self.assertGreater(receipt['transaction_id'], 0)
        self.assertEqual(receipt['payment']['net_amount'], 125)
        self.handler.dispatch_api(request)
        self.assertEqual(self.responses[-1][0]['transaction_id'], receipt['transaction_id'])
        self.assertEqual(len(self.preview.LEADS[0]['synthetic_transactions']), 1)

    def test_comment_retry_keeps_one_thread_entry(self):
        request = {'action': 'triplan_contact_comments', 'nonce': self.preview.NONCE,
                   'object_id': '2001', 'operation': 'create', 'request_key': 'comment-local-key',
                   'html': '<p>Local test comment</p>'}
        self.handler.dispatch_api(request)
        self.handler.dispatch_api(request)
        self.assertEqual(self.responses[-1][0]['count'], 1)
        self.assertEqual(self.responses[-1][0]['comment']['text'], 'Local test comment')

    def test_reservation_options_include_current_and_separate_sold_out_dates(self):
        query = {'action': 'get_edition_dates', 'nonce': self.preview.NONCE, 'short_title': self.preview.TRIPS[0],
                 'only_available': 'true', 'current_edition_id': '3001', 'current_date': '2026-11-20'}
        self.handler.dispatch_api(query)
        rows = self.responses[-1][0]['dates']
        self.assertTrue(rows[0]['is_current'])
        self.assertEqual(rows[0]['date'], '2026-11-20')
        self.assertTrue(all(row['status'] == 'available' for row in rows))
        self.handler.dispatch_api({**query, 'only_available': 'false'})
        self.assertTrue(any(row['places'] == 0 for row in self.responses[-1][0]['dates']))

    def test_synthetic_revision_restore_updates_only_selected_note_and_appends_history(self):
        claims = self.acquire()
        base = {'action': 'triplan_object_history', 'nonce': self.preview.NONCE,
                'object_id': '1001', 'object_type': 'lead', 'version_id': '100134', 'side': 'after'}
        before = json.dumps(self.preview.LEADS[0], sort_keys=True)
        self.handler.dispatch_api({**base, 'operation': 'preview'})
        preview = self.responses[-1][0]
        self.assertEqual(json.dumps(self.preview.LEADS[0], sort_keys=True), before)
        self.assertFalse(preview['changes']['meta:lead_payment_status']['restorable'])
        self.handler.dispatch_api({**base, 'operation': 'restore', 'fingerprint': preview['fingerprint'],
                                   'paths': '["meta:lead_inside_notes"]', '_crm_presence': claims})
        result, _, success, headers = self.responses[-1]
        self.assertTrue(success)
        self.assertEqual(result, {'object_id': 1001, 'version_id': 100136, 'restored_fields': 1})
        self.assertEqual(headers['revisions'], {'1001': 2})
        self.assertEqual(self.preview.LEADS[0]['sales_note'], 'Test — note de la révision 34.')
        self.assertEqual(self.preview.LEADS[0]['payment_status'], 'unpaid')
        self.handler.dispatch_api({**base, 'operation': 'record_list'})
        self.assertEqual(self.responses[-1][0]['items'][0]['action'], 'restored')
        self.assertEqual(self.responses[-1][0]['items'][0]['restored_from'], 100134)

    def test_synthetic_revision_restore_rejects_stale_preview_protected_field_and_missing_lease(self):
        base = {'object_id': '1001', 'object_type': 'lead', 'version_id': '100134', 'side': 'after'}
        preview = self.preview.synthetic_record_history({**base, 'operation': 'preview'})
        write = {**base, 'operation': 'restore', 'fingerprint': preview['fingerprint'], 'paths': '["meta:lead_inside_notes"]'}
        with self.assertRaises(self.preview.PreviewError) as caught:
            self.preview.synthetic_record_history(write)
        self.assertEqual(caught.exception.code, 'record_presence_conflict')
        write['_crm_presence'] = self.acquire()
        with self.assertRaises(self.preview.PreviewError):
            self.preview.synthetic_record_history({**write, 'paths': '["meta:lead_payment_status"]'})
        original = self.preview.LEADS[0]['sales_note']
        self.preview.LEADS[0]['sales_note'] = 'Test — changement concurrent'
        with self.assertRaises(self.preview.PreviewError) as caught:
            self.preview.synthetic_record_history(write)
        self.assertEqual(caught.exception.status, 409)
        self.assertNotEqual(self.preview.LEADS[0]['sales_note'], original)
        self.assertEqual(self.preview.HISTORY_RESTORES, {})

    def test_synthetic_contact_restore_is_scoped_and_get_never_mutates(self):
        claims = self.acquire(ids=(2001,))
        base = {'action': 'triplan_object_history', 'nonce': self.preview.NONCE,
                'object_id': '2001', 'object_type': 'contact', 'version_id': '200134', 'side': 'after'}
        preview = self.preview.synthetic_record_history({**base, 'operation': 'preview'})
        write = {**base, 'operation': 'restore', 'fingerprint': preview['fingerprint'],
                 'paths': '["meta:contact_notes"]', '_crm_presence': claims}
        self.handler.command = 'GET'
        self.handler.api(write)
        self.assertEqual(self.responses[-1][1], 405)
        self.assertEqual(self.preview.REVISIONS[2001], 1)
        self.handler.command = 'POST'
        self.handler.dispatch_api(write)
        self.assertEqual(self.preview.CONTACTS[2001]['notes'], 'Test — note de la révision 34.')
        self.assertEqual(self.preview.REVISIONS[2001], 2)
        self.assertEqual(self.preview.REVISIONS[1001], 1)

    def test_roles_page_is_served_with_its_title_and_opens_a_role_of_the_users_fixture(self):
        # « Rôles » (#661): /CRM/roles is the users page on its Rôles tab (user-host.js); ?role_id= opens that role.
        self.assertIn('roles', self.preview.APPLICATION['pages'])
        self.assertEqual('Rôles · Test local', self.preview.APPLICATION['title']('roles', {'role_id': 'commercial'}))
        context = self.edition_request('triplan_next_users', operation='context')
        self.assertIn('commercial', [row['id'] for row in context['role_rows']])
        role = self.edition_request('triplan_next_users', operation='read', kind='role', id='commercial')
        self.assertEqual(('role', 'commercial'), (role['kind'], role['id']))

    def test_object_history_page_lists_compares_and_previews_with_the_classic_shapes(self):
        # « Historique des fiches » (#668): the page's operations of triplan_object_history, without a record id.
        self.assertEqual(self.preview.OBJECT_HISTORY_FIXTURE.page_config()['objectHistory']['types']['lead'], 'Lead')
        history = lambda **values: self.edition_request('triplan_object_history', **values)
        first = history(operation='list', object_type='', object_id='', actor_id='', event_action='')
        self.assertEqual(len(first['items']), 30)
        self.assertTrue(all(isinstance(row[key], str) for row in first['items'] for key in ('id', 'object_id', 'actor_id')))
        rest = history(operation='list', cursor=str(first['cursor']))
        self.assertIsNone(rest['cursor'])
        self.assertEqual(len(first['items']) + len(rest['items']), len(self.preview.OBJECT_HISTORY_FIXTURE.seed(vars(self.preview))['versions']))
        self.assertEqual({row['object_id'] for row in history(operation='list', object_id='1002')['items']}, {'1002'})
        self.assertEqual({row['action'] for row in history(operation='list', event_action='trashed')['items']}, {'trashed', 'trash_receipt'})
        self.assertTrue({row['action'] for row in history(operation='list', event_action='lifecycle')['items']} <= self.preview.OBJECT_HISTORY_FIXTURE.LIFECYCLE)
        with self.assertRaises(self.preview.PreviewError):
            history(operation='list', event_action='drop')
        created = history(operation='detail', version_id='7001', compare_id='')
        self.assertEqual((created['has_before'], created['has_after']), (False, True))
        self.assertEqual(created['changes']['meta:lead_status']['after_display'], 'new')
        receipt = next(row for row in first['items'] if row['source'] == 'crm:job-receipt')
        self.assertEqual(history(operation='detail', version_id=receipt['id'])['changes'], [])
        deleted = next(row for row in first['items'] if row['action'] == 'deleted')
        gone = history(operation='detail', version_id=deleted['id'])
        self.assertEqual((gone['record_state'], gone['has_before'], gone['has_after']), ('deleted', False, False))
        self.assertEqual(set(history(operation='detail', version_id='7033', compare_id='7001')['changes']), {'meta:lead_inside_notes', 'meta:lead_status', 'meta:lead_payment_status', 'meta:lead_city'})
        with self.assertRaises(self.preview.PreviewError) as refused:
            history(operation='detail', version_id='7033', compare_id=deleted['id'])
        self.assertEqual(str(refused.exception), 'Choisissez deux versions de la même fiche.')
        preview = history(operation='preview', version_id='7001', side='after')
        self.assertEqual({path for path, change in preview['changes'].items() if change['restorable']}, {'meta:lead_inside_notes', 'meta:lead_city'})
        self.assertEqual(preview['changes']['meta:lead_payment_status']['reason'], 'Champ métier protégé : utilisez l’éditeur de la fiche.')
        # The record panel keeps its own operations (with the record) in synthetic_record_history.
        self.handler.dispatch_api({'action': 'triplan_object_history', 'nonce': self.preview.NONCE, 'object_id': '1001', 'object_type': 'lead', 'operation': 'record_list'})
        self.assertNotIn(self.responses[-1][0]['items'][0]['id'], {row['id'] for row in first['items']})

    def test_object_history_page_restore_is_a_post_that_checks_the_preview_the_fields_and_the_lease(self):
        history = lambda **values: self.edition_request('triplan_object_history', **values)
        preview = history(operation='preview', version_id='7001', side='after')
        write = {'action': 'triplan_object_history', 'nonce': self.preview.NONCE, 'operation': 'restore', 'version_id': '7001', 'side': 'after',
                 'fingerprint': preview['fingerprint'], 'paths': '["meta:lead_city"]'}
        self.handler.command = 'GET'
        self.handler.api(write)
        self.assertEqual(self.responses[-1][1], 405)
        self.handler.command = 'POST'
        for values, status in (({'paths': '["meta:lead_payment_status"]'}, 400), ({'paths': '[]'}, 400), ({'fingerprint': 'stale'}, 409)):
            with self.subTest(values=values), self.assertRaises(self.preview.PreviewError) as refused:
                self.handler.dispatch_api({**write, **values})
            self.assertEqual(refused.exception.status, status)
        # Somebody else holds lead 1001: the page sends no claim, so RecordPresence refuses before any write.
        self.acquire(token='test-tab-other', ids=(1001,))
        with self.assertRaises(self.preview.PreviewError) as refused:
            self.handler.dispatch_api(write)
        self.assertEqual((refused.exception.status, refused.exception.code), (409, 'record_presence_conflict'))
        self.preview.LEASES.clear()
        revision = self.preview.REVISIONS[1001]
        self.handler.dispatch_api(write)
        result, _, success, headers = self.responses[-1]
        self.assertTrue(success)
        self.assertEqual((result['restored_fields'], headers['revisions']), (1, {'1001': revision + 1}))
        latest = history(operation='list', object_id='1001')['items'][0]
        self.assertEqual((latest['id'], latest['action'], latest['restored_from']), (str(result['version_id']), 'restored', '7001'))
        self.assertEqual(history(operation='detail', version_id=latest['id'])['changes']['meta:lead_city']['after_display'], '(vide)')


    def test_contact_channels_roundtrip_selected_mirrors_without_changing_account_identity(self):
        contact = self.edition_request('get_single_contact', contact_id='2001')['contact']
        self.assertEqual(len(contact['contact_phones']), 2)
        self.assertEqual(len(contact['contact_emails']), 2)
        phones, emails = contact['contact_phones'], contact['contact_emails']
        for index, row in enumerate(phones):
            row['whatsapp'] = index == 1
        for index, row in enumerate(emails):
            row['primary'] = index == 1
        phones[1]['number'] = '06 12 34 56 78'
        emails[1]['email'] = 'WORK-NEW@example.test'
        saved = self.edition_request('save_contact', contact_id='2001', contact_phones=json.dumps(phones),
                                     contact_emails=json.dumps(emails), channels_version=contact['channels_version'],
                                     email='ignored-scalar@example.test', phone='600000000', country_code='+212',
                                     _crm_presence=self.acquire(ids=(2001,)))['contact']
        self.assertEqual(saved['phone'], '+33612345678')
        self.assertEqual(saved['email'], 'work-new@example.test')
        self.assertFalse(saved['email_verified'])
        self.assertEqual(saved['linked_user_id'], contact['linked_user_id'])
        self.assertEqual(saved['user_email'], contact['user_email'])
        self.assertNotEqual(saved['channels_version'], contact['channels_version'])
        self.assertEqual(self.preview.LEADS[0]['email'], saved['email'])
        reread = self.edition_request('get_single_contact', contact_id='2001')['contact']
        self.assertEqual(reread['contact_phones'], saved['contact_phones'])
        self.assertEqual(reread['channels_version'], saved['channels_version'])

    def test_contact_channel_validation_and_stale_versions_are_atomic_and_empty_lists_clear_mirrors(self):
        before = self.preview.contact_projection(self.preview.CONTACTS[2001])
        claims = self.acquire(ids=(2001,))
        base = {'contact_id': '2001', 'first_name': 'Must not be saved', 'channels_version': before['channels_version'],
                '_crm_presence': claims, 'contact_phones': json.dumps(before['contact_phones']), 'contact_emails': json.dumps(before['contact_emails'])}
        invalid = [dict(base, channels_version='stale'), {key: value for key, value in base.items() if key != 'contact_emails'},
                   dict(base, contact_emails=json.dumps([dict(row, primary=True) for row in before['contact_emails']])),
                   dict(base, contact_phones=json.dumps(before['contact_phones'] * 2))]
        for request in invalid:
            with self.assertRaises(self.preview.PreviewError):
                self.preview.save_contact(request)
            self.assertEqual(self.preview.contact_projection(self.preview.CONTACTS[2001]), before)
            self.assertEqual(self.preview.REVISIONS[2001], 1)
        saved, _ = self.preview.save_contact(dict(base, contact_phones='[]', contact_emails='[]'))
        self.assertEqual(saved['contact']['contact_phones'], [])
        self.assertEqual(saved['contact']['contact_emails'], [])
        self.assertEqual(saved['contact']['phone'], '')
        self.assertEqual(saved['contact']['email'], '')
        self.assertEqual(saved['contact']['user_email'], before['user_email'])

    def test_contact_search_and_relink_require_all_claims_and_preserve_the_booking(self):
        results = self.edition_request('triplan_next_lead_contact', operation='search', lead_id='1001', query='Contact 02')
        self.assertEqual([row['id'] for row in results['items']], [2002])
        self.assertEqual(results['items'][0]['identity']['country_code'], '+212')
        before = self.preview.detail(self.preview.LEADS[0])
        request = {'lead_id': '1001', 'contact_id': '2002', 'expected_contact_id': '2001', 'operation': 'save'}
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_lead_contact', **request, _crm_presence=self.acquire())
        self.assertEqual(self.preview.LEADS[0]['contact_id'], 2001)
        claims = self.acquire(ids=(1001, 2001, 2002))
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_lead_contact', **{**request, 'expected_contact_id': '2003'}, _crm_presence=claims)
        result = self.edition_request('triplan_next_lead_contact', **request, _crm_presence=claims)
        self.assertEqual(result, {'lead_id': 1001, 'contact_id': 2002, 'previous_contact_id': 2001,
                                  'revisions': {'1001': 2, '2001': 2, '2002': 2}})
        after = self.edition_request('get_single_lead', lead_id='1001')['lead']
        self.assertEqual(after['contact_id'], 2002)
        self.assertEqual(after['payment'], before['payment'])
        self.assertEqual(after['inside_notes'], before['inside_notes'])
        self.assertEqual(after['whatsapp_edition_id'], before['whatsapp_edition_id'])
        self.assertEqual(self.preview.CONTACTS[2001]['lead_count'], 0)
        self.assertEqual(self.preview.CONTACTS[2002]['lead_count'], 2)
        self.assertEqual(self.edition_request('get_single_contact', contact_id='2001')['contact']['id'], 2001)
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError) as caught:
            self.edition_request('triplan_next_lead_contact', **request, _crm_presence=claims)
        self.assertEqual(caught.exception.status, 405)

    def test_workspace_preferences_merge_explicit_booleans_for_the_current_account_only(self):
        first = self.edition_request('triplan_next_workspace_preferences', operation='save', user_id='999999', patch='{"lead":{"comments":true,"metadata":false}}')
        second = self.edition_request('triplan_next_workspace_preferences', operation='save', user_id='999999', patch='{"contact":{"channels":true},"lead":{"notes":false}}')
        self.assertEqual(second['sections']['lead'], {**first['sections']['lead'], 'notes': False})
        for user, patch in [('1', '{"lead":{"notes":true}}'), ('999999', '{"lead":{"notes":1}}'),
                            ('999999', '{"lead":{"notes":true},"contact":{"unknown":false}}')]:
            with self.assertRaises(self.preview.PreviewError):
                self.edition_request('triplan_next_workspace_preferences', operation='save', user_id=user, patch=patch)
            self.assertEqual(self.preview.WORKSPACE_SECTIONS, second['sections'])
        self.assertEqual(self.edition_request('triplan_next_workspace_preferences', operation='read'), second)
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError) as caught:
            self.edition_request('triplan_next_workspace_preferences', operation='save', user_id='999999', patch='{"lead":{"notes":true}}')
        self.assertEqual(caught.exception.status, 405)


    def test_destination_authoring_roundtrip_preserves_other_sections_and_rejects_replay(self):
        row = self.preview.destination_row(9001)
        patch = {'days': [{'title': 'Jour déplacé', 'segments': [{'activity': '<p>Texte de test</p>', 'images': [7001]}]}]}
        request = {'id': '9001', 'operation': 'save', 'section': 'program', 'patch': json.dumps(patch), 'version': row['version'], '_crm_presence': self.acquire(ids=(9001,))}
        saved = self.edition_request('triplan_next_destination', **request)['destination']
        self.assertEqual(saved['days'][0]['title'], patch['days'][0]['title'])
        self.assertEqual(saved['days'][0]['segments'][0]['images'], [self.preview.MEDIA_FIXTURE.ITEMS[7001]])
        self.assertIsNotNone(self.preview.MEDIA_FIXTURE.media_image(saved['days'][0]['segments'][0]['images'][0]['url']))
        self.assertEqual(saved['highlights'], row['highlights'])
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_destination', **request)
        offer = {'price': 1234.25, 'advanceOverride': 0, 'singleOverride': None, 'paymentConfig': {'mode': 'override', 'methods': ['transfer'], 'bank_transfer_mode': 'manual_followup'}}
        saved = self.edition_request('triplan_next_destination', id='9001', operation='save', section='offer', patch=json.dumps(offer), version=saved['version'], _crm_presence=self.acquire(ids=(9001,)))['destination']
        self.assertEqual(saved['price'], 1234.25)
        self.assertEqual(saved['advance'], 0)
        self.assertEqual(saved['singleSupplement']['amount'], 200)
        self.assertEqual(saved['payment']['methods'], ['transfer'])

    def test_destination_catalogue_keeps_stable_values_and_refuses_used_delete(self):
        catalogue = self.edition_request('triplan_next_destination', id='9001', operation='catalogue')['catalogue']
        usage = self.edition_request('triplan_next_destination', id='9001', operation='catalogue_usage', kind='departures', key='Test — Rabat')
        self.assertEqual(usage['count'], 3)
        changes = {'kind': 'departures', 'operation': 'update', 'key': 'Test — Rabat', 'label': 'Test — Rabat gare', 'version': catalogue['version']}
        changed = self.edition_request('triplan_next_destination', id='9001', operation='catalogue_mutate', input=json.dumps(changes), _crm_presence=self.acquire(ids=(9001,)))['catalogue']
        self.assertEqual(changed['departures'][0], {'value': 'Test — Rabat', 'label': 'Test — Rabat gare'})
        self.assertIn('Test — Rabat', self.preview.DESTINATIONS[9001]['departures'])
        changes.update(operation='delete', version=changed['version'])
        with self.assertRaises(self.preview.PreviewError) as error:
            self.edition_request('triplan_next_destination', id='9001', operation='catalogue_mutate', input=json.dumps(changes), _crm_presence=self.acquire(ids=(9001,)))
        self.assertEqual(error.exception.status, 409)

    def test_destination_global_faq_resolves_linked_rows_without_rewriting_local_rows(self):
        row = self.preview.destination_row(9001)
        qna = [{'question': 'Locale', 'answer': '<p>Locale</p>', 'globalId': ''}, {'question': 'Old', 'answer': 'Old', 'globalId': 'test-faq-1'}]
        saved = self.edition_request('triplan_next_destination', id='9001', operation='save', section='faq', patch=json.dumps({'qna': qna}), version=row['version'], _crm_presence=self.acquire(ids=(9001,)))['destination']
        self.assertEqual(saved['qna'][0], qna[0])
        self.assertEqual(saved['qna'][1]['question'], 'Test — Quels documents ?')
        html = self.edition_request('triplan_next_destination', id='9001', operation='preview')['html']
        self.assertIn('TEST LOCAL', html)
        self.assertNotIn('<script', html)

    def test_destination_publication_and_counts_follow_synthetic_related_editions(self):
        row = self.preview.destination_row(9001)
        related = [item for item in self.preview.EDITIONS.values() if item['destination_id'] == 9001 and item['post_status'] != 'trash']
        self.assertEqual(row['editionCounts']['all'], len(related))
        self.assertEqual(row['editionCounts']['future'], sum(item['lifecycle_status'] == 'upcoming' for item in related))
        self.assertTrue(row['canPublish'])
        request = dict(id='9001', operation='save', section='publication', patch=json.dumps({'status': 'private'}), version=row['version'], _crm_presence=self.acquire(ids=(9001,)))
        saved = self.edition_request('triplan_next_destination', **request)['destination']
        self.assertEqual(saved['status'], 'private')
        self.assertEqual(saved['days'], row['days'])
        self.assertEqual(saved['editionCounts'], row['editionCounts'])
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_destination', **request)

    def test_destination_photos_save_separate_crops_and_preserve_original_media(self):
        row = self.preview.destination_row(9001)
        original = self.preview.deepcopy(self.preview.MEDIA_FIXTURE.ITEMS)
        normal = {'attachmentId': 7002, 'x': 0, 'y': 100, 'zoom': 1.75}
        weekend = {'attachmentId': 7003, 'x': 65, 'y': 40, 'zoom': 2}
        request = dict(id='9001', operation='save', section='photos', version=row['version'],
                       patch=json.dumps({'imageId': 7002, 'weekendImageId': 7003, 'imageCrop': normal, 'weekendImageCrop': weekend}))
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_destination', **request)
        saved = self.edition_request('triplan_next_destination', **request, _crm_presence=self.acquire(ids=(9001,)))['destination']
        self.assertEqual(saved['image'], original[7002])
        self.assertEqual(saved['weekendImage'], original[7003])
        self.assertEqual(saved['imageCrop'], normal)
        self.assertEqual(saved['weekendImageCrop'], weekend)
        self.assertEqual(saved['days'], row['days'])
        self.assertEqual(self.preview.MEDIA_FIXTURE.ITEMS, original)
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_destination', **request, _crm_presence=self.acquire(ids=(9001,)))
        reset = self.edition_request('triplan_next_destination', id='9001', operation='save', section='photos',
                                    version=saved['version'], patch=json.dumps({'imageId': 7004, 'weekendImageId': 0}),
                                    _crm_presence=self.acquire(ids=(9001,)))['destination']
        self.assertIsNone(reset['imageCrop'])
        self.assertIsNone(reset['weekendImageCrop'])
        self.assertIsNone(reset['weekendImage'])
        self.assertEqual(reset['image']['id'], 7004)

    def test_destination_photos_invalid_crop_and_unknown_attachment_never_partially_save(self):
        row = self.preview.destination_row(9001)
        valid = {'attachmentId': 7001, 'x': 50, 'y': 50, 'zoom': 1}
        invalid = [{'imageId': 99999}, {'imageId': 7002, 'imageCrop': valid},
                   {'imageId': 0, 'imageCrop': valid}, {'imageCrop': {**valid, 'x': -1}},
                   {'imageCrop': {**valid, 'y': 101}}, {'imageCrop': {**valid, 'zoom': 4.01}},
                   {'imageCrop': {**valid, 'x': float('nan')}}, {'imageCrop': {**valid, 'y': True}},
                   {'imageCrop': {**valid, 'extra': 0}}, {'imageCrop': []}, {'name': 'Wrong scope'},
                   {'imageCrop': {**valid, 'mobile': None}}, {'imageCrop': {**valid, 'tablet': {'x': 20, 'y': 50}}},
                   {'imageCrop': {**valid, 'mobile': {'x': 20, 'y': 50, 'zoom': 5}}}]
        for patch in invalid:
            with self.subTest(patch=patch):
                with self.assertRaises(self.preview.PreviewError) as error:
                    self.edition_request('triplan_next_destination', id='9001', operation='save', section='photos',
                                         version=row['version'], patch=json.dumps(patch), _crm_presence=self.acquire(ids=(9001,)))
                self.assertEqual(error.exception.status, 422)
                self.assertEqual(self.preview.destination_row(9001), row)

    def test_destination_identity_atomically_saves_title_photo_and_responsive_crops(self):
        row = self.preview.destination_row(9001)
        crop = {'attachmentId': 7002, 'x': 50, 'y': 50, 'zoom': 1,
                'tablet': {'x': 10, 'y': 35, 'zoom': 1.5}, 'mobile': {'x': 70, 'y': 80, 'zoom': 2}}
        saved = self.edition_request('triplan_next_destination', id='9001', operation='save', section='identity',
                                    patch=json.dumps({'shortTitle': 'Test — Renommée', 'imageId': 7002, 'imageCrop': crop}),
                                    version=row['version'], _crm_presence=self.acquire(ids=(9001,)))['destination']
        self.assertEqual(saved['shortTitle'], 'Test — Renommée')
        self.assertEqual(saved['image']['title'], 'Test — Image 02')
        self.assertEqual(saved['imageCrop'], crop)
        self.assertEqual(saved['price'], row['price'])
        docs = self.edition_request('triplan_next_destination', id='9001', operation='photos_preview')
        for html in docs.values():
            self.assertIn('--tp-crop-mobile-position:70% 80%', html)
            self.assertIn('--tp-crop-tablet-scale:1.5', html)
            self.assertIn('data-tp-destination-crop', html)
        self.assertIn('class="tp-gt-section__grid"', docs['normal'])
        self.assertIn('class="tp-weekend-trips__slide"', docs['weekend'])
        with self.assertRaises(self.preview.PreviewError):
            self.edition_request('triplan_next_destination', id='9001', operation='save', section='identity',
                                 patch=json.dumps({'shortTitle': 'Must not persist', 'imageCrop': {**crop, 'mobile': {}}}),
                                 version=saved['version'], _crm_presence=self.acquire(ids=(9001,)))
        self.assertEqual(self.preview.destination_row(9001), saved)

    def test_destination_photos_preview_has_local_public_card_hooks_and_weekend_fallback(self):
        row = self.preview.DESTINATIONS[9001]
        row['shortTitle'] = '<img src=x onerror=alert(1)>'
        row['imageCrop'] = {'attachmentId': 7001, 'x': 20, 'y': 75, 'zoom': 1.5}
        before = self.preview.destination_row(9001)
        self.handler.command = 'GET'
        documents = self.edition_request('triplan_next_destination', id='9001', operation='photos_preview')
        self.assertEqual(set(documents), {'normal', 'weekend'})
        for variant, class_name in [('normal', 'tp-gt-card__media'), ('weekend', 'tp-weekend-card__image')]:
            html = documents[variant]
            self.assertIn(f'<div class="{class_name}"><img', html)
            self.assertIn('src="' + row['image']['url'] + '"', html)
            self.assertIn('object-position:20% 75%', html)
            self.assertIn('scale:1.5', html)
            self.assertIn('aspect-ratio: 1 / 1', html)
            self.assertIn('TEST LOCAL', html)
            self.assertIn('main inert', html)
            self.assertIn('<body class="tp-website-page">', html)
            self.assertIn('html{scrollbar-gutter:stable}', html)
            refined = (self.preview.ROOT / 'assets/css/public/website/triplan-public-refined.css').read_text(encoding='utf-8')
            components = (self.preview.ROOT / 'assets/css/public/website/containers/weekend-trips.css').read_text(encoding='utf-8')
            self.assertIn(refined, html)
            self.assertLess(html.index(components), html.index(refined))
            self.assertIn('/__test_public_fonts__/bricolage-grotesque-700.woff2', html)
            self.assertIn("font-src 'self'", html)
            self.assertIn('style="margin:0!important;padding:0!important;background:transparent!important"', html)
            self.assertIn("script-src 'none'", html)
            self.assertNotIn('<script', html)
            self.assertNotIn('src="http', html)
            self.assertNotIn('<img src=x onerror=', html)
        self.assertEqual(self.preview.destination_row(9001), before)
        self.assertEqual(self.preview.LEASES, {})

    def test_photo_preview_font_route_only_serves_public_font_files_and_nav_uses_canonical_destination_key(self):
        responses, headers = [], {}
        self.handler.send_response = responses.append
        self.handler.send_header = lambda name, value: headers.update({name: value})
        self.handler.end_headers = lambda: None
        self.handler.send_error = responses.append
        self.handler.wfile = io.BytesIO()
        self.handler.path = '/__test_public_fonts__/inter-400.woff2'
        self.handler.do_GET()
        self.assertEqual(responses, [200])
        self.assertEqual(headers['Content-Type'], 'font/woff2')
        self.assertEqual(self.handler.wfile.getvalue(), (self.preview.ROOT / 'assets/fonts/inter-400.woff2').read_bytes())
        for value in ['..%2f..%2fAGENTS.md', 'missing.woff2', '../crm-next/assets/fa-solid-900.woff2']:
            responses.clear()
            self.handler.path = '/__test_public_fonts__/' + value
            self.handler.do_GET()
            self.assertEqual(responses, [404])
        catalogue = next(group for group in self.preview.navigation()['desktop'] if group['title'] == 'Catalogue')
        destinations = next(link for link in catalogue['children'] if link['title'] == 'Destinations')
        self.assertEqual(destinations['page'], 'destination')
        self.assertEqual(destinations['href'], '/CRM/destination')

    def test_destination_form_preview_two_blank_travelers_preserve_secondary_rules(self):
        class Fields(HTMLParser):
            def __init__(self):
                super().__init__()
                self.panels = []
            def handle_starttag(self, tag, attributes):
                attrs = dict(attributes)
                if tag == 'form':
                    self.panels.append({'attributes': attrs, 'fields': {}})
                if 'data-tp-reservation-field' in attrs:
                    self.panels[-1]['fields'][attrs['data-tp-reservation-field']] = attrs
        html = self.edition_request('triplan_next_destination', id='9001', operation='preview')['html']
        parsed = Fields()
        parsed.feed(html)
        self.assertEqual(len(parsed.panels), 2)
        primary, secondary = parsed.panels
        self.assertEqual(primary['attributes']['data-traveler-index'], '0')
        self.assertEqual(secondary['attributes']['data-traveler-index'], '1')
        self.assertIn('email', primary['fields'])
        self.assertNotIn('email', secondary['fields'])
        self.assertNotIn('phone', secondary['fields'])
        self.assertIn('required', primary['fields']['birthday'])
        self.assertNotIn('required', secondary['fields']['birthday'])
        for panel in parsed.panels:
            self.assertTrue(all('value' not in field for field in panel['fields'].values()))
            self.assertNotIn('action', panel['attributes'])
        self.assertIn("form-action 'none'", html)
        self.assertIn('data-tp-reservation-preview', html)
        self.assertIn('html,body{min-height:0!important;height:auto!important;margin:0!important;padding:0!important;overflow:hidden}', html)
        self.assertNotIn('<script', html)
        self.assertNotIn('type="submit"', html)
        self.assertNotIn('Test Agent', html)
        self.assertEqual(self.preview.LEASES, {})

    def test_base_url_follows_a_loopback_host_and_falls_back_to_the_bound_address(self):
        self.handler.server = type('Server', (), {'server_port': 5182})()
        for host, expected in [('localhost:5182', 'http://localhost:5182/CRM/'), ('127.0.0.1:6100', 'http://127.0.0.1:6100/CRM/'),
                               ('example.com:5182', 'http://127.0.0.1:5182/CRM/'), ('localhost', 'http://127.0.0.1:5182/CRM/'),
                               ('localhost:5182@example.com', 'http://127.0.0.1:5182/CRM/'), (None, 'http://127.0.0.1:5182/CRM/')]:
            self.handler.headers = {} if host is None else {'Host': host}
            self.assertEqual(self.handler.base_url(), expected, host)


if __name__ == '__main__':
    unittest.main()
