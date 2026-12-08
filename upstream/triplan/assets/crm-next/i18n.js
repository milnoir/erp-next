/* Shared core: interface language (#1047). French is the source language: t('Texte') returns the French text
   unless the user's locale has a translation. The renderer loads that locale's dictionaries (i18n/<locale>/*.js,
   each calling CrmNextI18n.add) right after this file, and gives the settings in TriplanNextConfig.i18n. */
(() => {
  'use strict';
  const settings = window.TriplanNextConfig?.i18n || {};
  const source = 'fr';
  const locale = /^[a-z]{2}$/.test(settings.locale || '') ? settings.locale : source;
  const intl = typeof settings.intl?.[locale] === 'string' ? settings.intl[locale] : (locale === source ? 'fr-FR' : 'en-GB');
  const currency = typeof settings.currency === 'string' && settings.currency ? settings.currency : 'MAD';
  const moneyPattern = typeof settings.money?.[locale] === 'string' ? settings.money[locale] : (locale === source ? '{amount} {currency}' : '{currency} {amount}');
  // Each language is named in its own language, never translated.
  const names = {fr: 'Français', en: 'English'};
  const entries = new Map(), numberFormats = new Map();
  let pluralRules;
  const fill = (text, values) => values ? String(text).replace(/\{(\w+)\}/g, (match, name) => Object.hasOwn(values, name) ? String(values[name] ?? '') : match) : String(text);
  const key = (text, context) => context ? context + '\u0004' + text : text;
  function plural(count) {
    try { pluralRules ||= new Intl.PluralRules(locale === source ? 'fr' : intl); return pluralRules.select(Number(count)) === 'one' ? 'one' : 'other'; }
    catch { return Math.abs(Number(count)) < 2 ? 'one' : 'other'; }
  }
  /* t('Modifier {label}', {label}) → the locale's text with the values inserted as given (plain text, like the
     French literal it replaces). context separates the same French text translated differently. */
  function t(text, values, context) {
    const translated = locale === source ? undefined : entries.get(key(text, context));
    return fill(translated ?? text, values);
  }
  /* tn(count, '{count} tâche', '{count} tâches'): the form the locale's plural rule picks, with {count}. */
  function tn(count, one, other, values, context) {
    return t(plural(count) === 'one' ? one : other, {count, ...values}, context);
  }
  function add(target, dictionary) {
    if (target !== locale || target === source || !dictionary || typeof dictionary !== 'object') return;
    for (const [french, translated] of Object.entries(dictionary)) if (typeof translated === 'string' && translated) entries.set(french, translated);
  }
  /* number(1234.5, {maximumFractionDigits: 2}): Intl formatting in the user's locale. Callers coerce as before. */
  function number(value, options) {
    const id = options ? JSON.stringify(options) : '';
    if (!numberFormats.has(id)) numberFormats.set(id, new Intl.NumberFormat(intl, options));
    return numberFormats.get(id).format(value);
  }
  /* money(1234.5, options): the number in the locale's money pattern with the configured currency. */
  function money(value, options, code = currency) {
    return fill(moneyPattern, {amount: number(value, options), currency: code});
  }
  window.CrmNextI18n = {locale, source, intl, currency, names, t, tn, add, plural, number, money};
})();
