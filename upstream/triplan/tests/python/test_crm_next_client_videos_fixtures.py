"""Contract checks for the synthetic « Bibliothèque vidéos » of the loopback preview (#1851)."""
import json
import unittest

import test_crm_next_preview as preview_test  # Not the class itself: unittest would run its tests here again.


class ClientVideosFixtureTest(unittest.TestCase):
    setUp = preview_test.PreviewTest.setUp
    acquire = preview_test.PreviewTest.acquire
    edition_request = preview_test.PreviewTest.edition_request

    def videos(self, operation='list', **values):
        return self.edition_request('triplan_next_client_videos', operation=operation, **values)['videos']

    def test_library_operations_answer_with_the_whole_list(self):
        rows = self.videos()
        self.assertEqual(set(rows[0]), {'id', 'name', 'common', 'cover', 'uses'})
        first, second, last = rows[0]['id'], rows[1]['id'], rows[-1]['id']
        self.assertEqual([row['id'] for row in self.videos('up', id=second)][:2], [second, first])
        self.assertTrue(next(row for row in self.videos('share', id=last) if row['id'] == last)['common'])
        self.assertNotIn(first, [row['id'] for row in self.videos('delete', id=first)])
        added = self.videos('save', common='1', __files=[{'name': 'avis.mp4', 'size': 10}, {'name': 'couverture.jpg', 'size': 5}])
        self.assertEqual((added[-1]['name'], added[-1]['common']), ('avis.mp4', True))
        for operation, values in (('save', {}), ('delete', {'id': first}), ('nope', {'id': second})):
            with self.assertRaises(self.preview.PreviewError):
                self.videos(operation, **values)

    def test_a_destination_choice_is_saved_and_loses_deleted_videos(self):
        rows = self.videos()
        chosen, row = [rows[4]['id'], rows[0]['id']], self.preview.destination_row(9001)
        self.assertEqual(row['clientVideos'], [])
        saved = self.edition_request('triplan_next_destination', id='9001', operation='save', section='videos', patch=json.dumps({'clientVideos': chosen}),
                                     version=row['version'], _crm_presence=self.acquire(ids=(9001,)))['destination']
        self.assertEqual(saved['clientVideos'], chosen)
        self.assertEqual(next(item for item in self.videos() if item['id'] == chosen[0])['uses'], 1)
        self.videos('delete', id=chosen[0])
        self.assertEqual(self.preview.destination_row(9001)['clientVideos'], chosen[1:])


if __name__ == '__main__':
    unittest.main()
