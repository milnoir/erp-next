"""#644 destination trash, restore, duplication and PDF export in the loopback preview: synthetic in-memory stores only."""
import importlib.util
import json
from pathlib import Path
import re
from time import monotonic
import unittest


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).resolve().parents[2] / 'scripts' / filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class DestinationActionsFixturesTest(unittest.TestCase):
    def setUp(self):
        self.preview = load('destination_actions_preview', 'preview-crm-next.py')
        self.fixture = self.preview.DESTINATION_ACTIONS_FIXTURE
        self.responses = []
        self.handler = type('Handler', (), {'command': 'POST', 'send_json': lambda _, result, **_extra: self.responses.append(result)})()

    def call(self, **params):
        self.assertTrue(self.fixture.handle(self.handler, params, vars(self.preview)))
        return self.responses[-1]

    def refused(self, status, **params):
        with self.assertRaises(self.preview.PreviewError) as caught:
            self.fixture.handle(self.handler, params, vars(self.preview))
        self.assertEqual(caught.exception.status, status)
        return str(caught.exception)

    def claim(self, record_id):
        self.preview.LEASES[record_id] = {'token': 'synthetic-token', 'expires': monotonic() + 600}
        return json.dumps({str(record_id): {'token': 'synthetic-token', 'revision': self.preview.REVISIONS[record_id]}})

    def test_restore_needs_the_lease_and_version_and_returns_the_status_recorded_at_trash_time(self):
        trashed = self.preview.destination_row(9004)
        self.assertEqual((trashed['status'], trashed['canRestore'], trashed['restoreStatus'], trashed['canDuplicate']), ('trash', True, 'private', False))
        self.refused(409, action='triplan_next_destination', operation='restore', id='9004', version=trashed['version'])
        self.refused(409, action='triplan_next_destination', operation='restore', id='9004', version='stale', _crm_presence=self.claim(9004))
        restored = self.call(action='triplan_next_destination', operation='restore', id='9004', version=trashed['version'], _crm_presence=self.claim(9004))['destination']
        self.assertEqual((restored['status'], restored['canRestore'], restored['canEdit']), ('private', False, True))
        message = self.refused(409, action='triplan_next_destination', operation='restore', id='9004', version=restored['version'], _crm_presence=self.claim(9004))
        self.assertIn('déjà restaurée', message)

    def test_trash_records_the_status_a_restore_brings_back(self):
        self.call(action='crm_trash_catalogue', kind='destination', id='9002', _crm_presence=self.claim(9002))
        trashed = self.preview.destination_row(9002)
        self.assertEqual((trashed['status'], trashed['restoreStatus']), ('trash', 'publish'))
        rows = {row['id']: row for row in self.preview.destination_collection()['rows']}
        self.assertEqual((rows[9002]['post_status'], rows[9002]['can_edit'], rows[9002]['can_change_visibility'], rows[9002]['preview_url']), ('trash', False, False, ''))
        restored = self.call(action='triplan_next_destination', operation='restore', id='9002', version=trashed['version'], _crm_presence=self.claim(9002))['destination']
        self.assertEqual(restored['status'], 'publish')

    def test_duplicate_needs_new_titles_and_replays_its_receipt(self):
        source = self.call(action='triplan_creation_source', type='destination', source='9001')
        self.assertEqual((source['title'], source['short_title']), (self.preview.DESTINATIONS[9001]['name'], self.preview.DESTINATIONS[9001]['shortTitle']))
        self.refused(422, action='triplan_creation_source', type='destination', source='9004')
        same = {'duplicate_source': 9001, 'title': source['title'], 'short_title': 'Test — Autre'}
        self.assertIn('titre doit être différent', self.refused(422, action='triplan_create_object', type='destination', payload=json.dumps(same), request_id='synthetic-duplicate-0000001'))
        payload = {'duplicate_source': 9001, 'title': 'Test — Copie', 'short_title': 'Test — Copie courte'}
        first = self.call(action='triplan_create_object', type='destination', payload=json.dumps(payload), request_id='synthetic-duplicate-0000002')
        self.assertEqual(first, self.call(action='triplan_create_object', type='destination', payload=json.dumps(payload), request_id='synthetic-duplicate-0000002'))
        copy = self.preview.destination_row(first['id'])
        self.assertEqual((copy['name'], copy['shortTitle'], copy['status']), ('Test — Copie', 'Test — Copie courte', self.preview.DESTINATIONS[9001]['status']))
        changed = {**payload, 'title': 'Test — Autre copie'}
        self.refused(409, action='triplan_create_object', type='destination', payload=json.dumps(changed), request_id='synthetic-duplicate-0000002')
        # A destination creation without a source stays with the creation fixture.
        self.assertFalse(self.fixture.handle(self.handler, {'action': 'triplan_create_object', 'type': 'destination', 'payload': json.dumps({'title': 'Nouvelle'})}, vars(self.preview)))

    def test_pdf_export_renders_the_classic_structure_with_only_its_own_images_as_data_urls(self):
        html = self.call(action='triplan_next_destination', operation='pdf', id='9001')['html']
        for marker in ('data-destination-pdf-source', 'data-pdf-destination="9001"', f'data-pdf-images-nonce="{self.preview.NONCE}"', 'class="tp-destination-pdf-footer"'):
            self.assertIn(marker, html)
        self.assertGreaterEqual(html.count('class="tp-destination-pdf-page"'), 2)
        images = self.call(action='triplan_destination_pdf_images', destination_id='9001')['images']
        self.assertEqual(set(images), set(self.fixture.pdf_image_urls(self.preview.destination_row(9001))))
        self.assertTrue(all(value.startswith(('data:image/png;base64,', 'data:image/jpeg;base64,')) for value in images.values()))
        for src in re.findall(r'<img src="([^"]+)"', html):
            self.assertIn(src, images)
        # A trashed destination has no PDF, as in the classic catalogue.
        self.assertFalse(self.preview.destination_row(9004)['canExportPdf'])
        self.refused(403, action='triplan_next_destination', operation='pdf', id='9004')
        self.refused(403, action='triplan_destination_pdf_images', destination_id='9004')


if __name__ == '__main__':
    unittest.main()
