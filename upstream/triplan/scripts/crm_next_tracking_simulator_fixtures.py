"""In-memory « Simulateur de tracking » (#667) for the loopback CRM Next preview. Synthetic data only.

Shapes follow the classic actions the page calls unchanged: tracking_diagnostics (TrackingDiagnostics::snapshot →
nodes: key, label, icon, status, detail) and tracking_simulate (TrackingDiagnostics::simulate → steps: label,
status, detail), with the server's own wording. Nothing is sent anywhere: the Meta and TikTok steps are canned
answers; since #1324 the server sends nothing to Meta (two configuration checks) and TikTok a Lead only with its test
event code. The nodes cover active, warning and idle; the steps ok, error and idle (a run no longer has a
« warning » step that fits; the page's Jest test covers that state). An empty utm_source becomes « simulation », as on the server; utm_source « panne » answers a server
error, to exercise the uncertain result. Each simulation refreshes the visits counter shown by the next snapshot.
"""


NODE_ORDER = ('source', 'cookies', 'visit', 'ga4', 'lead', 'capi_meta', 'capi_tiktok', 'spend', 'cpl')


def seed(state):
    if 'tracking_simulator' not in state:
        state['tracking_simulator'] = {'visitors': 412, 'views': 1386, 'runs': 0}
    return state['tracking_simulator']


def snapshot(store):
    return {'nodes': [
        {'key': 'source', 'label': 'Source & UTM', 'icon': 'fa-solid fa-bullseye', 'status': 'active', 'detail': '14 sources UTM detectees (30j)'},
        {'key': 'cookies', 'label': "Cookies d'attribution", 'icon': 'fa-solid fa-cookie-bite', 'status': 'active',
         'detail': 'utm_*, fbclid, gclid, ttclid (30j) + first-touch (90j)'},
        {'key': 'visit', 'label': 'Visite (beacon)', 'icon': 'fa-solid fa-eye', 'status': 'active',
         'detail': '%d visiteurs · %d vues (7j)' % (store['visitors'], store['views'])},
        {'key': 'ga4', 'label': 'Google Analytics (GA4)', 'icon': 'fa-brands fa-google', 'status': 'active', 'detail': 'Flux G-••••••AB'},
        {'key': 'lead', 'label': 'Lead + attribution', 'icon': 'fa-solid fa-user-plus', 'status': 'active', 'detail': '68% des leads avec une source (30j)'},
        {'key': 'capi_meta', 'label': 'CAPI Meta', 'icon': 'fa-brands fa-meta', 'status': 'active', 'detail': 'Pixel 12••••••••••89'},
        {'key': 'capi_tiktok', 'label': 'CAPI TikTok', 'icon': 'fa-brands fa-tiktok', 'status': 'warning', 'detail': 'Non configure'},
        {'key': 'spend', 'label': 'Depense pub (Meta API)', 'icon': 'fa-solid fa-sack-dollar', 'status': 'active',
         'detail': 'API OK · 238 lignes · sync 2026-12-14 06:00:12'},
        {'key': 'cpl', 'label': 'Cout par lead', 'icon': 'fa-solid fa-coins', 'status': 'idle', 'detail': 'En attente de depense'},
    ]}


def simulate(store, source, campaign):
    store['runs'] += 1
    store['visitors'] += 1
    store['views'] += 1
    source = source or 'simulation'
    return {'steps': [
        {'label': 'Capture source & UTM', 'status': 'ok', 'detail': 'utm_source=' + source + (', utm_campaign=' + campaign if campaign else '')},
        {'label': "Cookies d'attribution", 'status': 'ok',
         'detail': 'triplan_utm_* (dont utm_id), fbclid, gclid, gbraid, wbraid, ttclid posés (last-touch 30j remplacé en entier à chaque lien de campagne, '
                   'first-touch 90j), triplan_landing et triplan_referrer (page et site d’arrivée, #691)'},
        {'label': 'Visite enregistree (beacon)', 'status': 'ok', 'detail': 'Ecriture + lecture OK (ligne de test nettoyee)'},
        {'label': 'Lead + attribution persistee', 'status': 'ok', 'detail': 'lead_utm_source / _campaign / _medium / _content / _term / _fbclid / _gclid'},
        {'label': 'CAPI Meta · Pixel', 'status': 'ok', 'detail': 'Pixel 1234567890123489 renseigné · aucun événement envoyé à Meta'},
        {'label': 'CAPI Meta · Jeton', 'status': 'idle', 'detail': 'Jeton CAPI absent (Clés API)'},
        {'label': 'CAPI TikTok · Lead', 'status': 'error', 'detail': 'Reseau: TikTok Events API is not configured.'},
        {'label': 'Cout par lead (30j)', 'status': 'idle', 'detail': 'Aucune depense enregistree sur 30j'},
    ]}


def handle(handler, params, state):
    action = params.get('action')
    if action not in ('tracking_diagnostics', 'tracking_simulate'):
        return False
    store = seed(state)
    error = state['PreviewError']
    if handler.command != 'POST':
        raise error('Action inconnue.', 400)
    if action == 'tracking_diagnostics':
        handler.send_json(snapshot(store))
        return True
    source, campaign = str(params.get('utm_source') or '').strip(), str(params.get('utm_campaign') or '').strip()
    if source == 'panne':
        raise error('Erreur serveur.', 500)
    handler.send_json(simulate(store, source, campaign))
    return True
