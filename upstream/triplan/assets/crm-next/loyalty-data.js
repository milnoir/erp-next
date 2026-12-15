/* « Fidélité » (#652): the loyalty register read for CRM Next (triplan_loyalty_register, LoyaltyRegister) and the
   classic cancellations (tp_loyalty_manage, LoyaltyAdmin) with the loyalty nonce the register returns. The server
   computes balances, expiries and rights; it answers each cancellation with the contact's fresh wallet. */
(() => {
  'use strict';
  const request = (action, values, settings) => window.TriplanNextActions.request(action, values, undefined, settings);
  window.TriplanNextLoyalty = {
    register:({signal}={}) => request('triplan_loyalty_register', {}, {signal}),
    /** An entry's cancellation: a coupon unlock (cancel.coupon_id) or a points entry (cancel.event_id), with its reason. */
    cancel(row, reason, nonce) {
      const coupon = Number(row?.cancel?.coupon_id) || 0;
      return request('tp_loyalty_manage', {operation:coupon ? 'cancel_unlock' : 'cancel_points', contact_id:String(row.contact_id), view:'data', reason,
        ...(coupon ? {coupon_id:String(coupon)} : {event_id:String(row.cancel.event_id)})}, {nonce});
    },
  };
})();
