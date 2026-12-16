"""In-memory « RH › Paie des voyages » (#1371) for the loopback CRM Next preview. Synthetic data only: fictitious
people, trips and amounts.

Shapes follow TripPay::month(), TripPay::trip() and TripPaySettings through triplan_next_trip_pay (month, trip,
settings, save_settings); saving names the settings' version (409 when stale). Amounts here are fixed examples: this
preview checks the interface, the PHPUnit tests check the calculation. March 2027 holds the acceptance examples: a
Friday-to-Sunday trip at 400 MAD (800), a 2,000 MAD margin at 10 % split between two accompagnateurs (100 each) and a
repérage member paid his nights without commission; any other month is empty.
"""
import hashlib
import json


def line(user_id, name, role, contract, units, rate, source, trip_pay, commission, total, status, alerts=()):
    return {'user_id': user_id, 'nom': name, 'role': role, 'contrat': contract, 'paye_au_voyage': contract == 'freelance', 'unites': units,
            'tarif': rate, 'source_tarif': source, 'paie_voyage': trip_pay, 'commission': commission, 'total': total, 'statut': status, 'alertes': list(alerts)}


def trips():
    return [
        {'edition_id': 9301, 'nom': 'Salma Test, Karim Test - Merzouga', 'prive': False, 'destination': {'id': 9201, 'nom': 'Merzouga & Erg Chebbi'},
         'date_depart': '2027-03-05', 'date_retour': '2027-03-07', 'mois': '2027-03', 'nuits': 2, 'unites': 2, 'bilan': 'valide', 'statut': 'definitif',
         'terrain': True, 'tarif_destination': None,
         'commission': {'taux': '10.00', 'marge': '2000.00', 'montant': '200.00', 'parts': 2, 'part': '100.00', 'activites': 6,
                        'sans_prix_achat': [{'lead_id': 9401, 'client': 'Client Test', 'activite': 'Balade à dos de chameau', 'prix': '300.00', 'id': 'p1'}]},
         'lignes': [line(9101, 'Salma Test', 'accompagnateur', 'freelance', 2, '400.00', 'personnel', '800.00', '100.00', '900.00', 'definitif'),
                    line(9104, 'Omar Test', 'accompagnateur', 'cdi', 2, None, None, None, '100.00', '100.00', 'definitif'),
                    line(9106, 'Youssef Test', 'reperage', 'freelance', 2, '400.00', 'personnel', '800.00', '0.00', '800.00', 'definitif')],
         'total': '1800.00', 'alertes': ['activites_sans_prix_achat']},
        {'edition_id': 9302, 'nom': 'Nadia Test - Chefchaouen', 'prive': False, 'destination': {'id': 9202, 'nom': 'Chefchaouen'},
         'date_depart': '2027-03-26', 'date_retour': '2027-03-29', 'mois': '2027-03', 'nuits': 3, 'unites': 3, 'bilan': 'preparation', 'statut': 'en_attente',
         'terrain': False, 'tarif_destination': '500.00',
         'commission': {'taux': '10.00', 'marge': '0.00', 'montant': '0.00', 'parts': 2, 'part': '0.00', 'activites': 0, 'sans_prix_achat': []},
         'lignes': [line(9101, 'Salma Test', 'accompagnateur', 'freelance', 3, '500.00', 'destination', '1500.00', '0.00', '1500.00', 'en_attente'),
                    line(9107, 'Ilyas Test', 'accompagnateur', None, 3, None, None, None, '0.00', '0.00', 'en_attente', ['contrat_manquant'])],
         'total': '1500.00', 'alertes': ['planning_brouillon']},
    ]


def seed(state):
    if 'trip_pay' not in state:
        state['trip_pay'] = {'commission_rate': '10.00', 'updated_by': 'Admin Test', 'destinations': [
            {'id': 9202, 'nom': 'Chefchaouen', 'tarif': '500.00', 'publie': True},
            {'id': 9203, 'nom': 'Ifrane & Azrou', 'tarif': None, 'publie': True},
            {'id': 9201, 'nom': 'Merzouga & Erg Chebbi', 'tarif': None, 'publie': True},
            {'id': 9204, 'nom': 'Toubkal (brouillon)', 'tarif': None, 'publie': False}]}
    return state['trip_pay']


def version(store):
    return hashlib.sha256(json.dumps([store['commission_rate'], [[row['id'], row['tarif']] for row in store['destinations']]]).encode('utf-8')).hexdigest()


def settings(store):
    return {'commission_rate': store['commission_rate'], 'destinations': store['destinations'], 'updated_at': '', 'updated_by': store['updated_by'], 'version': version(store)}


def amount(value, label, error, high=1000000):
    text = str(value).replace(' ', '').replace(',', '.').replace('%', '').strip()
    if text == '':
        return None
    try:
        number = round(float(text), 2)
    except ValueError:
        raise error(label + ' invalide.', 422)
    if number < 0 or number > high or (high > 100 and number == 0):
        raise error(label + ' hors limites.', 422)
    return '%.2f' % number


def handle(handler, params, state):
    if params.get('action') != 'triplan_next_trip_pay':
        return False
    store, error, operation = seed(state), state['PreviewError'], params.get('operation')
    if operation == 'month':
        month = params.get('month') or ''
        rows = [trip for trip in trips() if trip['mois'] == month]
        total = lambda key: '%.2f' % sum(float(row[key] or 0) for trip in rows for row in trip['lignes'])
        handler.send_json({'mois': month, 'voyages': rows, 'reglages': {'commission_rate': store['commission_rate']},
                           'totaux': {'voyages': len(rows), 'en_attente': sum(1 for trip in rows if trip['statut'] == 'en_attente'),
                                      'paie_voyage': total('paie_voyage'), 'commission': total('commission'), 'total': total('total')}})
        return True
    if operation == 'settings':
        handler.send_json(settings(store))
        return True
    if operation == 'save_settings' and handler.command == 'POST':
        if params.get('version') != version(store):
            raise error('Les réglages ont changé. Rechargez-les avant d’enregistrer.', 409)
        values = json.loads(params.get('values') or '{}')
        if 'commission_rate' in values:
            store['commission_rate'] = amount(values['commission_rate'], 'Pourcentage de commission', error, 100)
        for key, value in (values.get('destination_rates') or {}).items():
            row = next((item for item in store['destinations'] if str(item['id']) == str(key)), None)
            if not row:
                raise error('Destination inconnue.', 422)
            row['tarif'] = amount(value, 'Tarif journalier', error)
        handler.send_json(settings(store))
        return True
    raise error('Opération inconnue.', 422)
