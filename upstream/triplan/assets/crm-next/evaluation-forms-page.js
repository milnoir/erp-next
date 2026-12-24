/* « Formulaires d’évaluation » (#650): the classic /CRM/evaluation-forms page for its six form types, one tab each
   (?type= opens one and follows it). Each type shows its evaluation journey: the classic flow line and notes, the links
   to its email and the WhatsApp library, the group-trip WhatsApp workflow (two templates and the 24-hour reminder,
   save_whatsapp_evaluation_workflow) or the activity / YouVIP / team one (save_evaluation_type_workflow), and the daily
   send time shared by the automatic types (save_whatsapp_evaluation_schedule) with its classic « Fin simulée » example.
   Then the form: its texts and its questions (edit, hide, require, reorder, remove with a confirmation, add a rating or
   a free answer; KPI column and « non concerné » option for ratings, the asked scope for the team form), saved whole
   under the revision it was read at (save_evaluation_form; a 409 keeps the draft and offers to reload), beside a live
   preview and the link to the saved public version. Each type keeps its unsaved draft while another tab is open.
   Reads go through triplan_next_evaluation_forms; every request goes through CrmNextTransport. Saves stay on the
   classic actions, so only administrators save, as on the classic page. #whatsapp-evaluation-workflow and
   #whatsapp-schedule (the classic anchors) scroll to their section. */
