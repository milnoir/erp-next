"""In-memory « RH › Paie des salariés » (#1375) for the loopback CRM Next preview. Synthetic data only: fictitious people and
INVENTED round rates (10 %, 1 %, 20 % above 5,000). None is a real rate, ceiling or bracket: the settings ship empty and the
real values come from the accountant.

Shapes follow Payroll and PayrollSettings through triplan_next_payroll. The gross-to-net here is a small copy for the
interface only (rates on the full gross); the PHPUnit tests check the calculation. February 2027 is before the first settings;
March 2027 has incomplete settings; April 2027 has complete ones, dated 1 April. Once Karim's April is approved his salary
reads as changed (#1568), so the gap and the reopening show.
"""
import copy
import hashlib
import json
import uuid

ITEMS = {'salaire': 'Salaire de base', 'primes': 'Primes', 'commission': 'Commission sur les extras'}
CONTRIBUTIONS = {'cnss': 'CNSS', 'amo': 'AMO'}
LEVIES = dict(CONTRIBUTIONS, ir='Impôt sur le revenu')
STEPS = {'cotisations': 'Chaque cotisation', 'deductions': 'Chaque déduction avant impôt', 'base': 'Base de l’impôt', 'impot': 'Impôt', 'net': 'Net à payer'}
CHOICES = {'cotisations': CONTRIBUTIONS, 'elements': ITEMS, 'prelevements': LEVIES,
           'plafonds': {'aucun': 'Sans plafond', 'assiette': 'Sur le salaire pris en compte', 'montant': 'Sur le montant obtenu'},
           'bases': {'brut': 'Brut soumis à l’impôt', 'apres_cotisations': 'Brut soumis à l’impôt moins les cotisations retirées'},
           'methodes': {'tranches': 'Chaque tranche à son propre taux', 'somme': 'Taux de la tranche atteinte, moins une somme à déduire'},
           'arrondis': STEPS, 'modes': {'centime': 'Au centime le plus proche', 'dirham': 'Au dirham le plus proche', 'dirham_sup': 'Au dirham supérieur', 'dirham_inf': 'Au dirham inférieur'}}
PEOPLE = {
    9103: ('Karim Test', 'cdi', 'Commercial', '10000.00', '007780000123456789012345', []),
    9104: ('Omar Test', 'cdi', 'Accompagnateur Team', '5000.00', '', [
        {'edition_id': 9301, 'nom': 'Salma Test, Omar Test - Merzouga', 'destination': 'Merzouga & Erg Chebbi', 'prive': False, 'date_depart': '2027-04-02', 'date_retour': '2027-04-04',
         'commission': '100.00', 'taux': '10.00', 'marge': '2000.00', 'parts': 2, 'sans_prix_achat': 1, 'statut': 'en_attente'}]),
    9109: ('Hiba Test', 'stage', 'Stagiaire', None, '', []),
}


def blank():
    return {'cotisations': {code: {'taux': '', 'plafond_type': '', 'plafond': '', 'deductible': ''} for code in CONTRIBUTIONS},
            'assiettes': {item: {levy: '' for levy in LEVIES} for item in ITEMS}, 'deductions': {'mode': '', 'lignes': []},
            'bareme': {'methode': '', 'tranches': []}, 'arrondis': {step: '' for step in STEPS}}


def example():
    return {'cotisations': {'cnss': {'taux': '10', 'plafond_type': 'assiette', 'plafond': '2000.00', 'deductible': 'oui'}, 'amo': {'taux': '1', 'plafond_type': 'aucun', 'plafond': '', 'deductible': 'oui'}},
            'assiettes': {item: {levy: 'oui' for levy in LEVIES} for item in ITEMS}, 'deductions': {'mode': 'aucune', 'lignes': []},
            'bareme': {'methode': 'tranches', 'tranches': [{'jusqua': '5000.00', 'taux': '0', 'somme': ''}, {'jusqua': '', 'taux': '20', 'somme': ''}]},
            'arrondis': {step: 'centime' for step in STEPS}}


