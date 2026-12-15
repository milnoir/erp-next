(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  let sequence = 0;
  const message = t('Saisissez un numéro de téléphone de 9 à 10 chiffres, sans indicatif.');
  function render(panel, contact) {
    const group = panel?.querySelector('[data-contact-phone]'); if (!group) return;
    const number = group.querySelector('[data-contact-phone-number]'), code = group.querySelector('[data-contact-phone-code]');
    let country = contact.phone_country_code || contact.country_code || '+212';
    let phone = String(contact.phone_national ?? contact.phone ?? '');
    // Compatibility with a workspace row cached before the split editor payload.
    if (contact.phone_national === undefined) {
      const compact = phone.replace(/[\s().-]+/g,'');
      const candidates = [...code.options].map(option=>option.value).sort((a,b)=>b.length-a.length);
      const prefix = candidates.find(value=>compact.startsWith(value) || compact.startsWith('00'+value.slice(1)));
      if(prefix) { country=prefix;phone=compact.slice(compact.startsWith('+') ? prefix.length : prefix.length+1); }
    }
    code.querySelectorAll('[data-stored-code]').forEach(option=>option.remove());
    if(![...code.options].some(option=>option.value===country)) {
      const option=document.createElement('option');option.value=country;option.textContent=country;option.dataset.storedCode='1';code.append(option);
    }
    number.value=phone;code.value=country;
    group.__initialPhone={phone,country};
    const error=group.querySelector('[data-contact-phone-error]');
    if(!error.id)error.id='contact-phone-error-'+(++sequence);
    number.setAttribute('aria-describedby',error.id);number.setCustomValidity('');number.setAttribute('aria-invalid','false');error.hidden=true;
    if(!group.__bound) {
      group.__bound=true;
      group.addEventListener('input',()=>{number.setCustomValidity('');number.setAttribute('aria-invalid','false');error.hidden=true;});
      group.addEventListener('change',()=>{number.setCustomValidity('');number.setAttribute('aria-invalid','false');error.hidden=true;});
    }
  }
  function validate(panel) {
    const group=panel?.querySelector('[data-contact-phone]');if(!group)return true;
    const number=group.querySelector('[data-contact-phone-number]'),code=group.querySelector('[data-contact-phone-code]');
    const initial=group.__initialPhone;
    if(initial && number.value===initial.phone && code.value===initial.country)return true;
    const phone=number.value.replace(/[\s()-]+/g,'');
    const valid=phone==='' || /^[0-9]{9,10}$/.test(phone);
    const error=group.querySelector('[data-contact-phone-error]');
    number.setCustomValidity(valid?'':message);number.setAttribute('aria-invalid',valid?'false':'true');error.textContent=valid?'':message;error.hidden=valid;
    if(!valid) {
      const section=group.closest('[data-record-section]');
      const toggle=section?.querySelector('.crm-record-section__toggle');if(toggle?.getAttribute('aria-expanded')==='false')toggle.click();
      number.focus();number.reportValidity();
    }
    return valid;
  }
  // Secondary emails/phones (e.g. kept by a contact merge), read-only, below the call/email buttons row.
  function renderOthers(emailLink, contact) {
    const anchor = emailLink?.parentNode, host = anchor?.parentNode; if (!host) return;
    let box = host.querySelector(':scope > [data-contact-other-channels]');
    const emails = Array.isArray(contact?.other_emails) ? contact.other_emails : [];
    const phones = Array.isArray(contact?.other_phones) ? contact.other_phones : [];
    if (!emails.length && !phones.length) { box?.remove(); return; }
    if (!box) {
      box = document.createElement('div'); box.className = 'crm-contact-other-channels'; box.dataset.contactOtherChannels = '';
      anchor.insertAdjacentElement('afterend', box);
    }
    box.replaceChildren();
    const line = (title, items, scheme) => {
      if (!items.length) return;
      const p = document.createElement('p'); const strong = document.createElement('strong'); strong.textContent = `${title} : `; p.append(strong);
      items.forEach((item, index) => {
        if (index) p.append(', ');
        const link = document.createElement('a'); link.href = scheme + String(item.value).replace(/\s+/g, ''); link.textContent = item.value; p.append(link);
        if (item.label) { const small = document.createElement('small'); small.textContent = ` (${item.label})`; p.append(small); }
      });
      box.append(p);
    };
    line(t('Autres e-mails'), emails, 'mailto:');
    line(t('Autres téléphones'), phones, 'tel:');
  }
  window.CrmNextContactPhone={render,validate,renderOthers};
})();
