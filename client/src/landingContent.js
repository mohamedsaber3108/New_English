// ADM-23: the published landing text from GET /api/landing-content, block by block. A block that is missing keeps its
// built-in text, so a failed or empty answer changes nothing. The values are printed as React text (escaped), never as HTML.
// `lang` 'ar' (the default) reads the Arabic block, 'en' reads the English block (the key + 'En'); an empty block keeps the built-in text.
export const pick = (cms, key, fallback, lang = 'ar') => { const k = lang === 'en' ? key + 'En' : key; return typeof cms?.[k] === 'string' && cms[k].trim() ? cms[k] : fallback; };
export const pickFaqs = (cms, fallback, lang = 'ar') => {
  const [qk, ak] = lang === 'en' ? ['qEn', 'aEn'] : ['q', 'a'];
  const list = Array.isArray(cms?.faqs) ? cms.faqs.filter(f => typeof f?.[qk] === 'string' && typeof f?.[ak] === 'string' && f[qk] && f[ak]).map(f => [f[qk], f[ak]]) : [];
  return list.length ? {items: list, published: true} : {items: fallback, published: false};
};

// Billing wording that must never disappear: the answers that say the contact form charges nothing and where online
// payment appears. They are FIXED items: a published FAQ list cannot remove or edit them (they are not in the console form);
// they are shown after the published items, on Home and on Pricing alike. Their text is the built-in text.
export const BILLING_FAQS = [
  ['هل فيه نسخة مجانية؟', 'يمكنك استكشاف المعاينة والدرس التوضيحي. الأسعار الحالية في صفحة الباقات. لا يوجد دفع إلكتروني فعّال داخل هذه المعاينة.'],
  ['كيف أسجل أو أدفع؟', 'في هذه النسخة يمكنك طلب الاشتراك أو اجتماع من نموذج التواصل. يراجع الفريق الطلب ويتواصل لتأكيد التفاصيل. لا يتم تحصيل أي مبلغ من النموذج.'],
];
// The same two items in English (the English pages show these and ignore published Arabic text).
export const BILLING_FAQS_EN = [
  ['Is there a free version?', 'You can explore the preview and the demo lesson. Current prices are on the Plans page. There is no active online payment inside this preview.'],
  ['How do I sign up or pay?', 'In this version you can request a subscription or a meeting from the contact form. The team reviews the request and contacts you to confirm the details. Nothing is charged from the form.'],
];
export const billingFaqs = lang => lang === 'en' ? BILLING_FAQS_EN : BILLING_FAQS;
// On the live site (not the static preview) the "preview" sentences say where online payment appears.
export const billingText = (a, preview, lang = 'ar') => {
  if (preview) return a;
  if (lang === 'en') {
    if (a.includes('There is no active online payment inside this preview')) return a.replace('There is no active online payment inside this preview.', 'Online payment appears on your account page when the payment gateway is switched on.');
    if (a.includes('In this version you can')) return a.replace('In this version you can', 'You can').replace('Nothing is charged from the form.', 'Online payment appears on your account page when the payment gateway is switched on; the contact form charges nothing.');
    return a;
  }
  if (a.includes('لا يوجد دفع إلكتروني فعّال داخل هذه المعاينة')) return a.replace('لا يوجد دفع إلكتروني فعّال داخل هذه المعاينة.', 'الدفع الإلكتروني يظهر من صفحة حسابك عند تفعيل بوابة الدفع.');
  if (a.includes('في هذه النسخة يمكنك')) return a.replace('في هذه النسخة يمكنك', 'يمكنك').replace('لا يتم تحصيل أي مبلغ من النموذج.', 'الدفع الإلكتروني يظهر من صفحة حسابك عند تفعيل بوابة الدفع؛ نموذج التواصل لا يحصّل مبلغًا.');
  return a;
};
// The list a page shows: [{q, a, fixed}]. Nothing published: the built-in list as before (it already holds the billing
// items). Something published: the published items, then the fixed billing items. A published question that repeats a
// billing question is dropped (the fixed one stays). The compact view (Home, Pricing) shows 4 items at most and keeps the
// billing items, so it shows fewer published ones.
export function faqList(cms, builtin, {compact = false, preview = false, lang = 'ar'} = {}) {
  const {items, published} = pickFaqs(cms, builtin, lang);
  if (!published) return items.slice(0, compact ? 4 : undefined).map(([q, a]) => ({q, a: billingText(a, preview, lang), fixed: false}));
  const fixed = billingFaqs(lang).map(([q, a]) => ({q, a: billingText(a, preview, lang), fixed: true}));
  const sameQ = q => String(q).toLowerCase().replace(/[\s?\u061F!.,\u060C]+/g, ' ').trim(); // case, spaces and end marks do not make a different question
  const own = items.filter(([q]) => !billingFaqs(lang).some(([b]) => sameQ(b) === sameQ(q)));
  return [...own.slice(0, compact ? Math.max(4 - fixed.length, 0) : undefined).map(([q, a]) => ({q, a, fixed: false})), ...fixed];
}
