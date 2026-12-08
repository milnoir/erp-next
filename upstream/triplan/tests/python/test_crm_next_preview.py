"""Exercise only the loopback preview's synthetic in-memory editing contracts."""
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
        """The agenda's sources in Triplan (#1116): the tasks module's, then « Mes éditions », each opening its page."""
        config = self.edition_request('crm_next_calendar', operation='config')
        self.assertEqual(['events', 'tasks', 'editions'], [source['key'] for source in config['sources']])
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
