from datetime import datetime, timedelta
import importlib.util
import json
from pathlib import Path
import re
import unittest

spec = importlib.util.spec_from_file_location('task_fixture', Path(__file__).resolve().parents[2] / 'scripts/crm_next_task_fixtures.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class PreviewError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


class AssignmentFixturesTest(unittest.TestCase):
    """The preview mirrors the classic triplan_assignments contract used by CRM Next tasks (#655)."""

    def setUp(self):
        self.stores = {'PreviewError': PreviewError}
        module.WORKFLOWS = ['capacity_increase']
        self.addCleanup(setattr, module, 'WORKFLOWS', [])

    def call(self, operation, payload=None, **extra):
        params = {'action': 'triplan_assignments', 'operation': operation, 'payload': json.dumps(payload or {})}
        params.update({key: str(value) for key, value in extra.items()})
        return module.handle_assignments(params, self.stores)

    def test_list_filters_scope_and_counts_before_the_status_filter(self):
        everything = self.call('list', {'scope': 'all'})
        mine = self.call('list', {'scope': 'mine'})
        self.assertGreater(everything['total'], mine['total'])
        self.assertNotIn(9106, [row['id'] for row in self.call('list', {'scope': 'mine', 'length': 200})['rows']])
        blocked = self.call('list', {'scope': 'all', 'status': 'blocked'})
        self.assertEqual(everything['counts'], blocked['counts'])
        self.assertEqual({'blocked'}, {row['status'] for row in blocked['rows']})
        self.assertEqual(blocked['counts']['blocked'], blocked['total'])
        overdue = self.call('list', {'scope': 'all', 'overdue': True, 'length': 200})['rows']
        self.assertTrue(overdue and all(row['overdue'] for row in overdue))
        self.assertEqual(['Test — Contrôle qualité du transport'], [row['title'] for row in self.call('list', {'scope': 'all', 'search': 'qualité'})['rows']])

    def test_list_pages_and_sorts_like_the_service(self):
        first = self.call('list', {'scope': 'all', 'sort': 'id', 'direction': 'asc'}, start=0, length=20)
        second = self.call('list', {'scope': 'all', 'sort': 'id', 'direction': 'asc'}, start=20, length=20)
        self.assertEqual(20, len(first['rows']))
        self.assertEqual(first['total'] - 20, len(second['rows']))
        ids = [row['id'] for row in first['rows'] + second['rows']]
        self.assertEqual(sorted(ids), ids)
        self.assertEqual(20, len(self.call('list', {'scope': 'all'}, length=7)['rows']))
        self.assertNotIn('relations', first['rows'][0])

    def test_read_presents_labels_permissions_and_progress(self):
        task = self.call('read', id=9102)['task']
        self.assertEqual('capacity_increase', task['workflow'])
        self.assertEqual({'resolved': 0, 'total': 2}, task['progress'])
        self.assertEqual('Test — Atlas', task['custom_values']['editions'][0]['edition']['label'])
        self.assertEqual(['Test — Atlas', 'Test — Côte Atlantique'], [item['label'] for item in task['items']])
        self.assertFalse(task['permissions']['manage'])
        with self.assertRaises(PreviewError) as missing:
            self.call('read', id=1)
        self.assertEqual(404, missing.exception.status)

    def test_transition_checks_version_reason_and_replays_a_request_key(self):
        with self.assertRaises(PreviewError) as reason:
            self.call('transition', {'status': 'blocked', 'reason': ''}, id=9101, version=1, request_key='k1')
        self.assertEqual(422, reason.exception.status)
        saved = self.call('transition', {'status': 'blocked', 'reason': 'Test'}, id=9101, version=1, request_key='k1')['task']
        self.assertEqual(('blocked', 2), (saved['status'], saved['version']))
        self.assertEqual(2, self.call('transition', {'status': 'blocked', 'reason': 'Test'}, id=9101, version=1, request_key='k1')['task']['version'])
        with self.assertRaises(PreviewError) as stale:
            self.call('transition', {'status': 'in_progress'}, id=9101, version=1, request_key='k2')
        self.assertEqual(409, stale.exception.status)
        history = self.call('history', id=9101)['rows']
        self.assertEqual(['transition', 'created'], [row['event_type'] for row in history])
        self.assertEqual({'from': 'in_progress', 'to': 'blocked', 'reason': 'Test'}, history[0]['payload'])

    def test_transition_follows_the_task_policy(self):
        with self.assertRaises(PreviewError) as watcher:
            self.call('transition', {'status': 'completed', 'reason': 'Fini'}, id=9102, version=1, request_key='c1')
        self.assertEqual(403, watcher.exception.status)
        module.assignment_store(self.stores)['tasks'][9102]['assignee_ids'].append(module.USER)
        with self.assertRaises(PreviewError) as capacity:
            self.call('transition', {'status': 'completed', 'reason': 'Fini'}, id=9102, version=1, request_key='c1')
        self.assertEqual(409, capacity.exception.status)
        with self.assertRaises(PreviewError) as manager:
            self.call('transition', {'status': 'canceled', 'reason': 'Test'}, id=9101, version=1, request_key='c2')
        self.assertEqual(403, manager.exception.status)
        reviewed = self.call('transition', {'status': 'completed', 'reason': 'Validé'}, id=9103, version=1, request_key='c3')['task']
        self.assertEqual('completed', reviewed['status'])

    def test_lookup_reads_the_catalogue_by_title_or_id(self):
        self.assertEqual([1002], [row['id'] for row in self.call('lookup', {'type': 'lead', 'search': '1002'})['rows']])
        self.assertEqual(['Test — Désert & Oasis'], [row['label'] for row in self.call('lookup', {'type': 'edition', 'search': 'désert'})['rows']])
        self.assertEqual(20, self.call('lookup', {'type': 'upcoming_edition', 'search': 'Désert'})['rows'][0]['capacity'])
        self.assertEqual(['organisation.editions', 'crm.leads'], [row['id'] for row in self.call('lookup', {'type': 'crm_page'})['rows']])
        with self.assertRaises(PreviewError) as unknown:
            self.call('lookup', {'type': 'user'})
        self.assertEqual(422, unknown.exception.status)

    def test_save_replaces_the_task_and_replays_a_request_key(self):
        task = self.call('read', id=9107)['task']
        self.assertTrue(task['permissions']['manage'])
        payload = {'title': 'Test — Réunion déplacée', 'instructions': task['instructions'], 'priority': 'urgent', 'deadline': '2027-01-04T09:30:00Z',
                   'owner_id': 8002, 'reviewer_id': 0, 'assignee_ids': [8002], 'watcher_ids': [module.USER],
                   'relations': [{'type': 'crm_page', 'key': 'crm.leads', 'label': 'Leads'}, {'type': 'contact', 'key': '2002', 'label': ''}], 'items': []}
        saved = self.call('save', payload, id=9107, version=1, request_key='s1')['task']
        self.assertEqual(('Test — Réunion déplacée', 'urgent', 2, 0, 1799055000), (saved['title'], saved['priority'], saved['version'], saved['reviewer_id'], saved['due_at']))
        self.assertEqual(['crm_page:crm.leads', 'contact:2002'], [link['type'] + ':' + link['key'] for link in saved['relations']])
        self.assertEqual('Contact Test Deux', saved['relations'][1]['label'])
        self.assertEqual(2, self.call('save', payload, id=9107, version=1, request_key='s1')['task']['version'])
        self.assertEqual(['save', 'created'], [row['event_type'] for row in self.call('history', id=9107)['rows']])
        for changes, status in (({'owner_id': module.USER}, 422), ({'relations': [{'type': 'lead', 'key': '99', 'label': ''}]}, 403), ({'deadline': '2027-01-04 09:30'}, 422)):
            with self.assertRaises(PreviewError) as refused:
                self.call('save', dict(payload, **changes), id=9107, version=2, request_key='s2')
            self.assertEqual(status, refused.exception.status)
        with self.assertRaises(PreviewError) as stale:
            self.call('save', payload, id=9107, version=1, request_key='s3')
        self.assertEqual(409, stale.exception.status)
        with self.assertRaises(PreviewError) as watcher:
            self.call('save', payload, id=9102, version=1, request_key='s4')
        self.assertEqual(403, watcher.exception.status)
        for status, message in (('needs_review', 'Reprenez le travail avant de modifier la demande soumise.'), ('completed', 'Rouvrez la tâche avant de la modifier.')):
            module.assignment_store(self.stores)['tasks'][9107]['status'] = status
            with self.assertRaises(PreviewError) as closed:
                self.call('save', payload, id=9107, version=2, request_key='s5')
            self.assertEqual((409, message), (closed.exception.status, str(closed.exception)))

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

    def test_comments_target_existing_tasks_only(self):
        self.assertEqual('task:9101', module.comment_target({'object_id': '9101'}, self.stores))
        with self.assertRaises(PreviewError):
            module.comment_target({'object_id': '1001'}, self.stores)

    def test_create_follows_the_service_and_replays_a_request_key(self):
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
        with self.assertRaises(PreviewError) as refused:
            self.call('create', dict(payload, title='Autre'), request_key=key)
        self.assertEqual(409, refused.exception.status)
        self.assertEqual(task['id'], self.call('read', id=task['id'])['task']['id'])
        self.assertEqual(['Tâche créée'], [row['label'] for row in self.call('history', id=task['id'])['rows']])
        blocked = self.call('create', dict(payload, type='general', type_version=1, custom_values={}, status='blocked', status_reason='Attente.'), request_key='composer-key-0000000002')['task']
        self.assertEqual(('blocked', 'Attente.', []), (blocked['status'], blocked['status_reason'], blocked['items']))

    def test_built_in_labels_follow_the_served_language_and_save_back_as_defaults(self):
        # #1047: the preview swaps in its CrmNextLocale::t(); keys and stored defaults stay French.
        english = {'tâche\u0004Terminée': 'Completed', 'Urgente': 'Urgent', 'icône\u0004Objectif': 'Goal', 'Tâche générale': 'General task', 'Administrateur': 'Administrator'}
        original, module.t = module.t, lambda text, values=None, context='': english.get(context + '\u0004' + text if context else text, text)
        try:
            config = self.call('config')
            self.assertEqual(('Completed', 'Completed', 'Urgent', 'Goal', 'General task', 'Administrator', ['Administrator']),
                             (config['statuses']['completed'], config['initial_statuses']['general']['completed'], config['priorities']['urgent'],
                              config['type_icons']['fa-flag'], config['types']['general'], config['roles']['administrator'], config['members'][1]['roles']))
            general = config['type_definitions']['general']
            saved = self.call('type_save', dict(general, color='#123456'), request_key='k1047-general-0001')['type_definitions']['general']
            self.assertEqual(('General task', 'Tâche générale'), (saved['title'], self.stores['ASSIGNMENT_STORE']['types']['general']['title']))
        finally:
            module.t = original

    def test_settings_are_for_known_roles_and_return_the_configuration(self):
        config = self.call('config')
        self.assertTrue(config['admin'])
        self.assertEqual(['general', 'capacity_increase', 'development', 'quality_check'], config['create_types'])
        self.assertEqual(['new', 'in_progress', 'blocked', 'canceled'], list(config['initial_statuses']['capacity_increase']))
        # #656: the types page reads archived types and the builder catalogues from the same configuration.
        self.assertFalse(config['type_definitions']['custom_0a1b2c3d4e5f']['active'])
        self.assertEqual('Groupe répétable', config['field_kinds']['repeater'])
        self.assertEqual('Contrôle', config['type_icons']['fa-clipboard-check'])
        self.assertEqual(['commercial'], self.call('settings', {'capacity_creators': ['commercial', 'commercial']})['capacity_creators'])
        self.assertEqual(['commercial'], self.call('config')['capacity_creators'])
        with self.assertRaisesRegex(PreviewError, 'Rôle inconnu'):
            self.call('settings', {'capacity_creators': ['pirate']})


    def test_without_a_workflow_nothing_is_about_capacity(self):
        module.WORKFLOWS = []
        config = self.call('config')
        self.assertNotIn('capacity_creators', config)
        self.assertEqual([], config['workflows'])
        self.assertEqual(['general', 'development', 'quality_check'], config['create_types'])
        rows = self.call('list', {'scope': 'all', 'length': 200})['rows']
        self.assertTrue(rows)
        self.assertEqual({0}, {row['progress']['total'] for row in rows})
        with self.assertRaises(PreviewError):
            self.call('read', id=9102)
        with self.assertRaises(PreviewError):
            self.call('settings', {'capacity_creators': ['commercial']}, id=0)
        quality = config['type_definitions']['quality_check']
        with self.assertRaisesRegex(PreviewError, 'Automatisation inconnue.'):
            self.call('type_save', dict(quality, automation={'kind': 'capacity_increase'}), request_key='type-save-0000-neutral')

    def test_type_save_follows_the_classic_builder_and_replays_a_request_key(self):
        """#656 part 2: the whole definition with its version and a request key, as TaskTypes::save()."""
        quality = self.call('config')['type_definitions']['quality_check']
        renamed = dict(quality, title='  Contrôle qualité renforcé ', color='#ABCDEF', active=False)
        config = self.call('type_save', renamed, request_key='k656-rename-0001')
        saved = config['type_definitions']['quality_check']
        self.assertEqual((3, 'Contrôle qualité renforcé', '#abcdef', False), (saved['version'], saved['title'], saved['color'], saved['active']))
        self.assertNotIn('quality_check', config['create_types'])
        # The same key and payload replay without a second change; another payload under that key is refused.
        self.assertEqual(3, self.call('type_save', renamed, request_key='k656-rename-0001')['type_definitions']['quality_check']['version'])
        for key in ('k656-rename-0001', 'k656-rename-0002'):
            with self.subTest(key=key), self.assertRaises(PreviewError) as conflict:
                self.call('type_save', dict(renamed, title='Autre titre'), request_key=key)
            self.assertEqual(409, conflict.exception.status)
        with self.assertRaisesRegex(PreviewError, 'Identifiant de requête invalide'):
            self.call('type_save', dict(saved, title='Autre titre'), request_key='court')

        number = {'id': 'count', 'label': 'Nombre', 'kind': 'number', 'min': 5, 'max': 1}
        nested = {'id': 'outer', 'label': 'Groupe', 'kind': 'repeater', 'fields': [{'id': 'inner', 'label': 'Sous-groupe', 'kind': 'repeater', 'fields': []}]}
        refusals = {
            'Nommez ce type de tâche.': dict(saved, title='   '),
            'Choisissez une icône et une couleur valides.': dict(saved, icon='fa-skull'),
            'Type d’objet inconnu.': dict(saved, object_types=['pirate']),
            'La condition doit utiliser un choix unique situé avant ce champ.': dict(saved, fields=saved['fields'][1:]),
            'Ajoutez entre 1 et 100 choix.': dict(saved, fields=[dict(saved['fields'][0], options=[])]),
            'Chaque choix doit avoir un nom et une valeur unique.': dict(saved, fields=[dict(saved['fields'][0], options=[{'value': 'a', 'label': 'A'}, {'value': 'a', 'label': 'B'}])]),
            'Le minimum doit précéder le maximum.': dict(saved, fields=saved['fields'] + [number]),
            'Vérifiez le nom, le type et les doublons des champs.': dict(saved, fields=saved['fields'] + [nested]),
            'Identifiant de champ invalide.': dict(saved, fields=saved['fields'] + [{'id': '9lives', 'label': 'Vies', 'kind': 'text'}]),
            'Une variable du titre n’existe plus.': dict(saved, title_rule={'enabled': True, 'template': '{{type}} {{field:missing}}'}),
            'Définissez la structure du titre automatique.': dict(saved, title_rule={'enabled': True, 'template': ' '}),
            'Associez un groupe répétable, son édition et sa capacité': dict(saved, automation={'kind': 'capacity_increase', 'repeater': 'checks', 'edition': 'point', 'capacity': 'done'}),
        }
        for index, (message, payload) in enumerate(refusals.items()):
            with self.subTest(message=message), self.assertRaisesRegex(PreviewError, re.escape(message)) as refused:
                self.call('type_save', payload, request_key='k656-refusal-%04d' % index)
            self.assertEqual(422, refused.exception.status)
        self.assertEqual(3, self.call('config')['type_definitions']['quality_check']['version'])

    def test_type_save_creates_a_custom_type_once(self):
        capacity = self.call('config')['type_definitions']['capacity_increase']
        created = dict(capacity, id='custom_0123456789ab', version=0, title='Test — Capacité bis')
        config = self.call('type_save', created, request_key='k656-create-0001')
        self.assertEqual((1, {'kind': 'capacity_increase', 'repeater': 'editions', 'edition': 'edition', 'capacity': 'capacity'}),
                         (config['type_definitions']['custom_0123456789ab']['version'], config['type_definitions']['custom_0123456789ab']['automation']))
        self.assertIn('custom_0123456789ab', config['create_types'])
        self.assertEqual(1, self.call('type_save', created, request_key='k656-create-0001')['type_definitions']['custom_0123456789ab']['version'])
        with self.assertRaises(PreviewError) as again:
            self.call('type_save', created, request_key='k656-create-0002')
        self.assertEqual(409, again.exception.status)
        for identifier in ('custom_XYZ', 'custom_0123456789abc', 'pirate'):
            with self.subTest(identifier=identifier), self.assertRaisesRegex(PreviewError, 'Identifiant de type invalide'):
                self.call('type_save', dict(created, id=identifier), request_key='k656-create-0003')
        without = dict(created, id='custom_ba9876543210', object_types=['prestataire'])
        with self.assertRaisesRegex(PreviewError, 'Associez un groupe répétable'):
            self.call('type_save', without, request_key='k656-create-0004')

    def test_calendar_items_are_the_tasks_due_in_the_period_canceled_ones_aside(self):
        """TaskCalendar (#1116): the agenda's « Tâches » source, at each task's due time, linked to the task."""
        tasks = module.assignment_store(self.stores)['tasks']
        today = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
        start, end = (today - timedelta(days=7)).date().isoformat(), (today + timedelta(days=7)).date().isoformat()
        team = module.calendar_items(start, end, {'scope': 'team'}, self.stores)
        expected = sorted((task for task in tasks.values() if (today - timedelta(days=7)).timestamp() <= task['due_at'] < (today + timedelta(days=7)).timestamp()
                           and task['status'] != 'canceled'), key=lambda task: (task['due_at'], task['id']))
        self.assertEqual([task['id'] for task in expected], [item['id'] for item in team])
        self.assertTrue(team)
        first = team[0]
        self.assertEqual((False, f'tasks?task_id={first["id"]}', datetime.fromtimestamp(tasks[first['id']]['due_at']).strftime('%Y-%m-%dT%H:%M')),
                         (first['allDay'], first['url'], first['start']))
        self.assertEqual([['Statut', module.STATUSES[tasks[first['id']]['status']]], ['Priorité', module.PRIORITIES[tasks[first['id']]['priority']]]], first['details'])
        tasks[first['id']].update(owner_id=8001, creator_id=8001, reviewer_id=0, assignee_ids=[8002], watcher_ids=[])
        mine = module.calendar_items(start, end, {'scope': 'mine'}, self.stores)
        self.assertEqual([item['id'] for item in team[1:]], [item['id'] for item in mine])
        self.assertEqual(len(team), len(module.calendar_items(start, end, {'scope': 'team'}, self.stores)))


if __name__ == '__main__':
    unittest.main()