def seed(state):
    if 'payroll' not in state:
        partial = example()
        partial['cotisations']['amo']['taux'] = ''
        partial['arrondis']['net'] = ''
        state['payroll'] = {'people': {}, 'settings': [dict(partial, id='mars', debut='2027-03-01'), dict(example(), id='avril', debut='2027-04-01')]}
    return state['payroll']


def missing(version):
    names = ['%s : taux' % label for code, label in CONTRIBUTIONS.items() if version['cotisations'][code]['taux'] == '']
    names += ['%s : plafond' % label for code, label in CONTRIBUTIONS.items() if not version['cotisations'][code]['plafond_type']]
    names += ['%s : compte ou non pour %s' % (label, name) for item, label in ITEMS.items() for levy, name in LEVIES.items() if not version['assiettes'][item][levy]]
    names += [] if version['deductions']['mode'] else ['Déductions avant impôt : aucune, ou leur liste']
    names += [] if version['bareme']['methode'] else ['Barème de l’impôt : méthode']
    names += [] if version['bareme']['tranches'] else ['Barème de l’impôt : tranches']
    return names + ['Arrondi : ' + label.lower() for step, label in STEPS.items() if not version['arrondis'][step]]


def in_force(store, month):
    rows = [row for row in store['settings'] if row['debut'] <= month + '-31']
    return max(rows, key=lambda row: row['debut']) if rows else None


def signed(store, identifier):
    return any(row['id'] == identifier and row.get('accord') for row in store['settings'])


def mine(store, user_id=9103):
    """« Ma paie » (#1376): Karim's months with a payslip."""
    rows = []
    for (month, person), saved in sorted(store['people'].items(), reverse=True):
        if person != user_id or saved.get('statut') != 'paye' or not signed(store, saved['copie']['reglages']['id']):
            continue
        amounts, payment = saved['copie']['montants'], saved.get('paiement')
        rows.append({'mois': month, 'statut': saved['statut'], 'brut': amounts['brut'], 'cotisations': saved['copie']['calcul']['total_cotisations'], 'impot': amounts['impot'], 'net': amounts['net'],
                     'valide_le': saved['validation']['le'][:10], 'paiement': {'date': payment['date'], 'reference': payment['reference']} if payment else None, 'url': '#bulletin-%s' % month})
    return rows


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode('utf-8')).hexdigest()


def amount(value):
    return '%.2f' % value


def build(store, month, user_id):
    name, contract, job, salary, rib, trips = PEOPLE[user_id]
    saved = store['people'].get((month, user_id), {})
    status = saved.get('statut', 'brouillon')
    if status != 'brouillon':
        row = copy.deepcopy(saved['copie'])
    else:
        trips = copy.deepcopy(trips) if month == '2027-04' else []
        bonus = sum(float(item['montant']) for item in saved.get('primes', []))
        commission = sum(float(trip['commission']) for trip in trips)
        amounts = {'salaire': salary, 'primes': amount(bonus), 'commission': amount(commission), 'brut': None, 'cnss': None, 'amo': None, 'impot': None, 'net': None}
        settings, steps = in_force(store, month), None
        gaps = missing(settings) if settings else []
        blockers = ([] if salary else ['salaire_manquant']) + (['reglages_absents'] if not settings else ['reglages_incomplets'] if gaps else [])
        if salary:
            gross = float(salary) + bonus + commission
            amounts['brut'] = amount(gross)
            if settings and not gaps:
                cnss, amo = min(gross, 2000) * .10, gross * .01
                base = gross - cnss - amo
                tax = max(0, base - 5000) * .20
                amounts.update({'cnss': amount(cnss), 'amo': amount(amo), 'impot': amount(tax), 'net': amount(base - tax)})
                steps = {'cotisations': [{'code': 'cnss', 'libelle': 'CNSS', 'assiette': amount(min(gross, 2000)), 'taux': '10', 'montant': amount(cnss), 'deductible': True},
                                         {'code': 'amo', 'libelle': 'AMO', 'assiette': amount(gross), 'taux': '1', 'montant': amount(amo), 'deductible': True}],
                         'total_cotisations': amount(cnss + amo), 'brut_imposable': amount(gross), 'cotisations_retirees': amount(cnss + amo), 'deductions': [], 'base_imposable': amount(base), 'impot': amount(tax), 'net': amount(base - tax)}
        row = {'user_id': user_id, 'nom': name, 'mois': month, 'contrat': contract, 'poste': job, 'voyages': trips, 'montants': amounts, 'calcul': steps,
               'reglages': {'id': settings['id'], 'debut': settings['debut'], 'manquants': gaps} if settings else None, 'blocages': blockers}
    if row['reglages']:
        row['reglages'] = dict(row['reglages'], approuves=signed(store, row['reglages']['id']))
    row.update({'statut': status, 'primes': saved.get('primes', []), 'ecart': None, 'ecart_salaire': '500.00' if status == 'valide' and user_id == 9103 else None, 'reouvertures': saved.get('reouvertures', []), 'validation': saved.get('validation'), 'paiement': saved.get('paiement'), 'soi': False,
                'actions': {'modifier': status == 'brouillon', 'valider': status == 'brouillon' and not row['blocages'], 'payer': status == 'valide', 'rouvrir': status == 'valide'}})
    specimen = not (row['reglages'] or {}).get('approuves')
    payslip = status != 'brouillon' or (specimen and not row['blocages'])
    return dict(row, rib=rib, cnss_manquant=user_id != 9103, conges_sans_solde=2.5 if user_id == 9103 else 0, bulletin='#bulletin-%s-%s' % (month, user_id) if payslip else None, bulletin_specimen=specimen, version=digest([saved, row['montants'], row['reglages']]))


