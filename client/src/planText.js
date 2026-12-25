// The fixed texts of the plan cards, in both languages at once: the console previews the page in Arabic and in English side by side.
export const PLAN_TEXT = {
  en: {monthly: 'Monthly', yearly: 'Yearly', free2: '2 months free', perMonth: '/ month', perYear: '/ year', equals: n => `${n} a month, paid once a year`, zero: 'Free', choose: 'Choose this plan', start: 'Start free', once: 'One payment. It never renews by itself.',
    country: 'Your country', other: 'Another country', about: (a, b) => `You will be charged ${a} (about ${b}).`, charged: a => `You will be charged ${a}.`, tax: (p, a) => `Includes ${p}% tax (${a}).`, taxAdded: (p, a) => `${p}% tax (${a}) is added.`, soon: 'Coming', rates: d => `Rates of ${d}.`,
    missing: 'Price not available right now', confirm: 'Continue to payment', request: 'Send the request', back: 'Back', more: 'Extra coach messages', buy: 'Buy'},
  ar: {monthly: 'شهري', yearly: 'سنوي', free2: 'شهرين هدية', perMonth: '/ الشهر', perYear: '/ السنة', equals: n => `${n} في الشهر، بتدفع مرة في السنة`, zero: 'مجاني', choose: 'اختار الباقة دي', start: 'ابدأ مجانًا', once: 'دفعة واحدة. مفيش تجديد تلقائي.',
    country: 'بلدك', other: 'بلد تاني', about: (a, b) => `هتدفع ${a} (حوالي ${b}).`, charged: a => `هتدفع ${a}.`, tax: (p, a) => `شامل ضريبة ${p}% (${a}).`, taxAdded: (p, a) => `بتتضاف ضريبة ${p}% (${a}).`, soon: 'قريب', rates: d => `أسعار الصرف بتاريخ ${d}.`,
    missing: 'السعر مش متاح دلوقتي', confirm: 'كمّل للدفع', request: 'ابعت الطلب', back: 'رجوع', more: 'رسايل زيادة للمدرب', buy: 'اشتري'},
};
// The first guess comes from the browser's own time zone; no outside service is asked. The learner can change it.
const ZONES = {'Africa/Cairo': 'EG', 'Asia/Riyadh': 'SA', 'Asia/Dubai': 'AE', 'Asia/Kuwait': 'KW', 'Asia/Qatar': 'QA', 'Asia/Amman': 'JO', 'Africa/Casablanca': 'MA', 'Europe/London': 'GB', 'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Karachi': 'PK',
  'Asia/Dhaka': 'BD', 'Africa/Lagos': 'NG', 'Asia/Jakarta': 'ID', 'Europe/Berlin': 'DE', 'Europe/Paris': 'FR', 'Europe/Madrid': 'ES', 'Europe/Rome': 'IT', 'Europe/Amsterdam': 'NL'};
export const guessCountry = (zone = Intl.DateTimeFormat().resolvedOptions().timeZone) => Object.hasOwn(ZONES, zone) ? ZONES[zone] : 'US';
