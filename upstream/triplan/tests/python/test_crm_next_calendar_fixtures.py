"""Calendar module preview fixture (#1116): the operations of crm_next_calendar on synthetic events."""
from datetime import date, timedelta
import importlib.util
import json
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('calendar_fixture', Path(__file__).resolve().parents[2] / 'scripts/crm_next_calendar_fixtures.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class PreviewError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def call(store, **params):
    return module.handle_calendar({key: str(value) for key, value in params.items()}, store)


class CalendarFixturesTest(unittest.TestCase):
    def setUp(self):
        self.store = {'PreviewError': PreviewError}
        self.month = date.today().replace(day=1)

    def period(self, **params):
        end = self.month + timedelta(days=41)
        return call(self.store, operation='range', start=self.month.isoformat(), end=end.isoformat(), **params)

    def test_config_lists_the_events_source_first_and_the_members(self):
        result = call(self.store, operation='config')
        self.assertEqual(['events'], [source['key'] for source in result['sources']])
        self.assertEqual(module.USER, result['userId'])
        self.assertEqual(date.today().isoformat(), result['today'])
        self.assertIn(module.USER, [member['id'] for member in result['members']])

    def test_range_sorts_items_and_mine_keeps_the_users_events(self):
        items = self.period(scope='team')['items']
        self.assertEqual(sorted(items, key=lambda item: (item['start'], item['title'])), items)
        self.assertTrue(all(item['source'] == 'events' and item['event'] for item in items))
        mine = {item['event'] for item in self.period(scope='mine')['items']}
        events = self.store['CALENDAR_EVENTS']
        self.assertEqual({identifier for identifier, event in events.items() if event['author'] == module.USER or module.USER in event['attendees']
                          if module.moment(event['start'], event['allDay']) < module.moment((self.month + timedelta(days=42)).isoformat(), True)
                          and module.moment(event['end'], event['allDay']) > module.moment(self.month.isoformat(), True)}, mine)
        self.assertEqual([], self.period(scope='team', sources='tasks')['items'])
        with self.assertRaises(PreviewError) as error:
            call(self.store, operation='range', start='2027-01-01', end='2027-03-15')
        self.assertEqual((422, 'Période trop longue.'), (error.exception.status, str(error.exception)))

    def test_create_is_idempotent_per_request_key_and_validates_like_the_server(self):
        payload = {'title': 'Essai', 'allDay': True, 'start': '2027-02-03', 'end': '2027-02-05', 'attendees': [81001]}
        first = call(self.store, operation='save', payload=json.dumps(payload), request_key='preview-key-1')
        again = call(self.store, operation='save', payload=json.dumps(payload), request_key='preview-key-1')
        self.assertEqual(first['id'], again['id'])
        self.assertEqual({'id': module.USER, 'name': 'Test Agent'}, first['author'])
        self.assertTrue(first['canEdit'])
        for wrong, message in [({'end': '2027-02-03'}, 'La fin doit suivre le début.'), ({'attendees': [5]}, 'Participant inconnu.'),
                               ({'title': ' '}, 'Titre obligatoire (200 caractères au plus).')]:
            with self.assertRaises(PreviewError) as error:
                call(self.store, operation='save', payload=json.dumps({**payload, **wrong}), request_key='preview-key-2')
            self.assertEqual((422, message), (error.exception.status, str(error.exception)))

    def test_changes_need_the_author_and_the_current_version(self):
        call(self.store, operation='config')
        module.seed_events(self.store)
        own = next(event for event in self.store['CALENDAR_EVENTS'].values() if event['author'] == module.USER)
        other = next(event for event in self.store['CALENDAR_EVENTS'].values() if event['author'] != module.USER)
        version = call(self.store, operation='event', id=own['id'])['version']
        saved = call(self.store, operation='save', id=own['id'], version=version,
                     payload=json.dumps({'title': 'Changé', 'start': own['start'], 'end': own['end'], 'allDay': own['allDay']}))
        self.assertEqual('Changé', saved['title'])
        for params, status in [({'id': own['id'], 'version': version}, 409), ({'id': other['id'], 'version': module.version(other)}, 403)]:
            with self.assertRaises(PreviewError) as error:
                call(self.store, operation='delete', **params)
            self.assertEqual(status, error.exception.status)
        self.assertFalse(call(self.store, operation='event', id=other['id'])['canEdit'])
        self.assertEqual({'deleted': own['id']}, call(self.store, operation='delete', id=own['id'], version=saved['version']))
        with self.assertRaises(PreviewError) as error:
            call(self.store, operation='event', id=own['id'])
        self.assertEqual(404, error.exception.status)

    def test_an_application_source_is_normalised_like_the_server(self):
        original = module.SOURCES
        module.SOURCES = [{'key': 'tasks', 'label': 'Tâches', 'color': '#f2c94c', 'icon': 'list-check',
                           'items': lambda start, after, filters: [
                               {'id': 4, 'title': 'Relancer', 'allDay': True, 'start': start, 'url': 'tasks?task_id=4', 'details': [['Statut', 'À faire'], ['Vide', '']]},
                               {'id': 5, 'title': 'Lien externe', 'allDay': True, 'start': start, 'end': start, 'url': 'https://example.test'},
                               {'id': 6, 'title': 'Sans heure', 'start': start}]}]
        try:
            self.assertEqual(['events', 'tasks'], [source['key'] for source in call(self.store, operation='config')['sources']])
            items = [item for item in self.period(sources='tasks')['items']]
            self.assertEqual([('tasks:5', '', ''), ('tasks:4', 'tasks?task_id=4', '')], [(item['id'], item['url'], item['end']) for item in items])
            self.assertEqual([['Statut', 'À faire']], items[1]['details'])
        finally:
            module.SOURCES = original


if __name__ == '__main__':
    unittest.main()
