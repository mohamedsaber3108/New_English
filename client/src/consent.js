// SHC-4: the one list of consent purposes and of outside providers (what is sent, what is kept, when it is off).
// The privacy page and the consent banner read these lists; docs/PRIVACY_RETENTION.md "Providers" names the same
// providers and tests/consent.test.mjs keeps the two in step. Legal wording stays with the owner: these are facts.
export const CONSENT_KEY = 'usam.language.consent';
export const CONSENT_EVENT = 'usam-consent';

// necessary is always on and cannot be refused; analytics is off until the learner allows it.
export const PURPOSES = [
  {id: 'necessary', required: true, title: 'الضروري', text: 'حفظ المظهر واللغة والتقدم المحلي واختيارك هذا في متصفحك. لا يُرسل لأي جهة خارجية.'},
  {id: 'analytics', required: false, title: 'القياس', text: 'أحداث استخدام مجهولة (فتح صفحة، بدء درس) تُرسل إلى خادمنا فقط وتُحذف بعد ١٨٠ يومًا. لا تُرسل لأي جهة خارجية.'},
];

// Each outside provider: when it runs, what goes to it, what never does, what our own logs keep, and how it is off.
export const PROVIDERS = [
  {id: 'openai', name: 'OpenAI', when: 'المدرب المباشر والمشاهد الحية، عند تشغيلها', sent: 'نص رسائلك ومستواك وهدفك ونص المشهد', notSent: 'الاسم والبريد والهاتف ومعرّف الحساب', logs: 'سجلاتنا تحفظ أعدادًا فقط (الطلبات والكلمات)، بدون نص', off: 'لا يعمل بدون مفتاح الخدمة، ويمكن للمشرف إيقافه'},
  {id: 'paymob', name: 'Paymob', when: 'الدفع الإلكتروني، عند تفعيله (متوقف اليوم)', sent: 'رقم الطلب والمبلغ والاسم والبريد والهاتف لأن البوابة تطلبها', notSent: 'بيانات البطاقة لا تصل لخادمنا، تكتبها في صفحة Paymob', logs: 'نحفظ رد البوابة (حالة الدفع) مع الطلب، ويُحذف مع حسابك', off: 'متوقف حتى تُضبط كل مفاتيح البوابة'},
  {id: 'resend', name: 'Resend', when: 'رسائل تأكيد البريد واستعادة كلمة المرور', sent: 'عنوان بريدك ونص الرسالة', notSent: 'كلمة المرور', logs: 'سجلاتنا لا تحفظ نص الرسالة', off: 'لا يعمل بدون مفتاح الخدمة'},
  {id: 'speech', name: 'خدمة الكلام في المتصفح', when: 'الكتابة بالصوت وقراءة النص، فقط عندما تضغط الزر', sent: 'صوتك أو النص، يعالجه مزود المتصفح (في Chrome هو Google)', notSent: 'خادمنا لا يستقبل أي صوت', logs: 'لا شيء في سجلاتنا', off: 'لا يعمل حتى تضغط زر الصوت'},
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
