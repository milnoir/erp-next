/* Lead WhatsApp group in CRM Next (#632). Same endpoints and rules as the classic lead
   panel (EditionGroups\Panels): status, sales owner, invitation link, presence and the
   message to copy. Writes go through the record's lease; no polling timer of its own. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = (name, brand=false) => '<i class="'+(brand?'fa-brands':'fa-solid')+' fa-'+name+'" aria-hidden="true"></i>';
  const when = seconds => Number(seconds) > 0 ? new Date(Number(seconds)*1000).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'}) : '';
  const tone = status => status.ok ? 'success' : status.error || status.state === 'absent' ? 'danger' : 'waiting';
  const INHERIT = 'Hériter de l’édition';
  const DONE = {joined:'Présence confirmée.', absent:'Lead marqué à relancer.', invite:'Envoi du lien demandé. Actualisez le statut dans quelques instants.', sales:'Commercial responsable enregistré.'};
  const available = record => record?.pipeline === 'group' && !record.trashed && window.TriplanNextConfig?.canManageRecords === true;

  async function copyText(text) {
    if (navigator.clipboard?.writeText) { try { await navigator.clipboard.writeText(text); return; } catch (_) { /* fall back below */ } }
    const input = document.createElement('textarea'); input.value = text; input.setAttribute('aria-label','Message du groupe');
    input.style.position = 'fixed'; input.style.opacity = '0'; document.body.append(input); input.select();
    const copied = document.execCommand?.('copy'); input.remove();
    if (!copied) throw Error('Copie refusée par le navigateur. Autorisez l’accès au presse-papiers puis réessayez.');
  }

  function mount(host, initial, options={}) {
    let record = initial, data = null, error = '', loading = available(initial), working = '', destroyed = false, generation = 0, markup = '';
    const request = (action, values, claims) => (options.request || window.TriplanNextActions.request)(action, values, claims);
    const id = () => Number(record.id);
    const locked = () => !!working || !!record.readOnly;
    host.classList.add('wa-group-card');
    host.innerHTML = '<div class="card-heading"><h3>Groupe WhatsApp</h3><span class="wa-group-heading" data-wa-heading></span></div><div data-wa-body></div><p class="wa-group-feedback" data-wa-feedback role="status" aria-live="polite" hidden></p>';
    const feedback = host.querySelector('[data-wa-feedback]');
    function say(text, kind='') { feedback.textContent = text; feedback.hidden = !text; feedback.dataset.tone = kind; }
    const button = (action, label, disabled, extra='') => '<button type="button" class="button soft compact" data-wa-action="'+action+'"'+(disabled?' disabled':'')+extra+'>'+label+'</button>';

    function salesField() {
      const sales = data.sales; if (!sales) return '';
      const value = Number(sales.value) || 0, current = value ? (sales.choices || []).find(user => Number(user.id) === value)?.name || sales.name : INHERIT;
      const note = sales.reason || (sales.inherited ? (sales.id ? 'Affectation automatique : '+sales.name+'.' : 'Aucun commercial résolu. Choisissez un responsable.') : 'Affectation manuelle conservée.');
      return '<div class="wa-group-sales"><span class="wa-group-label" id="wa-sales-'+id()+'">Commercial responsable</span>'
        + button('sales', '<span>'+esc(current)+'</span>'+icon('chevron-down'), !sales.can_manage || locked(), ' aria-haspopup="menu" aria-describedby="wa-sales-'+id()+'"')
        + '<small class="field-hint">'+esc(note)+'</small></div>';
    }
    function body() {
      if (!data) return loading ? '<p class="field-hint">Chargement du groupe…</p>' : '<p class="field-hint" role="alert">'+esc(error || 'Groupe WhatsApp indisponible.')+'</p>'+button('retry', icon('rotate')+'Réessayer', false);
      const status = data.status || {}, invitation = data.invitation;
      const facts = [status.error, status.confirmed_at ? 'Dernière confirmation : '+when(status.confirmed_at) : ''].filter(Boolean);
      const actions = [];
      if (invitation) actions.push(button('invite', icon('whatsapp',true)+esc(invitation.label || 'Envoyer le lien'), !invitation.can_send || locked()));
      if (data.manual_mode) {
        actions.push(button('joined', icon('user-check')+'Confirmer la présence', !data.can_confirm || locked()));
        actions.push(button('absent', icon('user-clock')+'Marquer à relancer', !data.can_confirm || locked()));
      }
      if (data.can_copy) actions.push(button('copy', icon('copy')+'Copier le message', !!working));
      const notes = [invitation?.reason, data.manual_mode ? 'Un clic vaut adhésion présumée : confirmez la présence après vérification dans WhatsApp.' : ''].filter(Boolean);
      return (facts.length ? '<ul class="wa-group-facts">'+facts.map(line => '<li>'+esc(line)+'</li>').join('')+'</ul>' : '')
        + salesField()
        + (actions.length ? '<div class="wa-group-actions">'+actions.join('')+'</div>' : '')
        + notes.map(note => '<p class="field-hint">'+esc(note)+'</p>').join('');
    }
    function render() {
      if (destroyed) return;
      host.hidden = !available(record);
      if (host.hidden) return;
      const status = data?.status || {};
      const heading = (data ? '<span class="wa-group-state" data-tone="'+tone(status)+'">'+icon(status.ok ? 'circle-check' : 'circle-exclamation')+esc(status.label || 'Statut inconnu')+'</span>' : '')
        + '<button class="icon-button" type="button" data-wa-action="refresh" aria-label="Actualiser le statut du groupe WhatsApp" title="Actualiser le statut"'+(loading || working ? ' disabled' : '')+'>'+icon('rotate')+'</button>';
      const next = heading + '\u0000' + body();
      if (next === markup) return;
      const focused = host.contains(document.activeElement) ? document.activeElement.dataset.waAction : null;
      markup = next;
      const [head, content] = next.split('\u0000');
      host.querySelector('[data-wa-heading]').innerHTML = head;
      host.querySelector('[data-wa-body]').innerHTML = content;
      host.setAttribute('aria-busy', String(loading || !!working));
      if (focused) host.querySelector('[data-wa-action="'+focused+'"]:not(:disabled)')?.focus({preventScroll:true});
    }
    async function load({quiet=false}={}) {
      if (destroyed || !available(record) || working) return;
      const ticket = ++generation; loading = true; if (!quiet) { error = ''; render(); }
      try {
        const result = await request('triplan_wa_group_read', {record_id:id()});
        if (destroyed || ticket !== generation) return;
        data = result; error = '';
      } catch (failure) {
        if (destroyed || ticket !== generation) return;
        if (!quiet || !data) error = failure.message;
      } finally {
        if (ticket === generation) { loading = false; render(); }
      }
    }
    async function write(key, action, values) {
      if (working || destroyed) return;
      if (typeof options.guardedAction !== 'function') { say('Cette fiche ne peut pas être modifiée.', 'error'); return; }
      working = key; ++generation; loading = false; say(''); render(); options.onChange?.();
      try {
        const result = await options.guardedAction(claims => request(action, {record_id:id(), ...values}, claims), {refresh:true});
        if (destroyed) return;
        if (result && typeof result === 'object' && result.status) data = result;
        say(DONE[key], 'success');
      } catch (failure) {
        if (destroyed) return;
        say(failure.message, 'error');
        if (failure.saved) { working = ''; void load({quiet:true}); }
      } finally {
        working = ''; if (!destroyed) { render(); options.onChange?.(); }
      }
    }
    async function invite() {
      const invitation = data?.invitation; if (!invitation?.can_send || locked()) return;
      const label = invitation.label || 'Envoyer le lien';
      const accepted = await (window.CrmConfirm?.open({title:label+' à ce lead (#'+id()+') ?', message:invitation.warning || 'Ce message sera envoyé uniquement au numéro de ce lead.', confirmLabel:label, cancelLabel:'Annuler'}) ?? Promise.resolve(false));
      if (accepted && !destroyed && data?.invitation?.can_send) await write('invite', 'triplan_wa_group_action', {operation:'invite_customer', expected:invitation.token});
    }
    async function copy() {
      if (working || destroyed) return;
      working = 'copy'; say('Préparation du message…'); render();
      try {
        const result = await request('triplan_wa_group_read', {record_id:id(), operation:'copy'});
        if (destroyed) return;
        await copyText(String(result.message || ''));
        say('Message copié. Collez-le dans la conversation WhatsApp du client.', 'success');
      } catch (failure) { if (!destroyed) say(failure.message, 'error'); }
      finally { working = ''; if (!destroyed) render(); }
    }
    function chooseSales(trigger) {
      const sales = data?.sales; if (!sales?.can_manage || locked()) return;
      const value = Number(sales.value) || 0;
      const items = [{action:'0', label:INHERIT, icon:value ? 'arrow-turn-up' : 'check'}, ...(sales.choices || []).map(user => ({action:String(user.id), label:user.name, icon:Number(user.id) === value ? 'check' : 'user'}))];
      window.PrototypeRecords.openMenu(trigger, items, choice => {
        if (Number(choice) === value || destroyed) return;
        void write('sales', 'triplan_wa_group_sales', {user_id:choice, expected:value});
      }, {label:'Commercial responsable', heading:'Commercial responsable'});
    }
    host.addEventListener('click', event => {
      const target = event.target.closest('[data-wa-action]'); if (!target || target.disabled || !host.contains(target)) return;
      const action = target.dataset.waAction;
      if (action === 'refresh' || action === 'retry') { say(''); void load(); }
      else if (action === 'copy') void copy();
      else if (action === 'invite') void invite();
      else if (action === 'sales') chooseSales(target);
      else if (action === 'joined' || action === 'absent') void write(action, 'triplan_wa_group_action', {operation:action, expected:data?.group_version || ''});
    });
    render(); void load();
    return {
      sync(next) { record = next; if (available(record) && !data && !loading && !error) void load(); else render(); },
      refresh: () => load({quiet:true}),
      busy: () => !!working,
      hasDraft: () => false,
      destroy() { destroyed = true; ++generation; return true; },
    };
  }
  window.TriplanNextWhatsAppGroup = {mount};
})();
