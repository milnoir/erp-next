"""Contacts module preview fixture (#1117): the operations of crm_next_contacts on synthetic contacts."""
import importlib.util
import json
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('contacts_module_fixture', Path(__file__).resolve().parents[2] / 'scripts/crm_next_contacts_module_fixtures.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class PreviewError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def call(store, **params):
    return module.handle_contacts({key: str(value) for key, value in params.items()}, store)


class ContactsModuleFixturesTest(unittest.TestCase):
    def setUp(self):
        self.revisions = {identifier: 1 for identifier in module.IDS}
        self.checked = []

        def touch(ids):
            for identifier in ids:
                self.revisions[identifier] += 1
            return {str(identifier): self.revisions[identifier] for identifier in ids}
        self.store = {'PreviewError': PreviewError, 'REVISIONS': self.revisions, 'touch': touch,
                      'verify_claims_or_free': lambda params, ids: self.checked.append(ids)}

    def test_the_list_pages_searches_filters_and_counts_live_and_trashed_contacts(self):
        page, _ = call(self.store, operation='list', start=0, length=2, order='full_name', dir='asc')
        live = [person for person in module.PEOPLE if not person[-1]]
        self.assertEqual((len(live), len(live), 2), (page['total'], page['filtered'], len(page['rows'])))
        self.assertEqual(sorted(f'{person[0]} {person[1]}'.lower() for person in live)[:2], [row['full_name'].lower() for row in page['rows']])
        found, _ = call(self.store, operation='list', search='AMINA')
        self.assertEqual(['Amina Exemple'], [row['full_name'] for row in found['rows']])
        filtered, _ = call(self.store, operation='list', filters=json.dumps({'status': {'values': ['active']}, 'city': 'Lyon, Paris'}))
        self.assertEqual({'Amina Exemple', 'Claire Démo'}, {row['full_name'] for row in filtered['rows']})
        trash, _ = call(self.store, operation='list', trash=1)
        self.assertEqual(['Hugo Démo'], [row['full_name'] for row in trash['rows']])
        counts, _ = call(self.store, operation='counts')
        self.assertEqual({'all': len(live), 'trash': 1, 'new': 2, 'active': 3, 'inactive': 1}, counts['counts'])

    def test_a_read_sends_its_revision_and_a_save_writes_under_the_lease(self):
        identifier = module.FIRST_ID
        read, revisions = call(self.store, operation='read', id=identifier)
        self.assertEqual({str(identifier): 1}, revisions)
        contact = read['contact']
        self.assertEqual(('Amina', 'active', 'Actif', 'amina@example.test', '+33'), (contact['first_name'], contact['status'], contact['status_label'], contact['email'], contact['country_code']))
        patch = {'first_name': 'Amira', 'contact_phones': contact['contact_phones'], 'channels_version': contact['channels_version'],
                 'contact_emails': [{'id': 'email-1', 'label': 'Travail', 'email': 'Amira@Example.test', 'primary': True}]}
        saved, revisions = call(self.store, operation='save', id=identifier, patch=json.dumps(patch))
        self.assertEqual({str(identifier): 2}, revisions)
        self.assertEqual([[identifier]], self.checked)
        self.assertEqual(('Amira', 'amira@example.test'), (saved['contact']['first_name'], saved['contact']['email']))
        with self.assertRaises(PreviewError) as error:
            call(self.store, operation='save', id=identifier, patch=json.dumps(patch))
        self.assertEqual((409, 'Les coordonnées ont changé. Relisez le contact.'), (error.exception.status, str(error.exception)))
        for wrong, message in [({'first_name': ''}, 'Le prénom est obligatoire.'), ({'gender': 'X'}, 'Genre invalide.'), ({'status': 'perdu'}, 'Statut inconnu.'),
                               ({'birthday': '1990-02-30'}, 'Date de naissance invalide.')]:
            with self.assertRaises(PreviewError) as error:
                call(self.store, operation='save', id=identifier, patch=json.dumps(wrong))
            self.assertEqual((422, message), (error.exception.status, str(error.exception)))

    def test_create_is_idempotent_and_trash_and_restore_follow_the_lease(self):
        payload = {'first_name': 'Lina', 'last_name': 'Essai', 'email': 'lina@example.test', 'country_code': '+33', 'phone': '06 12 34 56 78'}
        first, _ = call(self.store, operation='create', payload=json.dumps(payload), request_key='preview-key-1')
        again, _ = call(self.store, operation='create', payload=json.dumps(payload), request_key='preview-key-1')
        self.assertEqual(first['id'], again['id'])
        self.assertEqual(('new', '612345678', 1), (first['contact']['status'], first['contact']['phone'], self.revisions[first['id']]))
        with self.assertRaises(PreviewError) as error:
            call(self.store, operation='create', payload=json.dumps({'first_name': 'Lina', 'phone': '0612'}), request_key='preview-key-2')
        self.assertEqual(422, error.exception.status)
        trashed, _ = call(self.store, operation='trash', id=first['id'])
        self.assertTrue(trashed['contact']['trashed'])
        with self.assertRaises(PreviewError) as error:
            call(self.store, operation='save', id=first['id'], patch=json.dumps({'first_name': 'Autre'}))
        self.assertEqual(409, error.exception.status)
        restored, revisions = call(self.store, operation='restore', id=first['id'])
        self.assertFalse(restored['contact']['trashed'])
        self.assertEqual({str(first['id']): 3}, revisions)


if __name__ == '__main__':
    unittest.main()