def month_view(store, month):
    rows = [{key: value for key, value in build(store, month, user_id).items() if key not in ('rib', 'cnss_manquant', 'bulletin', 'bulletin_specimen')} for user_id in sorted(PEOPLE, key=lambda user_id: PEOPLE[user_id][0])]
    count = lambda status: sum(1 for row in rows if row['statut'] == status)
    net = lambda status: amount(sum(float(row['montants']['net']) for row in rows if row['statut'] == status))
    totals = {key: None if any(row['montants'][key] is None for row in rows) else amount(sum(float(row['montants'][key]) for row in rows)) for key in rows[0]['montants']}
    settings = in_force(store, month)
    return {'mois': month, 'salaries': rows, 'totaux': dict(totals, salaries=len(rows), a_valider=count('brouillon'), valides=count('valide'), payes=count('paye'), a_payer=net('valide'), paye=net('paye')),
            'reglages': {'id': settings['id'], 'debut': settings['debut'], 'manquants': missing(settings), 'approuves': signed(store, settings['id'])} if settings else None,
            'a_verifier': [{'user_id': 9110, 'nom': 'Nour Test', 'raison': 'contrat_manquant'}]}


def used(store):
    months = {}
    for (month, _), saved in store['people'].items():
        if saved.get('statut', 'brouillon') != 'brouillon':
            months.setdefault(saved['copie']['reglages']['id'], set()).add(month)
    return months


def context(store):
    months = used(store)
    rows = sorted(store['settings'], key=lambda row: row['debut'])
    return {'versions': [dict(row, manquants=missing(row), mois_valides=sorted(months.get(row['id'], ())), modifie_le='', modifie_par='Admin Test', accord=row.get('accord'), mois_test=[row['debut'][:7]]) for row in rows],
            'vide': blank(), 'choix': CHOICES, 'peut_noter_accord': True, 'version': digest(rows)}


