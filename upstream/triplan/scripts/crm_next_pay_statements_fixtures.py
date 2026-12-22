"""In-memory « RH › Relevés de paie » and « Ma paie » (#1372) for the loopback CRM Next preview. Synthetic data only:
fictitious people, trips and amounts.

Shapes follow PayStatements through triplan_next_pay_statements (month, read, adjust, remove_adjustment, approve, pay) and
the personal operation my_pay of triplan_next_personal. Every write names the statement's version (409 when stale). The
amounts are fixed examples: this preview checks the interface, the PHPUnit tests check the calculation. March 2027 holds
Salma (two trips, one pending), Youssef (repérage only), Ilyas (contract still empty) and the salaried Omar; the signed-in
preview user is Salma for « Ma paie », with February 2027 already paid.
"""
import copy
import hashlib
import json
import uuid

PAYROLL = None  # The « Paie des salariés » fixtures, set by the application: « Ma paie » lists Karim's payslips too.


def trip(edition, name, destination, depart, back, nights, role, rate, source, pay, commission, rate_pct, margin, parts, total, status, alerts=()):
    return {'edition_id': edition, 'nom': name, 'destination': destination, 'prive': False, 'date_depart': depart, 'date_retour': back, 'nuits': nights,
            'unites': max(nights, 1), 'role': role, 'tarif': rate, 'source_tarif': source, 'paie_voyage': pay, 'commission': commission, 'taux': rate_pct,
            'marge': margin, 'parts': parts, 'sans_prix_achat': 0, 'total': total, 'statut': status, 'terrain': True, 'alertes': list(alerts)}


PEOPLE = {
    9101: ('Salma Test', 'freelance', '007780000123456789012345', [
        trip(9301, 'Salma Test, Omar Test - Merzouga', 'Merzouga & Erg Chebbi', '2027-03-05', '2027-03-07', 2, 'accompagnateur', '400.00', 'personnel', '800.00', '100.00', '10.00', '2000.00', 2, '900.00', 'definitif'),
        trip(9302, 'Salma Test - Chefchaouen', 'Chefchaouen', '2027-03-30', '2027-04-02', 3, 'accompagnateur', '500.00', 'destination', '1500.00', '0.00', '10.00', '0.00', 2, '1500.00', 'en_attente')]),
    9106: ('Youssef Test', 'freelance', '', [
        trip(9301, 'Salma Test, Omar Test - Merzouga', 'Merzouga & Erg Chebbi', '2027-03-05', '2027-03-07', 2, 'reperage', '350.00', 'personnel', '700.00', '0.00', '10.00', '2000.00', 2, '700.00', 'definitif')]),
    9107: ('Ilyas Test', None, '', [
        trip(9302, 'Salma Test - Chefchaouen', 'Chefchaouen', '2027-03-30', '2027-04-02', 3, 'accompagnateur', None, None, None, '0.00', '10.00', '0.00', 2, '0.00', 'en_attente', ['contrat_manquant'])]),
}
OTHERS = [{'user_id': 9108, 'nom': 'Rania Test'}]
BLOCKERS = {'contrat_manquant'}


def seed(state):
    if 'pay_statements' not in state:
        paid = {'statut': 'paye', 'ajustements': [{'id': 'feb1', 'type': 'prime', 'montant': '150.00', 'motif': 'Extras vendus sans application terrain', 'par': 'Fatima Finance', 'le': ''}],
                'voyages': [dict(trip(9290, 'Salma Test - Ifrane', 'Ifrane & Azrou', '2027-02-12', '2027-02-14', 2, 'accompagnateur', '400.00', 'personnel', '800.00', '33.33', '10.00', '1000.00', 3, '833.33', 'definitif'), en_attente_a_la_validation=False)],
                'validation': {'le': '2027-03-02T10:00:00+00:00', 'par': 'Fatima Finance'}, 'paiement': {'date': '2027-03-05', 'reference': 'VIR-2027-0305-12', 'le': '', 'par': 'Fatima Finance'}}
        state['pay_statements'] = {('2027-02', 9101): paid}
    return state['pay_statements']


def amount(value):
    return '%.2f' % value


def build(store, month, user_id):
    name, contract, rib, live = PEOPLE.get(user_id, (next((row['nom'] for row in OTHERS if row['user_id'] == user_id), 'Compte'), 'freelance', '', []))
    saved = store.get((month, user_id), {})
    status = saved.get('statut', 'brouillon')
    trips = saved['voyages'] if status != 'brouillon' else (copy.deepcopy(live) if month == '2027-03' else [])
    adjustments = saved.get('ajustements', [])
    pay = sum(float(row['paie_voyage'] or 0) for row in trips)
    commission = sum(float(row['commission'] or 0) for row in trips)
    bonus = sum(float(row['montant']) for row in adjustments if row['type'] == 'prime')
    deduction = sum(float(row['montant']) for row in adjustments if row['type'] == 'retenue')
    blockers = [] if status != 'brouillon' else ([code for row in trips for code in row['alertes'] if code in BLOCKERS] or ([] if trips or adjustments else ['vide']))
    statement = {'user_id': user_id, 'nom': name, 'mois': month, 'contrat': contract, 'statut': status, 'voyages': trips,
                 'en_attente': sum(1 for row in trips if row['statut'] == 'en_attente'), 'ajustements': adjustments,
                 'totaux': {'voyages': len(trips), 'paie_voyage': amount(pay), 'commission': amount(commission), 'primes': amount(bonus), 'retenues': amount(deduction),
                            'total': amount(pay + commission + bonus - deduction)},
                 'blocages': sorted(set(blockers)), 'ecart': '120.00' if status != 'brouillon' and month == '2027-03' and user_id == 9106 else None,
                 'validation': saved.get('validation'), 'paiement': saved.get('paiement'),
                 'actions': {'modifier': status == 'brouillon', 'valider': status == 'brouillon' and not blockers, 'payer': status == 'valide'}, 'soi': False, 'rib': rib}
    statement['version'] = hashlib.sha256(json.dumps([saved, trips], sort_keys=True).encode('utf-8')).hexdigest()
    return statement


