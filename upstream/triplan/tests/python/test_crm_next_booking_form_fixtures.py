"""Exercise the synthetic JSON seam; these tests never contact a real CRM."""
import importlib.util
import json
from pathlib import Path
import unittest


class BookingFormFixturesTest(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location('booking_preview', Path(__file__).resolve().parents[2] / 'scripts/preview-crm-next.py')
        self.preview = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.preview)
        self.responses = []
        self.handler = object.__new__(self.preview.Handler)
        self.handler.command = 'POST'
        self.handler.send_json = lambda result, *args, **kwargs: self.responses.append(result)

    def call(self, scope='global', kind='common', record_id=0, operation='context', **values):
        self.handler.dispatch_api({'action': 'triplan_next_booking_form', 'nonce': self.preview.NONCE,
                                  'scope': scope, 'product_type': kind, 'id': str(record_id), 'operation': operation, **values})
        return self.responses[-1]

    def save(self, patch, scope='global', kind='common', record_id=0, **values):
        current = self.call(scope, kind, record_id)
        return self.call(scope, kind, record_id, 'save', version=current['version'], patch=json.dumps(patch), **values)

    def claim(self, record_id):
        self.preview.presence({'operation': 'acquire', 'object_id': str(record_id), 'token': 'synthetic-booking-form-session'})
        return json.dumps({str(record_id): {'token': 'synthetic-booking-form-session', 'revision': self.preview.REVISIONS[record_id]}})

    @staticmethod
    def field(context, key='first_name'):
        return next(field for field in context['fields'] if field['key'] == key)

    def test_context_contract_has_real_shape_and_four_inheritance_layers(self):
        global_context = self.save({'first_name': {'label': 'Global fictif', 'required': False}})
        self.assertIsNone(global_context['parent'])
        self.assertIn('desktop_width', global_context['properties'])
        product = self.save({'first_name': {'label': 'Voyage fictif'}}, 'product', 'group_trip')
        self.assertEqual(self.field(product)['parent']['label'], 'Global fictif')
        self.assertFalse(self.field(product)['required'])
        destination = self.save({'first_name': {'placeholder': 'Destination fictive'}}, 'destination', 'group_trip', 9001, _crm_presence=self.claim(9001))
        self.assertEqual(self.field(destination)['label'], 'Voyage fictif')
        self.assertEqual(self.field(destination)['overrides'], {'placeholder': 'Destination fictive'})
        edition = self.save({'first_name': {'mobile_width': 75}}, 'edition', 'group_trip', 3001, _crm_presence=self.claim(3001))
        self.assertEqual(edition['parent']['id'], 9001)
        self.assertEqual(self.field(edition)['placeholder'], 'Destination fictive')
        self.assertEqual(self.field(edition)['mobile_width'], 75)
        self.assertEqual(edition['revisions'], {'3001': 2})
        self.assertEqual(self.field(self.call('product', 'activities'))['label'], 'Global fictif')

    def test_parent_change_invalidates_child_save_and_preview_without_writes(self):
        child = self.call('destination', 'group_trip', 9001)
        self.save({'first_name': {'label': 'New parent'}})
        for operation in ['save', 'preview']:
            with self.assertRaises(self.preview.PreviewError) as caught:
                self.call('destination', 'group_trip', 9001, operation, version=child['version'], patch='{}', _crm_presence=self.claim(9001))
            self.assertEqual(caught.exception.status, 409)
        self.assertEqual(self.preview.REVISIONS[9001], 1)

    def test_sparse_reset_preserves_other_overrides_and_explicit_false(self):
        self.save({'first_name': {'label': 'Global'}})
        self.save({'first_name': {'label': 'Local', 'required': False}, 'last_name': {'help': 'Keep'}}, 'product', 'group_trip')
        partial = self.save({'first_name': {'label': None}}, 'product', 'group_trip')
        self.assertEqual(self.field(partial)['label'], 'Global')
        self.assertEqual(self.field(partial)['overrides'], {'required': False})
        reset_field = self.save({'first_name': None}, 'product', 'group_trip')
        self.assertEqual(self.field(reset_field)['overrides'], {})
        self.assertEqual(self.field(reset_field, 'last_name')['help'], 'Keep')
        result = self.call('product', 'group_trip', operation='reset', version=reset_field['version'], patch='{}')
        self.assertTrue(all(not field['overrides'] for field in result['fields']))
        self.assertEqual(self.field(result)['label'], 'Global')

    def test_width_projection_retains_real_legacy_metadata_but_accepts_only_builder_properties(self):
        saved = self.save({'first_name': {'desktop_width': 75}})
        self.assertEqual(self.field(saved)['overrides'], {'desktop_width': 75, 'width': 'half'})
        with self.assertRaises(self.preview.PreviewError):
            self.save({'first_name': {'width': None}})
        inherited = self.save({'first_name': {'desktop_width': None}})
        self.assertEqual(self.field(inherited)['desktop_width'], 50)
        self.assertEqual(self.field(inherited)['overrides'], {})

    def test_constraints_unknown_fields_width_choices_and_conditional_cycles_reject_atomically(self):
        initial = self.call()
        patches = [{'unknown': {'label': 'x'}}, {'single': {'required': True}}, {'single': {'default': '1'}},
                   {'first_name': {'desktop_width': 0}}, {'first_name': {'required': 'false'}}, {'first_name': {'payload': 'account'}},
                   {'first_name': {'choices': ['same', 'same']}}, {'first_name': {'condition_source': 'field', 'condition_target': 'first_name'}},
                   {'first_name': {'condition_source': 'field', 'condition_target': 'last_name'}, 'last_name': {'condition_source': 'field', 'condition_target': 'first_name'}}]
        for patch in patches:
            with self.subTest(patch=patch), self.assertRaises(self.preview.PreviewError) as caught:
                self.save(patch)
            self.assertEqual(caught.exception.status, 422)
        self.assertEqual(self.call()['version'], initial['version'])

    def test_preview_applies_unsaved_draft_choices_conditions_and_traveler_flags_without_persisting(self):
        initial = self.call('destination', 'group_trip', 9001)
        patch = {'city': {'type': 'select', 'label': 'Ville test', 'choices': ['Rabat', 'Fès'], 'desktop_width': 100, 'required_secondary': True,
                          'condition_source': 'field', 'condition_target': 'first_name', 'condition_operator': 'filled'},
                 'email': {'hide_secondary': False}}
        result = self.call('destination', 'group_trip', 9001, 'preview', version=initial['version'], patch=json.dumps(patch))
        self.assertEqual(result['html'].count('Ville test'), 2)
        self.assertIn('<option>Fès</option>', result['html'])
        self.assertIn('data-tp-condition-rule=', result['html'])
        self.assertEqual(result['html'].count('data-tp-reservation-field="email"'), 2)
        self.assertIn("form-action 'none'", result['html'])
        self.assertNotIn('<script', result['html'])
        self.assertNotIn('type="submit"', result['html'])
        self.assertNotIn('section+section{border-top:', result['html'])
        self.assertEqual(self.call('destination', 'group_trip', 9001)['version'], initial['version'])
        self.assertEqual(self.preview.LEASES, {})

    def test_post_permissions_and_object_claims_are_required_for_writes(self):
        with self.assertRaises(self.preview.PreviewError) as caught:
            self.save({'city': {'label': 'Changed'}}, 'destination', 'group_trip', 9001)
        self.assertEqual(caught.exception.status, 409)
        self.handler.command = 'GET'
        with self.assertRaises(self.preview.PreviewError) as caught:
            self.save({'city': {'label': 'Changed'}})
        self.assertEqual(caught.exception.status, 405)
        self.handler.command = 'POST'
        self.preview.BOOKING_FORM_CAN_EDIT = False
        self.assertFalse(self.call()['canEdit'])
        with self.assertRaises(self.preview.PreviewError) as caught:
            self.save({'city': {'label': 'Changed'}})
        self.assertEqual(caught.exception.status, 403)

    def test_saved_destination_fields_flow_into_normal_preview_and_projection(self):
        self.save({'city': {'label': 'Saved fixture city', 'enabled': False}}, 'destination', 'group_trip', 9001, _crm_presence=self.claim(9001))
        self.assertFalse(self.preview.destination_row(9001)['form']['fields']['city']['enabled'])
        self.assertNotIn('data-tp-reservation-field="city"', self.preview.destination_preview(9001)['html'])


if __name__ == '__main__':
    unittest.main()