def handle(handler, params, state):
    if params.get('action') != 'triplan_next_payroll':
        return False
    store, error, operation, month = seed(state), state['PreviewError'], params.get('operation'), params.get('month') or ''
    if operation in ('month', 'settings'):
        handler.send_json(month_view(store, month) if operation == 'month' else context(store))
        return True
    if operation in ('sign_off', 'withdraw_sign_off'):
        if params.get('version') != context(store)['version']:
            raise error('Les réglages ont changé. Rechargez-les avant d’enregistrer.', 409)
        if operation == 'sign_off' and not (params.get('accountant') or '').strip():
            raise error('Comptable : indiquez son nom.', 422)
        if operation == 'sign_off' and not (params.get('date') and month):
            raise error('Date de l’accord : indiquez une date valide.' if not params.get('date') else 'Mois de test : choisissez un mois qui utilise ces réglages.', 422)
        accord = {'comptable': params['accountant'].strip(), 'date': params['date'], 'mois_test': month, 'par': 'Admin Test'} if operation == 'sign_off' else None
        store['settings'] = [dict(row, accord=accord) if row['id'] == params.get('id') else row for row in store['settings']]
        handler.send_json(context(store))
        return True
    if operation in ('save_settings', 'delete_settings'):
        if params.get('version') != context(store)['version']:
            raise error('Les réglages ont changé. Rechargez-les avant d’enregistrer.', 409)
        identifier = params.get('id') or uuid.uuid4().hex[:16]
        if used(store).get(identifier):
            raise error('Une paie validée utilise ces réglages : ils ne changent plus.', 409)
        kept = [row for row in store['settings'] if row['id'] != identifier]
        if operation == 'save_settings':
            if not params.get('start'):
                raise error('Date de début : indiquez une date valide.', 422)
            if any(row['debut'] == params['start'] for row in kept):
                raise error('Des réglages commencent déjà à cette date.', 422)
            kept.append(dict(json.loads(params['values']), id=identifier, debut=params['start']))
        store['settings'] = kept
        handler.send_json(context(store))
        return True
    user_id = int(params.get('user_id') or 0)
    if user_id not in PEOPLE:
        raise error('Pas de paie à cette personne pour ce mois.', 404)
    current = build(store, month, user_id)
    if operation == 'read':
        handler.send_json(current)
        return True
    if operation not in ('bonus', 'remove_bonus', 'approve', 'reopen', 'pay'):
        raise error('Opération inconnue.', 422)
    if params.get('version') != current['version']:
        raise error('La paie a changé. Relisez-la avant de continuer.', 409)
    saved = store['people'].setdefault((month, user_id), {'statut': 'brouillon', 'primes': []})
    if operation == 'bonus':
        try:
            value = float(str(params.get('amount') or '').replace(' ', '').replace(',', '.'))
        except ValueError:
            raise error('Montant : saisissez un montant.', 422)
        if not (params.get('reason') or '').strip():
            raise error('Motif : indiquez la raison de la prime.', 422)
        saved['primes'] = saved['primes'] + [{'id': uuid.uuid4().hex[:16], 'montant': amount(value), 'motif': params['reason'].strip(), 'par': 'Admin Test'}]
    elif operation == 'remove_bonus':
        saved['primes'] = [row for row in saved['primes'] if row['id'] != params.get('bonus')]
    elif operation == 'approve':
        if current['blocages']:
            raise error('Validation impossible : réglages ou fiche à compléter.', 422)
        keep = {key: current[key] for key in ('user_id', 'nom', 'mois', 'contrat', 'poste', 'voyages', 'montants', 'calcul', 'reglages', 'blocages')}
        keep['voyages'] = [dict(trip, statut='definitif', en_attente_a_la_validation=trip['statut'] == 'en_attente') for trip in keep['voyages']]
        saved.update({'statut': 'valide', 'copie': keep, 'validation': {'le': '2027-05-02T09:00:00+00:00', 'par': 'Admin Test'}})
    elif operation == 'reopen':
        if not (params.get('reason') or '').strip():
            raise error('Motif : indiquez pourquoi rouvrir cette paie.', 422)
        saved.update({'statut': 'brouillon', 'reouvertures': saved.get('reouvertures', []) + [{'motif': params['reason'].strip(), 'le': '2027-05-03T09:00:00+00:00', 'par': 'Admin Test', 'net': current['montants']['net']}]})
        saved.pop('validation')
    else:
        if not (params.get('reference') or '').strip() or not params.get('date'):
            raise error('Référence du virement : obligatoire.', 422)
        saved.update({'statut': 'paye', 'paiement': {'date': params['date'], 'reference': params['reference'].strip(), 'par': 'Admin Test'}})
    handler.send_json(build(store, month, user_id))
    return True