def month_view(store, month):
    ids = [user_id for user_id in PEOPLE if month == '2027-03'] + [user_id for (m, user_id) in store if m == month and user_id not in PEOPLE]
    ids = sorted(set(ids) | {user_id for (m, user_id) in store if m == month})
    rows = sorted((build(store, month, user_id) for user_id in ids), key=lambda row: row['nom'])
    for row in rows:
        row.pop('rib', None)
    total = lambda statuses: amount(sum(float(row['totaux']['total']) for row in rows if row['statut'] in statuses))
    count = lambda status: sum(1 for row in rows if row['statut'] == status)
    listed = {row['user_id'] for row in rows}
    return {'mois': month, 'releves': rows,
            'totaux': {'releves': len(rows), 'a_valider': count('brouillon'), 'valides': count('valide'), 'payes': count('paye'),
                       'total': total({'brouillon', 'valide', 'paye'}), 'a_payer': total({'valide'}), 'paye': total({'paye'})},
            'salaries': [{'user_id': 9104, 'nom': 'Omar Test', 'contrat': 'cdi', 'commission': '100.00'}] if month == '2027-03' else [],
            'autres': [row for row in OTHERS if row['user_id'] not in listed]}


def mine(store):
    rows = []
    for (month, user_id), saved in sorted(store.items(), reverse=True):
        if user_id != 9101 or saved.get('statut', 'brouillon') == 'brouillon':
            continue
        statement = build(store, month, user_id)
        rows.append({'mois': month, 'statut': statement['statut'], 'voyages': statement['voyages'], 'totaux': statement['totaux'],
                     'ajustements': [{'type': row['type'], 'montant': row['montant'], 'motif': row['motif']} for row in statement['ajustements']],
                     'valide_le': (saved.get('validation') or {}).get('le', '')[:10], 'paiement': {'date': saved['paiement']['date'], 'reference': saved['paiement']['reference']} if saved.get('paiement') else None})
    return {'releves': rows}


def handle(handler, params, state):
    action, operation = params.get('action'), params.get('operation')
    if action == 'triplan_next_personal' and operation == 'my_pay':
        handler.send_json(dict(mine(seed(state)), bulletins=PAYROLL.mine(PAYROLL.seed(state)) if PAYROLL else []))
        return True
    if action != 'triplan_next_pay_statements':
        return False
    store, error = seed(state), state['PreviewError']
    month = params.get('month') or ''
    if operation == 'month':
        handler.send_json(month_view(store, month))
        return True
    user_id = int(params.get('user_id') or 0)
    if operation == 'read':
        handler.send_json(build(store, month, user_id))
        return True
    if handler.command != 'POST' or operation not in ('adjust', 'remove_adjustment', 'approve', 'pay'):
        raise error('Opération inconnue.', 422)
    current = build(store, month, user_id)
    if params.get('version') != current['version']:
        raise error('Le relevé a changé. Relisez-le avant de continuer.', 409)
    saved = store.setdefault((month, user_id), {'statut': 'brouillon', 'ajustements': []})
    if operation in ('adjust', 'remove_adjustment') and current['statut'] != 'brouillon':
        raise error('Relevé validé : ses montants ne changent plus.', 409)
    if operation == 'adjust':
        text = str(params.get('amount') or '').replace(' ', '').replace(',', '.')
        try:
            value = round(float(text), 2)
        except ValueError:
            raise error('Montant : montant invalide (deux décimales au plus).', 422)
        if not (0 < value <= 1000000):
            raise error('Montant : le montant doit être compris entre 0,01 et 1 000 000 MAD.', 422)
        if not (params.get('reason') or '').strip():
            raise error('Motif : indiquez la raison.', 422)
        saved['ajustements'] = saved.get('ajustements', []) + [{'id': uuid.uuid4().hex[:16], 'type': params.get('type'), 'montant': amount(value),
                                                                 'motif': params['reason'].strip(), 'par': 'Admin Test', 'le': ''}]
    elif operation == 'remove_adjustment':
        saved['ajustements'] = [row for row in saved.get('ajustements', []) if row['id'] != params.get('adjustment')]
    elif operation == 'approve':
        if current['blocages']:
            raise error('Validation impossible : contrat à renseigner dans la fiche employé.', 422)
        saved.update({'statut': 'valide', 'voyages': [dict(row, statut='definitif', en_attente_a_la_validation=row['statut'] == 'en_attente') for row in current['voyages']],
                      'validation': {'le': '2027-04-02T09:00:00+00:00', 'par': 'Admin Test'}})
    elif operation == 'pay':
        if current['statut'] != 'valide':
            raise error('Validez le relevé avant de le marquer payé.', 409)
        if not (params.get('reference') or '').strip() or not params.get('date'):
            raise error('Référence du virement : obligatoire.', 422)
        saved.update({'statut': 'paye', 'paiement': {'date': params['date'], 'reference': params['reference'].strip(), 'le': '', 'par': 'Admin Test'}})
    handler.send_json(build(store, month, user_id))
    return True
