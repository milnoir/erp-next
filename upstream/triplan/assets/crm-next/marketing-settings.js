/* « Marketing › Réglages marketing »: the module's general switch (off by default) and the emergency stop of every
   marketing send (#959, MarketingGate), then, for administrators, the email delivery service (#971, EmailRouting):
   the site's own server or Amazon SES, with one sender per stream. The WhatsApp numbers (#1242) and their role, and the
   inbox's assignment rules (#981 part 2, edited by administrators), come with the first reading. All over triplan_marketing_settings. The server decides each right and answers with the
   saved state: nothing shows as changed before it confirms. */
(() => {
  'use strict';
  const ACTION = 'triplan_marketing_settings';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const when = value => { const date = new Date(value); return value && !Number.isNaN(date.getTime()) ? date.toLocaleString('fr-FR', {dateStyle:'medium', timeStyle:'short'}) : ''; };
  const dayOf = value => { const date = new Date(value+'T00:00:00'); return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('fr-FR', {dateStyle:'medium'}); };
  const trace = (prefix, at, name) => { const time = when(at); return time ? prefix+' le '+time+(name ? ' par '+name : '') : ''; };

  async function call(operation, signal, fields = {}) {
    const config = window.TriplanNextConfig || {}, url = new URL(config.ajaxUrl || '', location.href);
    if (!config.ajaxUrl || !config.nonce || url.origin !== location.origin) throw Error('Session indisponible. Reconnectez-vous.');
    let response, result;
    try {
      response = await fetch(url.href, {method:'POST', credentials:'same-origin', cache:'no-store', signal, body:new URLSearchParams({...fields, action:ACTION, nonce:config.nonce, operation})});
      result = await response.json();
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw Error('Réglages marketing indisponibles. Réessayez.');
    }
    if (!response.ok || result?.success !== true || !result.data || typeof result.data !== 'object') throw Error(result?.data?.message || 'Enregistrement impossible. Réessayez.');
    return result.data;
  }

  function model(data) {
    return {enabled:data.enabled === true, paused:data.paused === true, sending:data.sending === true,
      enabledAt:String(data.enabled_at || ''), enabledBy:String(data.enabled_by || ''),
      pausedAt:String(data.paused_at || ''), pausedBy:String(data.paused_by || ''),
      canManage:data.can_manage === true, canStop:data.can_stop === true, canConfigureDelivery:data.can_configure_delivery === true,
      caps:{weekly_cap:{value:Number(data.weekly_cap) || 2, at:String(data.weekly_cap_at || ''), by:String(data.weekly_cap_by || '')},
        email_daily_cap:{value:Number(data.email_daily_cap) || 0, at:String(data.email_daily_cap_at || ''), by:String(data.email_daily_cap_by || '')},
        business_daily_cap:{value:Number(data.business_daily_cap) || 0, at:String(data.business_daily_cap_at || ''), by:String(data.business_daily_cap_by || '')}}};
  }

  const STREAMS = [['transactional', 'Messages automatiques', 'Confirmations, paiements, rappels et évaluations.'], ['marketing', 'Marketing', 'Campagnes et newsletter, depuis un autre sous-domaine.'],
    ['business', 'Marketing entreprises', 'Campagnes aux contacts B2B qui ont donné leur accord, depuis un troisième sous-domaine.']];
  const FIELDS = [['from_email', 'Adresse d’expédition', 'email'], ['from_name', 'Nom affiché', 'text'], ['reply_to', 'Adresse de réponse', 'email'], ['configuration_set', 'Configuration set SES', 'text']];
  const BLOCKED = {marketing_stopped:'envois marketing désactivés ou arrêtés', marketing_without_ses:'Amazon SES n’est pas configuré',
    marketing_no_consent:'destinataire sans consentement ou sur la liste de suppression',
    marketing_recipients:'un email marketing va à une seule adresse valide', business_without_sender:'l’adresse d’expédition du marketing entreprises n’est pas renseignée'};
  const VIA = {
    ses:() => 'Test envoyé par Amazon SES à votre adresse.',
    site:() => 'Test envoyé par le serveur actuel du site.',
    fallback:error => 'Amazon SES a refusé le test'+(error ? ' ('+error+')' : '')+' ; il est parti par le serveur actuel.',
    blocked:error => 'Test bloqué : '+(BLOCKED[error] || error)+'.',
    failed:error => 'Échec de l’envoi'+(error ? ' : '+error : '')+'.',
  };

  function mount(host, options = {}) {
    const notice = options.notice || (() => {});
    const confirm = options.confirm || (spec => window.CrmConfirm.open(spec));
    const request = options.request || call;
    const events = new AbortController(), signal = events.signal;
    let state = null, busy = '', error = '', delivery = null, deliveryBusy = '', deliveryError = '', deliveryResult = '';
    let numbers = null, numbersBusy = '', numbersError = '';
    let assignment = null, assignmentBusy = false, assignmentError = '';
    let delays = null, delaysBusy = false, delaysError = '';
    let welcome = null, welcomeBusy = false, welcomeError = '', formsBusy = false;
    let survey = null, surveyBusy = false, surveyError = '';
    let score = null, scoreBusy = '', scoreError = '', scoreReport = null;

    // Two parts: the delivery form is never redrawn by the switch or the stop, so a draft survives them.
    host.innerHTML = '<div class="marketing-settings-page"><div class="marketing-settings" aria-busy="true"><div class="marketing-settings-part" data-part="module">'
      +'<div class="card marketing-settings-card is-loading"><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div>'
      +'<div class="card marketing-settings-card is-loading"><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div></div>'
      +'<div class="marketing-settings-part" data-cap="weekly_cap"></div><div class="marketing-settings-part" data-cap="email_daily_cap"></div><div class="marketing-settings-part" data-cap="business_daily_cap"></div>'
      +'<div class="marketing-settings-part" data-part="numbers"></div>'
      +'<div class="marketing-settings-part" data-part="assignment"></div>'
      +'<div class="marketing-settings-part" data-part="delays"></div>'
      +'<div class="marketing-settings-part" data-part="welcome"></div>'
      +'<div class="marketing-settings-part" data-part="survey"></div>'
      +'<div class="marketing-settings-part" data-part="score"></div>'
      +'<div class="marketing-settings-part" data-part="delivery"></div></div></div>';
    const page = host.querySelector('.marketing-settings'), root = page.querySelector('[data-part="module"]'), deliveryRoot = page.querySelector('[data-part="delivery"]');
    const numbersRoot = page.querySelector('[data-part="numbers"]');
    const assignmentRoot = page.querySelector('[data-part="assignment"]');
    const delaysRoot = page.querySelector('[data-part="delays"]');
    const welcomeRoot = page.querySelector('[data-part="welcome"]');
    const surveyRoot = page.querySelector('[data-part="survey"]');
    const scoreRoot = page.querySelector('[data-part="score"]');

    function status() {
      if (state.paused) return '<span class="badge is-danger">'+icon('circle-stop')+'Envois arrêtés</span>';
      if (state.enabled) return '<span class="badge">'+icon('circle-check')+'Envois activés</span>';
      return '<span class="badge neutral">'+icon('circle-pause')+'Envois désactivés</span>';
    }

    function render() {
      const switchTrace = trace(state.enabled ? 'Activés' : 'Désactivés', state.enabledAt, state.enabledBy);
      const stopTrace = trace(state.paused ? 'Arrêt déclenché' : 'Envois repris', state.pausedAt, state.pausedBy);
      const stop = state.paused
        ? '<button type="button" class="button" data-marketing="resume"'+(busy || !state.canManage ? ' disabled' : '')+'>'+icon('play')+'<span>'+(busy === 'resume' ? 'Reprise…' : 'Reprendre les envois')+'</span></button>'
        : '<button type="button" class="button is-danger" data-marketing="pause"'+(busy || !state.canStop ? ' disabled' : '')+'>'+icon('circle-stop')+'<span>'+(busy === 'pause' ? 'Arrêt…' : 'Arrêter tous les envois')+'</span></button>';
      const stopNote = state.paused && !state.canManage ? 'Seule une personne qui gère les réglages marketing peut reprendre les envois.'
        : !state.paused && !state.canStop ? 'Réservé aux personnes qui envoient les campagnes ou gèrent les réglages marketing.' : '';
      page.removeAttribute('aria-busy');
      // The shell header already shows the page title (h1): this line only says whether marketing messages leave.
      root.innerHTML = '<div class="marketing-settings-head" role="status">'+status()+'</div>'
        +(error ? '<p class="marketing-settings-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(error)+'</span></p>' : '')
        +'<section class="card marketing-settings-card" aria-labelledby="marketing-switch-title"><div class="marketing-settings-text">'
        +'<h3 id="marketing-switch-title">Envois marketing</h3>'
        +'<p>Campagnes email et WhatsApp. Les messages automatiques (confirmations, rappels, évaluations) n’en dépendent pas.</p>'
        +(switchTrace ? '<p class="marketing-settings-meta">'+esc(switchTrace)+'</p>' : '')
        +(state.canManage ? '' : '<p class="marketing-settings-meta">Réservé aux personnes qui gèrent les réglages marketing.</p>')
        +'</div><label class="switch-field marketing-settings-switch"><span>'+(busy === 'enable' || busy === 'disable' ? 'Enregistrement…' : state.enabled ? 'Activés' : 'Désactivés')+'</span>'
        +'<input class="crm-toggle" type="checkbox" role="switch" data-marketing="switch" aria-labelledby="marketing-switch-title"'+(state.enabled ? ' checked' : '')+(busy || !state.canManage ? ' disabled' : '')+'></label></section>'
        +'<section class="card marketing-settings-card'+(state.paused ? ' is-stopped' : '')+'" aria-labelledby="marketing-stop-title"><div class="marketing-settings-text">'
        +'<h3 id="marketing-stop-title">Arrêt d’urgence</h3>'
        +'<p>'+(state.paused ? 'Aucun envoi marketing ne part avant la reprise.' : 'Stoppe tous les envois marketing en cours en moins d’une minute.')+'</p>'
        +(stopTrace ? '<p class="marketing-settings-meta">'+esc(stopTrace)+'</p>' : '')
        +(stopNote ? '<p class="marketing-settings-meta">'+esc(stopNote)+'</p>' : '')
        +'</div>'+stop+'</section>';
    }

    const ASK = {
      enable:{title:'Activer les envois marketing ?', message:'Les campagnes validées pourront partir. Les messages automatiques ne changent pas.', confirmLabel:'Activer'},
      resume:{title:'Reprendre les envois marketing ?', message:'Les campagnes arrêtées pourront repartir.', confirmLabel:'Reprendre'},
    };
    const DONE = {enable:'Envois marketing activés.', disable:'Envois marketing désactivés.', pause:'Tous les envois marketing sont arrêtés.', resume:'Envois marketing repris.'};

    async function run(operation) {
      if (busy || !state) return;
      // The emergency stop and switching off act at once; turning sends on asks first.
      if (ASK[operation] && !(await confirm({...ASK[operation], signal}))) { render(); return; }
      if (signal.aborted) return;
      const focus = document.activeElement?.dataset?.marketing;
      busy = operation; error = ''; render();
      try { state = model(await request(operation, signal)); notice(DONE[operation]); }
      catch (failure) { if (failure.name === 'AbortError') return; error = failure.message; }
      busy = ''; render();
      // Keep the keyboard where it was: the switch, or the stop/resume button that replaced the one used.
      const target = focus === 'switch' ? root.querySelector('[data-marketing="switch"]') : focus ? root.querySelector('[data-marketing="pause"],[data-marketing="resume"]') : null;
      target?.focus();
    }

    host.addEventListener('change', event => {
      const input = event.target.closest('[data-marketing="switch"]');
      if (input) void run(input.checked ? 'enable' : 'disable');
      if (event.target.matches('[data-score-form] select')) staleScore(true);
    }, {signal});
    host.addEventListener('input', event => { if (event.target.matches('[data-score-form] [name^="points."]')) staleScore(false); }, {signal});
    host.addEventListener('click', event => {
      if (event.target.closest('[data-forms-sync]')) { void syncForms(); return; }
      const button = event.target.closest('button[data-marketing]');
      if (button && !button.disabled) void run(button.dataset.marketing);
      if (event.target.closest('[data-delivery-test]:not(:disabled)')) void testDelivery();
      if (event.target.closest('[data-delivery-retry]')) void loadDelivery();
      if (event.target.closest('[data-score-compare]:not(:disabled)')) void runScore('report');
      const remove = event.target.closest('[data-number-remove]:not(:disabled)');
      if (remove) void removeNumber(remove.dataset.numberRemove);
    }, {signal});
    // The events address is selected whole, ready to copy into the SNS subscription.
    host.addEventListener('focusin', event => { if (event.target.matches?.('[data-delivery-select]')) event.target.select(); }, {signal});
    host.addEventListener('submit', event => {
      const capForm = event.target.closest('[data-cap-form]');
      if (capForm) { event.preventDefault(); void saveCap(capForm.dataset.capForm); return; }
      if (event.target.closest('[data-number-form]')) { event.preventDefault(); void addNumber(); return; }
      if (event.target.closest('[data-rules-form]')) { event.preventDefault(); void saveAssignment(); return; }
      if (event.target.closest('[data-delays-form]')) { event.preventDefault(); void saveDelays(); return; }
      if (event.target.closest('[data-score-form]')) { event.preventDefault(); void runScore('save'); return; }
      if (event.target.closest('[data-survey-form]')) { event.preventDefault(); void saveSurvey(); return; }
      if (event.target.closest('[data-welcome-form]')) { event.preventDefault(); void saveWelcome(); return; }
      if (!event.target.closest('[data-delivery-form]')) return;
      event.preventDefault();
      void saveDelivery();
    }, {signal});

    /* The caps: per person and week (#960), and marketing emails per 24 hours, to the public (#975 part 4) and to companies
       (#1311). Each is its own part, so a
       typed value survives the switch, the stop and the other cap. */
    const dailyText = (value, kind) => value ? 'Au plus '+value.toLocaleString('fr-FR')+' email'+(value > 1 ? 's' : '')+' '+kind+' sur 24 heures, toutes campagnes confondues. Une campagne qui l’atteint attend, puis reprend seule.'
      : 'Aucun plafond : une campagne email part sans limite par jour.';
    const CAPS = {
      weekly_cap:{id:'marketing-cap', title:'Plafond de sollicitations', label:'Messages par semaine', max:14, saved:'Plafond enregistré.',
        text:value => 'Au plus '+value+' message'+(value > 1 ? 's' : '')+' marketing par personne sur 7 jours, email et WhatsApp confondus. Les messages automatiques ne comptent pas.'},
      email_daily_cap:{id:'marketing-email-cap', title:'Plafond quotidien des emails', label:'Emails par 24 h', max:50000, optional:true, saved:'Plafond des emails enregistré.',
        text:value => dailyText(value, 'marketing au grand public')+' Les messages automatiques et les emails aux entreprises ne comptent pas.'},
      business_daily_cap:{id:'marketing-business-cap', title:'Plafond quotidien des emails aux entreprises', label:'Emails par 24 h', max:50000, optional:true, saved:'Plafond des emails aux entreprises enregistré.',
        text:value => dailyText(value, 'aux entreprises')+' Ce plafond est compté à part de celui du grand public.'},
    };
    const capState = {weekly_cap:{busy:false, error:''}, email_daily_cap:{busy:false, error:''}, business_daily_cap:{busy:false, error:''}};
    const capRoot = key => page.querySelector('[data-cap="'+key+'"]');
    function renderCap(key, draft = null) {
      const spec = CAPS[key], {busy:saving, error:refused} = capState[key], cap = state.caps[key], value = draft ?? (cap.value ? String(cap.value) : ''), capTrace = trace('Modifié', cap.at, cap.by);
      capRoot(key).innerHTML = '<section class="card marketing-settings-card marketing-cap" aria-labelledby="'+spec.id+'-title"><div class="marketing-settings-text">'
        +'<h3 id="'+spec.id+'-title">'+spec.title+'</h3>'
        +'<p>'+esc(spec.text(cap.value))+'</p>'
        +(capTrace ? '<p class="marketing-settings-meta">'+esc(capTrace)+'</p>' : '')
        +(state.canManage ? '' : '<p class="marketing-settings-meta">Réservé aux personnes qui gèrent les réglages marketing.</p>')
        +(refused ? '<p class="marketing-settings-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(refused)+'</span></p>' : '')
        +'</div>'+(state.canManage ? '<form class="marketing-cap-form" data-cap-form="'+key+'" novalidate><label class="field">'+spec.label
        +'<input type="number" name="'+key+'" min="1" max="'+spec.max+'" step="1" inputmode="numeric"'+(spec.optional ? ' placeholder="Aucun plafond"' : ' required')+' value="'+esc(value)+'"'+(saving ? ' disabled' : '')+'></label>'
        +'<button type="submit" class="button primary"'+(saving ? ' disabled' : '')+'>'+(saving ? 'Enregistrement…' : 'Enregistrer')+'</button></form>' : '')
        +'</section>';
    }
    async function saveCap(key) {
      const spec = CAPS[key], own = capState[key], field = () => capRoot(key).querySelector('input'), input = field();
      if (own.busy || !input) return;
      const value = input.value.trim(), done = refused => { own.busy = false; own.error = refused; renderCap(key, refused ? value : null); field()?.focus(); };
      // A browser gives '' for a number it cannot read: never taken for « no cap ».
      if (input.validity?.badInput) { done('Saisissez un nombre entier.'); return; }
      if (spec.optional && !value && state.caps[key].value && !(await confirm({title:'Retirer le plafond quotidien ?', signal, confirmLabel:'Retirer',
        message:'Les campagnes '+(key === 'business_daily_cap' ? 'aux entreprises' : 'email grand public')+' en cours enverront tout ce qui attend, sans limite par jour.'}))) { if (!signal.aborted) done(''); return; }
      if (signal.aborted) return;
      own.busy = true; own.error = ''; renderCap(key, value);
      try { state = model(await request(key, signal, {[key]:value})); notice(spec.saved); done(''); }
      catch (failure) { if (failure.name === 'AbortError') return; done(failure.message); }
    }

    /* WhatsApp numbers (#1242): the automation number of « Clés API », and the conversation numbers added here. */
    function renderNumbers(draft = null) {
      if (!numbers) { numbersRoot.innerHTML = ''; return; }
      const lock = numbersBusy ? ' disabled' : '', list = Array.isArray(numbers.numbers) ? numbers.numbers : [];
      const ids = number => [['Numéro', number.number || 'Non lu'], ['ID du numéro', number.id], ['Compte WhatsApp', number.account || 'Inconnu']]
        .map(([label, value]) => '<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>').join('');
      const rows = list.map(number => '<li class="marketing-number"><div class="marketing-number-head"><strong>'+esc(number.name)+'</strong>'
        +'<span class="badge'+(number.role === 'automations' ? '' : ' neutral')+'">'+icon(number.role === 'automations' ? 'robot' : 'comments')+esc(number.role_label)+'</span></div>'
        +'<dl class="marketing-number-ids">'+ids(number)+'</dl>'
        +(number.source === 'keys' ? '<p class="marketing-settings-meta">Défini dans « Clés API ».</p>'
          : numbers.can_manage ? '<button type="button" class="button" data-number-remove="'+esc(number.id)+'"'+lock+'>'+icon('link-slash')+'<span>'+(numbersBusy === 'remove:'+number.id ? 'Retrait…' : 'Retirer')+'</span></button>' : '')
        +'</li>').join('');
      const unknown = numbers.unknown ? '<p class="marketing-settings-meta">'+icon('triangle-exclamation')+' Numéro inconnu ignoré : '+esc(numbers.unknown.id)+' ('+esc(numbers.unknown.count)
        +' message'+(Number(numbers.unknown.count) > 1 ? 's ou statuts' : ' ou statut')+'), le dernier le '+esc(numbers.unknown.at)+'.</p>' : '';
      const value = name => esc(draft?.[name] || '');
      const form = numbers.can_manage ? '<form class="marketing-number-form" data-number-form novalidate><div class="marketing-delivery-fields">'
        +'<label class="field">ID du numéro<input name="id" inputmode="numeric" autocomplete="off" spellcheck="false" value="'+value('id')+'"'+lock+'></label>'
        +'<label class="field">ID du compte WhatsApp<input name="account" inputmode="numeric" autocomplete="off" spellcheck="false" value="'+value('account')+'"'+lock+'></label>'
        +'<label class="field">Nom<input name="name" maxlength="60" autocomplete="off" placeholder="Chat équipe" value="'+value('name')+'"'+lock+'></label></div>'
        +'<div class="marketing-delivery-actions"><p class="marketing-settings-meta">Rôle « Conversations ». Meta doit confirmer que le jeton atteint ce numéro.</p>'
        +'<button type="submit" class="button primary"'+lock+'>'+icon('plus')+'<span>'+(numbersBusy === 'save' ? 'Vérification…' : 'Ajouter le numéro')+'</span></button></div></form>'
        : '<p class="marketing-settings-meta">Réservé aux administrateurs qui gèrent les réglages marketing.</p>';
      numbersRoot.innerHTML = '<section class="card marketing-settings-card marketing-numbers" aria-labelledby="marketing-numbers-title"><div class="marketing-settings-text">'
        +'<h3 id="marketing-numbers-title">Numéros WhatsApp</h3>'
        +'<p>Évaluations, codes, groupes d’édition et campagnes partent du numéro « Automatisations ». La boîte de réception répond depuis le numéro auquel le client a écrit.</p></div>'
        +(numbersError ? '<p class="marketing-settings-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(numbersError)+'</span></p>' : '')
        +(rows ? '<ul class="marketing-numbers-list">'+rows+'</ul>' : '<p class="marketing-settings-meta">Aucun numéro : renseignez le numéro des automatisations dans « Clés API ».</p>')
        +unknown+form+'</section>';
    }
    function numberForm() {
      const form = numbersRoot.querySelector('[data-number-form]'), value = name => String(form?.elements[name]?.value || '').trim();
      return {id:value('id'), account:value('account'), name:value('name')};
    }
    async function addNumber() {
      if (numbersBusy || !numbers) return;
      const draft = numberForm();
      numbersBusy = 'save'; numbersError = ''; renderNumbers(draft);
      let saved = false;
      try { const result = await request('number_save', signal, draft); numbers = result; saved = true; notice(result.message || 'Numéro enregistré.'); }
      catch (failure) { if (failure.name === 'AbortError') return; numbersError = failure.message; }
      numbersBusy = ''; renderNumbers(saved ? null : draft);
      numbersRoot.querySelector(saved ? '[name="id"]' : '[role="alert"]')?.focus?.();
    }
    async function removeNumber(id) {
      if (numbersBusy || !numbers) return;
      if (!(await confirm({signal, title:'Retirer ce numéro ?', message:'Ses messages seront ignorés et ses conversations ne pourront plus recevoir de réponse. Elles restent lisibles.', confirmLabel:'Retirer'}))) return;
      if (signal.aborted) return;
      numbersBusy = 'remove:'+id; numbersError = ''; renderNumbers(numberForm());
      try { const result = await request('number_remove', signal, {id}); numbers = result; notice(result.message || 'Numéro retiré.'); }
      catch (failure) { if (failure.name === 'AbortError') return; numbersError = failure.message; }
      numbersBusy = ''; renderNumbers(numberForm());
    }

    /* Inbox assignment rules (#981 part 2): who receives a conversation that has no one when a person writes. Its own
       part, redrawn with what was typed when a save is refused. */
    function assignmentDraft() {
      return {enabled:assignment.enabled === true, products:Object.fromEntries(assignment.products.map(rule => [rule.key, Number(rule.user) || 0])),
        channels:Object.fromEntries(assignment.channels.map(rule => [rule.key, Number(rule.user) || 0])),
        turns:(assignment.turns || []).map(Number), cap:Number(assignment.cap) > 0 ? String(assignment.cap) : ''};
    }
    function renderAssignment(draft = null) {
      if (!assignment) { assignmentRoot.innerHTML = ''; return; }
      const rules = draft || assignmentDraft(), edit = assignment.can_manage === true, lock = assignmentBusy || !edit ? ' disabled' : '';
      const people = Array.isArray(assignment.people) ? assignment.people : [], former = Array.isArray(assignment.former) ? assignment.former : [];
      const active = id => people.some(person => Number(person.id) === id);
      const name = id => String((people.find(person => Number(person.id) === id) || former.find(person => Number(person.id) === id) || {}).name || 'Ancien membre');
      // A person a rule still names but who can no longer be chosen stays visible, marked inactive, until changed.
      const select = (field, label, current) => '<label class="field">'+esc(label)+'<select name="'+esc(field)+'"'+lock+'><option value="0">Personne</option>'
        +people.map(person => '<option value="'+esc(person.id)+'"'+(Number(person.id) === current ? ' selected' : '')+'>'+esc(person.name)+'</option>').join('')
        +(current > 0 && !active(current) ? '<option value="'+esc(current)+'" selected>'+esc(name(current))+' (inactif)</option>' : '')+'</select></label>';
      const turnIds = people.map(person => Number(person.id)).concat(rules.turns.filter(id => !active(id)));
      const turns = turnIds.map(id => '<label class="marketing-delivery-check"><input type="checkbox" class="crm-checkbox" name="turn" value="'+esc(id)+'"'
        +(rules.turns.includes(id) ? ' checked' : '')+lock+'><span>'+esc(name(id)+(active(id) ? '' : ' (inactif)'))+'</span></label>').join('');
      const changed = trace('Modifiées', assignment.updated_at, assignment.updated_by);
      const count = people.length;
      assignmentRoot.innerHTML = '<section class="card marketing-settings-card marketing-inbox-rules" aria-labelledby="marketing-inbox-rules-title"><div class="marketing-settings-text">'
        +'<h3 id="marketing-inbox-rules-title">Attribution des conversations <span class="badge'+(assignment.enabled ? '' : ' neutral')+'">'+(assignment.enabled ? 'Activée' : 'Désactivée')+'</span></h3>'
        +'<p>Quand une personne écrit et que sa conversation n’a personne, la boîte de réception l’attribue dans cet ordre : commercial responsable du lead, produit, canal, puis tour de rôle. Si la personne est absente (congé approuvé), un collègue présent prend le relais ; la conversation lui revient quand le client écrit après son retour.</p>'
        +'<p class="marketing-settings-meta">'+(count ? count+' commercia'+(count > 1 ? 'ux' : 'l')+' peu'+(count > 1 ? 'vent' : 't')+' être choisi'+(count > 1 ? 's' : '')+' : les commerciaux actifs qui ont la page « Boîte de réception ».'
          : 'Aucun commercial ne peut être choisi : donnez la page « Boîte de réception » au rôle Commercial.')+'</p>'
        +(changed ? '<p class="marketing-settings-meta">'+esc(changed)+'</p>' : '')
        +(edit ? '' : '<p class="marketing-settings-meta">Réservé aux administrateurs qui gèrent les réglages marketing.</p>')+'</div>'
        +(assignmentError ? '<p class="marketing-settings-error" role="alert" tabindex="-1">'+icon('circle-exclamation')+'<span>'+esc(assignmentError)+'</span></p>' : '')
        +'<form class="marketing-delivery-form" data-rules-form novalidate>'
        +'<label class="marketing-delivery-check"><input type="checkbox" class="crm-checkbox" name="enabled"'+(rules.enabled ? ' checked' : '')+lock+'><span>Attribuer automatiquement</span></label>'
        +'<fieldset class="marketing-delivery-group"><legend>Produit du lead</legend><div class="marketing-delivery-fields">'
        +assignment.products.map(rule => select('product.'+rule.key, rule.label, Number(rules.products[rule.key]) || 0)).join('')+'</div></fieldset>'
        +'<fieldset class="marketing-delivery-group"><legend>Canal</legend><div class="marketing-delivery-fields">'
        +assignment.channels.map(rule => select('channel.'+rule.key, rule.label, Number(rules.channels[rule.key]) || 0)).join('')+'</div></fieldset>'
        +'<fieldset class="marketing-delivery-group"><legend>Tour de rôle</legend><p class="marketing-settings-meta">Sinon, chacun son tour, en commençant par celui qui attend depuis le plus longtemps.</p>'
        +(turns ? '<div class="marketing-rules-turns">'+turns+'</div>' : '')+'</fieldset>'
        +'<div class="marketing-delivery-fields"><label class="field">Plafond par personne<input type="number" name="cap" min="1" max="500" step="1" inputmode="numeric" placeholder="Aucun" value="'+esc(rules.cap)+'"'+lock+'></label>'
        +'<p class="marketing-settings-meta marketing-rules-cap">Conversations ouvertes ou en attente. Le commercial responsable du lead les reçoit toujours.</p></div>'
        +(edit ? '<div class="marketing-delivery-actions"><button type="submit" class="button primary"'+lock+'>'+(assignmentBusy ? 'Enregistrement…' : 'Enregistrer')+'</button></div>' : '')
        +'</form></section>';
    }
    function assignmentForm() {
      const form = assignmentRoot.querySelector('[data-rules-form]'), number = field => Number(form.elements[field]?.value) || 0;
      return {enabled:form.elements.enabled?.checked === true, products:Object.fromEntries(assignment.products.map(rule => [rule.key, number('product.'+rule.key)])),
        channels:Object.fromEntries(assignment.channels.map(rule => [rule.key, number('channel.'+rule.key)])),
        turns:[...form.querySelectorAll('[name="turn"]:checked')].map(input => Number(input.value)), cap:String(form.elements.cap?.value || '').trim()};
    }
    /* Response time targets (#982 part 2): how long a person may wait on each channel before the bell rings. */
    function renderDelays(draft = null) {
      if (!delays) { delaysRoot.innerHTML = ''; return; }
      const edit = delays.can_manage === true, lock = delaysBusy || !edit ? ' disabled' : '', changed = trace('Modifiés', delays.updated_at, delays.updated_by);
      delaysRoot.innerHTML = '<section class="card marketing-settings-card marketing-inbox-delays" aria-labelledby="marketing-inbox-delays-title"><div class="marketing-settings-text">'
        +'<h3 id="marketing-inbox-delays-title">Délais de réponse</h3>'
        +'<p>Le temps qu’un client peut attendre une réponse, jour et nuit. Au-delà, le commercial responsable reçoit une notification ; sans réponse après '+esc(delays.escalation)+' fois ce délai, les administrateurs aussi. Ils sont prévenus tout de suite quand personne ne s’occupe de la conversation.</p>'
        +(changed ? '<p class="marketing-settings-meta">'+esc(changed)+'</p>' : '')
        +(edit ? '' : '<p class="marketing-settings-meta">Réservé aux administrateurs qui gèrent les réglages marketing.</p>')+'</div>'
        +(delaysError ? '<p class="marketing-settings-error" role="alert" tabindex="-1">'+icon('circle-exclamation')+'<span>'+esc(delaysError)+'</span></p>' : '')
        +'<form class="marketing-delivery-form" data-delays-form novalidate><div class="marketing-delivery-fields">'
        +delays.targets.map(target => '<label class="field">'+esc(target.label)+' (minutes)<input type="number" name="'+esc(target.key)+'" min="1" max="10080" step="1" inputmode="numeric" placeholder="Aucun" value="'
          +esc(draft ? draft[target.key] : target.minutes || '')+'"'+lock+'></label>').join('')+'</div>'
        +(edit ? '<div class="marketing-delivery-actions"><button type="submit" class="button primary"'+lock+'>'+(delaysBusy ? 'Enregistrement…' : 'Enregistrer')+'</button></div>' : '')
        +'</form></section>';
    }
    async function saveDelays() {
      if (delaysBusy || !delays || delays.can_manage !== true) return;
      const form = delaysRoot.querySelector('[data-delays-form]'), inputs = delays.targets.map(target => form.elements[target.key]);
      const draft = Object.fromEntries(delays.targets.map((target, index) => [target.key, inputs[index].value.trim()]));
      let saved = false;
      // A browser gives '' for a number it cannot read: never taken for « aucun ».
      if (inputs.some(input => input.validity?.badInput)) delaysError = 'Saisissez un nombre entier de minutes.';
      else {
        delaysBusy = true; delaysError = ''; renderDelays(draft);
        try { delays = await request('inbox_delays_save', signal, {targets:JSON.stringify(draft), revision:String(delays.revision)}); saved = true; notice('Délais de réponse enregistrés.'); }
        catch (failure) { if (failure.name === 'AbortError') return; delaysError = failure.message; }
        delaysBusy = false;
      }
      renderDelays(saved ? null : draft);
      delaysRoot.querySelector(saved ? '[type="submit"]' : '[role="alert"]')?.focus();
    }
    /* The first automatic answer on WhatsApp (#994): on or off, and its welcome message. */
    function renderWelcome(draft = null) {
      if (!welcome) { welcomeRoot.innerHTML = ''; return; }
      const edit = welcome.can_manage === true, lock = welcomeBusy || formsBusy || !edit ? ' disabled' : '', changed = trace('Modifiée', welcome.updated_at, welcome.updated_by);
      const shown = draft || {enabled:welcome.enabled === true, text:welcome.text};
      welcomeRoot.innerHTML = '<section class="card marketing-settings-card marketing-inbox-welcome" aria-labelledby="marketing-inbox-welcome-title"><div class="marketing-settings-text">'
        +'<h3 id="marketing-inbox-welcome-title">Réponse automatique WhatsApp <span class="badge'+(welcome.enabled ? '' : ' neutral')+'">'+(welcome.enabled ? 'Activée' : 'Désactivée')+'</span></h3>'
        +'<p>Une personne qui écrit pour la première fois, ou après '+esc(welcome.silence_days)+' jours de silence, reçoit ce message en quelques secondes, jour et nuit, avec '+esc(welcome.choices.length)+' choix : '+esc(welcome.choices.join(', '))+'. L’équipe voit son choix dans la conversation.</p>'
        +'<p class="marketing-settings-meta">Les clients qui ont une demande en cours ou un voyage à venir, les prestataires et la liste noire vont directement à l’équipe. Dès qu’un collègue répond, plus rien ne part seul. L’arrêt d’urgence n’y touche pas.</p>'
        +(welcome.test_minutes ? '<p class="marketing-settings-meta">Hors production : seuls les numéros de test la reçoivent, sans ces exceptions, et de nouveau après '+esc(welcome.test_minutes)+' minutes de silence.</p>' : '')
        +(changed ? '<p class="marketing-settings-meta">'+esc(changed)+'</p>' : '')
        +(edit ? '' : '<p class="marketing-settings-meta">Réservé aux administrateurs qui gèrent les réglages marketing.</p>')+'</div>'
        +(welcomeError ? '<p class="marketing-settings-error" role="alert" tabindex="-1">'+icon('circle-exclamation')+'<span>'+esc(welcomeError)+'</span></p>' : '')
        +'<form class="marketing-delivery-form" data-welcome-form novalidate>'
        +'<label class="marketing-delivery-check"><input type="checkbox" class="crm-checkbox" name="enabled"'+(shown.enabled ? ' checked' : '')+lock+'><span>Répondre automatiquement</span></label>'
        +'<div class="marketing-welcome-text"><label class="field">Message d’accueil<textarea name="text" rows="3" maxlength="'+esc(welcome.text_max)+'" aria-describedby="marketing-welcome-hint"'+lock+'>'+esc(shown.text)+'</textarea></label>'
        +'<p class="marketing-settings-meta" id="marketing-welcome-hint">{{prenom}} : le prénom du contact, retiré quand il est inconnu.</p></div>'
        +(edit ? '<div class="marketing-delivery-actions"><button type="submit" class="button primary"'+lock+'>'+(welcomeBusy ? 'Enregistrement…' : 'Enregistrer')+'</button></div>' : '')
        +'</form>'+requestForms(edit, lock)+'</section>';
    }
    /* The request forms « Groupe privé » and « Entreprise » open inside WhatsApp (#994 part 2), and their state at Meta. */
    function requestForms(edit, lock) {
      const {forms = [], problem = ''} = welcome.request_forms || {};
      if (!forms.length) return '';
      return '<div class="marketing-request-forms"><h4>Formulaires de demande</h4>'
        +'<p class="marketing-settings-meta">« Groupe privé » et « Entreprise » ouvrent un formulaire dans WhatsApp ; envoyé, il devient un lead. Sans formulaire prêt, la personne est invitée à écrire.</p>'
        +'<ul>'+forms.map(form => '<li><span>'+esc(form.title)+(form.account ? ' <small>'+esc(form.account)+'</small>' : '')+'</span><span class="badge'+(form.ready ? '' : ' neutral')+'">'+esc(form.state)+'</span></li>').join('')+'</ul>'
        +(problem ? '<p class="marketing-settings-error" role="alert" tabindex="-1">'+icon('circle-exclamation')+'<span>'+esc(problem)+'</span></p>' : '')
        +(edit ? '<div class="marketing-delivery-actions"><button type="button" class="button secondary" data-forms-sync'+lock+'>'+(formsBusy ? 'Lecture chez Meta…' : forms.every(form => form.ready) ? 'Vérifier chez Meta' : 'Créer chez Meta')+'</button></div>' : '')+'</div>';
    }
    function welcomeDraft() {
      const form = welcomeRoot.querySelector('[data-welcome-form]');
      return {enabled:form.elements.enabled.checked, text:form.elements.text.value};
    }
    async function syncForms() {
      if (welcomeBusy || formsBusy || !welcome || welcome.can_manage !== true) return;
      const draft = welcomeDraft();
      formsBusy = true; renderWelcome(draft);
      try {
        welcome.request_forms = await request('inbox_forms_sync', signal);
        if (!welcome.request_forms.problem) notice('Formulaires à jour.');
      }
      catch (failure) { if (failure.name === 'AbortError') return; welcome.request_forms = {...welcome.request_forms, problem:failure.message}; }
      formsBusy = false; renderWelcome(draft);
      welcomeRoot.querySelector(welcome.request_forms.problem ? '.marketing-request-forms [role="alert"]' : '[data-forms-sync]')?.focus();
    }
    async function saveWelcome() {
      if (welcomeBusy || formsBusy || !welcome || welcome.can_manage !== true) return;
      const draft = welcomeDraft();
      let saved = false;
      welcomeBusy = true; welcomeError = ''; renderWelcome(draft);
      try { welcome = await request('inbox_welcome_save', signal, {welcome:JSON.stringify(draft), revision:String(welcome.revision)}); saved = true; notice(welcome.enabled ? 'Réponse automatique activée.' : 'Réponse automatique désactivée.'); }
      catch (failure) { if (failure.name === 'AbortError') return; welcomeError = failure.message; }
      welcomeBusy = false; renderWelcome(saved ? null : draft);
      welcomeRoot.querySelector(saved ? '[type="submit"]' : '[role="alert"]')?.focus();
    }
    /* The satisfaction question of a resolved conversation (#995): on or off. */
    function renderSurvey(checked = survey?.enabled === true) {
      if (!survey) { surveyRoot.innerHTML = ''; return; }
      const edit = survey.can_manage === true, lock = surveyBusy || !edit ? ' disabled' : '', changed = trace('Modifiée', survey.updated_at, survey.updated_by);
      surveyRoot.innerHTML = '<section class="card marketing-settings-card marketing-inbox-survey" aria-labelledby="marketing-inbox-survey-title"><div class="marketing-settings-text">'
        +'<h3 id="marketing-inbox-survey-title">Satisfaction des clients <span class="badge'+(survey.enabled ? '' : ' neutral')+'">'+(survey.enabled ? 'Activée' : 'Désactivée')+'</span></h3>'
        +'<p>'+esc(survey.delay_minutes)+' minutes après « Résolue », le client est invité à noter l’échange de 1 à 5, sur WhatsApp ou par email, si un collègue lui a répondu. Une seule question par client en '+esc(survey.period_days)+' jours.</p>'
        +'<p class="marketing-settings-meta">Une note de 1 ou 2 rouvre la conversation et prévient la personne responsable et les administrateurs. Les notes sont dans « Délais de réponse » de la boîte de réception. Rien ne part pour les conversations résolues en lot, les prestataires et la liste noire.</p>'
        +(survey.test_minutes ? '<p class="marketing-settings-meta">Hors production : seuls les numéros de test et les adresses @triplan.ma la reçoivent, de nouveau après '+esc(survey.test_minutes)+' minutes.</p>' : '')
        +(changed ? '<p class="marketing-settings-meta">'+esc(changed)+'</p>' : '')
        +(edit ? '' : '<p class="marketing-settings-meta">Réservé aux administrateurs qui gèrent les réglages marketing.</p>')+'</div>'
        +(surveyError ? '<p class="marketing-settings-error" role="alert" tabindex="-1">'+icon('circle-exclamation')+'<span>'+esc(surveyError)+'</span></p>' : '')
        +'<form class="marketing-delivery-form" data-survey-form novalidate>'
        +'<label class="marketing-delivery-check"><input type="checkbox" class="crm-checkbox" name="enabled"'+(checked ? ' checked' : '')+lock+'><span>Demander une note</span></label>'
        +(edit ? '<div class="marketing-delivery-actions"><button type="submit" class="button primary"'+lock+'>'+(surveyBusy ? 'Enregistrement…' : 'Enregistrer')+'</button></div>' : '')
        +'</form></section>';
    }
    async function saveSurvey() {
      if (surveyBusy || !survey || survey.can_manage !== true) return;
      const enabled = surveyRoot.querySelector('[name="enabled"]').checked;
      let saved = false;
      surveyBusy = true; surveyError = ''; renderSurvey(enabled);
      try { survey = await request('inbox_survey_save', signal, {survey:JSON.stringify({enabled}), revision:String(survey.revision)}); saved = true; notice(survey.enabled ? 'Question de satisfaction activée.' : 'Question de satisfaction désactivée.'); }
      catch (failure) { if (failure.name === 'AbortError') return; surveyError = failure.message; }
      surveyBusy = false; renderSurvey(saved ? undefined : enabled);
      surveyRoot.querySelector(saved ? '[type="submit"]' : '[role="alert"]')?.focus();
    }
    /* The lead score (#992): the points of each readable rule, when a request is to call back, and how the score compares
       with the requests that were really paid. The comparison reads the points on the page, so a change is judged before it is saved. */
    const percent = part => part.count ? Math.round(100 * part.paid / part.count)+' %' : '—';
    const scoreRules = () => score.groups.flatMap(group => group.rules);
    function scoreForm() {
      const form = scoreRoot.querySelector('[data-score-form]'), value = name => String(form.elements[name]?.value ?? '').trim();
      return {points:Object.fromEntries(scoreRules().map(rule => [rule.id, value('points.'+rule.id)])), threshold:value('threshold'), wait_hours:value('wait_hours'),
        kind:value('kind'), days:value('days')};
    }
    // A browser gives '' for a number it cannot read: never sent as « 0 ».
    const scoreUnreadable = () => [...scoreRoot.querySelectorAll('input[type="number"]')].some(input => input.validity?.badInput || input.value.trim() === '');
    function renderScore(draft = null) {
      if (!score) { scoreRoot.innerHTML = ''; return; }
      const edit = score.can_manage === true, lock = scoreBusy || !edit ? ' disabled' : '', changed = trace('Modifié', score.updated_at, score.updated_by);
      const facts = scoreReport?.rules || {}, option = (value, label, current) => '<option value="'+esc(value)+'"'+(String(value) === String(current) ? ' selected' : '')+'>'+esc(label)+'</option>';
      const rule = item => '<label class="marketing-score-rule"><span>'+esc(item.label)
        +(scoreReport && facts[item.id] ? '<small>'+percent(facts[item.id])+' payées sur '+facts[item.id].count.toLocaleString('fr-FR')+'</small>' : '')+'</span>'
        +'<input type="number" name="points.'+esc(item.id)+'" min="-50" max="50" step="1" value="'+esc(draft ? draft.points[item.id] : item.points)+'"'+lock+'></label>';
      const bands = scoreReport && !scoreReport.stale ? '<div class="marketing-score-result" role="status"><p class="marketing-settings-meta">'+esc(score.kinds[scoreReport.kind])+', demandes reçues du '+esc(dayOf(scoreReport.from))+' au '+esc(dayOf(scoreReport.to))+'.</p>'
        +(scoreReport.count ? '<table><thead><tr><th scope="col">Score</th><th scope="col">Demandes</th><th scope="col">Payées</th></tr></thead><tbody>'
          +scoreReport.bands.map(band => '<tr><th scope="row">'+esc(band.from)+' à '+esc(band.to)+'</th><td>'+band.count.toLocaleString('fr-FR')+'</td><td>'+percent(band)+'</td></tr>').join('')
          +'</tbody><tfoot><tr><th scope="row">Toutes</th><td>'+scoreReport.count.toLocaleString('fr-FR')+'</td><td>'+percent(scoreReport)+'</td></tr></tfoot></table>' : '<p>Aucune demande sur cette période.</p>')+'</div>' : '';
      scoreRoot.innerHTML = '<section class="card marketing-settings-card marketing-lead-score" aria-labelledby="marketing-lead-score-title"><div class="marketing-settings-text">'
        +'<h3 id="marketing-lead-score-title">Score des leads</h3>'
        +'<p>De 0 à 100 : plus il est haut, plus une demande en attente a de chances d’être payée. Il part de '+esc(score.base)+' ; chaque fait vrai ajoute ou retire ses points. Le prix ne compte pas : il s’affiche à côté du score.</p>'
        +(changed ? '<p class="marketing-settings-meta">'+esc(changed)+'</p>' : '')
        +(edit ? '' : '<p class="marketing-settings-meta">Réservé aux administrateurs qui gèrent les réglages marketing.</p>')+'</div>'
        +(scoreError ? '<p class="marketing-settings-error" role="alert" tabindex="-1">'+icon('circle-exclamation')+'<span>'+esc(scoreError)+'</span></p>' : '')
        +'<form class="marketing-delivery-form" data-score-form novalidate><div class="marketing-score-groups">'
        +score.groups.map(group => '<fieldset class="marketing-delivery-group"><legend>'+esc(group.label)+'</legend>'+group.rules.map(rule).join('')+'</fieldset>').join('')+'</div>'
        +'<fieldset class="marketing-delivery-group"><legend>À rappeler en priorité</legend><div class="marketing-delivery-fields">'
        +'<label class="field">Score minimum<input type="number" name="threshold" min="1" max="100" step="1" inputmode="numeric" value="'+esc(draft ? draft.threshold : score.threshold)+'"'+lock+'></label>'
        +'<label class="field">Attendre avant (heures)<input type="number" name="wait_hours" min="0" max="72" step="1" inputmode="numeric" value="'+esc(draft ? draft.wait_hours : score.wait_hours)+'"'+lock+'></label></div></fieldset>'
        +(edit ? '<div class="marketing-delivery-actions"><button type="submit" class="button primary"'+lock+'>'+(scoreBusy === 'save' ? 'Enregistrement…' : 'Enregistrer')+'</button></div>'
          +'<fieldset class="marketing-delivery-group"><legend>Contrôle</legend><p class="marketing-settings-meta">Compare le score, avec les points affichés ci-dessus, aux demandes vraiment payées. Seul ce qui était connu le jour de la demande compte : ni l’engagement après, ni les places, ni l’ancienneté. Les 7 derniers jours sont laissés de côté.</p>'
          +'<div class="marketing-delivery-fields"><label class="field">Produit<select name="kind"'+lock+'>'+Object.entries(score.kinds).map(([value, label]) => option(value, label, draft?.kind || 'group_trip')).join('')+'</select></label>'
          +'<label class="field">Période<select name="days"'+lock+'>'+Object.entries(score.periods).map(([value, label]) => option(value, label, draft?.days || 90)).join('')+'</select></label></div>'
          +'<div class="marketing-delivery-actions"><button type="button" class="button" data-score-compare'+lock+'>'+icon('scale-balanced')+'<span>'+(scoreBusy === 'report' ? 'Comparaison…' : 'Comparer')+'</span></button></div>'+bands+'</fieldset>' : '')
        +'</form></section>';
    }
    // A comparison no longer true for what the page shows leaves it: changed points keep only the figures of each rule.
    function staleScore(all) {
      if (!scoreReport) return;
      scoreReport = all ? null : {...scoreReport, stale:true};
      scoreRoot.querySelectorAll('.marketing-score-result'+(all ? ',.marketing-score-rule small' : '')).forEach(node => node.remove());
    }
    async function runScore(what) {
      if (scoreBusy || !score || score.can_manage !== true) return;
      const draft = scoreForm();
      let done = false;
      if (scoreUnreadable()) scoreError = 'Saisissez un nombre entier dans chaque case.';
      else {
        scoreBusy = what; scoreError = ''; renderScore(draft);
        try {
          if (what === 'save') { score = await request('lead_score_save', signal, {score:JSON.stringify({points:draft.points, threshold:draft.threshold, wait_hours:draft.wait_hours}), revision:String(score.revision)}); notice('Score des leads enregistré.'); }
          else scoreReport = await request('lead_score_report', signal, {points:JSON.stringify(draft.points), kind:draft.kind, days:draft.days});
          done = true;
        } catch (failure) { if (failure.name === 'AbortError') return; scoreError = failure.message; }
        scoreBusy = '';
      }
      renderScore(draft);
      scoreRoot.querySelector(!done ? '[role="alert"]' : what === 'save' ? '[type="submit"]' : '[data-score-compare]')?.focus();
    }
    async function saveAssignment() {
      if (assignmentBusy || !assignment || assignment.can_manage !== true) return;
      const draft = assignmentForm();
      assignmentBusy = true; assignmentError = ''; renderAssignment(draft);
      let saved = false;
      try { assignment = await request('inbox_rules_save', signal, {rules:JSON.stringify(draft), revision:String(assignment.revision)}); saved = true; notice('Règles d’attribution enregistrées.'); }
      catch (failure) { if (failure.name === 'AbortError') return; assignmentError = failure.message; }
      assignmentBusy = false; renderAssignment(saved ? null : draft);
      assignmentRoot.querySelector(saved ? '[data-rules-form] [type="submit"]' : '[role="alert"]')?.focus();
    }

    /* Email delivery service (#971), administrators only. */
    function deliveryHealth() {
      const health = delivery.health || {}, lines = [], count = Number(health.fallback_count) || 0;
      if (delivery.provider !== 'ses' || !delivery.ready) lines.push('Les emails partent par le serveur actuel du site.');
      else if (health.ses_ok_at) lines.push('Dernier envoi par Amazon SES le '+when(health.ses_ok_at)+'.');
      if (health.ses_failed_at) lines.push('Dernière panne d’Amazon SES le '+when(health.ses_failed_at)+(health.ses_error ? ' : '+health.ses_error : '')+'.');
      if (count > 0) lines.push(count.toLocaleString('fr-FR')+' envoi'+(count > 1 ? 's' : '')+' de secours par le serveur actuel, le dernier le '+when(health.fallback_at)+'.');
      if (health.blocked_at) lines.push('Dernier email marketing bloqué le '+when(health.blocked_at)+' ('+(BLOCKED[health.blocked_reason] || health.blocked_reason)+').');
      return lines.map(line => '<p class="marketing-settings-meta">'+esc(line)+'</p>').join('');
    }
    // What Amazon SES reported through SNS (delivery, bounces, complaints, opens, clicks).
    function eventsHealth() {
      const health = delivery.health || {}, events = delivery.events || {}, counts = events.counts || {}, lines = [];
      const count = (key, one, many) => { const n = Number(counts[key]) || 0; return n.toLocaleString('fr-FR')+' '+(n > 1 ? many : one); };
      if (health.subscribed_at) lines.push('Abonnement SNS confirmé le '+when(health.subscribed_at)+'.');
      if (events.last_received_at) {
        lines.push('Dernier événement reçu le '+when(events.last_received_at)+'.');
        lines.push('30 derniers jours : '+[count('delivery', 'remis', 'remis'), count('bounce', 'rebond', 'rebonds'), count('complaint', 'plainte', 'plaintes'),
          count('open', 'ouverture', 'ouvertures'), count('click', 'clic', 'clics')].join(', ')+'.');
      } else if (delivery.events_topic_arn) lines.push('Aucun événement reçu pour l’instant.');
      return lines.map(line => '<p class="marketing-settings-meta">'+esc(line)+'</p>').join('');
    }
    // Redraws keep what is typed (draft): a test or a refused save never wipes the form.
    function renderDelivery(draft = null) {
      if (!delivery) {
        deliveryRoot.innerHTML = deliveryError ? '<section class="card marketing-settings-card" aria-labelledby="marketing-delivery-title"><div class="marketing-settings-text"><h3 id="marketing-delivery-title">Service d’envoi des emails</h3>'
          +'<p class="marketing-settings-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(deliveryError)+'</span></p></div>'
          +'<button type="button" class="button" data-delivery-retry>'+icon('rotate-right')+'<span>Réessayer</span></button></section>' : '';
        return;
      }
      const lock = deliveryBusy ? ' disabled' : '';
      const option = (value, label, current) => '<option value="'+esc(value)+'"'+(value === current ? ' selected' : '')+'>'+esc(label)+'</option>';
      const streams = STREAMS.map(([key, label, hint]) => '<fieldset class="marketing-delivery-group"><legend>'+esc(label)+'</legend><p class="marketing-settings-meta">'+esc(hint)+'</p><div class="marketing-delivery-fields">'
        +FIELDS.map(([field, name, type]) => '<label class="field">'+esc(name)+'<input type="'+type+'" name="'+key+'.'+field+'" value="'+esc(delivery.streams?.[key]?.[field] || '')+'" autocomplete="off"'+lock+'></label>').join('')
        +'</div></fieldset>').join('');
      deliveryRoot.innerHTML = '<section class="card marketing-settings-card marketing-delivery" aria-labelledby="marketing-delivery-title"><div class="marketing-settings-text">'
        +'<h3 id="marketing-delivery-title">Service d’envoi des emails</h3>'
        +'<p>Tous les emails du site passent par ce service. Le marketing ne part que par Amazon SES, depuis ses propres sous-domaines.</p>'+deliveryHealth()+'</div>'
        +(deliveryError ? '<p class="marketing-settings-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(deliveryError)+'</span></p>' : '')
        +'<form class="marketing-delivery-form" data-delivery-form novalidate><fieldset class="marketing-delivery-group"><legend>Service</legend><div class="marketing-delivery-fields">'
        +'<label class="field">Envoi par<select name="provider"'+lock+'>'+option('site', 'Serveur actuel du site', delivery.provider)+option('ses', 'Amazon SES', delivery.provider)+'</select></label>'
        +'<label class="field">Région SES<select name="region"'+lock+'>'+Object.entries(delivery.regions || {}).map(([value, label]) => option(value, label+' — '+value, delivery.region)).join('')+'</select></label>'
        +'<label class="field">Identifiant SMTP<input name="username" value="'+esc(delivery.username || '')+'" autocomplete="off"'+lock+'></label>'
        +'<label class="field">Mot de passe SMTP<input type="password" name="password" value="" autocomplete="new-password" placeholder="'+(delivery.password_set ? 'Enregistré, laisser vide pour le garder' : 'Non renseigné')+'"'+lock+'></label>'
        +'</div><label class="marketing-delivery-check"><input type="checkbox" class="crm-checkbox" name="fallback"'+(delivery.fallback ? ' checked' : '')+lock+'><span>Si Amazon SES est en panne, envoyer les messages automatiques par le serveur actuel (jamais le marketing)</span></label></fieldset>'
        +streams
        +'<fieldset class="marketing-delivery-group"><legend>Événements</legend><p class="marketing-settings-meta">Rebonds, plaintes, remises, ouvertures et clics : chaque configuration set les publie vers un sujet Amazon SNS abonné en HTTPS à l’adresse ci-dessous.</p>'
        +'<div class="marketing-delivery-fields"><label class="field">Adresse de réception<input name="events_url" value="'+esc(delivery.events_url || '')+'" readonly data-delivery-select></label>'
        +'<label class="field">ARN du sujet SNS<input name="events_topic_arn" value="'+esc(delivery.events_topic_arn || '')+'" placeholder="arn:aws:sns:eu-west-3:…:triplan-ses-events" autocomplete="off" spellcheck="false"'+lock+'></label></div>'
        +eventsHealth()+'</fieldset>'
        +'<div class="marketing-delivery-actions"><button type="submit" class="button primary"'+lock+'>'+(deliveryBusy === 'save' ? 'Enregistrement…' : 'Enregistrer')+'</button>'
        +'<span class="marketing-delivery-test"><select name="test_stream" aria-label="Flux du test"'+lock+'>'+option('transactional', 'Messages automatiques', '')+option('marketing', 'Marketing', '')+option('business', 'Marketing entreprises', '')+'</select>'
        +'<button type="button" class="button" data-delivery-test'+lock+'>'+icon('paper-plane')+'<span>'+(deliveryBusy === 'test' ? 'Envoi…' : 'M’envoyer un test')+'</span></button></span></div>'
        +'<p class="marketing-settings-meta">Le test part avec les réglages enregistrés, par Amazon SES dès qu’ils sont complets.</p>'
        +'<p class="marketing-delivery-result" role="status">'+esc(deliveryResult)+'</p></form></section>';
      fill(draft);
    }
    function fill(draft) {
      const form = deliveryRoot.querySelector('[data-delivery-form]');
      if (!form || !draft) return;
      const set = (name, value) => { const input = form.elements[name]; if (input && value !== undefined) input.value = value; };
      ['provider', 'region', 'username', 'password', 'events_topic_arn'].forEach(name => set(name, draft[name]));
      set('test_stream', draft.testStream || 'transactional');
      if (draft.fallback !== undefined && form.elements.fallback) form.elements.fallback.checked = draft.fallback === '1';
      const streams = draft.streams ? JSON.parse(draft.streams) : {};
      STREAMS.forEach(([key]) => FIELDS.forEach(([field]) => set(key+'.'+field, streams[key]?.[field])));
    }
    function deliveryForm() {
      const form = deliveryRoot.querySelector('[data-delivery-form]'), value = name => String(form.elements[name]?.value || '').trim();
      const streams = Object.fromEntries(STREAMS.map(([key]) => [key, Object.fromEntries(FIELDS.map(([field]) => [field, value(key+'.'+field)]))]));
      return {provider:value('provider'), region:value('region'), username:value('username'), password:form.elements.password?.value || '',
        fallback:form.elements.fallback?.checked ? '1' : '0', streams:JSON.stringify(streams), events_topic_arn:value('events_topic_arn'), testStream:value('test_stream')};
    }
    async function loadDelivery() {
      deliveryError = '';
      try { delivery = await request('delivery', signal); }
      catch (failure) { if (failure.name === 'AbortError') return; deliveryError = failure.message; }
      renderDelivery();
    }
    async function saveDelivery() {
      if (deliveryBusy || !delivery) return;
      const draft = deliveryForm(), {testStream, ...fields} = draft;
      // Moving every email of the site to Amazon SES asks first.
      if (fields.provider === 'ses' && delivery.provider !== 'ses' && !(await confirm({signal, title:'Faire partir tous les emails par Amazon SES ?',
        message:'Confirmations, paiements, rappels et évaluations partiront par Amazon SES. Envoyez-vous d’abord un test.', confirmLabel:'Utiliser Amazon SES'}))) return;
      if (signal.aborted) return;
      deliveryBusy = 'save'; deliveryError = ''; deliveryResult = ''; renderDelivery(draft);
      let saved = false;
      try { delivery = await request('delivery_save', signal, fields); saved = true; notice('Service d’envoi enregistré.'); }
      catch (failure) { if (failure.name === 'AbortError') return; deliveryError = failure.message; }
      deliveryBusy = '';
      // After a refusal, keep what was typed (never the password) so it can be corrected.
      renderDelivery(saved ? {testStream} : {...draft, password:''});
    }
    async function testDelivery() {
      if (deliveryBusy || !delivery) return;
      const draft = deliveryForm(), stream = draft.testStream || 'transactional';
      deliveryBusy = 'test'; deliveryError = ''; deliveryResult = ''; renderDelivery(draft);
      try { const result = await request('delivery_test', signal, {stream}); deliveryResult = (VIA[result.via] || VIA.failed)(String(result.error || '')); }
      catch (failure) { if (failure.name === 'AbortError') return; deliveryError = failure.message; }
      deliveryBusy = ''; renderDelivery(draft);
      deliveryRoot.querySelector('[data-delivery-test]')?.focus();
    }

    const ready = (async () => {
      try {
        const data = await request('read', signal); state = model(data); numbers = data.whatsapp_numbers || null;
        assignment = data.inbox_rules && Array.isArray(data.inbox_rules.products) ? data.inbox_rules : null;
        delays = data.inbox_delays && Array.isArray(data.inbox_delays.targets) ? data.inbox_delays : null;
        score = data.lead_score && Array.isArray(data.lead_score.groups) ? data.lead_score : null;
        survey = data.inbox_survey && typeof data.inbox_survey.enabled === 'boolean' ? data.inbox_survey : null;
        welcome = data.inbox_welcome && Array.isArray(data.inbox_welcome.choices) ? data.inbox_welcome : null;
        render(); Object.keys(CAPS).forEach(key => renderCap(key)); renderNumbers(); renderAssignment(); renderDelays(); renderWelcome(); renderSurvey(); renderScore();
      }
      catch (failure) { if (failure.name !== 'AbortError') throw failure; return; }
      if (state.canConfigureDelivery) await loadDelivery();
    })();
    return {ready, destroy() { events.abort(); }};
  }

  window.TriplanNextMarketingSettings = {mount};
})();
