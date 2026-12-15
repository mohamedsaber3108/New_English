// Mastercard Gateway (MPGS) hosted checkout in the browser. The card form is the gateway's own page: this file only
// loads the gateway's checkout.js (allowed by the CSP only when MPGS is switched on) and sends the learner there.
// The payment result shown after the return is the server's (it reads the order back from the gateway).

const SCRIPT_RE = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.mastercard\.com\/static\/checkout\/checkout\.min\.js$/i;
export const validScriptUrl = url => SCRIPT_RE.test(String(url || ''));

export function openMpgsCheckout({sessionId, scriptUrl} = {}, win = window) {
  return new Promise((resolve, reject) => {
    if (!sessionId || !validScriptUrl(scriptUrl)) return reject(Error('تعذر فتح صفحة الدفع. لم يتم خصم أي مبلغ.'));
    // Only errors before the page opens reach us; a cancel on the gateway page comes back through /api/mpgs/return.
    win.usamMpgsError = () => reject(Error('تعذر فتح صفحة الدفع الآن. لم يتم خصم أي مبلغ؛ حاول لاحقًا.'));
    const go = () => {
      try { win.Checkout.configure({session: {id: sessionId}}); win.Checkout.showPaymentPage(); resolve(true); }
      catch { reject(Error('تعذر فتح صفحة الدفع الآن. لم يتم خصم أي مبلغ؛ حاول لاحقًا.')); }
    };
    if (win.Checkout) return go();
    const s = win.document.createElement('script');
    s.src = scriptUrl; s.async = true;
    s.setAttribute('data-error', 'usamMpgsError');
    s.onload = go; s.onerror = () => reject(Error('تعذر الوصول إلى بوابة الدفع. لم يتم خصم أي مبلغ؛ حاول لاحقًا.'));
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
