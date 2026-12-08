"""Creation preview exercises only disposable in-memory fixtures, never business services."""
import importlib.util
import json
from pathlib import Path
import unittest


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).resolve().parents[2] / 'scripts' / filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class CreationFixturesTest(unittest.TestCase):
    def setUp(self):
        self.preview = load('creation_preview', 'preview-crm-next.py')
        self.fixture = load('creation_fixtures', 'crm_next_creation_fixtures.py')
        self.responses = []
        self.handler = type('Handler', (), {'command': 'POST', 'send_json': lambda _, result: self.responses.append(result)})()

    def call(self, object_type, operation='create', **values):
        self.fixture.handle_creation(self.handler, {'action': 'triplan_next_creation', 'type': object_type, 'operation': operation, **values}, vars(self.preview))
        return self.responses[-1]

    def create(self, kind, data, token='synthetic-request-1234567890'):
        return self.call(kind, payload=json.dumps(data), request_id=token)

    def test_four_created_kinds_open_from_canonical_stores_and_replay_is_idempotent(self):
        person = {'first_name': 'Synthetic', 'last_name': 'Person', 'email': 'new@example.test', 'phone': '', 'contact_types': ['particulier']}
        contact = self.create('contact', person)
        self.assertEqual(contact, self.create('contact', person))
        self.assertEqual(self.preview.contact_projection(self.preview.CONTACTS[contact['id']])['lead_count'], 0)
        lead = self.create('lead', {'kind': 'group_trip', 'mode': 'single', 'status': 'new', 'travelers': [{'contact_id': contact['id']}]}, 'synthetic-request-lead-123456')
        row = next(row for row in self.preview.LEADS if row['id'] == lead['id'])
        self.assertEqual(row['short_title'], '')
        self.assertEqual(self.preview.detail(row)['payment']['transactions'], [])
        destination = self.create('destination', {'title': 'Synthetic destination'}, 'synthetic-request-destination-123456')
        self.assertEqual(self.preview.destination_row(destination['id'])['status'], 'draft')
        edition = self.create('edition', {'destination': destination['id'], 'mode': 'single', 'date': '2027-04-04', 'places': '0', 'price': '0'}, 'synthetic-request-edition-123456')
        self.assertEqual(self.preview.edition_row(edition['id'])['price'], 0)
        self.assertEqual(self.preview.EDITIONS[edition['id']]['sale_status'], 'unavailable')

    def test_lookup_paging_and_multi_lead_keep_exact_contact_ids_and_family(self):
        config = self.call('lead', 'config')
        self.assertEqual(config['kinds'][0]['statuses'][0], {'value': 'new', 'label': 'Non traité'})
        first = self.call('lead', 'lookup', kind='contact', page='1')
        second = self.call('lead', 'lookup', kind='contact', page='2')
        self.assertTrue(first['more'])
        self.assertFalse({row['id'] for row in first['items']} & {row['id'] for row in second['items']})
        result = self.create('lead', {'kind': 'activity', 'mode': 'multi', 'status': 'pending', 'travelers': [{'contact_id': 2001}, {'contact_id': 2002}]})
        rows = [row for row in self.preview.LEADS if row['id'] in result['ids']]
        self.assertEqual([row['contact_id'] for row in rows], [2001, 2002])
        self.assertTrue(all(row['family']['size'] == 2 and row['family']['root_id'] == result['id'] for row in rows))

    def test_edition_weekly_creation_skips_existing_and_changed_receipt_fails(self):
        existing = self.preview.EDITIONS[3001]['date']
        data = {'destination': 9001, 'mode': 'multi', 'start_date': '2026-11-24', 'end_date': '2026-12-08',
                'dates': ['2026-11-24', '2026-12-01', '2026-12-08'], 'places': '12', 'price': '850'}
        result = self.create('edition', data)
        days = [self.preview.EDITIONS[value]['date'] for value in result['ids']]
        self.assertNotIn(existing, days)
        self.assertEqual(days, ['2026-12-01', '2026-12-08'])
        with self.assertRaises(self.preview.PreviewError):
            self.create('edition', {**data, 'price': '900'})
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError):
            self.create('contact', {})

    def test_driver_creation_links_a_new_contact_to_the_transport_provider(self):
        # #641: a driver created from an edition's transport is always a new contact, linked as Chauffeur.
        person = {'first_name': 'Test', 'last_name': 'Chauffeur', 'email': 'chauffeur@example.test', 'phone': '612345678',
                  'country_code': '+212', 'contact_types': ['prestataire'], 'driver_provider_id': 8101}
        result = self.create('contact', person)
        self.assertEqual(result['drivers'][-1], {'contact_id': result['id'], 'name': 'Test Chauffeur'})
        self.assertEqual(self.preview.PROVIDER_DRIVERS[8101], result['drivers'])
        self.assertEqual(self.preview.CONTACTS[result['id']]['contact_types'], ['prestataire'])
        self.assertEqual(result, self.create('contact', person))
        self.assertEqual(len(self.preview.PROVIDER_DRIVERS[8101]), 2)
        for change, token in (({'driver_provider_id': 8201}, 'a'), ({'contact_types': ['particulier']}, 'b'), ({'phone': ''}, 'c')):
            with self.assertRaises(self.preview.PreviewError):
                self.create('contact', {**person, **change}, 'synthetic-request-driver-' + token * 12)
        self.assertEqual(len(self.preview.PROVIDER_DRIVERS[8101]), 2)


if __name__ == '__main__':
    unittest.main()
