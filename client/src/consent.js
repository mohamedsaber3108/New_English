// SHC-4: the one list of consent purposes and of outside providers (what is sent, what is kept, when it is off).
// The privacy page and the consent banner read these lists. docs/PRIVACY_RETENTION.md "Providers" has the same rows in
// English; the exact English cells live in tests/consent.test.mjs (not here: this file ships to every visitor, so it
// holds no table, column or setting names). That test checks the doc cells, the Arabic key facts and the code behind
// each claim, and that the built bundle holds none of the internal names. Legal wording stays with the owner.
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
    logs: 'سجلاتنا وجدول الاستخدام يحفظان أعدادًا فقط (عدد الطلبات ووحدات النص المعالَجة والتكلفة)، بدون نص', off: 'لا يعمل بدون مفتاح الخدمة، ويمكن للمشرف إيقافه من لوحة التشغيل'},
  {id: 'paymob', name: 'Paymob', when: 'الدفع الإلكتروني، عند تفعيله', sent: 'رقم الطلب والمبلغ والاسم والبريد والهاتف لأن البوابة تطلبها', notSent: 'بيانات البطاقة لا تصل لخادمنا، تكتبها في صفحة Paymob',
    logs: 'نحفظ رد البوابة كما وصل (وفيه اسمك وبريدك وهاتفك). الردود المرتبطة بطلباتك تُحذف مع حسابك، وسطور السجل تحمل أرقام العملية والطلب فقط', off: 'لا يعمل حتى تُضبط كل مفاتيح البوابة ورابط آمن للموقع'},
  {id: 'resend', name: 'Resend', when: 'رسائل تأكيد البريد واستعادة كلمة المرور', sent: 'عنوان بريدك ونص الرسالة', notSent: 'كلمة المرور',
    logs: 'سجلاتنا لا تحفظ نص الرسالة ولا عنوانك', off: 'لا يعمل بدون مفتاح الخدمة وعنوان المرسل'},
  {id: 'speech', name: 'خدمة الكلام في المتصفح', when: 'الكتابة بالصوت وقراءة النص، فقط عندما تضغط الزر', sent: 'صوتك أو النص، يعالجه مزود المتصفح (في Chrome هو Google)', notSent: 'خادمنا لا يستقبل أي صوت',
    logs: 'لا شيء في سجلاتنا', off: 'لا يعمل حتى تضغط زر الصوت'},
];

// The same lists in English (the English pages show these; the Arabic ones above are the originals). The English wording is a
// translation made for the English version of the site: the owner approves the final legal wording.
export const PURPOSES_EN = [
  {id: 'necessary', required: true, title: 'Necessary', text: 'Saves your theme, language, local progress and this choice in your browser. Nothing is sent to any outside party.'},
  {id: 'analytics', required: false, title: 'Measurement', text: `Anonymous usage events (opening a page, starting a lesson) are sent to our server only and deleted after ${ANALYTICS_RETENTION_DAYS} days. Nothing is sent to any outside party.`},
];
export const FEATURES_NOTE_EN = 'The measurement choice does not cover the coach, payment and email. These send their data only when you use them; the details are in the providers table below.';
export const PROVIDERS_EN = [
  {id: 'openai', name: 'OpenAI', when: 'The live coach and live scenes, when switched on', sent: 'The text of your messages, your level, your goal and the scene text', notSent: 'Name, email, phone and account ID',
    logs: 'Our logs and usage table keep counts only (number of requests, units of text processed and cost), with no text', off: 'It does not work without the service key, and an administrator can switch it off from the operations panel'},
  {id: 'paymob', name: 'Paymob', when: 'Online payment, when switched on', sent: 'Order number, amount, name, email and phone, because the gateway asks for them', notSent: 'Card details do not reach our server; you type them on the Paymob page',
    logs: 'We keep the gateway reply as it arrived (it holds your name, email and phone). Replies linked to your orders are deleted with your account, and log lines carry only the transaction and order numbers', off: 'It does not work until all the gateway keys and a secure site link are set'},
  {id: 'resend', name: 'Resend', when: 'Email confirmation and password reset messages', sent: 'Your email address and the message text', notSent: 'Your password',
    logs: 'Our logs keep neither the message text nor your address', off: 'It does not work without the service key and the sender address'},
  {id: 'speech', name: 'Browser speech service', when: 'Voice typing and reading text aloud, only when you press the button', sent: 'Your voice or the text, processed by the browser provider (in Chrome, Google)', notSent: 'Our server receives no audio',
    logs: 'Nothing in our logs', off: 'It does not work until you press the voice button'},
];
export const purposesFor = lang => lang === 'en' ? PURPOSES_EN : PURPOSES;
export const providersFor = lang => lang === 'en' ? PROVIDERS_EN : PROVIDERS;
export const featuresNoteFor = lang => lang === 'en' ? FEATURES_NOTE_EN : FEATURES_NOTE;

// The version of the purposes text the learner agreed to. Bump it (a new date) whenever the analytics purpose text
// changes: every stored choice with another version reads as "not chosen yet", so the banner asks once more.
export const POLICY_VERSION = '2026-12-04';

// Reads the stored choice. Only a choice made under the current POLICY_VERSION counts. Older values (the plain strings
// 'necessary' / 'analytics' of the first banner, or an object without this policy) have no or another version, so
// they read as "not chosen yet" and the banner asks again. Anything unreadable reads the same way.
export function parseConsent(raw) {
  try { const v = JSON.parse(raw); if (v && typeof v === 'object' && v.policy === POLICY_VERSION && typeof v.analytics === 'boolean') return {analytics: v.analytics}; } catch {}
  return null;
}

const store = () => { try { return globalThis.localStorage || null; } catch { return null; } };
export const readConsent = () => parseConsent(store()?.getItem(CONSENT_KEY) ?? null);

// Any future analytics sender must ask this first. No stored choice means no.
export const hasConsent = purpose => purpose === 'necessary' || readConsent()?.[purpose] === true;

export function saveConsent(analytics) {
  const value = {v: 1, policy: POLICY_VERSION, necessary: true, analytics: analytics === true, at: new Date().toISOString()};
  try { store()?.setItem(CONSENT_KEY, JSON.stringify(value)); } catch {}
  try { globalThis.dispatchEvent?.(new Event(CONSENT_EVENT)); } catch {}
  return value;
}
