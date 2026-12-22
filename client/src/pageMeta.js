// Page language, direction, <title> and meta description for each route (U-1). One table, one function, called on every route change.
// Pure (no React, no DOM except in applyPageMeta), so tests/page-meta.test.mjs can import it in Node.
//
// Owner decision (December 2026): the whole platform is English by default. The marketing, account and trust pages also
// have an Arabic version, chosen with the EN | ع switch (the choice is kept on the device, see i18n/lang.js); the learner
// workspace and the administrator console are English only. So a page in BILINGUAL_PAGES follows the visitor's choice, and
// every other page is English whatever the choice is. The page language must match the words on the page.
import {nav} from './data.js';
import {getChosenLang, setActiveLang, isLang} from './i18n/lang.js';

export const ADMIN_LANG = 'en';
const SITE = 'USAM Language';

// Pages with an English and an Arabic version: marketing, account and trust pages.
export const BILINGUAL_PAGES = ['landing', 'languages', 'method', 'pricing', 'groups', 'contact', 'faq', 'about', 'account', 'support', 'privacy', 'terms', 'resources', 'placement', 'forgot-password', 'reset-password', 'verify-email', 'payment-result', 'refund', 'acceptable', 'accessibility', 'data'];

export const ARABIC_PAGES = BILINGUAL_PAGES; // the old name (the Arabic version of these pages)
const AR_TITLES = {landing: `${SITE} | لغة تعيشها`, languages: `اللغات | ${SITE}`, method: `طريقة التعلّم | ${SITE}`, pricing: `الأسعار | ${SITE}`, groups: `المجموعات | ${SITE}`, contact: `تواصل معنا | ${SITE}`, faq: `الأسئلة الشائعة | ${SITE}`, about: `عن المنصة | ${SITE}`, account: `حسابي | ${SITE}`, support: `المساعدة | ${SITE}`, privacy: `الخصوصية | ${SITE}`, terms: `الشروط | ${SITE}`, resources: `مكتبة البداية | ${SITE}`, placement: `تقييم البداية | ${SITE}`, refund: `الإلغاء والاسترداد | ${SITE}`, acceptable: `الاستخدام المقبول | ${SITE}`, accessibility: `إمكانية الوصول | ${SITE}`, data: `حقوق البيانات | ${SITE}`, admin: `التشغيل | ${SITE}`};
const AR_DEFAULT_TITLE = SITE;
const EN_PAGE_TITLES = {landing: `${SITE} | A language you live`, languages: `Languages | ${SITE}`, method: `How we teach | ${SITE}`, pricing: `Pricing | ${SITE}`, groups: `Groups | ${SITE}`, contact: `Contact us | ${SITE}`, faq: `FAQ | ${SITE}`, about: `About | ${SITE}`, account: `My account | ${SITE}`, support: `Help | ${SITE}`, privacy: `Privacy | ${SITE}`, terms: `Terms | ${SITE}`, resources: `Starter library | ${SITE}`, placement: `Starting assessment | ${SITE}`, refund: `Cancellation and refunds | ${SITE}`, acceptable: `Acceptable use | ${SITE}`, accessibility: `Accessibility | ${SITE}`, data: `Data rights | ${SITE}`};
// Workspace routes outside the side menu use the same names as the breadcrumb in client/src/main.jsx.
export const EN_EXTRA_ROUTES = {pronunciation: 'Pronunciation lab', writing: 'Writing studio', story: 'Stories', reader: 'Graded reader', group: 'Group room', settings: 'Settings', engines: 'How it works', lesson: 'Lesson'};
export const WORKSPACE_PAGES = [...nav.map(([id]) => id), ...Object.keys(EN_EXTRA_ROUTES)];
const EN_NAV_TITLES = Object.fromEntries([...nav, ...Object.entries(EN_EXTRA_ROUTES)].map(([id, label]) => [id, `${label} | ${SITE}`]));
const EN_DEFAULT_TITLE = `Learn English | ${SITE}`;

const AR_DESCRIPTION = 'USAM Language — تعلّم الإنجليزية بالممارسة والمواقف الحقيقية. باقات فردية ومجموعات.';
const EN_DESCRIPTION = 'USAM Language — practise English with guided scenes, stories, writing and spaced review.';

// -> {lang, dir, title, description} for a route name such as 'landing' or 'coach' (the part of the hash before any '/' or '?').
// `lang` is the visitor's choice ('en' or 'ar'); it matters only for the pages in BILINGUAL_PAGES.
export function pageMeta(page, lang = getChosenLang()) {
  const name = String(page || 'landing');
  const bilingual = BILINGUAL_PAGES.includes(name);
  if ((bilingual && lang === 'ar') || (name === 'admin' && ADMIN_LANG === 'ar')) return {lang: 'ar', dir: 'rtl', title: AR_TITLES[name] || AR_DEFAULT_TITLE, description: AR_DESCRIPTION};
  if (bilingual) return {lang: 'en', dir: 'ltr', title: EN_PAGE_TITLES[name] || SITE, description: EN_DESCRIPTION};
  if (name === 'admin') return {lang: 'en', dir: 'ltr', title: `Operations | ${SITE}`, description: EN_DESCRIPTION};
  return {lang: 'en', dir: 'ltr', title: EN_NAV_TITLES[name] || EN_DEFAULT_TITLE, description: EN_DESCRIPTION};
}
// Is this a page that has both languages (so the switch is shown on it)?
export const hasBothLanguages = page => BILINGUAL_PAGES.includes(String(page || 'landing'));

// Sets <html lang>, <html dir>, <title> and the meta description together, so they can never disagree.
export function applyPageMeta(page, doc = document, lang = getChosenLang()) {
  const m = pageMeta(page, isLang(lang) ? lang : 'en');
  const root = doc.documentElement;
  root.setAttribute('lang', m.lang);
  root.setAttribute('dir', m.dir);
  doc.title = m.title;
  let tag = doc.querySelector('meta[name="description"]');
  if (!tag && doc.head) { tag = doc.createElement('meta'); tag.setAttribute('name', 'description'); doc.head.appendChild(tag); }
  tag?.setAttribute('content', m.description);
  setActiveLang(m.lang); // the words on the page follow the same language as <html lang>
  return m;
}

// The route name from a location hash: '#coach?x=1' and '#reset-password/abc' -> 'coach', 'reset-password'.
export const routeOf = hash => String(hash || '').replace(/^#/, '').split('?')[0].split('/')[0] || 'landing';