(() => {
  'use strict';
  const ACTION = 'triplan_next_evaluation_forms';
  const COPY = [['title', 'Titre', 200, false], ['submit_label', 'Texte du bouton', 100, false], ['intro', 'Introduction', 1000, true],
    ['success_message', 'Message de remerciement', 1000, true], ['footer', 'Texte sous le bouton', 1000, true]];
  const SCOPES = [['general', 'Une fois par édition'], ['provider', 'Pour chaque prestataire confirmé'], ['driver', 'Pour chaque chauffeur affecté']];
  const PREFIX = {provider:'[Chaque prestataire] ', driver:'[Chaque chauffeur] '};
  const NOTES = {
    youvip:'Une réservation confirmée passe en voyage en cours le jour du départ, puis en voyage terminé après le dernier jour indiqué sur le lead. Les dates de début et de fin sont nécessaires.',
    activity:'L’activité terminée déclenche l’évaluation et ses messages. Les demandes WhatsApp attendent un modèle configuré.',
    team:'À la fin de chaque édition, les accompagnateurs et membres de repérage affectés reçoivent une évaluation personnelle. Leur lien personnel suffit, sans connexion. Les questions « Par prestataire » sont répétées pour chaque prestataire confirmé (Traité). Les notes sont sur 10 ; chaque édition compte autant dans le score final.'};
  const ANCHORS = ['whatsapp-evaluation-workflow', 'whatsapp-schedule'];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = (name, family = 'solid') => '<i class="fa-'+family+' fa-'+name+'" aria-hidden="true"></i>';
  const safe = value => { if (!value) return ''; try { const url = new URL(value, location.href); return /^https?:$/.test(url.protocol) ? url.href : ''; } catch { return ''; } };
  const clone = value => JSON.parse(JSON.stringify(value));
  const MESSAGES = {failed:'Formulaires d’évaluation indisponibles. Réessayez.', offline:'Connexion impossible. Réessayez.',
    uncertain:'Résultat de l’enregistrement inconnu. Rechargez la version enregistrée avant de réessayer.'};

  // Reads and saves through the shared transport; a save that leaves no usable answer is « uncertain ».
  const call = (action, fields, signal, write) => window.CrmNextTransport.read(action, fields, signal, 'POST', {object:true, write, messages:MESSAGES});

  function mount(host, options = {}) {
    const read = options.request || (signal => call(ACTION, {operation:'read'}, signal, false));
    const send = options.save || ((action, fields, signal) => call(action, fields, signal, true));
    const notice = options.notice || (() => {}), confirm = options.confirm || (spec => window.CrmConfirm?.open(spec) ?? Promise.resolve(false));
    const events = new AbortController(), on = (kind, handler, capture = false) => host.addEventListener(kind, handler, {signal:events.signal, capture});
    let data = null, failure = '', type = '', reading = null, dead = false, anchor = ANCHORS.includes(location.hash.slice(1)) ? location.hash.slice(1) : '';
    // Per type: the form draft (form, dirty, open questions, save status) and the WhatsApp workflow draft; one send-time draft.
    const drafts = {}, flows = {}, clock = {value:null, busy:false, status:['', '']};
    const q = selector => host.querySelector(selector);
    const typeOf = key => (data?.types || []).find(item => item.key === key);
    const focusChoice = select => setTimeout(() => {
      if (!select?.isConnected) return;
      ((select.classList.contains('choice-native-hidden') && select.parentElement.querySelector('.choice-control .dropdown-toggle')) || select).focus();
    }, 0);

    function draft(key = type) {
      if (!drafts[key]) {
        const form = clone(data.forms[key]);
        drafts[key] = {form, dirty:false, busy:false, stale:false, open:new Set(), status:['', '']};
      }
      return drafts[key];
    }
    const saved = key => key === 'group_trip' ? data.workflow : data.workflows?.[key];
    function flow(key = type) {
      // A saved template no longer offered starts empty, as the classic select showed and posted it.
      const offered = name => templates(key).some(item => item.key === name) ? name : '';
      if (!flows[key]) { const value = saved(key) || {enabled:false, first:'', reminder:''}; flows[key] = {values:{enabled:!!value.enabled, first:offered(value.first), reminder:offered(value.reminder)}, dirty:false, busy:false, status:['', '']}; }
      return flows[key];
    }
    const dirty = () => Object.values(drafts).some(item => item.dirty) || Object.values(flows).some(item => item.dirty) || clock.value !== null;
    const unload = event => { if (dirty()) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', unload, {signal:events.signal});

    /* Journey: the classic flow line, notes and links, then the WhatsApp workflow and the shared send time. */
    // The group-trip workflow takes templates with or without points; the other types only those without points.
    const templates = key => (data.templates || []).filter(item => key === 'group_trip' ? ['points', 'no_points'].includes(item.format) : item.format === 'no_points');
    function templateOptions(key, chosen) {
      const list = templates(key);
      const known = list.some(item => item.key === chosen);
      return (key === 'group_trip' ? (known ? '' : '<option value="" selected>Choisir un modèle</option>') : '<option value=""'+(chosen ? '' : ' selected')+'>En attente d’un modèle Meta</option>')
        +list.map(item => '<option value="'+esc(item.key)+'"'+(item.key === chosen ? ' selected' : '')+'>'+esc(item.label+' · '+item.language)+'</option>').join('');
    }
    const say = (name, [text, tone]) => { const node = q('[data-eform-status="'+name+'"]'); if (node) { node.textContent = text; node.dataset.tone = tone; } };
    const statusLine = (name, [text, tone]) => '<p class="eform-status" role="status" data-eform-status="'+name+'" data-tone="'+esc(tone)+'">'+esc(text)+'</p>';
    const flowState = values => values.enabled ? 'Rappel automatique activé' : 'Rappel automatique désactivé';

    function workflowForm() {
      const item = flow(), values = item.values, current = saved(type) || {}, lock = !data.canEdit || item.busy ? ' disabled' : '', group = type === 'group_trip';
      const steps = group ? [['first', '1', 'Premier message', 'Envoyé après le voyage, à l’heure quotidienne configurée.'], ['reminder', '2', 'Rappel après 24 h', 'Un seul rappel par lead. Les évaluations déjà remplies sont exclues.']]
        : [['first', '1', 'Premier message', ''], ['reminder', '2', 'Deuxième et dernier message', '']];
      const library = '<a href="'+esc(safe(data.links?.whatsappTemplates))+'">'+(group ? 'Gérer les modèles de messages' : 'Bibliothèque WhatsApp')+'</a>';
      return '<section class="eform-sub" id="whatsapp-evaluation-workflow" aria-labelledby="eform-flow-title"><div class="eform-sub-head"><h3 id="eform-flow-title">'+(group ? 'Évaluation et rappel à 24 h' : 'Modèles WhatsApp et rappel')+'</h3>'
        +'<span class="badge'+(current.enabled ? '' : ' neutral')+'" data-eform-flow-state>'+esc(flowState(current))+'</span></div>'
        +(group ? '<p class="eform-hint">Le rappel part 24 heures après le premier envoi confirmé, uniquement si l’évaluation n’est toujours pas remplie.</p>' : '')
        +'<form class="eform-flow" data-eform-flow novalidate>'
        +'<label class="switch-field eform-switch"><span>'+(group ? 'Activer le rappel automatique' : 'Envoyer un dernier rappel après 24 h si le premier message a réussi et que l’évaluation reste vide')+'</span>'
        +'<input class="crm-toggle" type="checkbox" role="switch" name="enabled"'+(values.enabled ? ' checked' : '')+lock+'></label>'
        +'<div class="eform-steps">'+steps.map(([name, number, label, help]) => '<label class="field eform-step"><span class="eform-step-title"><span class="eform-step-number" aria-hidden="true">'+number+'</span>'+esc(label)+'</span>'
          +(help ? '<small>'+esc(help)+'</small>' : '')+'<select name="'+name+'" aria-label="'+esc(label+' : modèle WhatsApp')+'"'+lock+'>'+templateOptions(type, values[name])+'</select></label>').join('')+'</div>'
        +(group ? '<p class="eform-hint">'+icon('circle-info')+' S’applique aux nouveaux envois réussis après activation. Aucun rattrapage des anciens messages. Les tests CRM sont exclus.</p>'
          : '<p class="eform-hint">Ajoutez dans la bibliothèque un modèle approuvé pour les évaluations sans points, puis associez ses variables aux données CRM. Aucun point n’est attribué à ce parcours.'
            +(type === 'team' ? ' Le modèle équipe doit utiliser le lien d’évaluation ; prénom et texte fixe sont facultatifs. Les demandes attendent tant qu’aucun modèle n’est choisi.' : '')+'</p>')
        +'<div class="eform-actions">'+(data.canEdit ? '<button class="button primary" data-eform-flow-save'+(item.busy ? ' disabled aria-busy="true"' : '')+'>'+icon('floppy-disk')+'<span>'+(item.busy ? 'Enregistrement…' : 'Enregistrer le workflow')+'</span></button>' : '')
        +'<span class="eform-link">'+library+'</span></div>'+statusLine('flow', item.status)+'</form></section>';
    }

    function scheduleForm() {
      const schedule = data.schedule || {}, value = clock.value ?? schedule.time ?? '', lock = !data.canEditTime || clock.busy ? ' disabled' : '';
      return '<section class="eform-sub" id="whatsapp-schedule" aria-labelledby="eform-clock-title"><div class="eform-sub-head"><h3 id="eform-clock-title">Heure des évaluations</h3>'
        +'<span class="badge neutral">'+icon('clock')+esc((schedule.time || '—')+' · '+(schedule.timezone || ''))+'</span></div>'
        +'<p class="eform-hint">Horaire commun aux voyages, activités et YouVIP. La première tentative est planifiée au premier horaire configuré atteint après la fin réelle du voyage.</p>'
        +'<form class="eform-clock" data-eform-clock novalidate><label class="field eform-time"><span>Heure standard d’envoi</span><input type="time" name="send_time" step="60" required value="'+esc(value)+'"'+lock+'>'
        +'<small>Si l’expérience se termine après cette heure, le message est planifié le lendemain à la même heure.</small></label>'
        +'<p class="eform-example">'+icon('calendar-check')+'<span><strong>Calcul testable sans envoi</strong> Fin simulée maintenant : '+esc(schedule.endedAt || '—')+' → WhatsApp : '+esc(schedule.dueAt || '—')+'.</span></p>'
        +'<div class="eform-actions">'+(data.canEditTime ? '<button class="button primary" data-eform-clock-save'+(clock.busy ? ' disabled aria-busy="true"' : '')+'>'+icon('floppy-disk')+'<span>'+(clock.busy ? 'Enregistrement…' : 'Enregistrer l’heure')+'</span></button>' : '')
        +(safe(data.links?.simulator) ? '<a class="button" href="'+esc(safe(data.links.simulator))+'">'+icon('flask')+'<span>Tester le workflow sans attendre</span></a>' : '')+'</div>'
        +statusLine('clock', clock.status)+'</form></section>';
    }

    function journey() {
      const meta = typeOf(type) || {}, automatic = !!meta.automatic, team = type === 'team';
      const flowLine = team ? 'Édition terminée → Évaluation équipe → WhatsApp' : automatic ? 'Fin de l’expérience → Évaluation à remplir → Email et WhatsApp' : 'Formulaire prêt à personnaliser · Automatisation à définir';
      const email = new URL(safe(data.links?.emails) || location.href);
      email.search = new URLSearchParams({group:'evaluation', template:type === 'group_trip' ? 'evaluation_request' : 'evaluation_request_'+type, view:'template'}).toString();
      const links = team ? '<a class="button" href="'+esc(safe(data.links?.teamEvaluations))+'">'+icon('people-group')+'<span>Évaluations équipe</span></a>'
        : automatic ? '<a class="button" href="'+esc(email.href)+'">'+icon('envelope')+'<span>Modifier l’email</span></a><a class="button" href="'+esc(safe(data.links?.whatsappTemplates))+'">'+icon('whatsapp', 'brands')+'<span>Bibliothèque WhatsApp</span></a>' : '';
      return '<section class="card eform-block eform-journey" aria-labelledby="eform-journey-title"><div class="eform-block-head"><div><h2 id="eform-journey-title">Parcours de l’évaluation</h2><p class="eform-flow-line">'+esc(flowLine)+'</p></div>'
        +'<span class="badge'+(type === 'group_trip' ? '' : ' neutral')+'">'+icon(type === 'group_trip' ? 'gift' : 'ban')+(type === 'group_trip' ? 'Points fidélité conservés' : 'Sans points fidélité')+'</span></div>'
        +(NOTES[type] ? '<p class="eform-note">'+esc(NOTES[type])+'</p>' : '')
        +(links ? '<div class="eform-actions">'+links+'</div>' : '')
        +(automatic ? '<div class="eform-subs">'+workflowForm()+scheduleForm()+'</div>' : '')+'</section>';
    }

    /* Form editor: texts, then one disclosure per question. */
    const kindLabel = question => question.enabled ? (question.type === 'rating' ? 'Note / 10' : 'Texte') : 'Masquée';
    const check = (field, label, checked, lock) => '<label class="eform-check"><input type="checkbox" data-eform-field="'+field+'"'+(checked ? ' checked' : '')+lock+'><span>'+esc(label)+'</span></label>';
    function questionRow(question, index, total) {
      const item = draft(), lock = !data.canEdit || item.busy ? ' disabled' : '', ro = !data.canEdit || item.busy ? ' readonly' : '', rating = question.type === 'rating';
      const scope = type === 'team' ? '<label class="field"><span>Question posée</span><select data-eform-field="scope"'+lock+'>'+SCOPES.map(([key, label]) => '<option value="'+key+'"'+((question.scope || 'general') === key ? ' selected' : '')+'>'+esc(label)+'</option>').join('')+'</select></label>' : '';
      const options = rating && type !== 'team' ? (type === 'group_trip' ? '<div class="eform-option">'+check('include_in_kpi', 'Inclure dans le tableau KPI', question.include_in_kpi, lock)
          +'<label class="field"><span>Libellé de la colonne KPI</span><input data-eform-field="kpi_label" maxlength="500" value="'+esc(question.kpi_label)+'"'+ro+'></label>'
          +'<small class="eform-hint">Ce choix s’applique aussi aux réponses déjà enregistrées.</small></div>' : '')
        +'<div class="eform-option">'+check('allow_not_applicable', 'Autoriser une réponse non applicable', question.allow_not_applicable, lock)
        +'<label class="field" data-eform-skip'+(question.allow_not_applicable ? '' : ' hidden')+'><span>Texte de la case à cocher</span><input data-eform-field="not_applicable_label" maxlength="500" value="'+esc(question.not_applicable_label)+'"'+(question.allow_not_applicable ? ' required' : '')+ro+'></label></div>' : '';
      const label = question.label || 'Nouvelle question';
      return '<details class="eform-question" data-eform-question="'+index+'"'+(item.open.has(question.name) ? ' open' : '')+'><summary><span class="eform-number" aria-hidden="true">'+(index + 1)+'</span>'
        +'<strong data-eform-title>'+esc(label)+'</strong><span class="badge'+(question.enabled ? '' : ' neutral')+'" data-eform-kind>'+esc(kindLabel(question))+'</span>'+icon('chevron-down')+'</summary>'
        +'<div class="eform-question-body">'+scope
        +'<label class="field"><span>Question</span><input data-eform-field="label" maxlength="500" required value="'+esc(question.label)+'"'+ro+'></label>'
        +'<label class="field"><span>Aide à la réponse <small>facultatif</small></span><textarea data-eform-field="hint" maxlength="1000" rows="2"'+ro+'>'+esc(question.hint)+'</textarea></label>'
        +'<div class="eform-checks">'+check('enabled', 'Afficher', question.enabled, lock)+check('required', 'Réponse obligatoire', question.required, lock)+'</div>'
        +options
        +'<label class="field"><span>Identifiant permanent</span><input value="'+esc(question.name)+'" readonly></label>'
        +(data.canEdit ? '<div class="eform-actions eform-question-actions"><button type="button" class="button compact" data-eform-move="-1"'+(index === 0 || item.busy ? ' disabled' : '')+' aria-label="Monter « '+esc(label)+' »">'+icon('arrow-up')+'<span>Monter</span></button>'
          +'<button type="button" class="button compact" data-eform-move="1"'+(index === total - 1 || item.busy ? ' disabled' : '')+' aria-label="Descendre « '+esc(label)+' »">'+icon('arrow-down')+'<span>Descendre</span></button>'
          +'<button type="button" class="button compact eform-danger" data-eform-remove'+(item.busy ? ' disabled' : '')+' aria-label="Retirer « '+esc(label)+' »">'+icon('trash-can', 'regular')+'<span>Retirer</span></button></div>' : '')
        +'</div></details>';
    }
    const count = form => { const active = form.questions.filter(question => question.enabled).length; return active+' active'+(active > 1 ? 's' : '')+' / '+form.questions.length; };
    const stateText = item => item.dirty ? 'Modifications non enregistrées' : 'Enregistré';

    function editor() {
      const item = draft(), form = item.form, lock = !data.canEdit || item.busy ? ' disabled' : '', ro = !data.canEdit || item.busy ? ' readonly' : '';
      return '<form class="card eform-block eform-editor" data-eform-editor novalidate aria-labelledby="eform-editor-title"'+(item.busy ? ' aria-busy="true"' : '')+'>'
        +'<div class="eform-editor-head"><h2 id="eform-editor-title">Contenu du formulaire</h2><span class="badge'+(item.dirty ? ' amber' : ' neutral')+'" data-eform-state>'+esc(stateText(item))+'</span>'
        +(data.canEdit ? '<div class="eform-actions"><button type="button" class="button" data-eform-discard'+(item.dirty && !item.busy ? '' : ' disabled')+'>'+icon('rotate-left')+'<span>Annuler</span></button>'
          +'<button class="button primary" data-eform-save'+(item.busy ? ' disabled aria-busy="true"' : '')+'>'+icon('floppy-disk')+'<span>'+(item.busy ? 'Enregistrement…' : 'Enregistrer le formulaire')+'</span></button></div>' : '')+'</div>'
        +statusLine('form', item.status)
        +(item.stale ? '<p class="eform-stale">'+icon('triangle-exclamation')+'<span>Votre brouillon est conservé. Rechargez la version enregistrée pour repartir de celle-ci.</span><button type="button" class="button compact" data-eform-reload>'+icon('rotate-right')+'<span>Recharger la version enregistrée</span></button></p>' : '')
        +'<div class="eform-copy">'+COPY.map(([key, label, max, area]) => '<label class="field'+(area ? ' is-wide' : '')+'"><span>'+esc(label)+'</span>'
          +(area ? '<textarea data-eform-copy="'+key+'" rows="2" maxlength="'+max+'" required'+ro+'>'+esc(form[key])+'</textarea>' : '<input data-eform-copy="'+key+'" maxlength="'+max+'" required value="'+esc(form[key])+'"'+ro+'>')+'</label>').join('')+'</div>'
        +'<div class="eform-questions-head"><div><h3>Questions</h3><p class="eform-hint">Modifiez, masquez ou réordonnez les questions. Les réponses déjà reçues sont conservées.</p></div><span class="eform-count" data-eform-count>'+esc(count(form))+'</span></div>'
        +'<div class="eform-questions" data-eform-questions>'+form.questions.map((question, index) => questionRow(question, index, form.questions.length)).join('')+'</div>'
        +(data.canEdit ? '<div class="eform-actions"><button type="button" class="button" data-eform-add="rating"'+lock+'>'+icon('plus')+'<span>Ajouter une note</span></button>'
          +'<button type="button" class="button" data-eform-add="text"'+lock+'>'+icon('plus')+'<span>Ajouter une réponse libre</span></button></div>' : '')+'</form>';
    }

    /* Preview: the active questions as the customer sees them, before saving. */
    function preview() {
      const form = draft().form, active = form.questions.filter(question => question.enabled);
      const scale = '<div class="eform-scale" aria-hidden="true">'+Array.from({length:10}, (_, index) => '<span>'+(index + 1)+'</span>').join('')+'</div>';
      return '<h3>'+esc(form.title)+'</h3><p>'+esc(form.intro)+'</p>'
        +active.map((question, index) => '<div class="eform-preview-question"><strong>'+esc((index + 1)+'. '+(PREFIX[question.scope] || '')+question.label+(question.required ? ' *' : ''))+'</strong>'
          +(question.hint ? '<small>'+esc(question.hint)+'</small>' : '')
          +(question.type === 'rating' ? scale+(question.allow_not_applicable ? '<label class="eform-check"><input type="checkbox" data-eform-preview-skip><span>'+esc(question.not_applicable_label)+'</span></label>' : '')
            : '<div class="eform-preview-text">Votre réponse…</div>')+'</div>').join('')
        +'<span class="eform-preview-submit">'+esc(form.submit_label)+'</span><small>'+esc(form.footer)+'</small>';
    }
    const previewCard = () => '<aside class="card eform-block eform-preview" aria-labelledby="eform-preview-title"><div><h2 id="eform-preview-title">Aperçu</h2><p class="eform-hint">Les modifications s’affichent ici avant l’enregistrement.</p></div>'
      +'<div class="eform-preview-form" data-eform-preview>'+preview()+'</div>'
      +'<a class="button" href="'+esc(safe(data.links?.preview?.[type]))+'" target="_blank" rel="noopener"><span>Ouvrir la version enregistrée</span>'+icon('arrow-up-right-from-square')+'</a></aside>';

    const tabMark = key => drafts[key]?.dirty || flows[key]?.dirty ? '<span class="eform-dot" aria-hidden="true"></span><span class="sr-only"> (modifications non enregistrées)</span>' : '';
    // A redraw keeps the page's scroll (a save from a lower question stays there); another type starts at the top.
    function render(keep = true) {
      const top = keep ? q('.eform-page')?.scrollTop || 0 : 0;
      if (!data) {
        host.innerHTML = failure
          ? '<div class="empty-state eform-error">'+icon('triangle-exclamation')+'<strong>Formulaires d’évaluation indisponibles</strong><p>'+esc(failure)+'</p><button type="button" class="button" data-eform-retry>Réessayer</button></div>'
          : '<div class="eform-loading" role="status" aria-busy="true">Chargement des formulaires…</div>';
        return;
      }
      // The shell header already shows the page title (h1): this head only says what the page is for.
      host.innerHTML = '<div class="eform-page"><header class="eform-head page-toolbar"><div><p>Adaptez les questions à chaque expérience et retrouvez son parcours d’envoi.</p>'
        +(data.canEdit ? '' : '<p class="eform-readonly" role="note">'+icon('lock')+'Lecture seule : seuls les administrateurs enregistrent les formulaires.</p>')+'</div>'
        +'<a class="button" href="'+esc(safe(data.links?.responses))+'">'+icon('list-check')+'<span>Voir les réponses</span></a></header>'
        +'<div class="eform-tabs" role="tablist" aria-label="Type de formulaire">'+(data.types || []).map(item => '<button type="button" role="tab" id="eform-tab-'+esc(item.key)+'" aria-controls="eform-panel" aria-selected="'+(item.key === type)+'" tabindex="'+(item.key === type ? '0' : '-1')+'" data-eform-type="'+esc(item.key)+'">'+esc(item.label)+tabMark(item.key)+'</button>').join('')+'</div>'
        +'<section class="eform-panel" id="eform-panel" role="tabpanel" aria-labelledby="eform-tab-'+esc(type)+'">'+journey()+'<div class="eform-layout">'+editor()+previewCard()+'</div></section></div>';
      if (top) q('.eform-page').scrollTop = top;
      const current = q('[data-eform-type][aria-selected="true"]'), bar = q('.eform-tabs');
      if (current && bar && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = Math.max(0, current.offsetLeft - (bar.clientWidth - current.offsetWidth) / 2);
    }
    // Typing redraws only what depends on it: the preview, the count, the save state and the tab mark.
    function refresh() {
      const item = draft(), state = q('[data-eform-state]');
      q('[data-eform-preview]').innerHTML = preview();
      q('[data-eform-count]').textContent = count(item.form);
      if (state) { state.textContent = stateText(item); state.className = 'badge'+(item.dirty ? ' amber' : ' neutral'); }
      const discard = q('[data-eform-discard]');
      if (discard) discard.disabled = !item.dirty || item.busy;
      const tab = q('[data-eform-type="'+type+'"]');
      if (tab) tab.innerHTML = esc(typeOf(type)?.label)+tabMark(type);
    }
    const changed = () => { draft().dirty = true; refresh(); };
    function redrawQuestions(focus) {
      const form = draft().form;
      q('[data-eform-questions]').innerHTML = form.questions.map((question, index) => questionRow(question, index, form.questions.length)).join('');
      changed();
      focus?.();
    }

    async function load(quiet = false) {
      reading?.abort(); reading = new AbortController();
      const signal = reading.signal;
      if (!quiet) { failure = ''; if (!data) render(); }
      try {
        const next = await read(signal);
        if (dead || signal.aborted) return null;
        data = next;
        if (!typeOf(type)) type = typeOf(options.type) ? options.type : data.types?.[0]?.key || '';
      } catch (error) {
        if (error.name === 'AbortError' || dead) return null;
        if (data && quiet) throw error;
        data = null; failure = error.message;
      }
      if (!quiet) render();
      if (!quiet && anchor && data) { q('#'+anchor)?.scrollIntoView?.({block:'start'}); anchor = ''; }
      return data;
    }

    function show(next, focus = false) {
      if (!typeOf(next) || next === type) { if (focus) q('[data-eform-type="'+next+'"]')?.focus(); return; }
      type = next;
      const url = new URL(location.href); url.searchParams.set('type', type); url.hash = ''; history.replaceState(history.state, '', url);
      render(false);
      if (focus) q('[data-eform-type="'+type+'"]')?.focus();
    }

    /* Saves. Each runs alone for its part, keeps its draft on failure and says how it ended in its status line. */
    async function saveForm(form) {
      const key = type, item = draft(key);
      if (!data.canEdit || item.busy) return;
      const invalid = form.querySelector(':invalid');
      if (invalid) { const details = invalid.closest('details'); if (details) { details.open = true; item.open.add(item.form.questions[Number(details.dataset.eformQuestion)]?.name); } invalid.reportValidity(); return; }
      item.busy = true; item.status = ['Enregistrement…', '']; render(); q('[data-eform-save]')?.focus();
      try {
        const result = await send('save_evaluation_form', {type:key, form:JSON.stringify(item.form)}, events.signal);
        if (dead) return;
        if (!result.form || !Array.isArray(result.form.questions)) throw Object.assign(Error(MESSAGES.uncertain), {uncertain:true});
        data.forms[key] = result.form;
        drafts[key] = {form:clone(result.form), dirty:false, busy:false, stale:false, open:item.open, status:[result.message || 'Formulaire enregistré.', 'success']};
        notice('Formulaire enregistré.');
      } catch (error) {
        if (error.name === 'AbortError' || dead) return;
        item.busy = false; item.status = [error.message, 'danger'];
        // Edited elsewhere (409) or an unknown result: the draft stays and the saved version can be reloaded.
        item.stale = error.status === 409 || !!error.uncertain;
      }
      if (key !== type) return;
      render();
      (q('[data-eform-reload]') || q('[data-eform-save]'))?.focus();
    }

    async function reloadForm() {
      const key = type, item = draft(key);
      if (item.busy) return;
      if (item.dirty && !(await confirm({title:'Recharger la version enregistrée ?', message:'Vos modifications non enregistrées de ce formulaire seront perdues.', confirmLabel:'Recharger', danger:true}))) return;
      if (dead) return;
      item.busy = true; item.status = ['Chargement de la version enregistrée…', '']; if (key === type) render();
      try {
        await load(true);
        if (dead) return;
        delete drafts[key];
        draft(key).status = ['Version enregistrée rechargée.', 'success'];
      } catch (error) {
        if (error.name === 'AbortError' || dead) return;
        item.busy = false; item.status = [error.message, 'danger'];
      }
      if (key !== type) return;
      render(); q('[data-eform-save]')?.focus();
    }

    async function discard() {
      const key = type, item = draft();
      if (!item.dirty || item.busy) return;
      if (!(await confirm({title:'Annuler les modifications ?', message:'Le formulaire revient à sa dernière version enregistrée.', confirmLabel:'Annuler les modifications', danger:true})) || dead || drafts[key] !== item || item.busy) return;
      delete drafts[key];
      if (key === type) { render(); q('[data-eform-save]')?.focus(); }
    }

    async function saveFlow(form) {
      const key = type, item = flow(key), values = item.values;
      if (!data.canEdit || item.busy) return;
      // The group-trip workflow needs both templates, as the classic required selects; the server checks them all.
      const missing = key === 'group_trip' ? ['first', 'reminder'].find(name => !values[name]) : '';
      if (missing) { item.status = ['Choisissez un modèle disponible pour chaque étape.', 'danger']; say('flow', item.status); focusChoice(form.elements[missing]); return; }
      item.busy = true; item.status = ['Enregistrement…', '']; render(); q('[data-eform-flow-save]')?.focus();
      try {
        const fields = {first:values.first, reminder:values.reminder, enabled:values.enabled ? '1' : '0'};
        const result = key === 'group_trip' ? await send('save_whatsapp_evaluation_workflow', fields, events.signal) : await send('save_evaluation_type_workflow', {type:key, ...fields}, events.signal);
        if (dead) return;
        if (key === 'group_trip') {
          const settings = result.settings || {};
          data.workflow = {enabled:!!settings.enabled, first:String(settings.first || values.first), reminder:String(settings.reminder || values.reminder)};
        } else {
          const workflow = result.workflow || {};
          data.workflows = {...data.workflows, [key]:{enabled:!!workflow.enabled, first:String(workflow.first ?? values.first), reminder:String(workflow.reminder ?? values.reminder)}};
        }
        delete flows[key];
        flow(key).status = [result.message || 'Workflow enregistré.', 'success'];
        notice('Workflow enregistré.');
      } catch (error) {
        if (error.name === 'AbortError' || dead) return;
        item.busy = false; item.status = [error.message, 'danger'];
      }
      if (key !== type) return;
      render(); q('[data-eform-flow-save]')?.focus();
    }

    async function saveClock(form) {
      const input = form.elements.send_time;
      if (!data.canEditTime || clock.busy) return;
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.value)) { clock.status = ['Renseignez une heure valide au format HH:MM.', 'danger']; say('clock', clock.status); input.focus(); return; }
      const value = input.value;
      clock.busy = true; clock.value = value; clock.status = ['Enregistrement…', '']; render(); q('[data-eform-clock-save]')?.focus();
      try {
        const result = await send('save_whatsapp_evaluation_schedule', {send_time:value}, events.signal);
        if (dead) return;
        const schedule = result.schedule || {}, moved = Number(schedule.rescheduled_count || 0), failed = Number(schedule.failed_count || 0);
        clock.value = null;
        data.schedule = {...data.schedule, time:value};
        clock.status = [[result.message || 'Heure quotidienne enregistrée.', moved+' première(s) tentative(s) en attente replanifiée(s).', failed > 0 ? failed+' replanification(s) en échec.' : ''].filter(Boolean).join(' '), failed > 0 ? 'danger' : 'success'];
        notice('Heure des évaluations enregistrée.');
        // The « Fin simulée » example follows the new time: read it again, keeping every draft.
        try { const fresh = await read(events.signal); if (!dead && fresh?.schedule) data.schedule = fresh.schedule; } catch (error) { if (error.name === 'AbortError' || dead) return; }
      } catch (error) {
        if (error.name === 'AbortError' || dead) return;
        clock.status = [error.message, 'danger'];
      }
      clock.busy = false;
      if (!(typeOf(type)?.automatic)) return;
      render(); q('[data-eform-clock-save]')?.focus();
    }

    /* Questions. */
    function addQuestion(kind) {
      const item = draft(), maximum = type === 'group_trip' ? 41 : 40;
      if (item.busy) return;
      if (item.form.questions.length >= maximum) { item.status = [maximum+' questions maximum.', 'danger']; say('form', item.status); return; }
      const name = 'custom_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2, 8);
      item.form.questions.push({name, type:kind, label:'Nouvelle question', hint:'', include_in_kpi:false, kpi_label:'', allow_not_applicable:false,
        not_applicable_label:'Non concerné(e)', ...(type === 'team' ? {scope:'provider'} : {}), required:kind === 'rating', enabled:true});
      item.open.add(name);
      redrawQuestions(() => { const input = q('[data-eform-questions]').lastElementChild?.querySelector('[data-eform-field="label"]'); input?.focus(); input?.select(); });
    }
    function move(index, step) {
      const questions = draft().form.questions, target = index + step;
      if (target < 0 || target >= questions.length) return;
      [questions[index], questions[target]] = [questions[target], questions[index]];
      // The same button keeps the focus while it can still move the question, then its summary.
      redrawQuestions(() => (q('[data-eform-question="'+target+'"] [data-eform-move="'+step+'"]:not(:disabled)') || q('[data-eform-question="'+target+'"] summary'))?.focus());
    }
    async function remove(index) {
      const item = draft(), question = item.form.questions[index];
      if (!question || item.busy) return;
      const accepted = await confirm({title:'Retirer cette question ?', message:'Elle ne sera plus proposée après l’enregistrement du formulaire. Ses anciennes réponses restent conservées.', confirmLabel:'Retirer la question', danger:true});
      if (!accepted || dead || drafts[type] !== item || item.form.questions[index] !== question) return;
      item.form.questions.splice(index, 1); item.open.delete(question.name);
      const rows = () => q('[data-eform-questions]').children;
      redrawQuestions(() => (rows()[Math.min(index, rows().length - 1)]?.querySelector('summary') || q('[data-eform-add]'))?.focus());
    }

    on('click', event => {
      const control = event.target.closest('button');
      if (!control || control.disabled) return;
      if (control.matches('[data-eform-retry]')) { void load(); return; }
      if (control.matches('[data-eform-type]')) { show(control.dataset.eformType); return; }
      if (control.matches('[data-eform-add]')) { addQuestion(control.dataset.eformAdd); return; }
      if (control.matches('[data-eform-move]')) { move(Number(control.closest('[data-eform-question]').dataset.eformQuestion), Number(control.dataset.eformMove)); return; }
      if (control.matches('[data-eform-remove]')) { void remove(Number(control.closest('[data-eform-question]').dataset.eformQuestion)); return; }
      if (control.matches('[data-eform-discard]')) { void discard(); return; }
      if (control.matches('[data-eform-reload]')) void reloadForm();
    });
    on('keydown', event => {
      const current = event.target.closest?.('[data-eform-type]');
      if (!current || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const keys = (data.types || []).map(item => item.key), index = keys.indexOf(current.dataset.eformType);
      show(keys[event.key === 'Home' ? 0 : event.key === 'End' ? keys.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + keys.length) % keys.length], true);
    });
    on('submit', event => {
      const form = event.target;
      const action = form.matches('[data-eform-editor]') ? saveForm : form.matches('[data-eform-flow]') ? saveFlow : form.matches('[data-eform-clock]') ? saveClock : null;
      if (!action) return;
      event.preventDefault(); void action(form);
    });
    function edit(event) {
      const target = event.target;
      if (target.matches('[data-eform-preview-skip]')) { target.closest('.eform-preview-question')?.querySelector('.eform-scale')?.classList.toggle('is-skipped', target.checked); return; }
      if (target.matches('[data-eform-copy]')) { draft().form[target.dataset.eformCopy] = target.value; changed(); return; }
      if (target.form?.matches('[data-eform-flow]') && target.name) {
        const item = flow(); item.values[target.name] = target.type === 'checkbox' ? target.checked : target.value; item.dirty = true;
        const tab = q('[data-eform-type="'+type+'"]'); if (tab) tab.innerHTML = esc(typeOf(type)?.label)+tabMark(type);
        return;
      }
      if (target.form?.matches('[data-eform-clock]')) { clock.value = target.value; return; }
      const row = target.closest('[data-eform-question]'), field = target.dataset.eformField;
      if (!row || !field) return;
      const question = draft().form.questions[Number(row.dataset.eformQuestion)];
      if (!question) return;
      question[field] = target.type === 'checkbox' ? target.checked : target.value;
      if (field === 'allow_not_applicable') {
        const skip = row.querySelector('[data-eform-skip]'); skip.hidden = !target.checked; skip.querySelector('input').required = target.checked;
      }
      row.querySelector('[data-eform-title]').textContent = question.label || 'Nouvelle question';
      const kind = row.querySelector('[data-eform-kind]'); kind.textContent = kindLabel(question); kind.className = 'badge'+(question.enabled ? '' : ' neutral');
      changed();
    }
    // Text fields report on input; checkboxes and the CRM Next dropdowns report on change.
    on('input', event => { if (!['checkbox', 'select-one'].includes(event.target.type)) edit(event); });
    on('change', event => { if (['checkbox', 'select-one'].includes(event.target.type)) edit(event); });
    // An opened question stays open through redraws (reorder, removal, another type and back).
    on('toggle', event => {
      const row = event.target.closest?.('[data-eform-question]');
      if (!row || !data) return;
      const question = draft().form.questions[Number(row.dataset.eformQuestion)];
      if (question) draft().open[row.open ? 'add' : 'delete'](question.name);
    }, true);

    const ready = load();
    return {ready, busy:() => Object.values(drafts).some(item => item.busy) || Object.values(flows).some(item => item.busy) || clock.busy, dirty,
      destroy() { dead = true; events.abort(); reading?.abort(); }};
  }

  window.TriplanNextEvaluationForms = {mount};
})();
