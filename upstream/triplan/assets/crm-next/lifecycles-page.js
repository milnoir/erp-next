/* « Cycles de vie et workflows » (#664): the classic /CRM/lifecycle-workflows page for one lead type at a time.
   « Cycle de vie » renames and orders the four advance (payment) states and the lead statuses (active, pipeline,
   filters, lead panel; custom statuses added or removed while unused). « Workflows » switches the built-in automations
   of the type and edits its own workflows (diagram, inspector, simulation without effect). « Journal » follows the
   workflow runs and stops the waiting ones. Every change goes into one draft document: « Enregistrer le brouillon »
   keeps it without effect, « Publier » (« Appliquer à staging » on staging) makes it the journey of new events,
   « Reprendre la version publiée » puts the published one back in the draft. Reads go through triplan_next_lifecycles;
   saves, simulation, the journal and stopping a run through the classic triplan_journey, so only administrators save,
   as on the classic page. ?type= opens a lead type and ?tab= a tab, and both follow. */
(() => {
  'use strict';
  const ACTION = 'triplan_next_lifecycles', JOURNEY = 'triplan_journey';
  const TABS = [['lifecycle', 'Cycle de vie', 'arrows-spin'], ['workflows', 'Workflows', 'diagram-project'], ['history', 'Journal', 'clock-rotate-left']];
  const PAYMENT = {paid:'Paiement reçu', unpaid:'Paiement en attente', refunded:'Paiement remboursé', pending_validation:'Justificatif à valider (automatique)'};
  const FLAGS = [['enabled', 'Actif'], ['show_in_pipeline', 'Pipeline'], ['show_in_filters', 'Filtres'], ['show_in_editor', 'Panneau du lead']];
  const STAGES = [['Création', ['lead_notification', 'sheets_creation', 'tracking_lead', 'email_booking']], ['Paiement & suivi', ['email_payment', 'email_refund', 'email_hold', 'tracking_purchase']],
    ['Déroulement', ['lifecycle_start', 'lifecycle_end']], ['Évaluation', ['evaluation', 'email_evaluation', 'whatsapp_evaluation', 'whatsapp_reminder']]];
  const RUNS = {queued:['En file', 'is-wait', 'hourglass-half'], waiting:['En attente', 'is-wait', 'clock'], running:['En cours', 'is-info', 'circle-play'],
    completed:['Terminé', 'is-ok', 'circle-check'], canceled:['Arrêté', 'is-none', 'circle-stop'], needs_review:['À vérifier', 'is-danger', 'triangle-exclamation']};
  const PAGE = 50; // JourneyPage::history gives the runs fifty at a time (WorkflowRunStore::recent).
  const KINDS = {trigger:['Déclencheur', 'play'], condition:['Condition', 'code-branch'], delay:['Délai', 'clock'], action:['Action', 'bolt']};
  const ADD = [['condition', 'Condition', 'code-branch'], ['delay', 'Délai', 'clock'], ['action', 'Action', 'bolt']];
  // The diagram's cards have one size; connections leave from the right side (« Oui » above « Non ») and arrive left.
  const CARD = {w:230, h:96, pad:40}, PORT_Y = {next:48, yes:30, no:66}, ZOOM = {min:0.3, max:1.4, step:0.1};
  const position = value => Math.max(-20000, Math.min(20000, Math.round(value))); // WorkflowDefinition::position
  const NODE_DEFAULTS = {condition:() => ({field:'evaluation_status', operator:'equals', value:'pending'}), delay:() => ({minutes:1440}),
    action:() => ({action:'add_note', value:'Suivi commercial à effectuer.'})};
  const ACTION_VALUES = {set_status:'new', add_note:'Suivi commercial à effectuer.', open_evaluation:'pending', send_email:'booking_customer', send_whatsapp:'first'};
  const WHATSAPP = {first:'Premier modèle du type de lead', reminder:'Modèle de rappel du type de lead'};
  // As on the classic page: an output reaches one step, never the trigger, and never comes back to where it started.
  function canConnect(nodes, from, to, port) {
    const source = nodes.find(node => node.id === from), target = nodes.find(node => node.id === to);
    if (!source || !target || target.kind === 'trigger' || from === to) return false;
    if (!(source.kind === 'condition' ? ['yes', 'no'] : ['next']).includes(port)) return false;
    const seen = new Set();
    const reaches = id => { if (id === from) return true; if (seen.has(id)) return false; seen.add(id); return Object.values(nodes.find(node => node.id === id)?.next || {}).some(reaches); };
    return !reaches(to);
  }
  // Empty PHP maps arrive as arrays: a step's exits and data must be objects before they are edited.
  function normalize(value) {
    ['states', 'payment_states', 'workflows'].forEach(key => { if (!Array.isArray(value[key])) value[key] = []; });
    if (!value.native || typeof value.native !== 'object' || Array.isArray(value.native)) value.native = {};
    value.workflows.forEach(item => {
      if (!Array.isArray(item.statuses)) item.statuses = [];
      item.nodes = Array.isArray(item.nodes) ? item.nodes : [];
      item.nodes.forEach(node => { node.next = Object.assign({}, node.next); node.data = Object.assign({}, node.data); node.x = Number(node.x) || 0; node.y = Number(node.y) || 0; });
    });
    return value;
  }
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = (name, family = 'solid') => '<i class="fa-'+family+' fa-'+name+'" aria-hidden="true"></i>';
  const safe = value => { if (!value) return ''; try { const url = new URL(value, location.href); return /^https?:$/.test(url.protocol) ? url.href : ''; } catch { return ''; } };
  const clone = value => JSON.parse(JSON.stringify(value));
  const numbers = new Intl.NumberFormat('fr-FR');
  const when = seconds => new Date(seconds * 1000).toLocaleString('fr-FR', {dateStyle:'short', timeStyle:'short'});
  // The same document whatever the order of its keys: drafts and publications come from the same validation.
  const canonical = value => Array.isArray(value) ? '['+value.map(canonical).join(',')+']'
    : value && typeof value === 'object' ? '{'+Object.keys(value).sort().map(key => JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}' : JSON.stringify(value);
  const same = (a, b) => canonical(a) === canonical(b);
  const uid = () => (globalThis.crypto?.randomUUID?.() || Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2)).replace(/-/g, '').slice(0, 16);
  const MESSAGES = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Cycles de vie indisponibles. Réessayez.', invalid:'Cycles de vie indisponibles. Réessayez.',
    failed:'Action impossible. Réessayez.', uncertain:'Résultat de l’enregistrement inconnu. Rechargez le parcours avant de poursuivre.'};

  // Every request goes through the shared transport; a save is a write, so an unknown result is said as such.
  const call = (action, fields, signal, write = false) => window.CrmNextTransport.read(action, fields, signal, 'POST', {object:true, write, messages:MESSAGES});

  function mount(host, options = {}) {
    const read = options.request || ((fields, signal) => call(ACTION, {operation:'read', ...fields}, signal));
    const journey = options.journey || ((operation, fields, signal, write) => call(JOURNEY, {operation, ...fields}, signal, write));
    const confirm = options.confirm || (spec => window.CrmConfirm?.open(spec) ?? Promise.resolve(false));
    const base = (window.TriplanNextConfig?.baseUrl || '/CRM/');
    const events = new AbortController(), on = (type, handler) => host.addEventListener(type, handler, {signal:events.signal});
    let tab = TABS.some(([key]) => key === options.tab) ? options.tab : 'lifecycle', type = String(options.type || '');
    let data = null, doc = null, failure = '', dirty = false, saving = '', dead = false, reading = null, feedback = {text:'', tone:'', reload:false};
    const log = {runs:[], more:false, lead:'', loading:false, error:'', loaded:false, controller:null};
    const flowState = {id:'', node:'', zoom:1, open:false, status:'', tone:''}, sim = {lead:'', trace:[], message:'', error:'', running:false};
    let gesture = null, suppress = false;
    const q = selector => host.querySelector(selector);
    // CRM Next replaces a select with its own dropdown just after it is drawn: focus whichever is shown.
    const focusOn = node => {
      if (node?.tagName !== 'SELECT') return void node?.focus();
      setTimeout(() => { if (node.isConnected) ((node.classList.contains('choice-native-hidden') && node.parentElement.querySelector('.choice-control .dropdown-toggle')) || node).focus(); }, 0);
    };
    const canEdit = () => !!data?.canEdit;
    const locked = () => !canEdit() || !!saving;
    const published = () => data.journey.published;
    const states = () => doc.states.slice().sort((a, b) => a.order - b.order);
    const payments = () => doc.payment_states.slice().sort((a, b) => a.order - b.order);
    const count = slug => Number(data.counts?.[slug] || 0);
    const label = key => (data.native || []).find(item => item.key === key)?.label || key;

    // ——— Status line and header actions ———
    function versionText() {
      const value = data.journey.published_at;
      return value ? 'Publié le '+when(value) : 'Parcours actuel · aucune publication';
    }
    function draftText() {
      if (dirty) return 'Modifications non enregistrées';
      return same(data.journey.draft, published()) ? 'À jour avec la version publiée' : 'Brouillon enregistré · non publié';
    }
    function say(text, tone = '', reload = false) {
      feedback = {text, tone, reload};
      const node = q('[data-lc-feedback]');
      if (!node) return;
      node.dataset.tone = tone;
      node.innerHTML = esc(text)+(reload ? ' <button type="button" class="button compact" data-lc-reload>'+icon('arrows-rotate')+'Recharger le parcours</button>' : '');
    }
    function changed() {
      dirty = true;
      const status = q('[data-lc-draft]');
      if (status) { status.textContent = draftText(); status.dataset.dirty = 'true'; }
      if (feedback.text && !feedback.reload) say('');
    }

    function actions() {
      if (!canEdit()) return '';
      const word = data.staging ? 'Appliquer à staging' : 'Publier';
      const pending = text => saving === text;
      return '<div class="lc-actions"><span class="lc-draft" data-lc-draft'+(dirty ? ' data-dirty="true"' : '')+'>'+esc(draftText())+'</span>'
        +'<button type="button" class="button" data-lc-reset'+(saving ? ' disabled' : '')+'>'+icon('rotate-left')+'<span>Reprendre la version publiée</span></button>'
        +'<button type="button" class="button" data-lc-save'+(saving ? ' disabled' : '')+(pending('save') ? ' aria-busy="true"' : '')+'>'+icon('floppy-disk')+'<span>'+(pending('save') ? 'Enregistrement…' : 'Enregistrer le brouillon')+'</span></button>'
        +'<button type="button" class="button primary" data-lc-publish'+(saving ? ' disabled' : '')+(pending('publish') ? ' aria-busy="true"' : '')+'>'+icon('paper-plane')+'<span>'+(pending('publish') ? 'Publication…' : esc(word))+'</span></button></div>';
    }

    // ——— Cycle de vie ———
    function paymentCard() {
      const rows = payments(), dis = locked() ? ' disabled' : '';
      return '<section class="card lc-block" aria-labelledby="lc-payment-title"><h2 id="lc-payment-title">États de l’avance</h2>'
        +'<p class="lc-hint">Renommez et réordonnez les quatre états pour ce type de lead. « Paiement à valider » s’applique automatiquement lorsqu’un justificatif attend la validation commerciale.</p>'
        +'<ol class="lc-payments">'+rows.map((state, index) => '<li class="lc-payment"><label class="field"><span>'+esc(PAYMENT[state.slug] || state.slug)+'</span>'
          +'<input type="text" maxlength="100" value="'+esc(state.label)+'" data-lc-payment="'+esc(state.slug)+'"'+dis+'></label>'
          +(canEdit() ? '<div class="lc-order"><button type="button" class="icon-button" data-lc-payment-move="'+esc(state.slug)+'" data-step="-1" aria-label="'+esc('Monter '+(PAYMENT[state.slug] || state.slug))+'"'+(index === 0 || saving ? ' disabled' : '')+'>'+icon('arrow-up')+'</button>'
            +'<button type="button" class="icon-button" data-lc-payment-move="'+esc(state.slug)+'" data-step="1" aria-label="'+esc('Descendre '+(PAYMENT[state.slug] || state.slug))+'"'+(index === rows.length - 1 || saving ? ' disabled' : '')+'>'+icon('arrow-down')+'</button></div>' : '')
          +'</li>').join('')+'</ol>'
        +'<p class="lc-hint">Les règles de paiement restent les mêmes. Dans Google Sheets, un remboursement est toujours affiché « Remboursé ».</p></section>';
    }
    function track() {
      return states().filter(state => state.enabled).map(state => '<li>'+esc(state.label || state.slug)+'</li>').join('');
    }
    function stateRows() {
      const rows = states();
      return rows.map((state, index) => {
        const name = state.label || state.slug, required = state.slug === 'new' || count(state.slug) > 0, removable = state.slug.startsWith('custom_') && !count(state.slug);
        const flags = FLAGS.map(([key, text]) => {
          const fixed = key === 'enabled' && required;
          return '<td data-label="'+esc(text)+'"><input type="checkbox" data-lc-flag="'+key+'" data-slug="'+esc(state.slug)+'" aria-label="'+esc(text+' · '+name)+'"'+(state[key] ? ' checked' : '')
            +(fixed ? ' aria-describedby="lc-states-kept"' : '')+(fixed || locked() ? ' disabled' : '')+'></td>';
        }).join('');
        return '<tr data-lc-state="'+esc(state.slug)+'"><th scope="row"><span class="field"><input type="text" maxlength="100" value="'+esc(state.label)+'" data-lc-label="'+esc(state.slug)+'" aria-label="'+esc('Libellé '+state.slug)+'"'+(locked() ? ' disabled' : '')+'><small>'+esc(state.slug)+'</small></span></th>'
          +'<td data-label="Leads" class="lc-number">'+numbers.format(count(state.slug))+'</td>'+flags
          +'<td class="lc-row-order">'+(canEdit() ? '<div class="lc-order"><button type="button" class="icon-button" data-lc-move="'+esc(state.slug)+'" data-step="-1" aria-label="'+esc('Monter '+name)+'"'+(index === 0 || saving ? ' disabled' : '')+'>'+icon('arrow-up')+'</button>'
            +'<button type="button" class="icon-button" data-lc-move="'+esc(state.slug)+'" data-step="1" aria-label="'+esc('Descendre '+name)+'"'+(index === rows.length - 1 || saving ? ' disabled' : '')+'>'+icon('arrow-down')+'</button>'
            +(removable ? '<button type="button" class="icon-button lc-danger" data-lc-remove="'+esc(state.slug)+'" aria-label="'+esc('Retirer '+name)+'"'+(saving ? ' disabled' : '')+'>'+icon('trash-can', 'regular')+'</button>' : '')+'</div>' : '')+'</td></tr>';
      }).join('');
    }
    function statesCard() {
      return '<section class="card lc-block" aria-labelledby="lc-states-title"><div class="lc-block-head"><div><h2 id="lc-states-title">Les étapes du lead</h2>'
        +'<p class="lc-hint">L’ordre organise le pipeline. Les changements automatiques sont définis dans les workflows.</p></div>'
        +(canEdit() ? '<button type="button" class="button" data-lc-add-state'+(saving ? ' disabled' : '')+'>'+icon('plus')+'Ajouter un statut</button>' : '')+'</div>'
        +'<ol class="lc-track" aria-label="Ordre des statuts actifs" data-lc-track>'+track()+'</ol>'
        +'<div class="lc-table-wrap"><table class="lc-table lc-states"><thead><tr><th scope="col">Statut</th><th scope="col">Leads</th>'+FLAGS.map(([, text]) => '<th scope="col">'+esc(text)+'</th>').join('')
        +'<th scope="col"><span class="sr-only">Ordre</span></th></tr></thead><tbody data-lc-states>'+stateRows()+'</tbody></table></div>'
        +'<p class="lc-hint" id="lc-states-kept">Les statuts système et les statuts encore utilisés restent actifs. Un nouveau statut devient disponible après publication.</p></section>';
    }
    const lifecyclePanel = () => paymentCard()+statesCard();

    // ——— Workflows ———
    function nativeCard() {
      const keys = new Set((data.native || []).map(item => item.key)), live = published().native || {};
      const stages = STAGES.map(([title, list]) => [title, list.filter(key => keys.has(key))]).filter(([, list]) => list.length);
      const note = title => title === 'Déroulement' ? (data.type === 'activity' ? 'Confirmé → en cours le jour de l’activité → terminé le lendemain.' : 'Confirmé → en cours au départ → terminé après la fin prévue.')
        : title === 'Paiement & suivi' ? 'Encaissement et remboursement : actions manuelles dans le lead, ou paiement confirmé par le prestataire.' : '';
      return '<section class="card lc-block" aria-labelledby="lc-native-title"><div class="lc-block-head"><div><h2 id="lc-native-title">Automatisations intégrées</h2>'
        +'<p class="lc-hint">Réservation, paiements, dates et évaluation. Les interrupteurs contrôlent les automatisations intégrées ; les actions manuelles restent accessibles depuis le lead. Vos workflows fonctionnent en complément.</p></div></div>'
        +'<div class="lc-stages">'+stages.map(([title, list], index) => '<fieldset class="lc-stage"><legend><span class="lc-stage-number">'+String(index + 1).padStart(2, '0')+'</span>'+esc(title)+'</legend>'
          +list.map(key => {
            const on = doc.native?.[key] !== false, was = live[key] !== false;
            return '<label class="lc-switch"><span class="lc-switch-text"><span>'+esc(label(key))+'</span><small>'+(on ? 'Activée' : 'En pause')+(on !== was ? ' · brouillon modifié' : '')+'</small></span>'
              +'<input class="crm-toggle" type="checkbox" role="switch" data-lc-native="'+esc(key)+'"'+(on ? ' checked' : '')+(locked() ? ' disabled' : '')+'></label>';
          }).join('')+(note(title) ? '<p class="lc-hint">'+esc(note(title))+'</p>' : '')+'</fieldset>').join('')+'</div>'
        +'<p class="lc-hint">Les paiements, remboursements, capacités, tarifs et points de fidélité conservent leurs règles métier. Désactiver une étape ne supprime pas ses actions déjà effectuées. Les évaluations en attente peuvent reprendre après réactivation ; les emails déjà en reprise sont annulés s’ils rencontrent un interrupteur désactivé.</p>'
        +'<p class="lc-links"><a href="'+esc(safe(data.links?.emails))+'">Modèles email & livraison</a><a href="'+esc(safe(data.links?.whatsapp))+'">Modèles WhatsApp & rappels</a>'
        +'<a href="'+esc(safe(data.links?.evaluationForms))+'">Formulaire d’évaluation</a><a href="'+esc(safe(data.links?.finance))+'">Règles de paiement</a></p></section>';
    }
    // ——— Vos workflows: the editor ———
    // One workflow at a time: its settings, the diagram (cards moved by dragging or the arrow keys, connections drawn
    // from a card's output point or chosen in « Étape suivante »), the step list, the inspector and the simulator.
    const flow = () => doc.workflows.find(item => item.id === flowState.id) || null;
    const catalog = () => data.catalog || {};
    const editable = () => canEdit() && !saving;
    const stateLabels = () => Object.fromEntries(states().filter(state => state.enabled).map(state => [state.slug, state.label || state.slug]));
    const paymentLabels = () => Object.fromEntries(payments().map(state => [state.slug, state.label || state.slug]));
    function conditionValues(field) {
      if (['has_email', 'has_phone', 'blacklisted'].includes(field)) return {yes:'Oui', no:'Non'};
      if (field === 'evaluation_status') return {'':'Pas encore ouverte', pending:'À remplir', done:'Remplie'};
      return field === 'payment_status' ? paymentLabels() : stateLabels();
    }
    const actionValues = action => action === 'set_status' ? stateLabels() : action === 'send_email' ? (catalog().emails || {}) : action === 'send_whatsapp' ? WHATSAPP : null;
    function nodeTitle(node) {
      const names = catalog(), d = node.data || {};
      if (node.kind === 'trigger') return names.events?.[d.event] || 'Déclencheur';
      if (node.kind === 'delay') return 'Attendre '+numbers.format(Number(d.minutes) || 0)+' min';
      if (node.kind === 'condition') {
        const values = conditionValues(d.field), value = d.value ?? '';
        return (names.conditions?.[d.field] || d.field || 'Condition')+' '+(d.operator === 'equals' ? '=' : '≠')+' '+(Object.hasOwn(values, value) ? values[value] : value);
      }
      return names.actions?.[d.action] || 'Action';
    }
    function nodeSub(node) {
      const d = node.data || {};
      if (node.kind === 'condition') return 'Sorties : Oui (haut) · Non (bas)';
      if (node.kind !== 'action' || d.action === 'open_evaluation') return '';
      return actionValues(d.action)?.[d.value] || d.value || '';
    }
    const ports = node => node.kind === 'condition' ? ['yes', 'no'] : ['next'];
    const portName = port => ({yes:'Si oui', no:'Si non', next:'Continuer vers'}[port] || port);
    function bounds(nodes) {
      const xs = nodes.map(node => Number(node.x) || 0), ys = nodes.map(node => Number(node.y) || 0);
      const x = Math.min(0, ...xs) - CARD.pad, y = Math.min(0, ...ys) - CARD.pad;
      return {x, y, w:Math.max(0, ...xs) + CARD.w + CARD.pad - x, h:Math.max(0, ...ys) + CARD.h + CARD.pad - y};
    }
    const curve = (x1, y1, x2, y2) => { const dx = Math.max(40, Math.abs(x2 - x1) / 2); return 'M'+x1+' '+y1+' C'+(x1 + dx)+' '+y1+' '+(x2 - dx)+' '+y2+' '+x2+' '+y2; };
    function edges(current, box) {
      const byId = new Map(current.nodes.map(node => [node.id, node]));
      return current.nodes.flatMap(node => Object.entries(node.next || {}).filter(([, target]) => byId.has(target)).map(([port, target]) => {
        const to = byId.get(target), x1 = node.x - box.x + CARD.w, y1 = node.y - box.y + (PORT_Y[port] ?? PORT_Y.next), x2 = to.x - box.x, y2 = to.y - box.y + PORT_Y.next;
        return '<path class="lc-edge'+(port === 'no' ? ' is-no' : '')+'" data-edge="'+esc(node.id+':'+port)+'" d="'+curve(x1, y1, x2, y2)+'"/>'
          +(port === 'next' ? '' : '<text class="lc-edge-label" x="'+(x1 + 10)+'" y="'+(y1 - 6)+'">'+(port === 'yes' ? 'Oui' : 'Non')+'</text>');
      })).join('');
    }
    function card(node, box) {
      const [kind, name] = KINDS[node.kind] || [node.kind, 'circle'], selected = node.id === flowState.node, sub = nodeSub(node);
      return '<div class="lc-node is-'+esc(node.kind)+(selected ? ' is-selected' : '')+'" data-lc-node="'+esc(node.id)+'" style="left:'+(node.x - box.x)+'px;top:'+(node.y - box.y)+'px">'
        +(node.kind === 'trigger' ? '' : '<span class="lc-port is-in" aria-hidden="true"></span>')
        +'<button type="button" class="lc-node-card" data-lc-select="'+esc(node.id)+'" aria-pressed="'+selected+'"><span class="lc-node-kind">'+icon(name)+esc(kind)+'</span>'
        +'<strong>'+esc(nodeTitle(node))+'</strong>'+(sub ? '<small>'+esc(sub)+'</small>' : '')+'</button>'
        +(editable() ? ports(node).map(port => '<span class="lc-port is-out is-'+port+'" data-lc-port="'+port+'" data-node="'+esc(node.id)+'" title="'+esc(portName(port)+' : glissez vers une étape')+'" aria-hidden="true"></span>').join('') : '')+'</div>';
    }
    function diagram(current) {
      const box = bounds(current.nodes), zoom = flowState.zoom;
      return '<div class="lc-canvas" data-lc-canvas role="group" aria-label="Diagramme du workflow"><div class="lc-sizer" style="width:'+Math.ceil(box.w * zoom)+'px;height:'+Math.ceil(box.h * zoom)+'px">'
        +'<div class="lc-plane" style="width:'+box.w+'px;height:'+box.h+'px;transform:scale('+zoom+')"><svg class="lc-edges" width="'+box.w+'" height="'+box.h+'" aria-hidden="true"><g data-lc-edges>'+edges(current, box)+'</g>'
        +'<path class="lc-edge is-draft" data-lc-draft-edge d=""/></svg>'+current.nodes.map(node => card(node, box)).join('')+'</div></div></div>';
    }
    const steps = current => current.nodes.map((node, index) => '<li><button type="button" class="lc-step" data-lc-step="'+esc(node.id)+'" aria-pressed="'+(node.id === flowState.node)+'">'
      +(index + 1)+'. '+esc(nodeTitle(node))+'</button></li>').join('');
    // A value the list does not offer (a status since switched off, for instance) stays shown as it is stored.
    function choices(values, value) {
      const entries = Object.entries(values || {}), current = value === undefined || value === null ? '' : String(value);
      if (current !== '' && !entries.some(([key]) => key === current)) entries.unshift([current, current]);
      return entries.map(([key, text]) => '<option value="'+esc(key)+'"'+(key === current ? ' selected' : '')+'>'+esc(text)+'</option>').join('');
    }
    function inspector(current) {
      const node = current.nodes.find(item => item.id === flowState.node);
      if (!node) return '<h3 id="lc-inspector-title">Paramètres de l’étape</h3><p class="lc-hint">Sélectionnez une carte dans le diagramme ou dans la liste des étapes.</p>';
      const d = node.data || {}, dis = editable() ? '' : ' disabled', names = catalog();
      const select = (label, key, values, value) => '<label class="field"><span>'+esc(label)+'</span><select data-lc-node-field="'+key+'"'+dis+'>'+choices(values, value)+'</select></label>';
      let html = '<h3 id="lc-inspector-title">'+esc(nodeTitle(node))+'</h3>';
      if (node.kind === 'trigger') html += select('Quand démarrer ?', 'event', names.events, d.event);
      if (node.kind === 'delay') html += '<label class="field"><span>Attente en minutes</span><input type="number" min="1" max="43200" step="1" inputmode="numeric" data-lc-node-field="minutes" value="'+esc(d.minutes)+'"'+dis+'></label>'
        +'<p class="lc-hint">60 = 1 h · 1 440 = 1 jour · maximum 30 jours</p>';
      if (node.kind === 'condition') {
        html += select('Valeur à vérifier', 'field', names.conditions, d.field)+select('Comparaison', 'operator', {equals:'Est égal à', not_equals:'Est différent de'}, d.operator)
          +select('Valeur attendue', 'value', conditionValues(d.field), d.value);
      }
      if (node.kind === 'action') {
        const values = actionValues(d.action);
        html += select('Action à effectuer', 'action', names.actions, d.action);
        if (d.action === 'add_note') html += '<label class="field"><span>Note à ajouter</span><textarea rows="4" maxlength="2000" data-lc-node-field="value"'+dis+'>'+esc(d.value)+'</textarea></label>';
        else if (values) html += select('Choix', 'value', values, d.value);
        if (String(d.action || '').startsWith('send_')) html += '<p class="lc-hint">Utilise les coordonnées actuelles du contact et les modèles du type de lead. Les règles de disponibilité et les protections des services d’envoi s’appliquent. Vérifiez les étapes intégrées pour éviter un double envoi.</p>';
      }
      const targets = [['', 'Fin de cette branche'], ...current.nodes.filter(item => item.id !== node.id && item.kind !== 'trigger').map(item => [item.id, nodeTitle(item)])];
      html += '<fieldset class="lc-next"><legend>Étape suivante</legend>'+ports(node).map(port => '<label class="field"><span>'+esc(portName(port))+'</span><select data-lc-node-field="next:'+port+'"'+dis+'>'
        +targets.map(([key, text]) => '<option value="'+esc(key)+'"'+(key === (node.next?.[port] || '') ? ' selected' : '')+'>'+esc(text)+'</option>').join('')+'</select></label>').join('')+'</fieldset>';
      if (node.kind !== 'trigger' && canEdit()) html += '<button type="button" class="button lc-danger-button" data-lc-remove-node'+dis+'>'+icon('trash-can', 'regular')+'Retirer cette étape</button>';
      return html;
    }
    function simResult() {
      if (sim.running) return '<p class="lc-hint">Simulation en cours…</p>';
      if (sim.error) return '<p class="lc-status" data-tone="danger">'+esc(sim.error)+'</p>';
      return (sim.trace.length ? '<ol class="lc-trace lc-sim-trace">'+sim.trace.map(step => '<li>'+(Number(step.minutes) ? '+'+numbers.format(Number(step.minutes))+' min · ' : '')+esc(step.message)+'</li>').join('')+'</ol>' : '')
        +(sim.message ? '<p class="lc-hint">'+esc(sim.message)+'</p>' : '');
    }
    function flowsContent() {
      const current = flow(), dis = editable() ? '' : ' disabled';
      const head = '<div class="lc-block-head"><div><h2 id="lc-flows-title">Vos workflows</h2><p class="lc-hint">Reliez un déclencheur à des conditions, délais et actions. Un workflow manuel se lance depuis le panneau du lead.</p></div>'
        +(canEdit() && current ? '<button type="button" class="button" data-lc-new-flow'+dis+'>'+icon('plus')+'Nouveau workflow</button>' : '')+'</div>';
      const status = '<p class="lc-status" role="status" data-lc-flow-status'+(flowState.tone ? ' data-tone="'+flowState.tone+'"' : '')+'>'+esc(flowState.status)+'</p>';
      if (!current) return head+status+'<div class="lc-flow-empty">'+icon('diagram-project')+'<h3>'+(canEdit() ? 'Dessinez votre premier workflow' : 'Aucun workflow pour ce type de lead')+'</h3>'
        +(canEdit() ? '<p>Commencez avec une action manuelle, puis ajoutez les étapes dont votre équipe a besoin.</p><button type="button" class="button primary" data-lc-new-flow'+dis+'>'+icon('plus')+'Créer un workflow</button>' : '')+'</div>';
      const entry = states().filter(state => state.enabled);
      return head
        +'<div class="lc-flow-settings"><label class="field"><span>Workflow</span><select data-lc-flow>'+choices(Object.fromEntries(doc.workflows.map(item => [item.id, item.name || 'Sans nom'])), current.id)+'</select></label>'
        +'<label class="field lc-flow-name"><span>Nom</span><input type="text" maxlength="120" data-lc-flow-name value="'+esc(current.name)+'"'+dis+'></label>'
        +'<label class="lc-switch lc-flow-enabled"><span class="lc-switch-text"><span>Actif après publication</span><small data-lc-flow-enabled-text>'+(current.enabled ? 'Oui' : 'Non')+'</small></span>'
        +'<input class="crm-toggle" type="checkbox" role="switch" data-lc-flow-enabled'+(current.enabled ? ' checked' : '')+dis+'></label>'
        +(canEdit() ? '<button type="button" class="button lc-danger-button" data-lc-delete-flow'+dis+'>'+icon('trash-can', 'regular')+'Supprimer</button>' : '')+'</div>'
        +'<details class="lc-entry" data-lc-entry'+(flowState.open ? ' open' : '')+'><summary>'+icon('chevron-right')+'Conditions de démarrage et d’attente</summary>'
        +'<fieldset class="lc-checks"><legend>Démarrage autorisé pour</legend>'+entry.map(state => '<label class="lc-check"><input type="checkbox" data-lc-entry-status="'+esc(state.slug)+'"'
          +((current.statuses || []).includes(state.slug) ? ' checked' : '')+dis+'><span>'+esc(state.label || state.slug)+'</span></label>').join('')+'</fieldset>'
        +'<p class="lc-hint">Aucun statut coché : démarrage autorisé pour tous les statuts.</p>'
        +'<label class="lc-check"><input type="checkbox" data-lc-flow-cancel'+(current.cancel_on_status_change ? ' checked' : '')+dis+'><span>Arrêter l’attente si le statut du lead change</span></label>'
        +'<p class="lc-hint">Un changement de dates, de produit ou de type arrête toujours les étapes restantes.</p></details>'
        +'<div class="lc-canvas-toolbar">'+(canEdit() ? '<div class="lc-tools" role="group" aria-label="Ajouter une étape">'+ADD.map(([kind, text, name]) => '<button type="button" class="button compact" data-lc-add="'+kind+'"'+dis+'>'+icon(name)+esc(text)+'</button>').join('')+'</div>' : '<span></span>')
        +'<div class="lc-tools" role="group" aria-label="Affichage du diagramme"><button type="button" class="icon-button" data-lc-zoom="out" aria-label="Réduire le diagramme"'+(flowState.zoom <= ZOOM.min ? ' disabled' : '')+'>'+icon('minus')+'</button>'
        +'<button type="button" class="button compact" data-lc-zoom="fit">Centrer</button><button type="button" class="icon-button" data-lc-zoom="in" aria-label="Agrandir le diagramme"'+(flowState.zoom >= ZOOM.max ? ' disabled' : '')+'>'+icon('plus')+'</button>'
        +(canEdit() ? '<button type="button" class="button compact" data-lc-arrange'+dis+'>'+icon('wand-magic-sparkles')+'Organiser</button>' : '')+'</div></div>'
        +status
        +'<div class="lc-graph"><div class="lc-graph-main"><div class="lc-diagram" data-lc-diagram>'+diagram(current)+'</div>'
        +'<p class="lc-hint">'+(canEdit() ? 'Glissez les cartes, reliez un point de sortie à une étape ou choisissez l’étape suivante dans les paramètres. Les flèches déplacent la carte sélectionnée.' : 'Sélectionnez une étape pour voir ses paramètres.')+'</p>'
        +'<ol class="lc-steps" aria-label="Étapes du workflow" data-lc-steps>'+steps(current)+'</ol></div>'
        +'<aside class="lc-inspector" aria-labelledby="lc-inspector-title" data-lc-inspector>'+inspector(current)+'</aside></div>'
        +(canEdit() ? '<form class="lc-simulator" data-lc-sim-form novalidate><div class="lc-sim-row"><label class="field"><span>Tester le parcours avec un lead</span>'
          +'<input type="number" min="1" step="1" inputmode="numeric" placeholder="ID du lead" name="lead" value="'+esc(sim.lead)+'"></label>'
          +'<button class="button" data-lc-simulate'+(sim.running || saving ? ' disabled' : '')+'>'+icon('flask')+'Simuler sans exécuter</button></div>'
          +'<p class="lc-hint">Aucun message n’est envoyé. Aucun lead n’est modifié.</p><div data-lc-sim role="status" aria-live="polite">'+simResult()+'</div></form>' : '');
    }
    const flowsCard = () => '<section class="card lc-block lc-flows-card" aria-labelledby="lc-flows-title" data-lc-flows>'+flowsContent()+'</section>';
    const workflowsPanel = () => nativeCard()+flowsCard();

    // Repaint parts of the editor; the diagram keeps where it was scrolled and the focus goes back to `focus`.
    function paintFlows(parts = ['all'], focus = '') {
      const section = q('[data-lc-flows]'), current = flow();
      if (!section) return;
      const canvas = q('[data-lc-canvas]'), scroll = canvas ? [canvas.scrollLeft, canvas.scrollTop] : null;
      if (parts.includes('all') || !current) section.innerHTML = flowsContent();
      else {
        const paint = (selector, html) => { const node = q(selector); if (node) node.innerHTML = html; };
        if (parts.includes('diagram')) paint('[data-lc-diagram]', diagram(current));
        if (parts.includes('steps')) paint('[data-lc-steps]', steps(current));
        if (parts.includes('inspector')) paint('[data-lc-inspector]', inspector(current));
        const out = q('[data-lc-zoom="out"]'), zoomIn = q('[data-lc-zoom="in"]');
        if (out) out.disabled = flowState.zoom <= ZOOM.min;
        if (zoomIn) zoomIn.disabled = flowState.zoom >= ZOOM.max;
      }
      const again = q('[data-lc-canvas]');
      if (again && scroll) { again.scrollLeft = scroll[0]; again.scrollTop = scroll[1]; }
      if (focus) focusOn(q(focus));
    }
    function note(text, tone = '') {
      flowState.status = text; flowState.tone = tone;
      const node = q('[data-lc-flow-status]');
      if (!node) return;
      node.textContent = text;
      if (tone) node.dataset.tone = tone; else delete node.dataset.tone;
    }
    function keepFlow() {
      if (!flow()) flowState.id = doc.workflows[0]?.id || '';
      if (!flow()?.nodes.some(node => node.id === flowState.node)) flowState.node = flow()?.nodes[0]?.id || '';
    }
    const resetSim = () => Object.assign(sim, {trace:[], message:'', error:'', running:false});
    function pick(id, reveal = false) {
      flowState.node = id;
      q('[data-lc-diagram]')?.querySelectorAll('[data-lc-node]').forEach(node => {
        const on = node.dataset.lcNode === id;
        node.classList.toggle('is-selected', on); node.querySelector('[data-lc-select]')?.setAttribute('aria-pressed', String(on));
      });
      paintFlows(['steps', 'inspector']);
      if (reveal) revealNode(id);
    }
    function revealNode(id) {
      const current = flow(), node = current?.nodes.find(item => item.id === id), canvas = q('[data-lc-canvas]');
      if (!node || !canvas) return;
      const box = bounds(current.nodes), zoom = flowState.zoom, left = (node.x - box.x) * zoom, top = (node.y - box.y) * zoom;
      if (left < canvas.scrollLeft || left + CARD.w * zoom > canvas.scrollLeft + canvas.clientWidth) canvas.scrollLeft = Math.max(0, left - 24);
      if (top < canvas.scrollTop || top + CARD.h * zoom > canvas.scrollTop + canvas.clientHeight) canvas.scrollTop = Math.max(0, top - 24);
    }
    function zoomTo(value) {
      const before = flowState.zoom, next = Math.round(Math.min(ZOOM.max, Math.max(ZOOM.min, value)) * 100) / 100, canvas = q('[data-lc-canvas]');
      if (next === before) return;
      const cx = canvas ? canvas.scrollLeft + canvas.clientWidth / 2 : 0, cy = canvas ? canvas.scrollTop + canvas.clientHeight / 2 : 0;
      flowState.zoom = next; paintFlows(['diagram']);
      const again = q('[data-lc-canvas]');
      if (again) { again.scrollLeft = Math.max(0, cx * next / before - again.clientWidth / 2); again.scrollTop = Math.max(0, cy * next / before - again.clientHeight / 2); }
    }
    // « Centrer »: the whole workflow in view, never above its real size.
    function fit() {
      const current = flow(), canvas = q('[data-lc-canvas]');
      if (!current?.nodes.length || !canvas) return;
      const xs = current.nodes.map(node => node.x), ys = current.nodes.map(node => node.y);
      const width = Math.max(...xs) - Math.min(...xs) + CARD.w, height = Math.max(...ys) - Math.min(...ys) + CARD.h;
      const zoom = canvas.clientWidth && canvas.clientHeight ? Math.min(1, (canvas.clientWidth - 48) / width, (canvas.clientHeight - 48) / height) : 1;
      flowState.zoom = Math.round(Math.min(ZOOM.max, Math.max(ZOOM.min, zoom)) * 100) / 100;
      paintFlows(['diagram']);
      const again = q('[data-lc-canvas]'), box = bounds(current.nodes);
      if (again) { again.scrollLeft = Math.max(0, (Math.min(...xs) - box.x) * flowState.zoom - 24); again.scrollTop = Math.max(0, (Math.min(...ys) - box.y) * flowState.zoom - 24); }
    }
    // « Organiser », as on the classic page: one column per depth from the trigger, the unreachable steps last.
    function arrange() {
      const current = flow();
      if (!current) return;
      const depths = {}, entry = current.nodes.find(node => node.kind === 'trigger');
      if (entry) depths[entry.id] = 0;
      for (let pass = 0; pass < current.nodes.length; pass++) current.nodes.forEach(node => {
        if (depths[node.id] === undefined) return;
        Object.values(node.next || {}).forEach(id => { depths[id] = Math.max(depths[id] ?? 0, depths[node.id] + 1); });
      });
      const rows = {}, last = Math.max(0, ...Object.values(depths)) + 1;
      current.nodes.forEach(node => { const column = depths[node.id] ?? last; node.x = 40 + column * 320; node.y = 50 + (rows[column] || 0) * 150; rows[column] = (rows[column] || 0) + 1; });
      changed(); fit(); note('Diagramme organisé de gauche à droite.');
    }
    function newFlow() {
      if (doc.workflows.length >= 20) return note('Maximum 20 workflows par type.', 'danger');
      const start = 'n_'+uid(), action = 'n_'+uid(), id = 'wf_'+uid();
      doc.workflows.push({id, name:'Nouveau workflow', enabled:false, statuses:[], cancel_on_status_change:true, nodes:[
        {id:start, kind:'trigger', data:{event:'manual'}, next:{next:action}, x:40, y:100},
        {id:action, kind:'action', data:{action:'add_note', value:'Suivi commercial à effectuer.'}, next:{}, x:370, y:100}]});
      Object.assign(flowState, {id, node:start, zoom:1, status:'', tone:''}); resetSim(); changed(); paintFlows();
      const name = q('[data-lc-flow-name]'); name?.focus(); name?.select();
    }
    async function deleteFlow() {
      const current = flow();
      if (!current || !await confirm({title:'Supprimer ce workflow ?', message:'La suppression prendra effet à la publication. Les exécutions en attente de ce workflow seront arrêtées.', confirmLabel:'Supprimer', danger:true})) return;
      if (dead || saving) return;
      doc.workflows = doc.workflows.filter(item => item.id !== current.id);
      Object.assign(flowState, {id:'', node:'', zoom:1}); keepFlow(); resetSim(); changed();
      note('« '+(current.name || 'Sans nom')+' » retiré du brouillon. La suppression prendra effet à la publication.');
      paintFlows(['all'], flow() ? '[data-lc-flow]' : '[data-lc-new-flow]');
    }
    function addNode(kind) {
      const current = flow();
      if (!current || !NODE_DEFAULTS[kind]) return;
      if (current.nodes.length >= 40) return note('Maximum 40 étapes.', 'danger');
      // Beside the selected step, or at the top of what is in view; never on top of another card.
      const selected = current.nodes.find(node => node.id === flowState.node), canvas = q('[data-lc-canvas]'), box = bounds(current.nodes);
      let x = selected ? selected.x + 320 : Math.round(box.x + ((canvas?.scrollLeft || 0) + 40) / flowState.zoom), y = selected ? selected.y : Math.round(box.y + ((canvas?.scrollTop || 0) + 40) / flowState.zoom);
      while (current.nodes.some(node => Math.abs(node.x - x) < CARD.w && Math.abs(node.y - y) < CARD.h)) y += 130;
      const node = {id:'n_'+uid(), kind, data:NODE_DEFAULTS[kind](), next:{}, x, y};
      current.nodes.push(node); flowState.node = node.id; changed();
      paintFlows(['diagram', 'steps', 'inspector']); revealNode(node.id); q('[data-lc-select="'+node.id+'"]')?.focus();
      note('Étape ajoutée : '+nodeTitle(node)+'. Reliez-la depuis l’étape précédente.');
    }
    function removeNode(id) {
      const current = flow(), node = current?.nodes.find(item => item.id === id);
      if (!node || node.kind === 'trigger') return;
      current.nodes = current.nodes.filter(item => item.id !== id);
      current.nodes.forEach(item => Object.entries(item.next || {}).forEach(([port, target]) => { if (target === id) delete item.next[port]; }));
      flowState.node = ''; changed(); paintFlows(['diagram', 'steps', 'inspector'], '[data-lc-step]');
      note('Étape retirée : '+nodeTitle(node)+'.');
    }
    function connect(from, port, to) {
      const current = flow();
      if (to.kind === 'trigger') return note('Le déclencheur démarre le workflow : il ne reçoit pas de connexion.', 'danger');
      if (!canConnect(current.nodes, from.id, to.id, port)) return note('Cette connexion créerait une boucle.', 'danger');
      from.next = {...from.next, [port]:to.id}; changed(); paintFlows(['diagram', 'inspector']);
      note(nodeTitle(from)+' · '+portName(port)+' : '+nodeTitle(to)+'.');
    }
    function editNode(target) {
      const current = flow(), node = current?.nodes.find(item => item.id === flowState.node), key = target.dataset.lcNodeField, value = target.value;
      if (!node) return;
      if (key.startsWith('next:')) {
        const port = key.slice(5);
        if (value && !canConnect(current.nodes, node.id, value, port)) { note('Cette connexion créerait une boucle.', 'danger'); paintFlows(['inspector'], '[data-lc-node-field="'+key+'"]'); return; }
        if (value) node.next = {...node.next, [port]:value}; else delete node.next[port];
        changed(); paintFlows(['diagram']); return;
      }
      if (key === 'field') node.data.value = ['has_email', 'has_phone', 'blacklisted'].includes(value) ? 'yes' : value === 'payment_status' ? 'paid' : value === 'evaluation_status' ? 'pending' : 'new';
      if (key === 'action') node.data.value = ACTION_VALUES[value] ?? '';
      node.data[key] = key === 'minutes' ? Number(value) : value;
      changed();
      const rebuild = ['field', 'action'].includes(key);
      paintFlows(rebuild ? ['diagram', 'steps', 'inspector'] : ['diagram', 'steps'], rebuild ? '[data-lc-node-field="'+key+'"]' : '');
      const title = q('#lc-inspector-title'); if (title) title.textContent = nodeTitle(node);
    }
    async function simulate(form) {
      const value = form.elements.lead.value.trim(), current = flow();
      if (!current || sim.running) return;
      sim.lead = value;
      if (!/^[1-9]\d*$/.test(value)) { Object.assign(sim, {trace:[], message:'', error:'Indiquez un ID de lead valide.'}); paintSim(); form.elements.lead.focus(); return; }
      Object.assign(sim, {trace:[], message:'', error:'', running:true}); paintSim();
      try {
        const result = await journey('simulate', {type, document:JSON.stringify(doc), workflow_id:current.id, lead_id:value}, events.signal);
        if (dead) return;
        Object.assign(sim, {trace:Array.isArray(result?.trace) ? result.trace : [], message:result?.message || ''});
      } catch (error) {
        if (error.name === 'AbortError' || dead) return;
        sim.error = error.message;
      }
      sim.running = false; paintSim();
    }
    function paintSim() {
      const node = q('[data-lc-sim]'), button = q('[data-lc-simulate]');
      if (node) node.innerHTML = simResult();
      if (button) { button.disabled = sim.running || !!saving; button.toggleAttribute('aria-busy', sim.running); }
    }

    // Moving a card or drawing a connection with the pointer (mouse, pen or finger).
    function dragMove(event) {
      if (!gesture || event.pointerId !== gesture.id) return;
      const zoom = flowState.zoom;
      if (gesture.type === 'move') {
        const dx = (event.clientX - gesture.cx) / zoom, dy = (event.clientY - gesture.cy) / zoom;
        if (!gesture.moved && Math.hypot(dx * zoom, dy * zoom) < 4) return;
        gesture.moved = true; gesture.node.x = position(gesture.x + dx); gesture.node.y = position(gesture.y + dy);
        gesture.element.style.left = (gesture.node.x - gesture.box.x)+'px'; gesture.element.style.top = (gesture.node.y - gesture.box.y)+'px';
        gesture.element.classList.add('is-dragging');
        const lines = q('[data-lc-edges]'); if (lines) lines.innerHTML = edges(flow(), gesture.box);
        return;
      }
      const rect = gesture.plane.getBoundingClientRect();
      q('[data-lc-draft-edge]')?.setAttribute('d', curve(gesture.x, gesture.y, (event.clientX - rect.left) / zoom, (event.clientY - rect.top) / zoom));
    }
    function dragEnd(event) {
      if (!gesture || event.pointerId !== gesture.id) return;
      const done = gesture; gesture = null;
      if (done.type === 'move') {
        if (done.moved) { suppress = true; changed(); paintFlows(['diagram']); setTimeout(() => { suppress = false; }, 0); }
        return;
      }
      q('[data-lc-draft-edge]')?.setAttribute('d', '');
      if (event.type === 'pointercancel') return;
      const target = document.elementFromPoint?.(event.clientX, event.clientY)?.closest?.('[data-lc-node]'), to = target && flow()?.nodes.find(node => node.id === target.dataset.lcNode);
      if (to && to.id !== done.from.id) connect(done.from, done.port, to);
    }

    // ——— Journal ———
    function runItem(run) {
      const [text, tone, name] = RUNS[run.status] || [run.status, 'is-none', 'circle-minus'];
      const lead = Number(run.lead_id) > 0 ? '<a href="'+esc(base+'leads?lead_id='+encodeURIComponent(run.lead_id))+'">Lead #'+esc(run.lead_id)+'</a>' : 'Lead #'+esc(run.lead_id);
      return '<li><details class="lc-run" data-lc-run="'+esc(run.id)+'"><summary><span class="lc-run-name"><strong>'+esc(run.name || 'Workflow')+'</strong><span class="lc-state '+tone+'">'+icon(name)+esc(text)+'</span></span>'
        +'<span class="lc-run-meta">#'+esc(run.id)+(run.event ? ' · '+esc(run.event) : '')+' · '+esc(when(run.created_at))+'</span></summary>'
        +'<div class="lc-run-body"><p>'+lead+' · '+(Number(run.actor) ? 'Utilisateur #'+esc(run.actor) : 'Automatique')+'</p>'
        +(run.status === 'waiting' && run.due_at ? '<p>Reprise prévue : '+esc(when(run.due_at))+'</p>' : '')
        +((run.trace || []).length ? '<ol class="lc-trace">'+run.trace.map(step => '<li>'+esc(step.message)+'</li>').join('')+'</ol>' : '')
        +(run.message ? '<p>'+esc(run.message)+'</p>' : '')
        +(canEdit() && ['queued', 'waiting'].includes(run.status) ? '<button type="button" class="button compact" data-lc-cancel="'+esc(run.id)+'">'+icon('circle-stop')+'Arrêter les étapes restantes</button>' : '')
        +'</div></details></li>';
    }
    function runs() {
      if (log.loading && !log.runs.length) return '<p class="lc-empty" role="status">Chargement du journal…</p>';
      if (log.error && !log.runs.length) return '<p class="lc-empty"><span role="alert">'+esc(log.error)+'</span> <button type="button" class="button compact" data-lc-history-retry>Réessayer</button></p>';
      if (!log.runs.length) return '<p class="lc-empty">Aucune exécution pour ces filtres. Les nouveaux workflows apparaîtront ici après leur déclenchement.</p>';
      return '<ul class="lc-runs">'+log.runs.map(runItem).join('')+'</ul>'
        +(log.error ? '<p class="lc-status" data-tone="danger" role="alert">'+esc(log.error)+'</p>' : '')
        +(log.more ? '<button type="button" class="button" data-lc-history-more'+(log.loading ? ' disabled aria-busy="true"' : '')+'>'+(log.loading ? 'Chargement…' : 'Charger les précédentes')+'</button>' : '');
    }
    function historyPanel() {
      if (!canEdit()) return '<section class="card lc-block"><h2>Journal d’exécution</h2><p class="lc-empty">Le journal est réservé aux administrateurs.</p></section>';
      return '<section class="card lc-block" aria-labelledby="lc-history-title"><div class="lc-block-head"><div><h2 id="lc-history-title">Journal d’exécution</h2>'
        +'<p class="lc-hint">Étapes effectuées, attentes et interruptions des workflows de ce type de lead.</p></div>'
        +'<form class="lc-history-filter" data-lc-history-form novalidate><label class="field"><span>Lead</span><input type="number" min="1" step="1" inputmode="numeric" placeholder="Tous" name="lead" value="'+esc(log.lead)+'"></label>'
        +'<button class="button" data-lc-history-refresh'+(log.loading ? ' disabled' : '')+'>'+icon('arrows-rotate')+'Actualiser</button></form></div>'
        +'<div data-lc-runs aria-busy="'+log.loading+'">'+runs()+'</div></section>';
    }

    const PANELS = {lifecycle:lifecyclePanel, workflows:workflowsPanel, history:historyPanel};
    function render() {
      if (!data) {
        host.innerHTML = failure
          ? '<div class="empty-state lc-error">'+icon('triangle-exclamation')+'<strong>Cycles de vie indisponibles</strong><p>'+esc(failure)+'</p><button type="button" class="button" data-lc-retry>Réessayer</button></div>'
          : '<div class="lc-loading" role="status" aria-busy="true">Chargement des cycles de vie…</div>';
        return;
      }
      const scroll = q('.lc-page')?.scrollTop || 0;
      host.innerHTML = '<div class="lc-page"><header class="lc-head"><div><h1>Cycles de vie et workflows</h1><p>Étapes du lead et actions qui les accompagnent, par type de lead.</p>'
        +(canEdit() ? '' : '<p class="lc-readonly" role="note">'+icon('lock')+'Lecture seule : seuls les administrateurs enregistrent et publient le parcours.</p>')+'</div>'
        +'<span class="lc-version">'+icon('clock-rotate-left')+esc(versionText())+'</span></header>'
        +'<nav class="lc-types" aria-label="Type de lead">'+(data.types || []).map(item => '<button type="button" data-lc-type="'+esc(item.key)+'" aria-pressed="'+(item.key === data.type)+'"'+(saving ? ' disabled' : '')+'>'+esc(item.label)+'</button>').join('')+'</nav>'
        +'<div class="lc-toolbar"><div class="lc-tabs" role="tablist" aria-label="Gestion du parcours">'+TABS.map(([key, text, name]) => '<button type="button" role="tab" id="lc-tab-'+key+'" aria-controls="lc-panel-'+key+'" aria-selected="'+(key === tab)+'" tabindex="'+(key === tab ? '0' : '-1')+'" data-lc-tab="'+key+'">'+icon(name)+esc(text)+'</button>').join('')+'</div>'
        +actions()+'</div>'
        +'<p class="lc-status" role="status" aria-live="polite" tabindex="-1" data-lc-feedback></p>'
        +'<div class="lc-body"'+(saving ? ' inert' : '')+'>'+TABS.map(([key]) => '<section class="lc-panel" role="tabpanel" id="lc-panel-'+key+'" aria-labelledby="lc-tab-'+key+'"'+(tab === key ? '' : ' hidden')+'>'+(tab === key ? PANELS[key]() : '')+'</section>').join('')+'</div></div>';
      say(feedback.text, feedback.tone, feedback.reload);
      const page = q('.lc-page'); if (page) page.scrollTop = scroll;
      const current = q('[data-lc-tab][aria-selected="true"]'), bar = q('.lc-tabs'), types = q('.lc-types'), pressed = q('[data-lc-type][aria-pressed="true"]');
      if (current && bar && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = Math.max(0, current.offsetLeft - (bar.clientWidth - current.offsetWidth) / 2);
      if (pressed && types && types.scrollWidth > types.clientWidth) types.scrollLeft = Math.max(0, pressed.offsetLeft - (types.clientWidth - pressed.offsetWidth) / 2);
    }
    // Redraw the open panel only, keeping the focused control (by its data key) where it was.
    function redraw(focus) {
      const panel = q('#lc-panel-'+tab);
      if (!panel) return render();
      panel.innerHTML = PANELS[tab]();
      if (focus) (q(focus) || null)?.focus();
    }

    function adopt(payload) {
      data = payload; type = payload.type; doc = normalize(clone(payload.journey.draft)); dirty = false;
      Object.assign(flowState, {id:'', node:'', zoom:1, status:'', tone:''}); keepFlow(); resetSim();
    }
    async function load(next = type) {
      reading?.abort(); reading = new AbortController();
      const signal = reading.signal;
      failure = ''; if (!data) render();
      try {
        const payload = await read({type:next}, signal);
        if (dead || signal.aborted) return;
        adopt(payload);
        Object.assign(log, {runs:[], more:false, loaded:false, error:''});
      } catch (error) {
        if (error.name === 'AbortError' || dead) return;
        // A failed switch keeps the type on screen and its draft.
        if (data) { feedback = {text:error.message, tone:'danger', reload:false}; render(); return; }
        failure = error.message;
      }
      render();
      url();
      if (tab === 'history' && canEdit() && !log.loaded) void loadRuns(false);
    }
    function url() {
      const address = new URL(location.href); address.searchParams.set('type', type); address.searchParams.set('tab', tab);
      history.replaceState(history.state, '', address);
    }

    async function show(next, focus = false) {
      if (!TABS.some(([key]) => key === next)) return;
      tab = next; url(); render();
      if (focus) q('[data-lc-tab="'+tab+'"]')?.focus();
      if (tab === 'history' && canEdit() && !log.loaded && !log.loading) void loadRuns(false);
    }
    async function switchType(next) {
      if (next === type || saving) return;
      if (dirty && !await confirm({title:'Changer de type sans enregistrer ?', message:'Les modifications non enregistrées de ce type de lead seront perdues.', confirmLabel:'Changer de type', danger:true})) return;
      if (dead) return;
      say('');
      q('.lc-types')?.querySelectorAll('[data-lc-type]').forEach(node => node.setAttribute('aria-pressed', String(node.dataset.lcType === next)));
      q('.lc-body')?.setAttribute('aria-busy', 'true');
      await load(next);
    }

    // ——— Draft edits ———
    function move(list, slug, step) {
      const ordered = list.slice().sort((a, b) => a.order - b.order), index = ordered.findIndex(item => item.slug === slug), other = ordered[index + step];
      if (index < 0 || !other) return null;
      [ordered[index], ordered[index + step]] = [other, ordered[index]];
      ordered.forEach((item, position) => { item.order = position; });
      return ordered[index + step];
    }
    function addState() {
      if (doc.states.length >= 30) return say('Maximum 30 statuts.', 'danger');
      const slug = 'custom_'+type+'_'+uid();
      doc.states.push({slug, label:'Nouveau statut', enabled:true, show_in_filters:true, show_in_editor:true, show_in_pipeline:true, order:doc.states.length});
      changed(); redraw();
      const field = q('[data-lc-label="'+slug+'"]'); field?.focus(); field?.select();
    }

    function summary() {
      const content = document.createElement('div'), list = document.createElement('ul'), old = published();
      const item = text => { const node = document.createElement('li'); node.textContent = text; list.append(node); };
      content.append(Object.assign(document.createElement('p'), {textContent:data.staging
        ? 'Ces changements seront appliqués uniquement à staging pour les nouveaux événements de ce type. La production est inchangée. Aucun rattrapage historique ne sera lancé.'
        : 'La publication active ce parcours pour les nouveaux événements de ce type de lead. Aucun rattrapage historique ne sera lancé.'}));
      item(doc.states.filter(state => !same(state, (old.states || []).find(row => row.slug === state.slug))).length+' statut(s) ajouté(s) ou modifié(s).');
      payments().forEach(state => {
        const before = (old.payment_states || []).find(row => row.slug === state.slug);
        if (before && (before.label !== state.label || before.order !== state.order)) item('Avance : « '+before.label+' » → « '+state.label+' » · position '+(state.order + 1)+'.');
      });
      Object.entries(doc.native).filter(([key, value]) => (value !== false) !== ((old.native || {})[key] !== false)).forEach(([key, value]) => item(label(key)+' : '+(value !== false ? 'activer' : 'désactiver')));
      doc.workflows.forEach(one => item(one.name+' : '+(one.enabled ? 'actif' : 'désactivé')+' · '+one.nodes.length+' étapes'));
      (old.workflows || []).filter(before => !doc.workflows.some(one => one.id === before.id)).forEach(before => item(before.name+' : supprimé'));
      content.append(list, Object.assign(document.createElement('p'), {textContent:'Les étapes en attente d’un workflow modifié ou supprimé seront arrêtées. Les actions déjà réalisées sont conservées.'}));
      return content;
    }
    async function save(publish) {
      if (saving || !canEdit()) return;
      if (publish && !await confirm({title:data.staging ? 'Appliquer ce parcours à staging ?' : 'Publier ce parcours ?', content:summary(), confirmLabel:data.staging ? 'Appliquer à staging' : 'Publier le parcours'})) return;
      if (dead || saving) return;
      saving = publish ? 'publish' : 'save'; say(publish ? 'Publication du parcours…' : 'Enregistrement du brouillon…'); render();
      const focus = publish ? '[data-lc-publish]' : '[data-lc-save]';
      try {
        const result = await journey('save', {type, document:JSON.stringify(doc), revision:data.journey.revision, publish:publish ? '1' : '0'}, events.signal, true);
        if (dead) return;
        if (!result?.journey?.draft) throw Object.assign(Error(MESSAGES.uncertain), {uncertain:true});
        data.journey = result.journey; doc = normalize(clone(result.journey.draft)); keepFlow(); dirty = false; saving = ''; flowState.status = ''; flowState.tone = '';
        const text = publish ? (data.staging ? 'Parcours appliqué à staging. La production est inchangée.' : 'Parcours publié. Les nouveaux événements utilisent cette version.') : 'Brouillon enregistré. Le parcours actif est inchangé.';
        say(text, 'success');
      } catch (error) {
        if (error.name === 'AbortError' || dead) return;
        saving = '';
        // A conflict or an unknown result keeps the draft on screen; reloading reads the journey again.
        say(error.message, 'danger', error.status === 409 || !!error.uncertain);
      }
      render(); q(focus)?.focus();
    }
    async function reset() {
      if (saving || !canEdit()) return;
      if (!await confirm({title:'Reprendre la version publiée ?', message:'Cela remplace le brouillon affiché. Enregistrez-le pour conserver ce retour à la version publiée.', confirmLabel:'Reprendre la version publiée'})) return;
      if (dead) return;
      doc = normalize(clone(published())); keepFlow(); resetSim(); changed(); render();
      say('Version publiée reprise dans le brouillon. Enregistrez-le pour la conserver.');
    }
    async function reload() {
      if (saving) return;
      if (dirty && !await confirm({title:'Recharger le parcours ?', message:'Les modifications non enregistrées seront remplacées par le parcours enregistré.', confirmLabel:'Recharger', danger:true})) return;
      if (dead) return;
      say(''); await load(type);
    }

    // ——— Journal ———
    async function loadRuns(append) {
      log.controller?.abort(); log.controller = new AbortController();
      const signal = log.controller.signal, before = append ? Number(log.runs.at(-1)?.id || 0) : 0;
      log.loading = true; log.error = ''; if (!append) log.runs = [];
      const region = () => q('[data-lc-runs]');
      const paint = () => { const node = region(); if (node) { node.innerHTML = runs(); node.setAttribute('aria-busy', String(log.loading)); } const refresh = q('[data-lc-history-refresh]'); if (refresh) refresh.disabled = log.loading; };
      paint();
      try {
        const result = await journey('history', {type, lead_id:log.lead, before}, signal);
        if (dead || signal.aborted) return;
        const list = Array.isArray(result.runs) ? result.runs : [];
        log.runs = append ? log.runs.concat(list) : list; log.more = list.length >= PAGE; log.loaded = true;
      } catch (error) {
        if (error.name === 'AbortError' || dead) return;
        log.error = error.message;
      }
      log.loading = false; paint();
      if (append) q('[data-lc-history-more]')?.focus();
    }
    async function cancelRun(id, button) {
      if (!await confirm({title:'Arrêter cette exécution ?', message:'Les actions déjà effectuées sont conservées.', confirmLabel:'Arrêter les étapes restantes', danger:true})) return;
      if (dead) return;
      if (button?.isConnected) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
      try {
        const result = await journey('cancel', {type, run_id:id}, events.signal, true);
        if (dead) return;
        say(result.message || 'Exécution arrêtée.', 'success');
      } catch (error) {
        if (error.name === 'AbortError' || dead) return;
        say(error.message, 'danger');
      }
      await loadRuns(false);
      // The list is read again: focus the same run, open, or the status line.
      const again = q('[data-lc-run="'+String(id).replace(/["\\]/g, '')+'"]');
      if (again) { again.open = true; again.querySelector('summary').focus(); } else q('[data-lc-feedback]')?.focus();
    }

    // ——— Events ———
    on('click', event => {
      const target = event.target.closest('button, a');
      if (!target || !host.contains(target)) return;
      if (target.matches('[data-lc-retry]')) return void load(type);
      if (target.matches('[data-lc-reload]')) return void reload();
      if (target.matches('[data-lc-tab]')) return void show(target.dataset.lcTab);
      if (target.matches('[data-lc-type]')) return void switchType(target.dataset.lcType);
      if (target.matches('[data-lc-save]')) return void save(false);
      if (target.matches('[data-lc-publish]')) return void save(true);
      if (target.matches('[data-lc-reset]')) return void reset();
      if (target.matches('[data-lc-history-more]')) return void loadRuns(true);
      if (target.matches('[data-lc-history-retry]')) return void loadRuns(false);
      if (target.matches('[data-lc-cancel]')) return void cancelRun(target.dataset.lcCancel, target);
      if (target.matches('[data-lc-select]')) { if (!suppress) pick(target.dataset.lcSelect); return; }
      if (target.matches('[data-lc-step]')) { const id = target.dataset.lcStep; pick(id, true); q('[data-lc-step="'+id+'"]')?.focus(); return; }
      if (target.matches('[data-lc-zoom]')) return target.dataset.lcZoom === 'fit' ? fit() : zoomTo(flowState.zoom + (target.dataset.lcZoom === 'in' ? ZOOM.step : -ZOOM.step));
      if (locked()) return;
      if (target.matches('[data-lc-new-flow]')) return newFlow();
      if (target.matches('[data-lc-delete-flow]')) return void deleteFlow();
      if (target.matches('[data-lc-add]')) return addNode(target.dataset.lcAdd);
      if (target.matches('[data-lc-arrange]')) return arrange();
      if (target.matches('[data-lc-remove-node]')) return removeNode(flowState.node);
      if (target.matches('[data-lc-add-state]')) return addState();
      if (target.matches('[data-lc-payment-move]')) {
        const moved = move(doc.payment_states, target.dataset.lcPaymentMove, Number(target.dataset.step));
        if (!moved) return;
        changed(); redraw();
        const step = Number(target.dataset.step), again = q('[data-lc-payment-move="'+moved.slug+'"][data-step="'+step+'"]');
        (again && !again.disabled ? again : q('[data-lc-payment="'+moved.slug+'"]'))?.focus();
        say((moved.label || PAYMENT[moved.slug])+' : position '+(moved.order + 1)+' sur '+doc.payment_states.length+'.');
        return;
      }
      if (target.matches('[data-lc-move]')) {
        const moved = move(doc.states, target.dataset.lcMove, Number(target.dataset.step));
        if (!moved) return;
        changed(); redraw();
        const step = Number(target.dataset.step), again = q('[data-lc-move="'+moved.slug+'"][data-step="'+step+'"]');
        (again && !again.disabled ? again : q('[data-lc-label="'+moved.slug+'"]'))?.focus();
        say((moved.label || moved.slug)+' : position '+(moved.order + 1)+' sur '+doc.states.length+'.');
        return;
      }
      if (target.matches('[data-lc-remove]')) {
        const slug = target.dataset.lcRemove, index = states().findIndex(state => state.slug === slug);
        doc.states = doc.states.filter(state => state.slug !== slug); states().forEach((state, position) => { state.order = position; });
        changed(); redraw();
        const rest = states(); (q('[data-lc-label="'+(rest[Math.min(index, rest.length - 1)]?.slug || '')+'"]') || q('[data-lc-add-state]'))?.focus();
      }
    });
    on('input', event => {
      const target = event.target;
      if (locked()) return;
      if (target.matches('[data-lc-payment]')) { const state = doc.payment_states.find(row => row.slug === target.dataset.lcPayment); if (state) { state.label = target.value; changed(); } return; }
      if (target.matches('[data-lc-label]')) {
        const state = doc.states.find(row => row.slug === target.dataset.lcLabel);
        if (state) { state.label = target.value; changed(); const strip = q('[data-lc-track]'); if (strip) strip.innerHTML = track(); }
        return;
      }
      if (target.matches('[data-lc-flow-name]') && flow()) {
        flow().name = target.value; changed();
        const option = q('[data-lc-flow] option[value="'+flow().id+'"]');
        if (option) { option.textContent = target.value || 'Sans nom'; window.PrototypeControls?.enhance?.(q('.lc-flow-settings')); }
        return;
      }
      if (target.matches('input[data-lc-node-field], textarea[data-lc-node-field]')) editNode(target);
    });
    on('change', event => {
      const target = event.target;
      if (target.matches('[data-lc-flow]')) {
        Object.assign(flowState, {id:target.value, node:'', zoom:1, status:'', tone:''}); keepFlow(); resetSim(); paintFlows(['all'], '[data-lc-flow]');
        return;
      }
      if (locked()) return;
      if (target.matches('[data-lc-flag]')) {
        const state = doc.states.find(row => row.slug === target.dataset.slug);
        if (state) { state[target.dataset.lcFlag] = target.checked; changed(); redraw('[data-lc-flag="'+target.dataset.lcFlag+'"][data-slug="'+target.dataset.slug+'"]'); }
        return;
      }
      if (target.matches('[data-lc-native]')) { doc.native[target.dataset.lcNative] = target.checked; changed(); redraw('[data-lc-native="'+target.dataset.lcNative+'"]'); return; }
      const current = flow();
      if (!current) return;
      if (target.matches('[data-lc-flow-enabled]')) { current.enabled = target.checked; changed(); const text = q('[data-lc-flow-enabled-text]'); if (text) text.textContent = target.checked ? 'Oui' : 'Non'; return; }
      if (target.matches('[data-lc-flow-cancel]')) { current.cancel_on_status_change = target.checked; changed(); return; }
      if (target.matches('[data-lc-entry-status]')) {
        const slug = target.dataset.lcEntryStatus;
        current.statuses = target.checked ? [...new Set([...current.statuses, slug])] : current.statuses.filter(value => value !== slug); changed();
        return;
      }
      if (target.matches('select[data-lc-node-field]')) editNode(target);
    });
    // The open state of « Conditions de démarrage » survives repaints (toggle does not bubble).
    host.addEventListener('toggle', event => { if (event.target.matches?.('[data-lc-entry]')) flowState.open = event.target.open; }, {capture:true, signal:events.signal});
    on('pointerdown', event => {
      suppress = false;
      if (event.button !== 0 || !editable()) return;
      const port = event.target.closest('[data-lc-port]'), element = !port && event.target.closest('[data-lc-node]'), current = flow();
      if (!current || (!port && !element)) return;
      const box = bounds(current.nodes);
      if (port) {
        const from = current.nodes.find(node => node.id === port.dataset.node);
        if (!from) return;
        event.preventDefault();
        gesture = {type:'connect', id:event.pointerId, from, port:port.dataset.lcPort, plane:q('.lc-plane'), x:from.x - box.x + CARD.w, y:from.y - box.y + (PORT_Y[port.dataset.lcPort] ?? PORT_Y.next)};
        port.setPointerCapture?.(event.pointerId);
        return;
      }
      const node = current.nodes.find(item => item.id === element.dataset.lcNode);
      if (!node) return;
      gesture = {type:'move', id:event.pointerId, node, element, box, cx:event.clientX, cy:event.clientY, x:node.x, y:node.y, moved:false};
      element.setPointerCapture?.(event.pointerId);
    });
    window.addEventListener('pointermove', dragMove, {signal:events.signal});
    window.addEventListener('pointerup', dragEnd, {signal:events.signal});
    window.addEventListener('pointercancel', dragEnd, {signal:events.signal});
    on('submit', event => {
      if (event.target.matches('[data-lc-sim-form]')) { event.preventDefault(); if (!locked()) void simulate(event.target); return; }
      if (!event.target.matches('[data-lc-history-form]')) return;
      event.preventDefault();
      const value = event.target.elements.lead.value.trim();
      if (value && !/^[1-9]\d*$/.test(value)) { log.error = 'Indiquez un ID de lead valide.'; const node = q('[data-lc-runs]'); if (node) node.innerHTML = runs(); return; }
      log.lead = value; void loadRuns(false);
    });
    on('keydown', event => {
      const cardButton = event.target.closest('[data-lc-select]'), arrows = {ArrowLeft:[-1, 0], ArrowRight:[1, 0], ArrowUp:[0, -1], ArrowDown:[0, 1]};
      if (cardButton && arrows[event.key] && editable()) {
        const node = flow()?.nodes.find(item => item.id === cardButton.dataset.lcSelect);
        if (!node) return;
        event.preventDefault();
        const step = event.shiftKey ? 60 : 20, [dx, dy] = arrows[event.key];
        node.x = position(node.x + dx * step); node.y = position(node.y + dy * step); changed();
        paintFlows(['diagram'], '[data-lc-select="'+node.id+'"]'); revealNode(node.id);
        return;
      }
      const tabButton = event.target.closest('[data-lc-tab]');
      if (!tabButton || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const index = TABS.findIndex(([key]) => key === tabButton.dataset.lcTab);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length;
      void show(TABS[next][0], true);
    });
    // Leaving with unsaved changes (or a save under way) asks first, as on the classic page.
    window.addEventListener('beforeunload', event => { if (dirty || saving) { event.preventDefault(); event.returnValue = ''; } }, {signal:events.signal});

    const ready = load(type);
    return {ready, busy:() => dirty || !!saving, destroy() { dead = true; gesture = null; events.abort(); reading?.abort(); log.controller?.abort(); }};
  }

  window.TriplanNextLifecycles = {mount, canConnect};
})();
