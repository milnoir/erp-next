/* Payment workspace. Existing business endpoints own accounting and gateway decisions. */
(() => {
  'use strict';
  const nativeFetch = window.fetch.bind(window);
  const list = value => Array.isArray(value) ? value : [];
  const text = value => value == null ? '' : String(value);
  const yes = value => value === true || value === 1 || value === '1';
  const esc = value => text(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const numeric = value => value == null || value === '' || typeof value === 'boolean' ? null : Number.isFinite(Number(value)) ? Number(value) : null;
  const money = (value, currency = 'MAD') => numeric(value) == null ? '—' : Number(value).toLocaleString('fr-FR', {minimumFractionDigits:2, maximumFractionDigits:2}) + ' ' + text(currency || 'MAD');
  const statuses = {approved:'Validé',declined:'Refusé',recorded:'Enregistré',pending:'En attente',prepared:'Préparé',failed:'Échec',refunded:'Remboursé',duplicate_capture:'Double encaissement',duplicate_refund:'Double encaissement remboursé',success:'Succès',rejected:'Non valide'};
  const actions = {manual:'record_lead_payment_transaction',refund:'record_lead_payzone_refund',upload:'upload_lead_bank_transfer_proof',review:'review_bank_transfer_payment',remove:'delete_lead_payment_transaction',link:'get_lead_payment_link',verify:'refresh_lead_payzone_refunds',transfer:'transfer_lead_payment'};
  const blankTransfer = () => ({search:'',status:'',leads:[],target:null,amount:'',note:''});
  function amount(value) {
    const source = text(value).trim().replace(',', '.');
    if (!/^\d+(?:\.\d{1,2})?$/.test(source) || !Number.isSafeInteger(Math.round(Number(source) * 100)) || Number(source) <= 0) throw new Error('Saisissez un montant positif avec deux décimales au maximum.');
    return Number(source).toFixed(2);
  }
  function safeUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return '';
    try { const url = new URL(value, location.href); return ['https:','http:'].includes(url.protocol) ? url.href : ''; } catch { return ''; }
  }
  function requestId() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    const bytes = new Uint8Array(16); window.crypto.getRandomValues(bytes);
    return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
  }
  async function request(action, leadId, values = {}, {claims, file, signal, mutation = false} = {}) {
    const config = window.TriplanNextConfig || {};
    if (!config.ajaxUrl || !config.nonce) throw new Error('Session indisponible. Rechargez la page.');
    const url = new URL(config.ajaxUrl, location.href);
    if (url.origin !== location.origin) throw new Error('Les paiements doivent rester dans cet environnement.');
    const body = file ? new FormData() : new URLSearchParams();
    Object.entries({action, nonce:config.nonce, lead_id:leadId, ...values, ...(claims ? {_crm_presence:JSON.stringify(claims)} : {})}).forEach(([key,value]) => { if (value != null) body.set(key, String(value)); });
    if (file) body.set('proof', file);
    let response, envelope;
    try {
      response = await nativeFetch(url.href, {method:'POST', body, credentials:'same-origin', cache:'no-store', ...(mutation ? {} : {signal})});
      envelope = await response.json();
    } catch (cause) {
      if (cause.name === 'AbortError' && !mutation) throw cause;
      const error = new Error(mutation ? 'Réponse non reçue. Le résultat de cette opération reste à vérifier.' : 'Impossible de charger les paiements. Vérifiez la connexion.');
      error.uncertain = mutation; throw error;
    }
    if (!response.ok || envelope?.success !== true) {
      const error = new Error(envelope?.data?.message || ([401,403].includes(response.status) ? 'Accès refusé ou session expirée. Rechargez la page.' : 'Impossible de terminer cette opération.'));
      error.status = response.status; error.code = envelope?.data?.code;
      error.uncertain = mutation && ![400,401,403,404,422].includes(response.status);
      throw error;
    }
    if (!envelope.data || typeof envelope.data !== 'object') { const error = new Error('Réponse de paiement incomplète. Actualisez la fiche.'); error.uncertain = mutation; throw error; }
    let revisions = {};
    try { const parsed = JSON.parse(response.headers?.get('X-Triplan-Record-Revisions') || '{}'); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) revisions = parsed; } catch { /* Refresh owns recovery from a missing revision header. */ }
    return {...envelope.data, revisions};
  }
  function validateFile(file) {
    if (!file || file.size < 1 || file.size > 10 * 1024 * 1024) throw new Error('Choisissez un document de 10 Mo maximum.');
    if (!/\.(jpe?g|png|pdf)$/i.test(file.name) || (file.type && !['image/jpeg','image/png','application/pdf'].includes(file.type))) throw new Error('Formats acceptés : JPG, PNG ou PDF.');
    return file;
  }
  const fileIdentity = file => ({name:file.name, size:file.size, type:file.type, lastModified:file.lastModified});
  function verifyReceipt(kind, result) {
    const valid = kind === 'manual' ? Number(result.transaction_id) > 0 && result.payment
      : kind === 'refund' ? result.context && Array.isArray(result.results) && (result.not_submitted || (result.results.length > 0 && result.results.every(row=>row.charge_id && row.status)))
      : ['review','upload'].includes(kind) ? result.payment && Array.isArray(result.family_lead_ids)
      : kind === 'remove' ? Number(result.deleted_count) > 0 && result.payment
      : kind === 'transfer' ? result.reference && result.payment && Number(result.other_lead?.id) > 0
      : kind === 'link' ? !!safeUrl(result.url)
      : kind === 'verify' ? result.context && Array.isArray(result.context.charges) : false;
    if (!valid) { const error = new Error('Le serveur n’a pas confirmé le résultat complet. Vérifiez la même opération.'); error.uncertain = true; throw error; }
  }
  const settledReceipt = (kind,result) => kind!=='refund' || result.not_submitted || !result.results.some(row=>row.status==='attention');
  function mount(host, initialRecord, options = {}) {
    if (!host || !Number.isSafeInteger(Number(initialRecord?.id)) || Number(initialRecord.id) <= 0) throw new Error('Lead introuvable.');
    const id = Number(initialRecord.id), uid = 'next-payment-' + id;
    const storageKey = 'triplan-next-payment:v1:' + text(window.TriplanNextConfig?.user?.id || 'session') + ':' + id;
    const state = {record:initialRecord, payment:initialRecord.serverPayment || initialRecord.raw?.payment || {}, rows:[], limit:50, view:'', direction:'in', context:null, selected:{}, selectionTouched:false, note:'', sendMail:false, draft:{amount:'',method:'',target:''}, transfer:blankTransfer(), searchTimer:0, searchId:0, touched:false, intent:null, file:null, paymentLink:'', busy:false, loading:false, error:'', message:'', destroyed:false, timer:0, version:0, dialog:null, entry:null, entryOpen:false, closing:false, historyError:false};
    const abort = new AbortController();
    state.rows = list(state.payment.transactions);
    state.historyKnown = Array.isArray(state.payment.transactions);
    try { const saved = JSON.parse(sessionStorage.getItem(storageKey) || 'null'); if (saved?.leadId === id && actions[saved.kind] && saved.values && saved.attempted) state.intent = saved; } catch { /* In-memory retry identity remains available when storage is blocked. */ }
    if (state.intent) state.view = state.intent.kind === 'refund' ? 'refund' : state.intent.kind === 'upload' ? 'upload' : '';
    const editable = () => window.TriplanNextConfig?.canManageRecords !== false && (options.canEdit ? options.canEdit() === true : typeof options.guardedAction === 'function');
    const locked = () => state.busy || !!state.intent || !editable();
    const owns = node => host.contains(node)||!!state.entry?.contains(node);
    const configRows = key => {const rows=window.TriplanNextConfig?.finance?.[key];return rows&&typeof rows==='object'?Object.values(rows).filter(row=>row&&typeof row==='object'):[];};
    const token = value => text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
    const label = (key, slug) => text(configRows(key).find(row => [row.slug,row.label,...list(row.aliases)].some(value=>token(value)===token(slug)))?.label || slug || '—');
    const activeRows = key => configRows(key).filter(row => row.slug && row.label && ![false,0,'0'].includes(row.enabled));
    const changed = () => options.onChange?.();
    function remember(intent) {
      state.intent = intent;
      try { if (intent) sessionStorage.setItem(storageKey, JSON.stringify(intent)); else sessionStorage.removeItem(storageKey); } catch { /* Keep immutable intent in memory. */ }
      changed();
    }
    function notice(message, error = false) { state.error = error ? text(message) : ''; state.message = error ? '' : text(message); }
    function noticeNodes() {
      [['[data-payment-error]',state.error],['[data-payment-message]',state.message]].forEach(([selector,message])=>{for(const root of [host,state.entry]){const node=root?.querySelector(selector);if(node){node.textContent=message;node.hidden=!message;}}});
    }
    function button(action, title, icon, disabled = false, extra = '') {
      return '<button type="button" class="icon-button" data-pay-action="'+action+'" aria-label="'+esc(title)+'" title="'+esc(title)+'" '+(disabled?'disabled ':'')+extra+'><i class="fa-solid '+icon+'" aria-hidden="true"></i></button>';
    }
    function select(name, title, rows, value) {
      return '<label class="field">'+esc(title)+'<select name="'+name+'" data-pay-field="'+name+'" required><option value="">Choisir</option>'+rows.map(row=>'<option value="'+esc(row.slug)+'" '+(value===row.slug?'selected':'')+'>'+esc(row.label)+'</option>').join('')+'</select></label>';
    }
    function transaction(row) {
      const outgoing = row.direction === 'out' || Number(row.amount) < 0;
      const date = window.TriplanNextFormat?.dateTime(row.date || row.created_at) || '—';
      const details = [['Date',date],['Méthode',row.payment_method_label || label('methods',row.payment_method)],['Destination',row.target_label || label('targets',row.target_account || row.receiver)],['Statut',row.status_label || statuses[row.status] || row.status],['Référence',row.transaction_ref],['Par',row.executer],['Note',row.note],['Erreur',row.error_message]].filter(([,value])=>value);
      return '<details class="transaction-entry" data-pay-transaction="'+esc(row.id)+'"><summary><span class="transaction-symbol '+(outgoing?'out':'')+'"><i class="fa-solid '+(outgoing?'fa-arrow-up':'fa-arrow-down')+'" aria-hidden="true"></i></span><span><strong>'+esc(row.provider==='payzone_refund'?'Remboursement Payzone':row.provider==='lead_transfer'?(outgoing?'Transfert envoyé':'Transfert reçu'):outgoing?'Remboursement':'Encaissement')+'</strong><small>'+esc(date)+'</small></span><span class="transaction-amount '+(outgoing?'out':'')+'">'+esc(money(row.amount,row.currency))+'</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i></summary><dl>'+details.map(([key,value])=>'<div><dt>'+esc(key)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>'+(yes(row.can_delete)?'<div class="payment-buttons">'+button('remove',row.provider==='lead_transfer'?'Annuler ce transfert':'Supprimer cette écriture','fa-trash-can',locked(),'data-transaction-id="'+esc(row.id)+'"')+'</div>':'')+'</details>';
    }
    function manualForm() {
      const missing = !activeRows('methods').length || !activeRows('targets').length;
      return '<form data-pay-form="manual"><fieldset class="next-payment-fields" '+(locked()?'disabled':'')+'><legend class="sr-only">'+ (state.direction==='out'?'Remboursement manuel':'Encaissement manuel')+'</legend><div class="field-grid manual-finance"><label class="field">Montant (MAD)<input data-pay-field="amount" name="amount" type="text" inputmode="decimal" autocomplete="off" required value="'+esc(state.draft.amount)+'"></label>'+select('method','Méthode',activeRows('methods'),state.draft.method)+select('target','Destination',activeRows('targets'),state.draft.target)+'</div>'+sharedFields()+(missing?'<p class="form-error">Les méthodes et destinations de paiement sont indisponibles.</p>':'')+'<div class="payment-buttons"><button class="button" type="button" data-pay-action="cancel">Annuler</button><button class="button primary" '+(missing?'disabled':'')+'>Vérifier et enregistrer</button></div></fieldset></form>';
    }
    function transferForm() {
      const draft=state.transfer;
      return '<form data-pay-form="transfer" novalidate><fieldset class="next-payment-fields" '+(locked()?'disabled':'')+'><legend class="sr-only">Transfert vers un autre lead</legend><label class="field">Lead bénéficiaire<input data-pay-transfer="search" type="search" autocomplete="off" placeholder="N°, nom, téléphone ou e-mail" value="'+esc(draft.search)+'"></label><div class="payment-transfer-leads" data-pay-transfer-leads role="radiogroup" aria-label="Leads trouvés"></div><p class="refund-scope" data-pay-transfer-status role="status"></p><label class="field">Montant (MAD)<input data-pay-transfer="amount" type="text" inputmode="decimal" autocomplete="off" value="'+esc(draft.amount)+'"></label><p class="refund-scope">'+esc(money(state.payment.net_amount))+' disponible</p><label class="field finance-note">Note<textarea data-pay-transfer="note" rows="2" maxlength="500">'+esc(draft.note)+'</textarea></label><div class="payment-buttons"><button class="button" type="button" data-pay-action="cancel">Annuler</button><button class="button primary">Vérifier le transfert</button></div></fieldset></form>';
    }
    function drawTransferLeads() {
      const box=state.entry?.querySelector('[data-pay-transfer-leads]');if(!box)return;
      box.innerHTML=state.transfer.leads.map(row=>'<label><input type="radio" name="'+uid+'-transfer" data-pay-transfer-lead="'+esc(row.id)+'" '+(state.transfer.target?.id===row.id?'checked':'')+'><span>'+esc(row.name)+'<small>'+esc(['n° '+row.id,row.trip,row.payment_label].filter(Boolean).join(' · '))+'</small></span></label>').join('');
      state.entry.querySelector('[data-pay-transfer-status]').textContent=state.transfer.status;
    }
    function searchTransferLeads() {
      clearTimeout(state.searchTimer);
      const search=++state.searchId,term=state.transfer.search.trim(),ready=/^#?\d+$/.test(term)||term.length>=3;
      Object.assign(state.transfer,{leads:[],target:null,status:ready?'Recherche…':''});drawTransferLeads();
      if(!ready)return;
      state.searchTimer=setTimeout(async()=>{
        let found={leads:[],status:'La recherche a échoué. Réessayez.'};
        try{const result=await request('search_payment_transfer_leads',id,{search:term},{signal:abort.signal});found={leads:list(result.leads),status:list(result.leads).length?'':'Aucun lead trouvé.'};}catch{ /* The status line asks for another try. */ }
        if(!state.destroyed&&search===state.searchId){Object.assign(state.transfer,found);drawTransferLeads();}
      },250);
    }
    function closeEntry(returnFocus=true){
      const entry=state.entry;if(!entry)return;
      state.entry=null;state.entryOpen=false;window.PrototypeControls?.release?.(entry);entry.close();entry.remove();
      // A full transfer empties the lead and removes its own button: the first payment button then takes the focus.
      if(returnFocus&&!state.destroyed)(host.querySelector('[data-pay-action="'+(['refund','transfer'].includes(entry.dataset.paymentKind)?entry.dataset.paymentKind:state.direction==='out'?'outgoing':'incoming')+'"]')||host.querySelector('.payment-buttons button'))?.focus({preventScroll:true});
    }
    async function cancelEntry(){
      if(state.busy||state.closing)return;
      if(state.intent){closeEntry();return;}
      const previousFocus=document.activeElement;state.closing=true;drawEntry();changed();
      try{
        if(state.touched&&!await confirm({title:'Fermer la saisie',message:'Abandonner les données saisies ?',confirmLabel:'Fermer'}))return;
        if(state.destroyed)return;
        if(state.view==='refund'){state.selectionTouched=false;state.selected={};}
        else if(state.view==='transfer'){clearTimeout(state.searchTimer);state.searchId++;state.transfer=blankTransfer();}
        else state.draft={amount:'',method:'',target:''};
        state.view='';state.note='';state.sendMail=false;state.touched=remainingDraft();closeEntry();draw();
      }finally{state.closing=false;if(!state.destroyed){drawEntry();if(state.entry?.contains(previousFocus)&&!previousFocus.matches(':disabled'))previousFocus.focus({preventScroll:true});}changed();}
    }
    function drawEntry(){
      if(!state.entryOpen||!['manual','refund','transfer'].includes(state.view)){closeEntry();return;}
      const refund=state.view==='refund',transfer=state.view==='transfer';
      if(state.entry&&state.entry.dataset.paymentKind!==state.view)closeEntry(false);
      state.entryOpen=true;
      let entry=state.entry;
      if(!entry){
        entry=document.createElement('dialog');state.entry=entry;entry.tabIndex=-1;entry.dataset.paymentKind=state.view;entry.className='next-payment-entry'+(refund?' next-payzone-entry':'');entry.setAttribute('aria-labelledby',uid+'-entry-title');
        entry.innerHTML='<div class="dialog-header"><h2 id="'+uid+'-entry-title">'+(refund?'Remboursements Payzone':transfer?'Transférer vers un autre lead':state.direction==='out'?'Remboursement manuel':'Encaissement manuel')+'</h2>'+button('close-entry',refund?'Fermer Payzone':'Fermer la saisie','fa-xmark')+'</div><div class="next-payment-entry-body"><p class="form-error" data-payment-error role="alert" hidden></p><p class="refund-scope" data-payment-message role="status" aria-live="polite" hidden></p><div data-payment-entry-content>'+(refund?'':transfer?transferForm():manualForm())+'</div></div>';
        entry.addEventListener('click',onClick);entry.addEventListener('input',onInput);entry.addEventListener('change',onInput);entry.addEventListener('submit',onSubmit);
        entry.addEventListener('cancel',event=>{event.preventDefault();void cancelEntry();});
        document.body.append(entry);window.PrototypeControls?.enhance?.(entry);entry.showModal();if(transfer)drawTransferLeads();if(!refund)entry.querySelector(transfer?'[data-pay-transfer="search"]':'[data-pay-field="amount"]')?.focus({preventScroll:true});
      }
      if(refund)drawRefundEntry(entry);else entry.querySelector('fieldset').disabled=locked();
      entry.querySelector('[data-pay-action="close-entry"]').disabled=state.busy||state.closing;
      entry.setAttribute('aria-busy',String(state.busy||state.loading));noticeNodes();
      entry.querySelectorAll('.payment-buttons button').forEach(control=>{if(!control.querySelector('i')){const glyph=document.createElement('i');glyph.className='fa-solid fa-'+({cancel:'xmark','verify-gateway':'credit-card',retry:'rotate-right','load-refunds':'rotate-right'}[control.dataset.payAction]||(refund?'arrow-rotate-left':transfer?'right-left':'check'));glyph.setAttribute('aria-hidden','true');control.prepend(glyph);}});
    }
    function drawRefundEntry(entry){
      const content=entry.querySelector('[data-payment-entry-content]');
      const pending=state.intent?'<div class="next-payment-pending"><p class="refund-scope">Le résultat de cette opération reste à vérifier. Sa référence est conservée.</p><button type="button" class="button" data-pay-action="retry" '+(state.busy?'disabled':'')+'>Vérifier la même opération</button></div>':'';
      const markup=pending+refundForm();if(content.__paymentMarkup===markup)return;content.__paymentMarkup=markup;
      const active=document.activeElement,wasFocused=content.contains(active),selection=typeof active?.selectionStart==='number'?[active.selectionStart,active.selectionEnd]:null,scroll=entry.querySelector('.next-payment-entry-body').scrollTop;
      const controlKey=node=>node.dataset.payField||(node.hasAttribute('data-pay-allocation')?'checked:':'amount:')+node.dataset.payChoice;
      const controls=new Map([...content.querySelectorAll('[data-pay-field],[data-pay-choice]')].map(node=>[controlKey(node),node]));
      const next=document.createElement('div');next.innerHTML=markup;
      // Preserve the actual editable controls across snapshot updates, including reordered charges.
      next.querySelectorAll('[data-pay-field],[data-pay-choice]').forEach(node=>{const prior=controls.get(controlKey(node));if(!prior)return;const value=node.value,checked=node.checked;[...prior.attributes].forEach(attr=>{if(!node.hasAttribute(attr.name))prior.removeAttribute(attr.name);});[...node.attributes].forEach(attr=>prior.setAttribute(attr.name,attr.value));if(prior.value!==value)prior.value=value;if(prior.type==='checkbox')prior.checked=checked;node.replaceWith(prior);});
      content.replaceChildren(...next.childNodes);window.PrototypeControls?.enhance?.(content);
      if(wasFocused){const target=content.contains(active)?active:[...content.querySelectorAll('[data-pay-action]')].find(node=>node.dataset.payAction===active.dataset.payAction);if(target&&!target.matches(':disabled')){target.focus({preventScroll:true});if(selection&&target.setSelectionRange)target.setSelectionRange(...selection);}else entry.focus({preventScroll:true});}
      entry.querySelector('.next-payment-entry-body').scrollTop=scroll;
    }
    function sharedFields() {
      return '<label class="field finance-note">Note<textarea data-pay-field="note" rows="2">'+esc(state.note)+'</textarea></label><label class="finance-mail"><input type="checkbox" data-pay-field="sendMail" '+(state.sendMail?'checked':'')+'> Envoyer l’email au client</label>';
    }
    function pending() {
      return list(state.context?.charges).some(charge=>list(charge.requests).some(row=>!row.verification_exhausted && (['prepared','pending'].includes(row.status) || (row.status==='approved'&&!row.applied))));
    }
    function refundForm() {
      if (!state.context) return '<div aria-busy="'+state.loading+'"><p class="refund-scope" role="status">'+(state.loading?'Chargement des paiements Payzone…':'Les paiements Payzone ne sont pas encore chargés.')+'</p>'+(state.loading?'<div class="next-payzone-loading" aria-hidden="true"><span class="skeleton-bar"></span><span class="skeleton-bar skeleton-control"></span><span class="skeleton-bar skeleton-control"></span></div>':'')+(!state.loading&&state.error?'<button type="button" class="button" data-pay-action="load-refunds">Réessayer</button>':'')+'</div>';
      const charges = list(state.context.charges), disabled = locked() || !!state.context.configuration_error;
      const refundable = charges.some(charge=>!charge.blocked&&list(charge.leads).some(row=>row.selectable&&numeric(row.available)>0));
      const single = !state.context.has_related_leads && charges.length===1 && list(charges[0].leads).length===1;
      const content = charges.map((charge, ci) => '<div class="refund-option"><strong>'+esc(charge.duplicate_capture?'Double encaissement à restituer':'Paiement Payzone')+'</strong><p>'+esc(charge.id)+'</p>'+(charge.review?'<p class="form-error">'+esc(charge.review)+'</p>':'')+list(charge.requests).map(row=>'<p class="refund-scope">'+esc(money(row.amount,charge.currency))+' · '+esc(row.message || statuses[row.status] || row.status)+'</p>').join('')+list(charge.leads).map((lead, li)=>{
        const key = ci+':'+li, choice = state.selected[key] || {checked:false,amount:''}, identity=esc(JSON.stringify([charge.id,lead.lead_id]));
        if(!refundable)return '<p class="refund-scope">'+esc(lead.name || ('Lead #'+lead.lead_id))+' · '+esc(money(lead.available,charge.currency))+' disponible</p>';
        if(single)return '<label class="field">Montant à rembourser (MAD)<input type="text" inputmode="decimal" data-pay-choice="'+identity+'" data-pay-allocation-amount="'+key+'" value="'+esc(choice.amount)+'" '+(choice.checked&&lead.selectable&&!charge.blocked&&!disabled?'':'disabled')+'></label><p class="refund-scope">'+esc(money(lead.available,charge.currency))+' disponible</p>';
        return '<div class="refund-traveler"><label><input type="checkbox" data-pay-choice="'+identity+'" data-pay-allocation="'+key+'" '+(choice.checked?'checked ':'')+(lead.selectable&&!charge.blocked&&!disabled?'':'disabled')+'><span>'+esc(lead.name || ('Lead #'+lead.lead_id))+'<small>'+esc(money(lead.available,charge.currency))+' disponible</small></span></label><label class="field"><span class="sr-only">Montant pour '+esc(lead.name || lead.lead_id)+'</span><input type="text" inputmode="decimal" data-pay-choice="'+identity+'" data-pay-allocation-amount="'+key+'" value="'+esc(choice.amount)+'" '+(choice.checked&&lead.selectable&&!charge.blocked&&!disabled?'':'disabled')+'></label></div>';
      }).join('')+'</div>').join('');
      const configuration=state.context.configuration_error?'<p class="form-error">'+esc(state.context.configuration_error)+'</p>':'';
      const verifyButton='<button type="button" class="button soft" data-pay-action="verify-gateway" '+(locked()?'disabled':'')+'>Vérifier Payzone</button>';
      const verification='<div class="payment-buttons">'+verifyButton+'</div>';
      if(!refundable)return configuration+content+'<p class="refund-scope">Aucun paiement Payzone remboursable pour ce lead.</p><div class="payment-buttons"><button type="button" class="button" data-pay-action="cancel">Fermer</button>'+verifyButton+'</div>';
      let total = 0; Object.values(state.selected).filter(row=>row.checked).forEach(row=>{const value=numeric(text(row.amount).replace(',','.'));if(value!=null)total+=value;});
      return '<form data-pay-form="refund">'+configuration+(!single?'<div class="card-heading"><strong>Voyageurs</strong>'+button('select-all-refunds','Sélectionner tous les voyageurs disponibles','fa-check-double',disabled)+'</div>':'')+content+'<fieldset class="next-payment-fields" '+(disabled?'disabled':'')+'><legend class="sr-only">Demande de remboursement</legend><p class="refund-total" data-pay-refund-total>'+esc(money(total))+'</p>'+sharedFields()+'<div class="payment-buttons"><button type="button" class="button" data-pay-action="cancel">Fermer</button><button class="button primary">Vérifier le remboursement</button></div></fieldset>'+verification+'</form>';
    }
    function bankSection() {
      const bank = state.payment.bank_transfer || {}, href = safeUrl(bank.proof_url), pendingProof = bank.status === 'pending';
      const upload = bank.upload || {};
      if (!bank.proof_attachment_id && !yes(upload.can_upload) && state.intent?.kind!=='upload') return '';
      let html='<details class="transaction-history" data-pay-proof '+(state.view==='upload'?'open':'')+'><summary>Virement bancaire'+(bank.status?' · '+esc(statuses[bank.status]||bank.status):'')+'</summary>';
      if(href)html+='<p><a class="button soft" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">Voir le justificatif <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></a></p>';
      if(bank.reference)html+='<p class="refund-scope">Référence : '+esc(bank.reference)+'</p>';
      if(numeric(bank.amount)!=null)html+='<p class="refund-scope">'+esc(money(bank.amount))+'</p>';
      if(pendingProof&&bank.proof_attachment_id)html+='<div class="payment-buttons"><button class="button primary" type="button" data-pay-action="validate-proof" '+(locked()?'disabled':'')+'>Valider</button><button class="button" type="button" data-pay-action="reject-proof" '+(locked()?'disabled':'')+'>Refuser</button></div>';
      if(yes(upload.can_upload)||state.intent?.kind==='upload') {
        html+='<form data-pay-form="upload"><fieldset class="next-payment-fields" '+(state.busy||!editable()?'disabled':'')+'><legend>Déposer et valider</legend><label class="field">Justificatif<input type="file" data-pay-file accept="image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf" aria-describedby="'+uid+'-proof-format"></label><p class="refund-scope" id="'+uid+'-proof-format">JPG, PNG ou PDF · 10 Mo maximum</p>';
        if(state.file)html+='<p class="refund-scope">'+esc(state.file.name)+' '+button('cancel-upload','Retirer le document sélectionné','fa-xmark',!!state.intent)+'</p>';
        html+='<p class="refund-scope">'+esc(numeric(upload.amount)==null?'Avance calculée par le serveur':money(upload.amount))+' · '+esc(upload.family_count || state.record.familySize || 1)+' voyageur(s). Le dépôt valide le paiement et confirme la réservation.</p><button class="button primary" '+(state.intent?'disabled':'')+'>Vérifier le dépôt</button></fieldset></form>';
      }
      return html+'</details>';
    }
    function draw() {
      if (state.destroyed) return;
      state.uiEditable=editable();
      const active = document.activeElement, focusKey = host.contains(active) ? active.dataset.payField || active.dataset.payAction || active.dataset.payAllocation || active.dataset.payAllocationAmount : null;
      const selection = active && typeof active.selectionStart === 'number' ? [active.selectionStart,active.selectionEnd] : null;
      const expanded = new Set([...host.querySelectorAll('details[open]')].map(node=>node.dataset.payTransaction || (node.hasAttribute('data-pay-proof')?'proof':'history')));
      const capture = window.PrototypeControls?.capture?.(host);
      window.PrototypeControls?.release?.(host);
      const targets = list(state.payment.totals_by_target);
      host.innerHTML = '<section class="card next-payments" aria-label="Paiements"><div class="card-heading"><h3>Paiements</h3><div class="next-payment-heading-actions">'+(state.payment.booking_payment?.can_resume?button('payment-link','Copier le lien de paiement','fa-link',locked()):'')+'</div></div><div class="payment-net"><span>Net caisse</span><strong>'+esc(money(state.payment.net_amount))+'</strong></div>'+(targets.length?'<div class="payment-targets">'+targets.map(row=>'<span>'+esc(row.label || label('targets',row.slug))+'<strong>'+esc(row.amount_label || money(row.amount))+'</strong></span>').join('')+'</div>':'')+'<p class="form-error" data-payment-error role="alert" '+(state.error?'':'hidden')+'>'+esc(state.error)+'</p><p class="refund-scope" data-payment-message role="status" aria-live="polite" '+(state.message?'':'hidden')+'>'+esc(state.message)+'</p>'+(state.intent?'<div class="next-payment-pending"><p class="refund-scope">Une opération doit être vérifiée avant une nouvelle écriture. Sa référence est conservée : '+esc(state.intent.values.request_id || state.intent.values.transaction_id || state.intent.values.expected_proof_id || '')+'.</p><button type="button" class="button primary" data-pay-action="retry" '+(state.busy?'disabled':'')+'>Vérifier la même opération</button></div>':'')+'<div class="payment-buttons"><button type="button" class="button soft" data-pay-action="incoming" '+(locked()?'disabled':'')+'>Encaissement</button><button type="button" class="button soft" data-pay-action="outgoing" '+(locked()?'disabled':'')+'>Remboursement manuel</button><button type="button" class="button soft" data-pay-action="refund" '+(state.busy?'disabled':'')+'>Payzone</button>'+(numeric(state.payment.net_amount)>0?'<button type="button" class="button soft" data-pay-action="transfer" '+(locked()?'disabled':'')+'>Transférer</button>':'')+'</div>'+bankSection()+'<details class="transaction-history" data-pay-history><summary>Historique des transactions'+(state.rows.length?' · '+state.rows.length:'')+'</summary>'+state.rows.map(transaction).join('')+(!state.rows.length?'<p class="refund-scope">Aucune transaction enregistrée.</p>':'')+((state.rows.length>=50&&state.limit<200)||state.historyError?'<button type="button" class="button soft" data-pay-action="transactions" '+(state.loading||state.busy?'disabled':'')+'>'+(state.historyError?'Réessayer':'Afficher jusqu’à 200 transactions')+'</button>':'')+'</details></section>';
      if(!state.historyKnown&&!state.rows.length){const empty=host.querySelector('[data-pay-history] > .refund-scope');if(empty)empty.textContent='Historique non chargé.';}
      if(state.paymentLink){const field=document.createElement('label');field.className='field';field.dataset.payLinkFallback='';field.textContent='Lien de paiement';const input=document.createElement('input');input.type='text';input.readOnly=true;input.value=state.paymentLink;input.addEventListener('click',()=>input.select());field.append(input);host.querySelector('.next-payments > .payment-buttons').before(field);}
      const actionIcons={incoming:'arrow-down',outgoing:'arrow-up',refund:'credit-card',transfer:'right-left',cancel:'xmark',retry:'rotate-right','load-refunds':'rotate-right','verify-gateway':'credit-card',transactions:'rotate-right','validate-proof':'check','reject-proof':'xmark'};
      host.querySelectorAll('.payment-buttons button').forEach(control=>{
        if(control.querySelector('i'))return;
        const glyph=actionIcons[control.dataset.payAction] || (control.closest('[data-pay-form="refund"]')?'arrow-rotate-left':'check');
        const icon=document.createElement('i');icon.className='fa-solid fa-'+glyph;icon.setAttribute('aria-hidden','true');control.prepend(icon);
      });
      window.PrototypeRecordActions?.enhance?.(host);
      host.querySelectorAll('details').forEach(node=>{if(expanded.has(node.dataset.payTransaction || (node.hasAttribute('data-pay-proof')?'proof':'history')))node.open=true;});
      window.PrototypeControls?.enhance?.(host);
      if (capture?.length) window.PrototypeControls?.restore?.(host,capture);
      if (focusKey) {
        const node = [...host.querySelectorAll('[data-pay-field],[data-pay-action],[data-pay-allocation],[data-pay-allocation-amount]')].find(node=>[node.dataset.payField,node.dataset.payAction,node.dataset.payAllocation,node.dataset.payAllocationAmount].includes(focusKey));
        if (node && !node.disabled) { node.focus({preventScroll:true}); if(selection&&node.setSelectionRange)node.setSelectionRange(...selection); }
      }
      drawEntry();
      changed();
    }
    async function confirm(spec) {
      if (options.confirm) return options.confirm({...spec,signal:abort.signal});
      if (window.CrmConfirm) return window.CrmConfirm.open({...spec,signal:abort.signal});
      if (state.destroyed) return false;
      return new Promise(resolve=>{
        const dialog = document.createElement('dialog'), focused = document.activeElement;
        dialog.className='next-payment-confirm'; dialog.setAttribute('aria-labelledby',uid+'-confirm-title');
        dialog.innerHTML='<form method="dialog"><div class="dialog-header"><h2 id="'+uid+'-confirm-title">'+esc(spec.title)+'</h2><button class="icon-button" value="cancel" aria-label="Annuler"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div><p class="dialog-copy">'+esc(spec.message)+'</p>'+(spec.details?.length?'<dl class="next-payment-confirm-details">'+spec.details.map(row=>'<div><dt>'+esc(row.label)+'</dt><dd>'+esc(row.value)+'</dd></div>').join('')+'</dl>':'')+'<div class="dialog-actions"><button class="button" value="cancel" autofocus>Annuler</button><button class="button primary" value="confirm">'+esc(spec.confirmLabel||'Confirmer')+'</button></div></form>';
        state.dialog=dialog; document.body.append(dialog);
        dialog.addEventListener('close',()=>{const accepted=dialog.returnValue==='confirm';dialog.remove();state.dialog=null;if(focused?.isConnected)focused.focus();resolve(accepted);},{once:true});
        dialog.showModal();
      });
    }
    function adopt(result) {
      if (result.context) {
        state.context=result.context;
        const previous=new Map(Object.values(state.selected).map(row=>[JSON.stringify([row.chargeId,row.leadId]),row]));
        const next={};
        list(state.context.charges).forEach((charge,ci)=>list(charge.leads).forEach((row,li)=>{
          const key=ci+':'+li, prior=previous.get(JSON.stringify([charge.id,row.lead_id]));
          next[key]=prior||{leadId:row.lead_id,chargeId:charge.id,checked:!!row.current&&!!row.selectable&&!charge.blocked,amount:numeric(row.available)==null?'':Number(row.available).toFixed(2)};
        }));
        state.selected=next;
      }
      // Proof endpoints return the family root. Never display its balance on a child's card.
      if (result.payment && Number(result.lead?.id || result.context?.lead_id) === id) {state.payment=result.payment;state.rows=list(result.payment.transactions);state.historyKnown=Array.isArray(result.payment.transactions);state.limit=50;}
      schedule();
    }
    function resultMessage(result, kind) {
      const warnings = ['payment_email_handoff','refund_email_handoff'].map(key=>result[key]).filter(row=>row && row.accepted===false && (row.error || ['failed','error'].includes(row.state||row.status))).map(row=>row.error || 'L’email reste à vérifier.');
      const messages = list(result.results).map(row=>row.message || statuses[row.status] || row.status).filter(Boolean);
      const refreshErrors = list(result.refresh_errors).map(row=>row.message);
      const base = result.message || (kind==='refund' ? (messages.length?messages.join(' '):'Demande reçue. Consultez le suivi Payzone.') : kind==='verify'?'Suivi Payzone actualisé.':kind==='link'?'Lien de paiement prêt.':'Opération enregistrée.');
      return [base,...warnings,...refreshErrors].filter(Boolean).join(' ');
    }
    const remainingDraft = () => Object.values(state.draft).some(Boolean) || !!state.note || state.sendMail || state.selectionTouched || !!state.file || !!(state.transfer.search || state.transfer.note);
    function finishDraft(kind) {
      if(kind==='manual'){state.draft={amount:'',method:'',target:''};state.note='';state.sendMail=false;state.view='';}
      if(kind==='refund'){state.note='';state.sendMail=false;state.selectionTouched=false;Object.values(state.selected).forEach(row=>row.checked=false);}
      if(kind==='transfer'){state.transfer=blankTransfer();state.view='';}
      if(kind==='upload'){state.file=null;if(state.view==='upload')state.view='';}
      state.touched=remainingDraft();
    }
    async function execute(intent, spec) {
      if (state.busy || state.destroyed) return;
      if (!editable() || !options.guardedAction) {notice('Prenez la main sur cette fiche avant de modifier un paiement.',true);draw();return;}
      state.busy=true;drawEntry();changed(); let receipt=null, started=false;
      try {
        if (spec && !await confirm(spec)) return;
        if (state.destroyed) return;
        state.version++;
        notice('');draw();
        await options.guardedAction(async claims=>{
          started=true;intent.attempted=true;remember(intent);draw();
          const response=await request(actions[intent.kind],id,intent.values,{claims,file:intent.kind==='upload'?validateFile(state.file):undefined,mutation:true});
          verifyReceipt(intent.kind,response);receipt=response;
          // A known receipt settles the request even if the caller's subsequent refresh fails.
          adopt(receipt);if(settledReceipt(intent.kind,receipt))remember(null);
          return receipt;
        },...(intent.relatedIds?[{ids:intent.relatedIds}]:[]));
        notice(resultMessage(receipt,intent.kind),!!receipt.not_submitted);
        if (!receipt.not_submitted&&settledReceipt(intent.kind,receipt)) finishDraft(intent.kind);
        options.notify?.(state.error||state.message);
      } catch(error) {
        if (receipt) {if(settledReceipt(intent.kind,receipt)){remember(null);if(!receipt.not_submitted)finishDraft(intent.kind);}notice(resultMessage(receipt,intent.kind)+' '+error.message,true);}
        else {
          if (!started || error.uncertain===false) remember(null);
          notice(error.message || 'Cette opération reste à vérifier.',true);
        }
      } finally {state.busy=false;draw();schedule();}
      return receipt;
    }
    function intent(kind,values,extra={}) { return {kind,leadId:id,values,createdAt:Date.now(),...extra}; }
    function allocations() {
      const output=[];
      list(state.context?.charges).forEach((charge,ci)=>list(charge.leads).forEach((lead,li)=>{
        const choice=state.selected[ci+':'+li];if(!choice?.checked)return;
        if(!lead.selectable||charge.blocked)throw new Error('Un paiement sélectionné n’est plus remboursable. Actualisez le suivi.');
        const value=amount(choice.amount);
        if(Math.round(Number(value)*100)>Math.round(Number(lead.available)*100))throw new Error('Le montant dépasse le solde disponible pour '+text(lead.name)+'.');
        output.push({charge_id:String(charge.id),lead_id:Number(lead.lead_id),amount:value});
      }));
      if(!output.length)throw new Error('Sélectionnez au moins un voyageur à rembourser.');
      return output;
    }
    async function submit(kind) {
      if(locked())return;
      try {
        if(kind==='manual') {
          const values={request_id:requestId(),amount:amount(state.draft.amount),direction:state.direction,payment_method:state.draft.method,target_account:state.draft.target,note:state.note,send_mail:state.sendMail?'1':'0'};
          if(!activeRows('methods').some(row=>row.slug===values.payment_method)||!activeRows('targets').some(row=>row.slug===values.target_account))throw new Error('Choisissez une méthode et une destination de paiement.');
          await execute(intent('manual',values),{title:state.direction==='out'?'Enregistrer le remboursement manuel':'Enregistrer l’encaissement',message:state.direction==='out'?'Cette écriture enregistre un remboursement déjà effectué. Elle ne renvoie pas d’argent via Payzone.':'Cette écriture enregistre un paiement reçu. Les règles automatiques de confirmation restent applicables.',confirmLabel:'Enregistrer',details:[{label:'Montant',value:money(values.amount)},{label:'Méthode',value:label('methods',values.payment_method)},{label:'Destination',value:label('targets',values.target_account)},{label:'Email demandé',value:state.sendMail?'Oui':'Non'}]});
        } else if(kind==='refund') {
          const rows=allocations();
          await execute(intent('refund',{request_id:requestId(),allocations:JSON.stringify(rows),note:state.note,send_mail:state.sendMail?'1':'0'}),{title:'Rembourser par Payzone',message:'Cette action transmet le remboursement à Payzone pour les voyageurs sélectionnés.',confirmLabel:'Envoyer le remboursement',details:rows.map(row=>({label:list(state.context.charges).find(charge=>charge.id===row.charge_id)?.leads.find(lead=>Number(lead.lead_id)===row.lead_id)?.name||'Lead #'+row.lead_id,value:money(row.amount)+' · '+row.charge_id})).concat([{label:'Total',value:money(rows.reduce((sum,row)=>sum+Number(row.amount),0))},{label:'Email demandé',value:state.sendMail?'Oui':'Non'}])});
        } else if(kind==='transfer') {
          const {target,note}=state.transfer,value=amount(state.transfer.amount),left=Math.round(Number(state.payment.net_amount)*100)-Math.round(Number(value)*100);
          if(!target)throw new Error('Choisissez le lead qui reçoit l’argent.');
          if(left<0)throw new Error('Le montant dépasse le solde de ce lead ('+money(state.payment.net_amount)+').');
          await execute(intent('transfer',{request_id:requestId(),target_lead_id:target.id,amount:value,note:note.trim()},{relatedIds:[target.id]}),{title:'Transférer le paiement',message:(left?'Ce lead restera « Payé » avec '+money(left/100)+'.':'Ce lead repassera « En attente ».')+' '+target.name+' sera « Payé ». Aucun email n’est envoyé.',confirmLabel:'Transférer',details:[{label:'Montant',value:money(value)},{label:'Lead bénéficiaire',value:target.name+' · n° '+target.id}]});
        } else if(kind==='upload') {
          validateFile(state.file);const bank=state.payment.bank_transfer||{};
          if(!yes(bank.upload?.can_upload))throw new Error('Le dépôt de justificatif n’est plus disponible. Actualisez la fiche.');
          await execute(intent('upload',{request_id:requestId(),expected_proof_id:bank.proof_attachment_id||0},{file:fileIdentity(state.file)}),{title:'Déposer et valider le virement',message:'Le justificatif sera enregistré, l’avance comptabilisée et les réservations de cette famille confirmées.',confirmLabel:'Déposer et valider',details:[{label:'Document',value:state.file.name},{label:'Avance',value:money(bank.upload.amount)},{label:'Voyageurs',value:bank.upload.family_count}]});
        }
      }catch(error){notice(error.message,true);draw();}
    }
    async function loadRefunds({quiet=false}={}) {
      if(state.loading||state.destroyed)return null;
      state.loading=true;const version=++state.version;if(!quiet)draw();
      try {
        const result=await request('get_lead_payzone_refunds',id,{include_payment:'1',...(state.intent?.kind==='refund'?{request_id:state.intent.values.request_id}:{})},{signal:abort.signal});
        if(state.destroyed||version!==state.version||state.busy)return null;
        if(!result.context||!Array.isArray(result.context.charges))throw new Error('Le suivi Payzone reçu est incomplet.');
        adopt(result);
        if(state.intent?.kind==='refund'&&result.request_registered){remember(null);finishDraft('refund');notice('La demande a été retrouvée. Consultez le suivi Payzone.');}
        const summary=list(state.context.charges).flatMap(charge=>charge.review?[charge.review]:list(charge.requests).map(row=>row.message)).filter(Boolean).join(' ');
        if(state.view==='refund'&&!state.intent&&(!quiet||!state.error))notice(summary || (quiet?'':state.message||'Suivi Payzone actualisé.'));
        return result;
      }catch(error){if(error.name!=='AbortError'&&!state.destroyed)notice(error.message,true);return null;}
      finally{state.loading=false;if(!state.destroyed)draw();schedule();}
    }
    function schedule() {
      clearTimeout(state.timer);
      if(state.destroyed||(!pending()&&state.intent?.kind!=='refund'))return;
      state.timer=setTimeout(()=>{
        if(!state.busy&&!state.loading&&!document.hidden&&host.isConnected&&!host.closest('[hidden]'))loadRefunds({quiet:true});
        else schedule();
      },30000);
    }
    async function transactions({quiet=false,limit=state.rows.length>=50?200:state.limit}={}) {
      if(state.loading||state.busy||state.destroyed)return;state.loading=true;const version=++state.version;if(!quiet)draw();
      try {const result=await request('get_lead_transactions',id,{limit},{signal:abort.signal});if(!Array.isArray(result.transactions)||Number(result.lead_id)!==id)throw new Error('L’historique reçu est incomplet.');if(!state.destroyed&&version===state.version&&!state.busy){state.rows=result.transactions;state.historyKnown=true;if(state.historyError===state.error)notice('');state.historyError=false;state.limit=limit;}}
      catch(error){if(error.name!=='AbortError'&&!state.destroyed&&version===state.version){state.historyError=error.message;notice(error.message,true);}}
      finally{state.loading=false;if(!state.destroyed)draw();}
    }
    async function refresh(){
      if(state.destroyed||state.busy||state.loading||state.closing||document.hidden||!host.isConnected||host.closest('[hidden]'))return {changed:false,skipped:true};
      const before=JSON.stringify([state.payment,state.rows,state.context]),limit=state.limit;
      if(state.context||state.intent?.kind==='refund')await loadRefunds({quiet:true});
      if(!state.destroyed&&!state.busy&&!state.loading)await transactions({quiet:true,limit});
      return {changed:before!==JSON.stringify([state.payment,state.rows,state.context]),skipped:false};
    }
    async function retry() {
      const saved=state.intent;if(!saved||state.busy)return;
      if(saved.kind==='refund') {const snapshot=await loadRefunds();if(!snapshot||!state.intent)return;}
      if(saved.kind==='upload') {
        try {validateFile(state.file);if(saved.file&&['name','size','type','lastModified'].some(key=>saved.file[key]!==state.file[key]))throw new Error('Sélectionnez le document original de cette demande.');}
        catch(error){state.view='upload';notice(error.message,true);draw();return;}
      }
      if(['remove','review'].includes(saved.kind)) {
        if(typeof options.refresh!=='function'){notice('Actualisez cette fiche pour vérifier le résultat avant toute nouvelle opération.',true);draw();return;}
        try {
          const record=await options.refresh();if(Number(record?.id)===id)sync(record);
          const bank=state.payment.bank_transfer||{};
          if(saved.kind==='review'&&Number(bank.proof_attachment_id)===Number(saved.values.expected_proof_id)&&bank.status===(saved.values.decision==='validate'?'approved':'rejected')){remember(null);notice('Le traitement du justificatif est confirmé.');draw();return;}
          if(saved.kind==='remove') {
            const result=await request('get_lead_transactions',id,{limit:200},{signal:abort.signal});state.rows=list(result.transactions);state.limit=200;
            if(state.rows.length<200&&!state.rows.some(row=>String(row.id)===String(saved.values.transaction_id))){remember(null);notice('Cette écriture a été supprimée.');draw();return;}
          }
        }catch(error){notice(error.message,true);draw();return;}
      }
      await execute(saved,{title:'Reprendre la même opération',message:'La même référence et les mêmes données seront utilisées. Aucune nouvelle demande indépendante ne sera créée.',confirmLabel:'Reprendre',details:[{label:'Référence',value:saved.values.request_id||saved.values.transaction_id||saved.values.expected_proof_id}]});
    }
    async function onClick(event) {
      const button=event.target.closest('[data-pay-action]');if(!button||!owns(button)||button.disabled)return;
      const action=button.dataset.payAction;
      if(action==='incoming'||action==='outgoing'){if(state.touched&&state.view==='manual'&&state.direction!==(action==='incoming'?'in':'out')){if(!await confirm({title:'Changer d’opération',message:'Abandonner les données saisies ?',confirmLabel:'Changer'}))return;state.draft={amount:'',method:'',target:''};state.note='';state.sendMail=false;state.touched=remainingDraft();}if(state.direction!==(action==='incoming'?'in':'out'))closeEntry(false);state.view='manual';state.direction=action==='incoming'?'in':'out';state.entryOpen=true;notice('');draw();return;}
      if(action==='cancel'||action==='close-entry'){await cancelEntry();return;}
      if(action==='refund'){closeEntry(false);state.view='refund';state.entryOpen=true;notice('');draw();await loadRefunds();return;}
      if(action==='transfer'){if(state.view!=='transfer'){closeEntry(false);state.transfer.amount=Number(state.payment.net_amount).toFixed(2);}state.view='transfer';state.entryOpen=true;notice('');draw();return;}
      if(action==='select-all-refunds'){state.entry?.querySelectorAll('[data-pay-allocation]:not(:disabled)').forEach(input=>{input.checked=true;onInput({target:input});});return;}
      if(action==='cancel-upload'){state.file=null;state.touched=remainingDraft();notice('');draw();return;}
      if(action==='load-refunds'){await loadRefunds();return;}
      if(action==='transactions'){await transactions();return;}
      if(action==='retry'){await retry();return;}
      if(action==='payment-link') {
        const result=await execute(intent('link',{}),null);
        if(result?.url){const url=safeUrl(result.url);try{if(!url)throw new Error('Lien invalide.');const current=host.querySelector('[data-pay-action="payment-link"]');if(window.PrototypeCopy?.write)await window.PrototypeCopy.write(current,url);else await navigator.clipboard.writeText(url);state.paymentLink='';host.querySelector('[data-pay-link-fallback]')?.remove();notice('Lien de paiement copié.');options.notify?.('Lien de paiement copié.');}catch{state.paymentLink=url;notice('Copiez le lien sélectionné ci-dessous.',true);draw();const input=host.querySelector('[data-pay-link-fallback] input');input?.focus();input?.select();}noticeNodes();}return;
      }
      if(action==='verify-gateway'){await execute(intent('verify',{}),{title:'Vérifier les remboursements Payzone',message:'Interroger Payzone pour mettre à jour le suivi et la comptabilité des remboursements existants.',confirmLabel:'Vérifier'});return;}
      if(action==='validate-proof'||action==='reject-proof') {
        const bank=state.payment.bank_transfer||{},valid=action==='validate-proof';
        if(bank.status!=='pending'||!bank.proof_attachment_id)return;
        await execute(intent('review',{decision:valid?'validate':'reject',expected_proof_id:bank.proof_attachment_id}),{title:valid?'Valider le virement':'Refuser le justificatif',message:valid?'La validation comptabilise l’avance pour les réservations de la famille.':'Le justificatif sera refusé. Cette action ne rembourse aucun paiement.',confirmLabel:valid?'Valider':'Refuser',details:[{label:'Montant',value:money(bank.amount)},{label:'Voyageurs concernés',value:bank.upload?.family_count||state.record.familySize||1},{label:'Justificatif',value:bank.reference||'#'+bank.proof_attachment_id}]});return;
      }
      if(action==='remove') {
        const row=state.rows.find(row=>String(row.id)===button.dataset.transactionId);if(!row||!yes(row.can_delete))return;
        const related=row.provider==='payzone'?' Les écritures des voyageurs liés à ce paiement peuvent également être supprimées.':'';
        if(row.provider==='lead_transfer'){await execute(intent('remove',{transaction_id:row.id}),{title:'Annuler ce transfert',message:'L’argent revient au lead d’origine et les deux statuts de paiement sont mis à jour.',confirmLabel:'Annuler le transfert',details:[{label:'Montant',value:money(Math.abs(row.amount),row.currency)},{label:'Transfert',value:row.note||row.transaction_ref}]});return;}
        await execute(intent('remove',{transaction_id:row.id}),{title:'Supprimer cette écriture',message:'Cette suppression modifie la comptabilité. Elle ne rembourse pas le client.'+related,confirmLabel:'Supprimer l’écriture',details:[{label:'Montant',value:money(row.amount,row.currency)},{label:'Référence',value:row.transaction_ref||row.id}]});
      }
    }
    function onInput(event) {
      const input=event.target;
      if(input.hasAttribute('data-pay-file')){state.file=input.files?.[0]||null;state.touched=!!state.file;if(state.file){try{validateFile(state.file);notice('');}catch(error){state.file=null;notice(error.message,true);}draw();}changed();return;}
      if(input.dataset.payTransfer){const key=input.dataset.payTransfer,repeated=state.transfer[key]===input.value;state.transfer[key]=input.value;state.touched=true;if(key==='search'&&!repeated)searchTransferLeads();changed();return;}
      if(input.dataset.payTransferLead){state.transfer.target=state.transfer.leads.find(row=>String(row.id)===input.dataset.payTransferLead)||null;state.touched=true;changed();return;}
      if(input.dataset.payField){const key=input.dataset.payField;if(['amount','method','target'].includes(key))state.draft[key]=input.value;else if(key==='note')state.note=input.value;else if(key==='sendMail')state.sendMail=input.checked;state.touched=true;changed();return;}
      const key=input.dataset.payAllocation??input.dataset.payAllocationAmount;
      if(key!==undefined&&state.selected[key]){if(input.hasAttribute('data-pay-allocation')){state.selected[key].checked=input.checked;const amountInput=input.closest('.refund-traveler')?.querySelector('[data-pay-allocation-amount]');if(amountInput)amountInput.disabled=!input.checked;}else state.selected[key].amount=input.value;state.touched=true;state.selectionTouched=true;const total=Object.values(state.selected).filter(row=>row.checked).reduce((sum,row)=>sum+(numeric(text(row.amount).replace(',','.'))||0),0);const target=state.entry?.querySelector('[data-pay-refund-total]');if(target)target.textContent=money(total);changed();}
    }
    function onSubmit(event){const form=event.target.closest('[data-pay-form]');if(!form||!owns(form))return;event.preventDefault();submit(form.dataset.payForm);}
    function sync(record) {
      if(state.destroyed||Number(record?.id)!==id)return;
      const payment=record.serverPayment||record.raw?.payment||{};
      const difference=JSON.stringify(payment)!==JSON.stringify(state.payment);state.record=record;
      if(difference){state.payment=payment;state.rows=list(payment.transactions);state.historyKnown=Array.isArray(payment.transactions);state.limit=50;}
      if(difference||state.uiEditable!==editable())draw();
    }
    function visibility(){if(!document.hidden&&pending()&&!state.loading&&!state.busy&&host.isConnected)loadRefunds({quiet:true});}
    function historyToggle(event){if(event.target.matches('[data-pay-history]')&&event.target.open&&!state.historyKnown)void transactions({quiet:true,limit:state.limit});}
    host.addEventListener('click',onClick);host.addEventListener('input',onInput);host.addEventListener('change',onInput);host.addEventListener('submit',onSubmit);host.addEventListener('toggle',historyToggle,true);document.addEventListener('visibilitychange',visibility);
    draw();
    if(state.intent?.kind==='refund')loadRefunds();
    return {sync,refresh,hasDraft:()=>state.touched||!!state.intent,busy:()=>state.busy||state.closing,detach(){if(state.busy||state.closing)return false;closeEntry(false);return true;},resume(){if(!state.destroyed)draw();},destroy(){state.destroyed=true;clearTimeout(state.timer);clearTimeout(state.searchTimer);abort.abort();state.dialog?.close();closeEntry(false);window.PrototypeControls?.release?.(host);host.removeEventListener('click',onClick);host.removeEventListener('input',onInput);host.removeEventListener('change',onInput);host.removeEventListener('submit',onSubmit);host.removeEventListener('toggle',historyToggle,true);document.removeEventListener('visibilitychange',visibility);}};
  }
  window.TriplanNextPayments = {mount};
})();
