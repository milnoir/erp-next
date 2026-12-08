/* Shared CRM presentation. Dates without an offset keep the server's wall time. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const months=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
  const monthName=m=>[t('janvier'),t('février'),t('mars'),t('avril'),t('mai'),t('juin'),t('juillet'),t('août'),t('septembre'),t('octobre'),t('novembre'),t('décembre')][m-1];
  const pad=value=>String(value).padStart(2,'0');
  function parts(value) {
    if(value instanceof Date) return Number.isNaN(value.getTime())?null:{y:value.getFullYear(),m:value.getMonth()+1,d:value.getDate(),h:value.getHours(),min:value.getMinutes()};
    const source=String(value??'').trim();
    if(!source)return null;
    if(/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(source))return parts(new Date(source));
    let match=source.match(/^(\d{4})-?(\d{2})-?(\d{2})(?:[ T](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?)?$/),y,m,d,h=0,min=0;
    if(match)[,y,m,d,h=0,min=0]=match;
    else {
      match=source.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{2}):(\d{2})(?::\d{2})?)?$/);
      if(match)[,d,m,y,h=0,min=0]=match;
      else {
        match=source.toLowerCase().match(/^(\d{1,2}) ([a-zéû]+) (\d{4})$/u);
        if(!match)return null;
        [,d,,y]=match;m=months.indexOf(match[2])+1;
      }
    }
    [y,m,d,h,min]=[y,m,d,h,min].map(Number);
    if(y<1000||m<1||m>12||d<1||d>new Date(y,m,0).getDate()||h>23||min>59)return null;
    return {y,m,d,h,min};
  }
  const isoDate=value=>{const p=parts(value);return p?`${p.y}-${pad(p.m)}-${pad(p.d)}`:'';};
  const date=value=>{const p=parts(value);return p?`${pad(p.d)} ${monthName(p.m)} ${p.y}`:'—';};
  const numericDate=value=>{const p=parts(value);return p?`${pad(p.d)}/${pad(p.m)}/${p.y}`:'—';};
  const time=value=>{const source=String(value??'').trim();if(/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(source))return source.slice(0,5);const p=parts(value);return p?`${pad(p.h)}:${pad(p.min)}`:'—';};
  const dateTime=value=>{const p=parts(value);return p?`${pad(p.d)}/${pad(p.m)}/${p.y} ${pad(p.h)}:${pad(p.min)}`:'—';};
  window.TriplanNextFormat={date,numericDate,dateTime,time,isoDate};
})();
