// Price text computed from the server's price book (catalog.prices). Pure, so tests/price-book.test.mjs runs it in
// Node. No price number lives in the client: every claim is worked out from the book.

// Pounds saved by paying a year at once: 12 x monthly - yearly (0 when there is none or a price is missing).
export const yearlySaving = (monthly, yearly) => Number.isFinite(monthly) && Number.isFinite(yearly) ? Math.max(0, 12 * monthly - yearly) : 0;

// Whole months saved, only when the saving is exactly whole months and at least one; else 0 (no "months" claim).
export function monthsSaved(monthly, yearly) {
  const s = yearlySaving(monthly, yearly);
  return s >= monthly && monthly > 0 && s % monthly === 0 ? s / monthly : 0;
}

const AR_MONTHS = n => n === 1 ? 'شهر' : n === 2 ? 'شهران' : n <= 10 ? `${n} أشهر` : `${n} شهرًا`;
// The saving line for one plan: "شهران توفير" for whole months, "توفير 840 جنيه" otherwise, or '' when nothing is saved.
export function savingText(monthly, yearly) {
  const m = monthsSaved(monthly, yearly), s = yearlySaving(monthly, yearly);
  return m ? `${AR_MONTHS(m)} توفير` : s > 0 ? `توفير ${s} جنيه` : '';
}

// The yearly toggle claim covers every plan, so it is shown only when all plans save the same whole months.
export function toggleSaving(prices) {
  const plans = Object.values(prices || {});
  if (!plans.length) return '';
  const months = plans.map(p => monthsSaved(p?.monthly, p?.yearly));
  return months.every(m => m > 0 && m === months[0]) ? `${AR_MONTHS(months[0])} توفير` : '';
}

export const PRICE_UNAVAILABLE = 'السعر غير متاح الآن';
export const PRICE_LOADING = 'جاري تحميل الأسعار…';
export const PREVIEW_NOTE = {en: 'Preview: prices are shown on the live site.', ar: 'معاينة: تظهر الأسعار على الموقع الفعلي.'};

// What a price spot shows: 'price' when the book has it; 'preview' in the static preview (no catalog there);
// 'unavailable' only when the server said pricesAvailable === false, or the book is read but has no row for this
// plan and term; otherwise 'loading' (the catalog has not arrived yet).
export function priceView(catalog, value, preview = false) {
  if (preview) return 'preview';
  if (value != null) return 'price';
  return catalog?.pricesAvailable === false || catalog?.prices ? 'unavailable' : 'loading';
}
