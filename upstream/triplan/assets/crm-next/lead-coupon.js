/* Lead loyalty coupon in CRM Next (#632). Shows the coupon used on this booking or applies
   one of the contact's activated coupons through the classic endpoint (tp_loyalty_manage);
   the server recomputes the amounts and evaluation points. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const money = value => value == null ? '—' : Number(value).toLocaleString('fr-MA',{minimumFractionDigits:2,maximumFractionDigits:2})+' MAD';
  const usedOn = value => { const parts = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/); return parts ? 'Utilisé le '+parts[3]+'/'+parts[2]+'/'+parts[1]+' à '+parts[4]+':'+parts[5] : ''; };
  // As the classic panels: group trips and activities only.
  const available = record => ['group','activity'].includes(record?.pipeline) && !record.trashed && !!record.loyalty;

  function mount(host, initial, options={}) {
    let record = initial, working = false, destroyed = false, markup = '';
    const request = (action, values, claims, settings) => (options.request || window.TriplanNextActions.request)(action, values, claims, settings);
    host.classList.add('coupon-card');
    host.innerHTML = '<div class="card-heading"><h3>Fidélité</h3><span class="count" data-coupon-count></span></div><div data-coupon-body></div><p class="coupon-feedback" data-coupon-feedback role="status" aria-live="polite" hidden></p>';
    const feedback = host.querySelector('[data-coupon-feedback]');
    function say(text, kind='') { feedback.textContent = text; feedback.hidden = !text; feedback.dataset.tone = kind; }

    function body(state) {
      const used = state.applied;
      if (used) {
        const points = used.points ? '<small>Points d’évaluation : '+esc(used.points.before)+' → '+esc(used.points.after)+' pts</small>' : '';
        return '<div class="coupon-used"><span class="coupon-symbol">'+icon('ticket')+'</span><div><strong>'+esc(used.label || 'Coupon fidélité')+'</strong>'+(usedOn(used.redeemedAt) ? '<small>'+esc(usedOn(used.redeemedAt))+'</small>' : '')+points+'</div></div>'
          + '<dl class="coupon-amounts"><div><dt>Avant coupon</dt><dd>'+money(used.gross)+'</dd></div><div><dt>Remise fidélité</dt><dd>−'+money(used.discount)+'</dd></div><div><dt>CA après coupon</dt><dd>'+money(used.total)+'</dd></div></dl>';
      }
      const disabled = working || record.readOnly ? ' disabled' : '';
      const coupons = state.canApply ? state.coupons : [];
      const apply = !coupons.length ? '' : coupons.length === 1
        ? '<button type="button" class="button soft compact" data-coupon-apply="'+coupons[0].id+'"'+disabled+'>'+icon('ticket')+'Utiliser le coupon · '+esc(coupons[0].label)+'</button>'
        : '<button type="button" class="button soft compact" data-coupon-choose aria-haspopup="menu"'+disabled+'>'+icon('ticket')+'Utiliser un coupon'+icon('chevron-down')+'</button>';
      return '<p class="field-hint">Aucun coupon utilisé sur cette réservation.</p>'+apply;
    }
    function render() {
      if (destroyed) return;
      host.hidden = !available(record);
      if (host.hidden) return;
      const state = record.loyalty, next = (state.applied ? '1 coupon utilisé' : '') + '\u0000' + body(state);
      if (next === markup) return;
      const focused = host.contains(document.activeElement) ? (document.activeElement.hasAttribute('data-coupon-choose') ? '[data-coupon-choose]' : '[data-coupon-apply]') : null;
      markup = next;
      const [count, content] = next.split('\u0000');
      host.querySelector('[data-coupon-count]').textContent = count;
      host.querySelector('[data-coupon-body]').innerHTML = content;
      host.setAttribute('aria-busy', String(working));
      if (focused) host.querySelector(focused+':not(:disabled)')?.focus({preventScroll:true});
    }
    async function apply(couponId) {
      const state = record.loyalty, coupon = state?.coupons.find(item => item.id === Number(couponId));
      if (working || destroyed || !coupon || !state.canApply || record.readOnly) return;
      if (typeof options.guardedAction !== 'function') { say('Cette fiche ne peut pas être modifiée.', 'error'); return; }
      const accepted = await (window.CrmConfirm?.open({title:'Appliquer ce coupon ?', message:coupon.label+' sur la réservation #'+Number(record.id)+'. Le CA et les points d’évaluation seront recalculés. Les paiements enregistrés restent inchangés.', confirmLabel:'Appliquer', cancelLabel:'Annuler'}) ?? Promise.resolve(false));
      if (!accepted || destroyed) return;
      working = true; say(''); render(); options.onChange?.();
      try {
        const result = await options.guardedAction(claims => request('tp_loyalty_manage', {operation:'apply', contact_id:state.contactId, lead_id:Number(record.id), coupon_id:coupon.id}, claims, {nonce:state.nonce}), {refresh:true});
        if (!destroyed) say(result?.message === 'Fidélité mise à jour.' ? 'Coupon appliqué. Le CA a été recalculé.' : result?.message || 'Coupon appliqué.', 'success');
      } catch (failure) {
        if (!destroyed) say(failure.message, 'error');
      } finally {
        working = false; if (!destroyed) { render(); options.onChange?.(); }
      }
    }
    host.addEventListener('click', event => {
      const single = event.target.closest('[data-coupon-apply]');
      if (single && !single.disabled) { void apply(single.dataset.couponApply); return; }
      const choose = event.target.closest('[data-coupon-choose]');
      if (!choose || choose.disabled) return;
      const items = (record.loyalty?.coupons || []).map(item => ({action:String(item.id), label:item.label, icon:'ticket'}));
      window.PrototypeRecords.openMenu(choose, items, choice => void apply(choice), {label:'Coupons du contact', heading:'Coupon pour cette réservation'});
    });
    render();
    return {
      sync(next) { record = next; render(); },
      busy: () => working,
      hasDraft: () => false,
      destroy() { destroyed = true; return true; },
    };
  }
  window.TriplanNextLeadCoupon = {mount};
})();
