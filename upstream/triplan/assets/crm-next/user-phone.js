/* Shared staff phone field. The canonical services still validate the E.164 value. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let sequence=0;
  function split(value,countries=[]){
    const compact=String(value||'').replace(/[\s().-]/g,'').replace(/^00/,'+');
    const code=countries.map(item=>item.code).sort((a,b)=>b.length-a.length).find(code=>compact.startsWith(code));
    return {code:code||(compact.startsWith('+')?'':'+212'),number:code?compact.slice(code.length):compact};
  }
  function render({name='phone',value='',countries=window.TriplanNextConfig?.phoneCountries||[],required=false}={}){
    const parts=split(value,countries),id='staff-phone-'+(++sequence);
    return '<div class="crm-user-phone-fields"><label class="field" for="'+id+'-code"><span>'+t('Indicatif')+'</span><select id="'+id+'-code" name="'+esc(name)+'_country_code" data-user-phone-code autocomplete="tel-country-code" aria-label="'+t('Indicatif téléphonique')+'"><option value="" '+(!parts.code?'selected':'')+'>'+t('Choisir l’indicatif')+'</option>'+countries.map(country=>'<option value="'+esc(country.code)+'" '+(country.code===parts.code?'selected':'')+'>'+esc(country.country+' · '+country.code)+'</option>').join('')+'</select></label><label class="field" for="'+id+'-number"><span>'+t('Numéro de téléphone')+'</span><input id="'+id+'-number" name="'+esc(name)+'_national" data-user-phone-number type="tel" inputmode="tel" autocomplete="tel-national" maxlength="25" value="'+esc(parts.number)+'" '+(required?'required':'')+'></label></div>';
  }
  function value(host){
    const number=host.querySelector('[data-user-phone-number]'),code=host.querySelector('[data-user-phone-code]')?.value||'';
    if(!number)return null;
    let full=number.value.trim().replace(/[\s().-]/g,'').replace(/^00/,'+');
    if(full&&!full.startsWith('+')){if(['+212','+33','+32','+41','+44','+49','+31','+213'].includes(code))full=full.replace(/^0/,'');full=code+full;}
    const valid=!full||/^\+[1-9][0-9]{7,14}$/.test(full);
    number.setCustomValidity(valid?'':t('Choisissez un indicatif et saisissez un numéro international valide.'));
    return valid?full:null;
  }
  window.TriplanNextUserPhone={split,render,value};
})();
