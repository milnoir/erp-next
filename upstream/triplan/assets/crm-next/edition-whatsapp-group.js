/* Edition WhatsApp group in CRM Next (#639). Same endpoints and rules as the classic edition
   panel (EditionGroups\Panels, manual workflow since 19 Nov 2026): link state, organiser, sales
   owner, customer invitations, follow-up, per-traveler presence, message copy and the call
   journal. Edition writes go through the edition lease; per-lead writes use that lead's lease
   when its tab is open. Fresh data arrives through the workspace heartbeat, never a timer. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = (name, brand=false) => '<i class="'+(brand?'fa-brands':'fa-solid')+' fa-'+name+'" aria-hidden="true"></i>';
  const count = value => Number(value) || 0;
  const when = seconds => Number(seconds) > 0 ? new Date(Number(seconds)*1000).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'}) : '';
  const RESULTS = {request:'Appel lancé',response:'Réponse reçue',refused:'Refusé',error:'Erreur',queued:'En attente',creating:'Création',setup:'Préparation',ready:'Créé',joined:'Intégré',admin_ready:'Administrateur',review:'À vérifier',done:'Terminé',skipped:'Ignoré',adding:'Ajout',promoting:'Promotion',invitation_needed:'Invitation nécessaire',invitation_queued:'Invitation en attente'};
  const AUTOMATIC = 'Automatique si un seul commercial';
  const DONE = {organiser:'Organisateur enregistré.', sales:'Commercial enregistré. Les leads sans affectation manuelle héritent de l’édition.',
    'invite-all':'Demande enregistrée. Les invitations non encore traitées seront envoyées via Meta.', invite:'Invitation mise en file pour ce lead.',
    joined:'Présence mise à jour.', absent:'Présence mise à jour.'};
  const SAFE_LINK = /^https:\/\/chat\.whatsapp\.com\/[^\s]+$/i;
  const available = record => Number(record?.id) > 0 && record.canManage === true && !record.trashed;
  const tone = person => person.ok ? 'success' : person.error || person.state === 'absent' ? 'danger' : 'waiting';

  function mount(host, initial, options={}) {
    let record = initial, data = null, error = '', loading = available(initial), working = '', destroyed = false, generation = 0, markup = '';
    let filter = 'follow', logs = null, paging = false, releaseSegments = null, refocus = '', settled = {selector:'', until:0};
    const disclosures = {people:false, journal:false};
    const stamp = value => JSON.stringify([value?.revisions?.[value?.id] ?? null, value?.whatsapp || value?.whatsapp_group?.link || '']);
    let seen = stamp(initial);
    const request = (action, values, claims) => (options.request || window.TriplanNextActions.request)(action, values, claims);
    const id = () => Number(record.id);
    const locked = () => !!working || !!record.readOnly;
    host.classList.add('wa-group-card','edition-wa');
    host.innerHTML = '<div class="card-heading"><h3>Groupe WhatsApp</h3><span class="wa-group-heading" data-ewa-heading></span></div><div data-ewa-body></div><p class="wa-group-feedback" data-ewa-feedback role="status" aria-live="polite" hidden></p>';
    const feedback = host.querySelector('[data-ewa-feedback]');
    function say(text, kind='') { feedback.textContent = text; feedback.hidden = !text; feedback.dataset.tone = kind; }
    const button = (action, label, disabled, extra='', className='button soft compact') => '<button type="button" class="'+className+'" data-ewa-action="'+action+'"'+(disabled?' disabled':'')+extra+'>'+label+'</button>';
    const definition = (label, content) => '<div><dt>'+esc(label)+'</dt><dd>'+content+'</dd></div>';
    const picker = (action, label, current, enabled) => button(action, '<span>'+esc(current)+'</span>'+icon('chevron-down'), !enabled || locked(), ' aria-haspopup="menu" aria-label="'+esc(label+' : '+current)+'"', 'button soft compact edition-wa-picker');

    function facts(view) {
      const organiser = data.organiser, sales = data.sales, value = Number(sales?.value) || 0;
      const salesName = value ? (sales.choices || []).find(user => Number(user.id) === value)?.name || sales.name : AUTOMATIC;
      const salesNote = sales ? sales.reason || (sales.inherited ? (sales.id ? 'Affectation automatique : '+sales.name+'.' : 'Aucun commercial résolu. Choisissez un responsable.') : 'Affectation manuelle conservée.') : '';
      return '<dl class="identity-read workspace-facts edition-wa-facts">'
        // The link fact carries the group state; the heading keeps only its actions.
        + definition('Lien du groupe', view.ready && view.link ? '<span class="edition-wa-link">'+esc(view.link)+'</span>'
          : '<span class="wa-group-state" data-tone="waiting">'+icon('circle-exclamation')+esc(data.status?.label || 'Lien du groupe à renseigner')+'</span>')
        + (organiser ? definition('Organisateur', picker('organiser', 'Organisateur de l’édition', Number(organiser.id) ? organiser.name : 'À définir', organiser.can_manage)) : '')
        + (sales ? definition('Commercial responsable', picker('sales', 'Commercial responsable', salesName, sales.can_manage)+'<small class="field-hint">'+esc(salesNote)+'</small>') : '')
        + '</dl><p class="field-hint">Dans WhatsApp : invitez l’équipe, attribuez ses droits administrateur et réservez les messages aux administrateurs.</p>';
    }
    function invitations(view) {
      const info = view.customer || {}, counts = info.counts || {};
      const reason = !data.can_manage_leads ? 'Envoi réservé aux commerciaux et administrateurs.' : !view.ready ? 'Enregistrez d’abord le lien du groupe.'
        : !info.approved ? 'Modèle avec bouton à approuver et sélectionner dans Gestion WhatsApp.' : !view.active ? 'Édition inactive : envoi indisponible.'
        : !info.phones ? 'Aucun numéro éligible.' : info.phones+' numéro(s) distinct(s). Les invitations déjà acceptées ne sont pas renvoyées.';
      const automatic = view.late_invitations?.enabled ? 'Nouveaux inscrits : invitation automatique dès confirmation et paiement.'
        : view.late_invitations?.started ? 'Invitations automatiques en pause : vérifiez l’édition et le modèle, puis relancez l’envoi groupé.'
        : 'Le premier envoi groupé active les invitations automatiques des nouveaux inscrits confirmés et payés.';
      const allowed = data.can_manage_leads && view.ready && view.active && info.approved && count(info.phones) > 0;
      return '<section class="edition-wa-panel" aria-labelledby="ewa-invite-'+id()+'"><h4 id="ewa-invite-'+id()+'">Invitation des clients</h4>'
        + '<p class="edition-wa-metric"><strong>'+count(counts.accepted)+' / '+count(counts.total)+'</strong><span>invitations acceptées par Meta</span></p>'
        + '<ul class="edition-wa-counts"><li>'+count(counts.pending)+' en attente</li><li>'+count(counts.errors)+' à vérifier</li><li>'+count(counts.clicked)+' lien(s) cliqué(s)</li></ul>'
        + '<p class="field-hint">'+esc(reason)+'</p><p class="field-hint">'+esc(automatic)+'</p>'
        + button('invite-all', icon('whatsapp',true)+'Envoyer le lien aux clients', !allowed || locked(), '', 'button primary compact')+'</section>';
    }
    function followUp(view) {
      const counts = view.customer?.counts || {};
      return '<section class="edition-wa-panel" aria-labelledby="ewa-follow-'+id()+'"><h4 id="ewa-follow-'+id()+'">Suivi des clients</h4>'
        + '<ul class="edition-wa-counts"><li><strong>'+count(counts.clicked)+'</strong> lien(s) cliqué(s)</li><li><strong>'+count(counts.confirmed)+'</strong> présence(s) confirmée(s)</li><li><strong>'+count(counts.follow_up)+'</strong> à relancer</li></ul>'
        + '<p class="field-hint">Un clic indique une adhésion présumée, pas une présence vérifiée. Les leads sans clic ni confirmation restent à relancer ; une absence signalée les remet dans cette liste.</p></section>';
    }
    function person(row, view) {
      const lead = Number(row.id), name = row.name || 'Lead n° '+lead, invitation = row.invitation;
      const actions = data.can_manage_leads ? '<div class="edition-wa-person-actions">'
        + (invitation ? button('invite', icon('whatsapp',true)+esc(invitation.label || 'Envoyer le lien'), !invitation.can_send || locked(), ' data-ewa-lead="'+lead+'" aria-label="'+esc((invitation.label || 'Envoyer le lien')+' à '+name)+'"'+(invitation.reason ? ' title="'+esc(invitation.reason)+'"' : '')) : '')
        + button('joined', icon('user-check')+'Confirmer', !row.can_confirm || locked(), ' data-ewa-lead="'+lead+'" aria-label="'+esc('Confirmer la présence de '+name)+'"')
        + button('absent', icon('user-clock')+'À relancer', !row.can_confirm || locked(), ' data-ewa-lead="'+lead+'" aria-label="'+esc('Marquer à relancer : '+name)+'"')
        + (view.ready ? '<button type="button" class="icon-button" data-ewa-action="copy" data-ewa-lead="'+lead+'" aria-label="'+esc('Copier le message pour '+name)+'" title="Copier le message"'+(working?' disabled':'')+'>'+icon('copy')+'</button>' : '')
        + '</div>' : '';
      return '<li class="edition-wa-person"><div class="edition-wa-person-main"><button type="button" class="table-contact-link" data-lead="'+lead+'">'+esc(name)+'</button><small>N° '+lead+'</small>'
        + '<span class="wa-group-state" data-tone="'+tone(row)+'">'+esc(row.label || 'Statut inconnu')+'</span></div>'
        + (row.error ? '<p class="edition-wa-error">'+esc(row.error)+'</p>' : '')
        + (row.clicked_at ? '<small class="field-hint">Lien cliqué le '+esc(when(row.clicked_at))+'</small>' : '')+actions+'</li>';
    }
    function people(view) {
      const everyone = view.customer?.people || [], pending = everyone.filter(row => !row.ok), rows = filter === 'all' ? everyone : pending;
      const segments = window.PrototypeSegments?.html('Voyageurs affichés', [['follow','À relancer · '+pending.length],['all','Tous · '+everyone.length]], filter, {controlled:true, attribute:'data-ewa-filter', className:'edition-wa-filter'}) || '';
      const list = rows.length ? '<ul class="edition-wa-people">'+rows.map(row => person(row, view)).join('')+'</ul>'
        : '<p class="edition-section-state">'+(filter === 'all' ? 'Aucun client confirmé et payé.' : 'Aucun lead à relancer.')+'</p>';
      return '<details class="edition-wa-disclosure" data-ewa-disclosure="people"'+(disclosures.people?' open':'')+'><summary>Voyageurs <span class="count">'+everyone.length+'</span></summary>'+segments+list+'</details>';
    }
    function journal() {
      const rows = logs?.rows || [];
      const table = rows.length ? '<div class="edition-wa-log" tabindex="0" role="region" aria-label="Historique technique des appels"><table><thead><tr><th scope="col">Date</th><th scope="col">Opération</th><th scope="col">Résultat</th><th scope="col">Demandé par</th><th scope="col">HTTP</th><th scope="col">Durée</th><th scope="col">Détail</th></tr></thead><tbody>'
        + rows.map(row => '<tr><td>'+esc(row.created_at)+'</td><td>'+esc(row.operation)+'</td><td>'+esc(RESULTS[row.state] || row.state)+'</td><td>'+esc(row.actor)+'</td><td>'+(count(row.http_code) || '—')+'</td><td>'+(count(row.duration_ms) ? count(row.duration_ms)+' ms' : '—')+'</td><td>'+esc(row.detail || '—')+'</td></tr>').join('')+'</tbody></table></div>'
        : '<p class="edition-section-state">Aucun appel enregistré. L’historique commence avec l’activation de cette fonctionnalité.</p>';
      return '<details class="edition-wa-disclosure" data-ewa-disclosure="journal"'+(disclosures.journal?' open':'')+'><summary>Historique technique des appels</summary>'+table
        + (logs?.has_more ? button('more', paging ? 'Chargement…' : 'Charger les appels précédents', paging || !!working) : '')+'</details>';
    }
    function body() {
      if (!data) return loading ? '<div class="edition-pool-loading" role="status"><span class="sr-only">Chargement du groupe…</span><span class="skeleton-bar" aria-hidden="true"></span><span class="skeleton-bar" aria-hidden="true"></span></div>'
        : '<p class="field-hint" role="alert">'+esc(error || 'Groupe WhatsApp indisponible.')+'</p>'+button('retry', icon('rotate')+'Réessayer', false);
      const view = data.overview || {};
      return facts(view)+'<div class="edition-wa-panels">'+invitations(view)+followUp(view)+'</div>'+people(view)+journal();
    }
    function render() {
      if (destroyed) return;
      host.hidden = !available(record);
      if (host.hidden) return;
      const link = data ? data.overview?.link || '' : record.whatsapp || record.whatsapp_group?.link || '';
      const heading = (SAFE_LINK.test(link) ? '<a class="icon-button" href="'+esc(link)+'" target="_blank" rel="noopener noreferrer" aria-label="Ouvrir le groupe WhatsApp" title="Ouvrir le groupe WhatsApp">'+icon('arrow-up-right-from-square')+'</a>' : '')
        + (data?.can_link === true && !record.readOnly ? '<button type="button" class="icon-button" data-action="edition-whatsapp" aria-label="Modifier le lien du groupe WhatsApp" title="Modifier le lien du groupe"'+(working?' disabled':'')+'>'+icon('pen')+'</button>' : '');
      const next = heading+'\u0000'+body();
      host.setAttribute('aria-busy', String(loading || !!working));
      if (next === markup) return;
      // A pressed control is disabled while its write runs: restore focus once it is usable again.
      const focus = selectorOf(document.activeElement) || (lost() ? refocus || (Date.now() < settled.until ? settled.selector : '') : '');
      const scroll = host.querySelector('.edition-wa-log')?.scrollLeft || 0;
      markup = next;
      const [head, content] = next.split('\u0000');
      host.querySelector('[data-ewa-heading]').innerHTML = head;
      releaseSegments?.(); releaseSegments = null;
      const target = host.querySelector('[data-ewa-body]'); target.innerHTML = content;
      if (target.querySelector('.crm-segments')) releaseSegments = window.PrototypeSegments?.mount?.(target) || null;
      const log = target.querySelector('.edition-wa-log'); if (log) log.scrollLeft = scroll;
      if (!focus) return;
      if (host.querySelector(focus+':not(:disabled)')) { focusBack(focus); refocus = ''; }
      else if (working || loading || paging) refocus = focus;
      else { refocus = ''; focusBack(focus); }
    }
    function selectorOf(node) {
      if (!node || !host.contains(node)) return '';
      if (node.dataset.ewaAction) return '[data-ewa-action="'+node.dataset.ewaAction+'"]'+(node.dataset.ewaLead ? '[data-ewa-lead="'+node.dataset.ewaLead+'"]' : '');
      if (node.dataset.ewaFilter) return '[data-ewa-filter="'+node.dataset.ewaFilter+'"]';
      return node.matches('summary') && node.parentElement?.dataset.ewaDisclosure ? '[data-ewa-disclosure="'+node.parentElement.dataset.ewaDisclosure+'"] > summary' : '';
    }
    function lost() { return !document.activeElement || document.activeElement === document.body; }
    // A traveler who leaves the filtered list hands focus to the list heading.
    function focusBack(selector) {
      const node = host.querySelector(selector+':not(:disabled)') || (selector.includes('data-ewa-lead') ? host.querySelector('[data-ewa-disclosure="people"] > summary') : null);
      node?.focus({preventScroll:true});
    }
    function accept(result, {append=false}={}) {
      data = result;
      const fresh = result?.logs || {rows:[], has_more:false, before:0};
      if (append && logs) logs = {rows:[...logs.rows, ...fresh.rows.filter(row => !logs.rows.some(other => String(other.id) === String(row.id)))], has_more:fresh.has_more, before:fresh.before};
      else if (logs?.extended) {
        // A refresh returns the newest page: keep the older pages the user already loaded.
        const rows = [...fresh.rows, ...logs.rows.filter(row => !fresh.rows.some(other => String(other.id) === String(row.id)))].sort((a, b) => Number(b.id) - Number(a.id));
        logs = {rows, has_more:logs.has_more, before:logs.before, extended:true};
      } else logs = {rows:fresh.rows || [], has_more:!!fresh.has_more, before:Number(fresh.before) || 0};
      if (append) logs.extended = true;
    }
    async function load({quiet=false, append=false}={}) {
      if (destroyed || !available(record) || working || (append && paging)) return;
      const ticket = append ? generation : ++generation;
      if (append) paging = true; else { loading = true; if (!quiet) error = ''; }
      render();
      try {
        const result = await request('triplan_wa_group_read', {record_id:id(), ...(append ? {before:logs?.before || 0} : {})});
        if (destroyed || ticket !== generation) return;
        accept(result, {append}); error = '';
      } catch (failure) {
        if (destroyed || ticket !== generation) return;
        if (append || (quiet && data)) say(failure.message, 'error'); else error = failure.message;
      } finally {
        if (append) paging = false; else if (ticket === generation) loading = false;
        render();
      }
    }
    async function write(key, run, {reload=false}={}) {
      if (working || destroyed) return;
      const origin = selectorOf(document.activeElement);
      working = key; ++generation; loading = false; say(''); render(); options.onChange?.();
      try {
        const result = await run();
        if (destroyed) return;
        if (result && typeof result === 'object' && result.overview) accept(result);
        say(DONE[key], 'success');
      } catch (failure) {
        if (destroyed) return;
        say(failure.message, 'error');
        reload = reload || !!failure.saved || !!failure.uncertain;
      } finally {
        working = '';
        // The record may re-attach this block after its refresh; keep the pressed control reachable.
        if (origin) settled = {selector:origin, until:Date.now()+1500};
        if (!destroyed) { render(); options.onChange?.(); if (reload) void load({quiet:true}); }
      }
    }
    const editionWrite = (key, action, values) => {
      if (typeof options.guardedAction !== 'function') { say('Cette fiche ne peut pas être modifiée.', 'error'); return; }
      return write(key, () => options.guardedAction(claims => request(action, {record_id:id(), ...values}, claims), {refresh:true}));
    };
    // A lead write needs no edition lease. The server accepts it while nobody holds the lead;
    // an open tab of that lead lends its own lease (and refreshes it) through leadAction.
    const leadWrite = (key, lead, values) => write(key, () => {
      const send = claims => request('triplan_wa_group_action', {record_id:lead, ...values}, claims || undefined);
      return typeof options.leadAction === 'function' ? options.leadAction(lead, send) : send();
    }, {reload:true});
    const find = lead => (data?.overview?.customer?.people || []).find(row => Number(row.id) === lead);
    async function inviteAll() {
      const view = data?.overview, phones = count(view?.customer?.phones);
      if (!view || locked()) return;
      const accepted = await (window.CrmConfirm?.open({title:'Envoyer les invitations WhatsApp à '+phones+' numéro(s) de clients confirmés et payés ?',
        message:'Uniquement cette édition. Les envois déjà acceptés ou incertains ne seront pas répétés. Les nouveaux inscrits confirmés et payés recevront ensuite leur invitation automatiquement.',
        confirmLabel:'Envoyer les invitations', cancelLabel:'Annuler'}) ?? Promise.resolve(false));
      if (accepted && !destroyed && !locked() && data?.overview?.token === view.token) await editionWrite('invite-all', 'triplan_wa_group_action', {operation:'invite_customer', expected:view.token});
    }
    async function invite(lead) {
      const row = find(lead), invitation = row?.invitation;
      if (!invitation?.can_send || locked()) return;
      const label = invitation.label || 'Envoyer le lien';
      const accepted = await (window.CrmConfirm?.open({title:label+' à '+(row.name || 'ce lead')+' (#'+lead+') ?', message:invitation.warning || 'Ce message sera envoyé uniquement au numéro de ce lead.', confirmLabel:label, cancelLabel:'Annuler'}) ?? Promise.resolve(false));
      if (accepted && !destroyed && !locked() && find(lead)?.invitation?.token === invitation.token) await leadWrite('invite', lead, {operation:'invite_customer', expected:invitation.token});
    }
    async function copy(lead) {
      if (working || destroyed) return;
      working = 'copy'; say('Préparation du message…'); render();
      let text = '';
      try { text = String((await request('triplan_wa_group_read', {record_id:lead, operation:'copy'})).message || ''); }
      catch (failure) { if (!destroyed) { working = ''; say(failure.message, 'error'); render(); } return; }
      if (destroyed) return;
      // Re-enable first, so the shared copy check lands on the live button and stays visible.
      working = ''; render();
      try {
        const live = host.querySelector('[data-ewa-action="copy"][data-ewa-lead="'+lead+'"]');
        if (window.PrototypeCopy?.write) await window.PrototypeCopy.write(live, text); else await navigator.clipboard.writeText(text);
        if (!destroyed) say('Message copié. Collez-le dans la conversation WhatsApp du client.', 'success');
      } catch (_) { if (!destroyed) say('Copie refusée par le navigateur. Autorisez l’accès au presse-papiers puis réessayez.', 'error'); }
    }
    function choose(kind, trigger) {
      const state = data?.[kind]; if (!state?.can_manage || locked()) return;
      const value = Number(kind === 'organiser' ? state.id : state.value) || 0;
      const choices = (state.choices || []).map(user => ({action:String(user.id), label:user.name, icon:Number(user.id) === value ? 'check' : 'user'}));
      const items = kind === 'sales' ? [{action:'0', label:AUTOMATIC, icon:value ? 'wand-magic-sparkles' : 'check'}, ...choices] : choices;
      const label = kind === 'organiser' ? 'Organisateur de l’édition' : 'Commercial responsable';
      window.PrototypeRecords.openMenu(trigger, items, choice => {
        if (Number(choice) === value || destroyed || locked()) return;
        void editionWrite(kind, kind === 'organiser' ? 'triplan_wa_group_organiser' : 'triplan_wa_group_sales', kind === 'organiser' ? {organiser_id:choice, expected:value} : {user_id:choice, expected:value});
      }, {label, heading:label});
    }
    host.addEventListener('toggle', event => {
      const node = event.target.closest?.('[data-ewa-disclosure]');
      if (node && host.contains(node)) disclosures[node.dataset.ewaDisclosure] = node.open;
    }, true);
    host.addEventListener('click', event => {
      const segment = event.target.closest('[data-ewa-filter]');
      if (segment && host.contains(segment)) { if (filter !== segment.dataset.ewaFilter) { filter = segment.dataset.ewaFilter; render(); } return; }
      const target = event.target.closest('[data-ewa-action]'); if (!target || target.disabled || !host.contains(target)) return;
      const action = target.dataset.ewaAction, lead = Number(target.dataset.ewaLead) || 0;
      if (action === 'retry') { say(''); void load(); }
      else if (action === 'more') void load({append:true});
      else if (action === 'organiser' || action === 'sales') choose(action, target);
      else if (action === 'invite-all') void inviteAll();
      else if (action === 'invite' && lead) void invite(lead);
      else if (action === 'copy' && lead) void copy(lead);
      else if ((action === 'joined' || action === 'absent') && lead && !locked()) void leadWrite(action, lead, {operation:action, expected:data?.overview?.version || ''});
    });
    render(); void load();
    return {
      sync(next) {
        record = next;
        const changed = stamp(next) !== seen; seen = stamp(next);
        if (available(record) && (!data && !loading && !error || changed && data)) void load({quiet:!!data}); else render();
        if (lost() && Date.now() < settled.until && host.isConnected) focusBack(settled.selector);
      },
      refresh: () => load({quiet:true}),
      busy: () => !!working || paging,
      hasDraft: () => false,
      destroy() { destroyed = true; ++generation; releaseSegments?.(); return true; },
    };
  }
  window.TriplanNextEditionWhatsApp = {mount};
})();
