// SHC-4: the one list of consent purposes and of outside providers (what is sent, what is kept, when it is off).
// The privacy page and the consent banner read these lists. docs/PRIVACY_RETENTION.md "Providers" has the same rows in
// English (`doc` below holds the exact English cells), and tests/consent.test.mjs checks the doc cells, the Arabic key
// facts and the code behind each claim. Legal wording stays with the owner: these are facts.
export const CONSENT_KEY = 'usam.language.consent';
export const CONSENT_EVENT = 'usam-consent';

// The default of ANALYTICS_RETENTION_DAYS in server/customer.js (analyticsRetentionDays). The browser cannot read the
// server setting, so the number is kept here once; tests/consent.test.mjs fails if it, the server default or the
// privacy page text (client/src/Customer.jsx) disagree. Change all three together.
export const ANALYTICS_RETENTION_DAYS = 180;
const arDigits = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);

// necessary is always on and cannot be refused; analytics is off until the learner allows it.
export const PURPOSES = [
  {id: 'necessary', required: true, title: 'الضروري', text: 'حفظ المظهر واللغة والتقدم المحلي واختيارك هذا في متصفحك. لا يُرسل لأي جهة خارجية.'},
  {id: 'analytics', required: false, title: 'القياس', text: `أحداث استخدام مجهولة (فتح صفحة، بدء درس) تُرسل إلى خادمنا فقط وتُحذف بعد ${arDigits(ANALYTICS_RETENTION_DAYS)} يومًا. لا تُرسل لأي جهة خارجية.`},
];

// Default taken, owner may change: the analytics choice does not cover the coach, checkout or email. Those send data
// only when the learner uses them (the coach and checkout show their own notice; email is named on the privacy page).
export const FEATURES_NOTE = 'اختيار القياس لا يشمل المدرب والدفع والبريد. هذه ترسل بياناتها فقط عندما تستخدمها، والتفاصيل في جدول المزودين أدناه.';

// Each outside provider: when it runs, what goes to it, what never does, what our own logs keep, and when it is off.
export const PROVIDERS = [
  {id: 'openai', name: 'OpenAI', when: 'المدرب المباشر والمشاهد الحية، عند تشغيلها', sent: 'نص رسائلك ومستواك وهدفك ونص المشهد', notSent: 'الاسم والبريد والهاتف ومعرّف الحساب',
    logs: 'سجلاتنا وجدول الاستخدام يحفظان أعدادًا فقط (الطلبات والكلمات والتكلفة)، بدون نص', off: 'لا يعمل بدون مفتاح الخدمة، ويمكن للمشرف إيقافه من لوحة التشغيل',
    doc: {logs: 'counts only (requests, tokens, cost) in the metrics and `ai_usage`; no message text', off: 'without `OPENAI_API_KEY`, or when an administrator turns live AI off (ADM-13 switch)'}},
  {id: 'paymob', name: 'Paymob', when: 'الدفع الإلكتروني، عند تفعيله', sent: 'رقم الطلب والمبلغ والاسم والبريد والهاتف لأن البوابة تطلبها', notSent: 'بيانات البطاقة لا تصل لخادمنا، تكتبها في صفحة Paymob',
    logs: 'نحفظ رد البوابة كما وصل (وفيه اسمك وبريدك وهاتفك) مع الطلب، ويُحذف مع حسابك', off: 'لا يعمل حتى تُضبط كل مفاتيح البوابة ورابط آمن للموقع',
    doc: {logs: 'the provider reply as received (`payment_events.raw_body`, it includes the billing data), linked to the order and deleted with the account; logs keep only event and order ids', off: 'until all `PAYMOB_*` keys and an https `SITE_ORIGIN` are set'}},
  {id: 'resend', name: 'Resend', when: 'رسائل تأكيد البريد واستعادة كلمة المرور', sent: 'عنوان بريدك ونص الرسالة', notSent: 'كلمة المرور',
    logs: 'سجلاتنا لا تحفظ نص الرسالة ولا عنوانك', off: 'لا يعمل بدون مفتاح الخدمة وعنوان المرسل',
    doc: {logs: 'no message text and no address in the logs', off: 'without `RESEND_API_KEY` and `EMAIL_FROM`'}},
  {id: 'speech', name: 'خدمة الكلام في المتصفح', when: 'الكتابة بالصوت وقراءة النص، فقط عندما تضغط الزر', sent: 'صوتك أو النص، يعالجه مزود المتصفح (في Chrome هو Google)', notSent: 'خادمنا لا يستقبل أي صوت',
    logs: 'لا شيء في سجلاتنا', off: 'لا يعمل حتى تضغط زر الصوت',
    doc: {logs: 'nothing (this server never receives audio)', off: 'until the learner presses a voice button'}},
];

// Reads the stored choice. Old values still count: the plain strings 'necessary' / 'analytics' from the first banner
// and the {necessary, analytics} object the tests store. Anything else reads as "not chosen yet", so the banner shows.
export function parseConsent(raw) {
  if (raw === 'necessary' || raw === 'analytics') return {analytics: raw === 'analytics'};
  try { const v = JSON.parse(raw); if (v && typeof v.analytics === 'boolean') return {analytics: v.analytics}; } catch {}
  return null;
}

const store = () => { try { return globalThis.localStorage || null; } catch { return null; } };
export const readConsent = () => parseConsent(store()?.getItem(CONSENT_KEY) ?? null);

// Any future analytics sender must ask this first. No stored choice means no.
export const hasConsent = purpose => purpose === 'necessary' || readConsent()?.[purpose] === true;

export function saveConsent(analytics) {
  const value = {v: 1, necessary: true, analytics: analytics === true, at: new Date().toISOString()};
  try { store()?.setItem(CONSENT_KEY, JSON.stringify(value)); } catch {}
  try { globalThis.dispatchEvent?.(new Event(CONSENT_EVENT)); } catch {}
  return value;
}
