// Mastercard Gateway (MPGS) hosted checkout in the browser. The card form is the gateway's own page: this file only
// loads the gateway's checkout.js (allowed by the CSP only when MPGS is switched on) and sends the learner there.
// The payment result shown after the return is the server's (it reads the order back from the gateway).

const SCRIPT_RE = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.mastercard\.com\/static\/checkout\/checkout\.min\.js$/i;
export const validScriptUrl = url => SCRIPT_RE.test(String(url || ''));

// The three refusals before the card page opens, in the language of the page (Arabic is the default, as before).
export const CHECKOUT_ERRORS = {
  ar: {invalid: 'تعذر فتح صفحة الدفع. لم يتم خصم أي مبلغ.', open: 'تعذر فتح صفحة الدفع الآن. لم يتم خصم أي مبلغ؛ حاول لاحقًا.', load: 'تعذر الوصول إلى بوابة الدفع. لم يتم خصم أي مبلغ؛ حاول لاحقًا.'},
  en: {invalid: 'The payment page could not be opened. Nothing was charged.', open: 'The payment page could not be opened right now. Nothing was charged; try again later.', load: 'The payment gateway could not be reached. Nothing was charged; try again later.'},
};
export function openMpgsCheckout({sessionId, scriptUrl} = {}, win = window, lang = 'ar') {
  const E = CHECKOUT_ERRORS[lang === 'en' ? 'en' : 'ar'];
  return new Promise((resolve, reject) => {
    if (!sessionId || !validScriptUrl(scriptUrl)) return reject(Error(E.invalid));
    // Only errors before the page opens reach us; a cancel on the gateway page comes back through /api/mpgs/return.
    win.usamMpgsError = () => reject(Error(E.open));
    const go = () => {
      try { win.Checkout.configure({session: {id: sessionId}}); win.Checkout.showPaymentPage(); resolve(true); }
      catch { reject(Error(E.open)); }
    };
    if (win.Checkout) return go();
    const s = win.document.createElement('script');
    s.src = scriptUrl; s.async = true;
    s.setAttribute('data-error', 'usamMpgsError');
    s.onload = go; s.onerror = () => reject(Error(E.load));
    win.document.head.appendChild(s);
  });
}

// "#account?payment=paid&ref=USL-..." after the gateway sends the learner back (set by /api/mpgs/return).
const RESULTS = ['paid', 'pending', 'failed', 'refunded', 'cancelled', 'review', 'unknown'];
export function paymentReturn(hash = '') {
  const q = String(hash).split('?')[1];
  if (!q) return null;
  const p = new URLSearchParams(q), result = p.get('payment');
  if (!RESULTS.includes(result)) return null;
  const ref = /^USL-[A-Z0-9-]{4,20}$/.test(p.get('ref') || '') ? p.get('ref') : null;
  return {result, ref};
}
// Shown only after the server answers (the address alone never says "paid").
// The Arabic text is PAYMENT_TEXT (as before); PAYMENT_TEXT_EN says the same in English; paymentText(lang) picks one.
export const PAYMENT_TEXT = {
  checking: 'نتحقق من حالة الدفع مع البنك…',
  paid: 'تم الدفع بنجاح وتم تفعيل اشتراكك. شكرًا لك.',
  pending: 'لم يؤكد البنك الدفع بعد. اضغط «تحقق مرة أخرى» بجوار الطلب بعد دقيقة. إذا خُصم المبلغ ولم يتفعل اشتراكك خلال ساعة، تواصل معنا برقم الطلب.',
  failed: 'لم يكتمل الدفع ولم يتم خصم أي مبلغ. اختر الباقة مرة أخرى، أو جرّب بطاقة أخرى.',
  cancelled: 'تم إلغاء الدفع. لم يتم خصم أي مبلغ. يمكنك اختيار الباقة والمحاولة مرة أخرى.',
  refunded: 'تم استرداد مبلغ هذا الطلب، وانتهى الوصول الذي منحه. يمكنك الاشتراك من جديد أو التواصل معنا برقم الطلب.',
  review: 'تم تسجيل عملية على طلبك ونراجعها يدويًا. تواصل معنا برقم الطلب إذا احتجت مساعدة.',
  unknown: 'لم نتمكن من قراءة نتيجة الدفع. إذا خُصم مبلغ، تواصل معنا مع رقم الطلب.',
  signin: 'سجّل الدخول لترى حالة طلبك.',
};
export const PAYMENT_TEXT_EN = {
  checking: 'We are checking the payment status with the bank…',
  paid: 'Payment received and your subscription is active. Thank you.',
  pending: 'The bank has not confirmed the payment yet. Press "Check again" next to the order in a minute. If the money was taken and your subscription is not active within an hour, contact us with the order number.',
  failed: 'The payment did not go through and nothing was charged. Choose the plan again, or try another card.',
  cancelled: 'The payment was cancelled. Nothing was charged. You can choose a plan and try again.',
  refunded: 'The amount of this order was refunded and the access it gave has ended. You can subscribe again or contact us with the order number.',
  review: 'A transaction was recorded on your order and we are reviewing it by hand. Contact us with the order number if you need help.',
  unknown: 'We could not read the payment result. If money was taken, contact us with the order number.',
  signin: 'Sign in to see the status of your order.',
};
export const paymentText = lang => lang === 'en' ? PAYMENT_TEXT_EN : PAYMENT_TEXT;
