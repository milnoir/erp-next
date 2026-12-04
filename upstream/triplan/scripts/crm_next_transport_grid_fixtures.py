"""Synthetic transport price grid for the local CRM Next preview (#871).

Shapes follow TransportPriceGrid::data() and ::save(); the real server validates every write.
In-memory only; a restart discards every change.
"""
from copy import deepcopy
from datetime import datetime, timezone
import json

STANDARD = [8, 17, 20, 30, 40, 50, 54]


def grid():
    return {
        # Budgets per capacity (#890): Agafay 20 places at 5 000 MAD puts the 5 600 rate in red.
        'destinations': [{'id': 10, 'name': 'Test — Agafay', 'status': 'publish', 'budgets': {'20': '5000'}}, {'id': 11, 'name': 'Test — Merzouga', 'status': 'publish'},
                         {'id': 12, 'name': 'Test — Chefchaouen', 'status': 'draft'}, {'id': 13, 'name': 'Test — Essaouira', 'status': 'publish'}],
        'providers': [
            {'id': 1, 'name': 'Test Transport Atlas', 'formula': 'product', 'editable': True, 'amount': '', 'perPerson': False,
             'capacities': [17, 20, 30], 'applies': [10, 11, 13], 'prices': {'10': {'17': '5100', '20': '5600'}, '11': {'30': '9800'}},
             'priceDates': {'10': {'17': '2026-11-18T09:30:00Z', '20': '2026-10-15T13:32:53Z'}, '11': {'30': '2026-12-01T16:05:00Z'}}},
            {'id': 2, 'name': 'Test Cars Sud', 'formula': 'fixed', 'editable': False, 'amount': '4600', 'perPerson': False,
             'capacities': [20], 'applies': [10, 11, 12, 13], 'prices': {}, 'priceDates': {}},
            {'id': 3, 'name': 'Test Minibus Nord', 'formula': 'none', 'editable': True, 'amount': '', 'perPerson': False,
             'capacities': [], 'applies': [12, 13], 'prices': {}, 'priceDates': {}},
            {'id': 4, 'name': 'Test Navette par personne', 'formula': 'product', 'editable': True, 'amount': '', 'perPerson': True,
             'capacities': [8, 17], 'applies': [10, 12], 'prices': {'10': {'8': '350.50'}}, 'priceDates': {}},
        ],
    }


def data(store):
    result = deepcopy(store)
    capacities = set(STANDARD)
    for provider in result['providers']:
        capacities.update(provider['capacities'])
    result['capacities'] = sorted(capacities)
    # The preview account is an administrator: the Budget line (#900) is editable.
    result['budgetEditable'] = True
    return result


def amount(value):
    if value in ('', None):
        return ''
    number = float(value)
    if number < 0 or number > 999999999:
        raise ValueError('Montant invalide.')
    return ('%.2f' % number).rstrip('0').rstrip('.')


def applicability(handler, cell, store, error):
    """Mirrors TransportPriceGrid::setApplicability(): saved rates are kept (#870)."""
    if not isinstance(cell, dict) or not isinstance(cell.get('applies'), bool) or not isinstance(cell.get('expected'), bool):
        raise error('Modification invalide.')
    provider = next((row for row in store['providers'] if row['id'] == int(cell.get('provider') or 0)), None)
    destination = int(cell.get('destination') or 0)
    if not provider or destination not in [row['id'] for row in store['destinations']]:
        raise error('Prestataire invalide.')
    # Test — Essaouira (13) simulates a refusal to exercise the inline alert.
    if destination == 13:
        raise error('Échec simulé du test local.', 409)
    if (destination in provider['applies']) != cell['expected']:
        raise error('L’applicabilité a changé entre-temps. Le tableau a été actualisé.', 409)
    if cell['applies'] and destination not in provider['applies']:
        provider['applies'].append(destination)
    elif not cell['applies'] and destination in provider['applies']:
        provider['applies'].remove(destination)
    handler.send_json({'provider': deepcopy(provider)})
    return True


