// The site language. English is the default for the whole platform; Arabic stays available on the marketing, account and
// trust pages through a switch (EN | ع). Two values are kept apart on purpose:
//   chosen: what the visitor picked with the switch, kept on this device (localStorage), 'en' until they pick;
//   active: the language the page on screen uses now. A page without an Arabic version (the learner workspace and the
//           administrator console) is always 'en'; a page with both uses `chosen` (see activeFor in pageMeta.js).
// Plain JavaScript (no React, no DOM beyond localStorage), so Node can test it. Storage failures never throw.
export const LANGS = Object.freeze(['en', 'ar']);
export const DEFAULT_LANG = 'en';
export const LANG_KEY = 'usam.lang';
export const DIRECTION = Object.freeze({en: 'ltr', ar: 'rtl'});
export const isLang = v => typeof v === 'string' && LANGS.includes(v);

const device = () => globalThis.localStorage;
// The stored choice, or the default for anything else (a broken value, another language, a blocked storage).
export function readChoice(getStorage = device) {
  try { const v = getStorage()?.getItem(LANG_KEY); return isLang(v) ? v : DEFAULT_LANG; } catch { return DEFAULT_LANG; }
}
export function saveChoice(lang, getStorage = device) {
  const clean = isLang(lang) ? lang : DEFAULT_LANG;
  try { getStorage()?.setItem(LANG_KEY, clean); } catch { /* private mode: the choice lasts for this visit */ }
  return clean;
}

let chosen = readChoice(), active = DEFAULT_LANG;
const listeners = new Set();
const notify = () => { for (const f of [...listeners]) { try { f(); } catch { /* a bad listener never stops the others */ } } };

export const getChosenLang = () => chosen;
export const getActiveLang = () => active;
// The visitor picks a language. It is remembered and, on a page that has both languages, shown at once (the caller then
// calls applyPageMeta so <html lang> and <title> follow).
export function chooseLang(lang) {
  const next = saveChoice(lang);
  const changed = next !== chosen;
  chosen = next;
  return changed;
}
// The language the page on screen uses. Subscribers (the React hook) run only when it really changes.
export function setActiveLang(lang) {
  const next = isLang(lang) ? lang : DEFAULT_LANG;
  if (next === active) return false;
  active = next; notify(); return true;
}
export function subscribeLang(fn) { listeners.add(fn); return () => listeners.delete(fn); }
// For tests: a clean start.
export function resetLang({choice = DEFAULT_LANG, current = DEFAULT_LANG} = {}) { chosen = isLang(choice) ? choice : DEFAULT_LANG; active = isLang(current) ? current : DEFAULT_LANG; listeners.clear(); }
