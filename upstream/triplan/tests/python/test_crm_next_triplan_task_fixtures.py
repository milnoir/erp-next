"""Triplan's examples in the tasks module's preview fixture (#1303): leads, editions, providers and capacity requests (#655).

The neutral samples and the module's own rules are tested by the portable test_crm_next_assignment_fixtures.py.
"""
import importlib.util
import json
from pathlib import Path
import unittest


def load(name):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).resolve().parents[2] / 'scripts' / (name + '.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


module = load('crm_next_task_fixtures')
for name, value in load('crm_next_triplan_samples').tasks(module).items():
    setattr(module, name, value)  # As configure('tasks', …) in scripts/crm_next_application.py.


class PreviewError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


class TriplanTaskFixturesTest(unittest.TestCase):
    """Triplan's preview keeps its own tasks, with the capacity_increase workflow only Triplan has."""

    def setUp(self):
        self.stores = {'PreviewError': PreviewError}

    def call(self, operation, payload=None, **extra):
        params = {'action': 'triplan_assignments', 'operation': operation, 'payload': json.dumps(payload or {})}
        params.update({key: str(value) for key, value in extra.items()})
        return module.handle_assignments(params, self.stores)

    def test_read_presents_labels_permissions_and_progress(self):
        task = self.call('read', id=9102)['task']
        self.assertEqual('capacity_increase', task['workflow'])
        self.assertEqual({'resolved': 0, 'total': 2}, task['progress'])
        self.assertEqual('Test — Atlas', task['custom_values']['editions'][0]['edition']['label'])
        self.assertEqual(['Test — Atlas', 'Test — Côte Atlantique'], [item['label'] for item in task['items']])
        self.assertFalse(task['permissions']['manage'])

    def test_a_capacity_task_closes_through_its_editions_only(self):
        with self.assertRaises(PreviewError) as watcher:
            self.call('transition', {'status': 'completed', 'reason': 'Fini'}, id=9102, version=1, request_key='c1')
        self.assertEqual(403, watcher.exception.status)
        module.assignment_store(self.stores)['tasks'][9102]['assignee_ids'].append(module.USER)
        with self.assertRaises(PreviewError) as capacity:
            self.call('transition', {'status': 'completed', 'reason': 'Fini'}, id=9102, version=1, request_key='c1')
        self.assertEqual(409, capacity.exception.status)

    def test_lookup_reads_the_catalogue_by_title_or_id(self):
        self.assertEqual([1002], [row['id'] for row in self.call('lookup', {'type': 'lead', 'search': '1002'})['rows']])
        self.assertEqual(['Test — Désert & Oasis'], [row['label'] for row in self.call('lookup', {'type': 'edition', 'search': 'désert'})['rows']])
        self.assertEqual(20, self.call('lookup', {'type': 'upcoming_edition', 'search': 'Désert'})['rows'][0]['capacity'])
        self.assertEqual(['organisation.editions', 'crm.leads'], [row['id'] for row in self.call('lookup', {'type': 'crm_page'})['rows']])
        with self.assertRaises(PreviewError) as unknown:
            self.call('lookup', {'type': 'user'})
        self.assertEqual(422, unknown.exception.status)

    def test_save_follows_the_type_form_and_capacity_rules(self):
        base = {'title': 'Test — Places Atlas', 'instructions': '', 'priority': 'normal', 'deadline': '', 'owner_id': 8001, 'reviewer_id': 0, 'assignee_ids': [8001],
                'watcher_ids': [], 'relations': [], 'items': [], 'extra_relations': []}
        rows = [{'edition': {'key': '3001', 'label': 'Test — Atlas'}, 'capacity': 30}]
        refusals = ((dict(base, custom_values={'editions': [dict(rows[0], capacity=40)]}), 'Une demande enregistrée ne peut pas être réécrite. Créez une nouvelle demande.'),
                    (dict(base, custom_values={'editions': rows + [{'edition': {'key': '3003'}, 'capacity': '12'}]}), 'La capacité demandée doit dépasser la capacité actuelle.'),
                    (dict(base, reviewer_id=8002, custom_values={'editions': rows}), 'L’organisateur valide directement cette tâche.'),
                    (dict(base, custom_values={'editions': []}), 'Complétez « Éditions concernées ».'))
        for payload, message in refusals:
            with self.assertRaises(PreviewError) as refused:
                self.call('save', payload, id=9108, version=1, request_key='t1')
            self.assertEqual(message, str(refused.exception))
        saved = self.call('save', dict(base, custom_values={'editions': rows + [{'edition': {'key': '3003', 'label': 'Désert'}, 'capacity': '26'}]}), id=9108, version=1, request_key='t2')['task']
        self.assertEqual([(3001, 30, 'pending'), (3003, 26, 'pending')], [(item['edition_id'], item['requested_capacity'], item['status']) for item in saved['items']])
        self.assertEqual('Test — Désert & Oasis', saved['items'][1]['label'])
        with self.assertRaises(PreviewError) as required:
            self.call('save', dict(base, owner_id=8002, assignee_ids=[8002], custom_values={}), id=9104, version=1, request_key='t3')
        self.assertEqual('Complétez « Périmètre ».', str(required.exception))
        quality = self.call('save', dict(base, owner_id=8002, assignee_ids=[8002], custom_values={'scope': 'trip', 'provider': {'key': '8101'}, 'checks': []},
                                         extra_relations=[{'type': 'edition', 'key': '3002', 'label': ''}]), id=9104, version=1, request_key='t4')['task']
        self.assertEqual({'scope': 'trip'}, quality['custom_values'])
        self.assertEqual(['edition:3002'], [link['type'] + ':' + link['key'] for link in quality['relations']])

    def test_capacity_requests_follow_the_service(self):
        task = self.call('read', id=9109)['task']
        self.assertEqual((True, True, 'capacity_increase'), (task['permissions']['manage'], task['permissions']['validate'], task['workflow']))
        self.assertNotIn('type_definition', task)
        self.assertFalse(self.call('read', id=9102)['task']['permissions']['validate'])
        with self.assertRaises(PreviewError) as denied:
            self.call('edition', {'edition_id': 3001}, id=9102)
        self.assertEqual(403, denied.exception.status)
        self.assertEqual({'id': 3002, 'label': 'Test — Côte Atlantique', 'capacity': 17, 'version': 'test-17'}, self.call('edition', {'edition_id': 3002}, id=9109))
        call = {'provider_id': 8102, 'contact': 'Réception Test', 'capacity': 22, 'called_at': '2026-01-05T10:00:00Z', 'note': 'Chambres confirmées.'}
        confirm = {'edition_id': 3002, 'edition_version': 'test-17', 'confirmed_capacity': 22, 'attested': True, 'confirmations': [call]}
        for changes, status, message in (({'attested': False}, 422, 'Confirmez que les prestataires permettent cette capacité totale.'),
                                         ({'edition_version': 'test-16'}, 409, 'L’édition a changé. Actualisez son contexte avant de confirmer.'),
                                         ({'confirmed_capacity': 17}, 422, 'La capacité confirmée doit dépasser la capacité actuelle.'),
                                         ({'confirmations': [dict(call, called_at='2099-01-01T00:00:00Z')]}, 422, 'Indiquez la date réelle de l’appel.'),
                                         ({'confirmations': [dict(call, note=' ')]}, 422, 'Indiquez le contact appelé et les conditions confirmées.'),
                                         ({'confirmations': [dict(call, provider_id=99)]}, 403, 'Prestataire inaccessible.')):
            with self.assertRaises(PreviewError) as refused:
                self.call('confirm_item', dict(confirm, **changes), id=9109, version=1, request_key='r1')
            self.assertEqual((status, message), (refused.exception.status, str(refused.exception)))
        ready = self.call('confirm_item', confirm, id=9109, version=1, request_key='r1')['task']
        self.assertEqual(('ready', 22, 2), (ready['items'][1]['status'], ready['items'][1]['confirmed_capacity'], ready['version']))
        self.assertEqual(2, self.call('confirm_item', confirm, id=9109, version=1, request_key='r1')['task']['version'])
        applied = self.call('apply_item', {'edition_id': 3001}, id=9109, version=2, request_key='r2')['task']
        self.assertEqual(('applied', 28, 'in_progress'), (applied['items'][0]['status'], applied['items'][0]['applied_capacity'], applied['status']))
        self.assertEqual(28, self.call('lookup', {'type': 'upcoming_edition', 'search': '3001'})['rows'][0]['capacity'])
        with self.assertRaises(PreviewError) as closed:
            self.call('close_item', {'edition_id': 3001, 'reason': 'Test'}, id=9109, version=3, request_key='r3')
        self.assertEqual(409, closed.exception.status)
        with self.assertRaises(PreviewError) as reason:
            self.call('close_item', {'edition_id': 3002, 'reason': ' '}, id=9109, version=3, request_key='r3')
        self.assertEqual(422, reason.exception.status)
        done = self.call('close_item', {'edition_id': 3002, 'reason': 'Hôtel complet.'}, id=9109, version=3, request_key='r3')['task']
        self.assertEqual(('completed', 'partial', {'resolved': 2, 'total': 2}), (done['status'], done['outcome'], done['progress']))
        history = self.call('history', id=9109)['rows']
        self.assertEqual(['close_item', 'apply_item', 'confirm_item', 'created'], [row['event_type'] for row in history])
        self.assertEqual(({'edition_id': 3001, 'before': 24, 'after': 28}, 'Capacité appliquée'), (history[1]['payload'], history[1]['label']))
        with self.assertRaises(PreviewError) as finished:
            self.call('confirm_item', confirm, id=9109, version=4, request_key='r4')
        self.assertEqual((409, 'La tâche est clôturée.'), (finished.exception.status, str(finished.exception)))

    def test_older_capacity_tasks_add_editions_to_their_list(self):
        task = self.call('read', id=9109)['task']
        base = {'title': task['title'], 'instructions': '', 'priority': 'normal', 'deadline': '', 'owner_id': 8001, 'reviewer_id': 0, 'assignee_ids': task['assignee_ids'],
                'watcher_ids': [], 'relations': [{'type': row['type'], 'key': row['key'], 'label': row['label']} for row in task['relations']]}
        saved = [{'edition_id': 3001, 'requested_capacity': 28}, {'edition_id': 3002, 'requested_capacity': 22}]
        for items, message in ((saved + [{'edition_id': 3003, 'requested_capacity': 20}], 'La capacité demandée doit dépasser la capacité actuelle.'),
                               (saved[:1] + [{'edition_id': 3003, 'requested_capacity': 26}], 'Conservez les éditions enregistrées ; marquez une demande indisponible pour la clôturer.')):
            with self.assertRaises(PreviewError) as refused:
                self.call('save', dict(base, items=items), id=9109, version=1, request_key='a1')
            self.assertEqual(message, str(refused.exception))
        added = self.call('save', dict(base, items=saved + [{'edition_id': 3003, 'requested_capacity': 26}]), id=9109, version=1, request_key='a2')['task']
        self.assertEqual([('ready', 28), ('pending', 22), ('pending', 26)], [(item['status'], item['requested_capacity']) for item in added['items']])
        self.assertEqual(('Test — Désert & Oasis', 20), (added['items'][2]['label'], added['items'][2]['capacity_at_request']))

    def test_a_capacity_request_is_created_with_its_editions(self):
        """#655 part 4: TaskService::create() with the type's form, its initial states and one task per request key."""
        key = 'composer-key-0000000001'
        payload = {'type': 'capacity_increase', 'title': 'Test — Places', 'title_mode': 'manual', 'instructions': '', 'status': 'new', 'status_reason': '',
                   'priority': 'high', 'owner_id': module.USER, 'assignee_ids': [module.USER], 'watcher_ids': [], 'reviewer_id': 0, 'deadline': '',
                   'relations': [], 'items': [], 'type_version': 1, 'custom_values': {'editions': [{'edition': {'key': '3003', 'label': 'Test'}, 'capacity': 26}]}, 'extra_relations': []}
        with self.assertRaisesRegex(PreviewError, 'organisateur'):
            self.call('create', payload, request_key=key)
        payload['assignee_ids'] = [module.USER, 8002]
        with self.assertRaisesRegex(PreviewError, 'Statut initial'):
            self.call('create', dict(payload, status='needs_review'), request_key=key)
        with self.assertRaisesRegex(PreviewError, 'a changé'):
            self.call('create', dict(payload, type_version=2), request_key=key)
        task = self.call('create', payload, request_key=key)['task']
        self.assertEqual(('capacity_increase', 'new', 1, module.USER), (task['type'], task['status'], task['version'], task['creator_id']))
        self.assertEqual([(3003, 20, 26, 'pending')], [(item['edition_id'], item['capacity_at_request'], item['requested_capacity'], item['status']) for item in task['items']])
        self.assertEqual(task['id'], self.call('create', payload, request_key=key)['task']['id'])

    def test_settings_are_for_known_roles_and_return_the_configuration(self):
        config = self.call('config')
        self.assertTrue(config['admin'])
        self.assertEqual(['general', 'capacity_increase', 'development', 'quality_check'], config['create_types'])
        self.assertEqual(['new', 'in_progress', 'blocked', 'canceled'], list(config['initial_statuses']['capacity_increase']))
        self.assertEqual(['commercial'], self.call('settings', {'capacity_creators': ['commercial', 'commercial']})['capacity_creators'])
        self.assertEqual(['commercial'], self.call('config')['capacity_creators'])
        with self.assertRaisesRegex(PreviewError, 'Rôle inconnu'):
            self.call('settings', {'capacity_creators': ['pirate']})

    def test_a_custom_type_keeps_its_capacity_automation(self):
        capacity = self.call('config')['type_definitions']['capacity_increase']
        created = dict(capacity, id='custom_0123456789ab', version=0, title='Test — Capacité bis')
        config = self.call('type_save', created, request_key='k656-create-0001')
        self.assertEqual((1, {'kind': 'capacity_increase', 'repeater': 'editions', 'edition': 'edition', 'capacity': 'capacity'}),
                         (config['type_definitions']['custom_0123456789ab']['version'], config['type_definitions']['custom_0123456789ab']['automation']))
        quality = config['type_definitions']['quality_check']
        with self.assertRaisesRegex(PreviewError, 'Associez un groupe répétable, son édition et sa capacité'):
            self.call('type_save', dict(quality, automation={'kind': 'capacity_increase', 'repeater': 'checks', 'edition': 'point', 'capacity': 'done'}), request_key='k656-refusal-0001')
        without = dict(created, id='custom_ba9876543210', object_types=['prestataire'])
        with self.assertRaisesRegex(PreviewError, 'Associez un groupe répétable'):
            self.call('type_save', without, request_key='k656-create-0004')

    def test_every_notification_and_relation_opens_an_existing_record(self):
        rows = module.handle_tasks({'action': 'triplan_assignment_inbox'}, self.stores)['rows']
        for row in rows:
            task = self.call('read', id=row['url'].rsplit('=', 1)[1])['task']
            self.assertIn(task['title'], row['message'])
        self.assertTrue(rows)
        for task in module.assignment_store(self.stores)['tasks'].values():
            for link in task['relations']:
                self.assertEqual(link, module.reference(link['type'], link['key'], link['label']))


if __name__ == '__main__':
    unittest.main()