def budget(handler, cell, store, error):
    """Mirrors TransportPriceGrid's operation=budget (#900): one capacity of one destination."""
    if not isinstance(cell, dict):
        raise error('Modification invalide.')
    destination = next((row for row in store['destinations'] if row['id'] == int(cell.get('destination') or 0)), None)
    capacity = int(cell.get('capacity') or 0)
    if not destination or capacity <= 0:
        raise error('Destination invalide.')
    try:
        value = amount(cell.get('budget'))
    except (TypeError, ValueError):
        raise error('Montant invalide.')
    budgets = destination.setdefault('budgets', {})
    if budgets.get(str(capacity), '') != amount(cell.get('expected')):
        raise error('Ce budget a changé entre-temps. Le tableau a été actualisé.', 409)
    if value == '':
        budgets.pop(str(capacity), None)
    else:
        budgets[str(capacity)] = value
    handler.send_json({'destination': {'id': destination['id'], 'budgets': deepcopy(budgets)}})
    return True


def handle(handler, params, stores):
    if params.get('action') != 'triplan_transport_price_grid':
        return False
    error = stores['PreviewError']
    store = stores.setdefault('TRANSPORT_GRID', grid())
    operation = params.get('operation', 'read')
    if operation == 'read':
        handler.send_json(data(store))
        return True
    if operation not in ('save', 'applicability', 'budget') or handler.command != 'POST':
        raise error('Opération invalide.')
    cell = json.loads(params.get('input') or 'null')
    if operation == 'applicability':
        return applicability(handler, cell, store, error)
    if operation == 'budget':
        return budget(handler, cell, store, error)
    if not isinstance(cell, dict) or not isinstance(cell.get('expected'), dict):
        raise error('Modification invalide.')
    provider = next((row for row in store['providers'] if row['id'] == int(cell.get('provider') or 0)), None)
    destination, capacity = int(cell.get('destination') or 0), int(cell.get('capacity') or 0)
    if not provider or capacity <= 0:
        raise error('Prestataire invalide.')
    # 999999 simulates a server refusal to exercise « Reprendre ».
    if str(cell.get('price')) == '999999':
        raise error('Échec simulé du test local.', 409)
    if destination not in provider['applies']:
        raise error('Ce transporteur n’est plus applicable à cette destination. Le tableau a été actualisé.', 409)
    if not provider['editable']:
        raise error('Ce transporteur a un tarif fixe ou conditionnel : modifiez-le dans sa fiche.', 409)
    try:
        price = amount(cell.get('price'))
    except (TypeError, ValueError):
        raise error('Montant invalide.')
    offered = capacity in provider['capacities']
    before = provider['prices'].get(str(destination), {}).get(str(capacity), '')
    if (cell['expected'].get('offered') and not offered) or before != amount(cell['expected'].get('price')):
        raise error('Ce tarif a changé entre-temps. Le tableau a été actualisé.', 409)
    if not offered and (not cell.get('addCapacity') or price == ''):
        raise error('Saisissez un prix pour ajouter cette capacité.')
    if provider['formula'] == 'none':
        provider['formula'] = 'product'
    if not offered:
        provider['capacities'].append(capacity)
    prices = provider['prices'].setdefault(str(destination), {})
    # Like TransportPriceGrid (#877): a save dates the saved cell; an emptied cell loses its date.
    dates = provider.setdefault('priceDates', {}).setdefault(str(destination), {})
    if price == '':
        prices.pop(str(capacity), None)
        dates.pop(str(capacity), None)
    else:
        prices[str(capacity)] = price
        dates[str(capacity)] = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    if not prices:
        provider['prices'].pop(str(destination), None)
    if not dates:
        provider['priceDates'].pop(str(destination), None)
    handler.send_json({'provider': deepcopy(provider)})
    return True
