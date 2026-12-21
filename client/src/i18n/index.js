// i18n helper: t(key, vars), plurals per language, and number / date formatting. English is the default language and Arabic
// stays available (client/src/i18n/lang.js decides which one the page on screen uses). See docs/I18N.md.
import {ar} from './messages.ar.js';
import {en} from './messages.en.js';
import {getActiveLang} from './lang.js';

export const LOCALE = 'ar-EG';
// Digits: LATIN (0-9) by default, on purpose. The site already shows prices, order references (USL-...), phone numbers, tables
// and the admin console in Latin digits, so one screen never mixes two kinds of digit, and the numbers can be copied into a
// phone, a bank app or a spreadsheet. Ask for Arabic-Indic digits per call with {digits: 'arab'}.
export const DEFAULT_DIGITS = 'latn';
// The calendar is always Gregorian (the one Egypt uses for business and the one the server stores).
export const TIME_ZONE = 'Africa/Cairo'; // the learner day, the win-back window and the AI caps already use Cairo time
export const PLURAL_CATEGORIES = ['zero', 'one', 'two', 'few', 'many', 'other'];

const localeFor = (digits, lang = 'ar') => `${lang === 'en' ? 'en-US' : LOCALE}-u-ca-gregory-nu-${digits === 'arab' ? 'arab' : 'latn'}`;
const pluralRules = {ar: new Intl.PluralRules('ar'), en: new Intl.PluralRules('en')};
const rules = pluralRules.ar;
// Arabic has six plural forms (CLDR): 0 zero, 1 one, 2 two, 3-10 few, 11-99 many, everything else (100, 101, 102, 1.5 ...) other.
// The pattern repeats per hundred: 103 is few, 111 is many, 200 is other.
export const pluralCategory = n => rules.select(Number(n));

// ---- numbers and dates (pure)
export function formatNumber(n, {digits = DEFAULT_DIGITS, lang, ...options} = {}) {
  const v = Number(n);
  return Number.isFinite(v) ? new Intl.NumberFormat(localeFor(digits, lang), options).format(v) : '';
}
const asDate = v => { if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null; const d = v instanceof Date ? v : new Date(v); return Number.isNaN(d.getTime()) ? null : d; };
// A Date, a timestamp or an ISO string. Cairo time unless `timeZone` is given. A value that is not a date gives '' (never throws).
export function formatDate(v, {digits = DEFAULT_DIGITS, timeZone = TIME_ZONE, dateStyle = 'long', lang} = {}) {
  const d = asDate(v);
  return d ? new Intl.DateTimeFormat(localeFor(digits, lang), {dateStyle, timeZone}).format(d) : '';
}
export function formatTime(v, {digits = DEFAULT_DIGITS, timeZone = TIME_ZONE, timeStyle = 'short', lang} = {}) {
  const d = asDate(v);
  return d ? new Intl.DateTimeFormat(localeFor(digits, lang), {timeStyle, timeZone}).format(d) : '';
}
export function formatDateTime(v, {digits = DEFAULT_DIGITS, timeZone = TIME_ZONE, dateStyle = 'medium', timeStyle = 'short', lang} = {}) {
  const d = asDate(v);
  return d ? new Intl.DateTimeFormat(localeFor(digits, lang), {dateStyle, timeStyle, timeZone}).format(d) : '';
}

// ---- messages
const isDev = () => {
  const vite = import.meta.env?.DEV;
  if (typeof vite === 'boolean') return vite;
  return !(typeof process !== 'undefined' && process.env && process.env.NODE_ENV === 'production');
};

// A translator over one message table. `warn` and `dev` are injectable so tests can watch the warnings.
export function createI18n(messages, {dev = isDev(), warn = (...a) => console.warn(...a), lang = 'ar'} = {}) {
  const select = n => (pluralRules[lang] || rules).select(Number(n)), file = lang === 'en' ? 'messages.en.js' : 'messages.ar.js';
  const warned = new Set(), once = (id, text) => { if (dev && !warned.has(id)) { warned.add(id); warn(`[i18n] ${text}`); } };
  const digitsOf = vars => vars?.digits === 'arab' ? 'arab' : DEFAULT_DIGITS;
  function pick(entry, key, vars) {
    if (typeof entry === 'string') return entry;
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const count = vars?.count, valid = typeof count === 'number' && Number.isFinite(count);
      if (!valid) once(`count:${key}`, `"${key}" is a plural message: pass {count: number}. Using "other".`);
      const text = entry[valid ? select(count) : 'other'] ?? entry.other;
      return typeof text === 'string' ? text : null;
    }
    return null;
  }
  // t('lessons.count', {count: 3}) -> '3 دروس'. A number variable is written with formatNumber (Latin digits unless {digits: 'arab'}).
  // A missing key returns the key itself (so the screen shows something findable) and warns once in development.
  function t(key, vars = {}) {
    const entry = Object.hasOwn(messages, key) ? messages[key] : undefined;
    const text = entry === undefined ? null : pick(entry, key, vars);
    if (text === null) { once(`key:${key}`, `missing message "${key}". Add it to client/src/i18n/${file}.`); return String(key); }
    return text.replace(/\{(\w+)\}/g, (m, name) => {
      if (name === 'digits' || !vars || !Object.hasOwn(vars, name) || vars[name] === undefined || vars[name] === null) { once(`var:${key}:${name}`, `"${key}" needs the variable {${name}}.`); return m; }
      const v = vars[name];
      return typeof v === 'number' ? formatNumber(v, {digits: digitsOf(vars), lang}) : String(v);
    });
  }
  const has = key => Object.hasOwn(messages, key);
  return {t, has};
}

// A translator over one table per language. It follows `getLang` (the page on screen by default). A key the active language
// does not have falls back to English, so a half-translated Arabic table still shows words; a key neither has returns the key.
export function createLangI18n(tables, getLang = getActiveLang, options = {}) {
  const translators = Object.fromEntries(Object.entries(tables).map(([lang, table]) => [lang, createI18n(table, {...options, lang})]));
  const fallback = translators.en;
  const pickFor = () => translators[getLang()] || fallback;
  return {
    t: (key, vars) => { const own = pickFor(); return own.has(key) ? own.t(key, vars) : fallback.t(key, vars); },
    has: key => pickFor().has(key) || fallback.has(key),
    translatorFor: lang => translators[lang] || fallback,
  };
}
const defaultI18n = createLangI18n({en, ar});
export const t = defaultI18n.t, has = defaultI18n.has;
// A translator fixed to one language, for code that must not follow the page (tests, e-mails, the preview of the other language).
export const translatorFor = defaultI18n.translatorFor;
export {ar as messages, en as messagesEn};
export {LANGS, DEFAULT_LANG, getActiveLang, getChosenLang, setActiveLang, chooseLang, subscribeLang} from './lang.js';
