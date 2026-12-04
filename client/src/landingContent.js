// ADM-23: the published landing text from GET /api/landing-content, block by block. A block that is missing keeps its
// built-in text, so a failed or empty answer changes nothing. The values are printed as React text (escaped), never as HTML.
export const pick = (cms, key, fallback) => typeof cms?.[key] === 'string' && cms[key].trim() ? cms[key] : fallback;
export const pickFaqs = (cms, fallback) => {
  const list = Array.isArray(cms?.faqs) ? cms.faqs.filter(f => typeof f?.q === 'string' && typeof f?.a === 'string' && f.q && f.a).map(f => [f.q, f.a]) : [];
  return list.length ? {items: list, published: true} : {items: fallback, published: false};
};

// Billing wording that must never disappear: the answers that say the contact form charges nothing and where online
// payment appears. They are FIXED items: a published FAQ list cannot remove or edit them (they are not in the console form);
// they are shown after the published items, on Home and on Pricing alike. Their text is the built-in text.
export const BILLING_FAQS = [
  ['هل فيه نسخة مجانية؟', 'يمكنك استكشاف المعاينة والدرس التوضيحي. الاشتراك في مسار التعلّم المدفوع يبدأ من ٣٠٠ جنيه شهريًا للغة واحدة. لا يوجد دفع إلكتروني فعّال داخل هذه المعاينة.'],
  ['كيف أسجل أو أدفع؟', 'في هذه النسخة يمكنك طلب الاشتراك أو اجتماع من نموذج التواصل. يراجع الفريق الطلب ويتواصل لتأكيد التفاصيل. لا يتم تحصيل أي مبلغ من النموذج.'],
];
// On the live site (not the static preview) the "preview" sentences say where online payment appears.
export const billingText = (a, preview) => {
  if (preview) return a;
  if (a.includes('لا يوجد دفع إلكتروني فعّال داخل هذه المعاينة')) return a.replace('لا يوجد دفع إلكتروني فعّال داخل هذه المعاينة.', 'الدفع الإلكتروني يظهر من صفحة حسابك عند تفعيل بوابة الدفع.');
  if (a.includes('في هذه النسخة يمكنك')) return a.replace('في هذه النسخة يمكنك', 'يمكنك').replace('لا يتم تحصيل أي مبلغ من النموذج.', 'الدفع الإلكتروني يظهر من صفحة حسابك عند تفعيل بوابة الدفع؛ نموذج التواصل لا يحصّل مبلغًا.');
  return a;
};
// The list a page shows: [{q, a, fixed}]. Nothing published: the built-in list as before (it already holds the billing
// items). Something published: the published items, then the fixed billing items. A published question that repeats a
// billing question is dropped (the fixed one stays). The compact view (Home, Pricing) shows 4 items at most and keeps the
// billing items, so it shows fewer published ones.
export function faqList(cms, builtin, {compact = false, preview = false} = {}) {
  const {items, published} = pickFaqs(cms, builtin);
  if (!published) return items.slice(0, compact ? 4 : undefined).map(([q, a]) => ({q, a: billingText(a, preview), fixed: false}));
  const fixed = BILLING_FAQS.map(([q, a]) => ({q, a: billingText(a, preview), fixed: true}));
  const own = items.filter(([q]) => !BILLING_FAQS.some(([b]) => b === q));
  return [...own.slice(0, compact ? Math.max(4 - fixed.length, 0) : undefined).map(([q, a]) => ({q, a, fixed: false})), ...fixed];
}
