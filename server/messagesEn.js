// English twins of the Arabic texts the API sends to the account, sign-in, support and contact pages. The Arabic text stays
// the `error` / `message` of the answer (every client and test that reads it keeps working); a known text gets an extra
// `errorEn` / `messageEn` next to it, and the English pages show that one. An answer that already has its own errorEn keeps it.
// A text that is not in the table gets no English twin and the page shows the Arabic one (it never shows nothing).
// Plain data and one function, no I/O, so a test can check every entry.
export const EN = Object.freeze({
  'سجّل دخولك أولًا.': 'Sign in first.',
  'الخدمة غير متاحة حاليًا.': 'The service is not available right now.',
  'محاولات كثيرة. جرب بعد ١٥ دقيقة.': 'Too many attempts. Try again in 15 minutes.',
  'اكتب اسمًا وبريدًا وهاتفًا صحيحين وكلمة مرور ١٢ حرفًا على الأقل.': 'Enter a valid name, email and phone, and a password of at least 12 characters.',
  'البريد مسجل بالفعل. جرّب تسجيل الدخول.': 'This email is already registered. Try signing in.',
  'اختر فئتك العمرية.': 'Choose your age range.',
  'البريد مسجل بالفعل.': 'This email is already registered.',
  'تعذر إنشاء الحساب الآن.': 'The account could not be created right now.',
  'البريد أو كلمة المرور غير صحيحة.': 'The email or password is not correct.',
  'هذا الحساب موقوف. تواصل مع الدعم.': 'This account is suspended. Contact support.',
  'تعذر تسجيل الدخول الآن.': 'Sign-in is not possible right now.',
  'اشتراك الإنجليزية غير نشط. افتح صفحة حسابك لاختيار باقة.': 'Your English subscription is not active. Open your account page to choose a plan.',
  'تعذر حفظ نشاط التعلم الآن.': 'Your learning activity could not be saved right now.',
  'طلبات كثيرة. انتظر بضع دقائق ثم حاول مرة أخرى.': 'Too many requests. Wait a few minutes and try again.',
  'اكتب اسمًا صحيحًا ورقم هاتف صحيحًا.': 'Enter a valid name and a valid phone number.',
  'الحساب غير موجود.': 'The account does not exist.',
  'كلمة المرور الحالية غير صحيحة.': 'The current password is not correct.',
  'كلمة المرور الجديدة يجب أن تكون ١٢ حرفًا على الأقل.': 'The new password must be at least 12 characters.',
  'اختر كلمة مرور مختلفة عن الحالية.': 'Choose a password that is different from the current one.',
  'تم تغيير كلمة المرور. تم إنهاء الجلسات الأخرى.': 'Your password was changed. Your other sessions were ended.',
  'بيانات التقدم غير صالحة.': 'The progress data is not valid.',
  'تعذر حفظ التقدم الآن.': 'Your progress could not be saved right now.',
  'أكد بريدك الإلكتروني قبل بدء الدفع.': 'Confirm your email before you start a payment.',
  'الإنجليزية فقط متاحة الآن؛ اختر باقة ومدة صحيحتين.': 'Only English is available now; choose a valid plan and period.',
  'طلبات كثيرة. جرّب بعد ساعة.': 'Too many requests. Try again in an hour.',
  'تعذر تحميل الأسعار الآن. لم يُنشأ أي طلب؛ جرّب لاحقًا.': 'The prices could not be loaded right now. No order was created; try again later.',
  'سعر هذه الباقة غير متاح الآن. لم يُنشأ أي طلب؛ تواصل معنا أو جرّب لاحقًا.': 'The price of this plan is not available right now. No order was created; contact us or try again later.',
  'طلب الاشتراك اتسجل. لا يوجد تحصيل إلكتروني مفعل؛ تواصل معنا لتأكيد الدفع والتفعيل.': 'Your subscription request was recorded. Online payment is not switched on; contact us to confirm payment and activation.',
  'تعذر بدء الدفع الآن. لم يتم خصم أي مبلغ؛ حاول لاحقًا.': 'The payment could not be started right now. Nothing was charged; try again later.',
  'الطلب غير موجود.': 'The order does not exist.',
  'تعذر التحقق من الدفع الآن. حاول بعد قليل.': 'The payment could not be checked right now. Try again in a moment.',
  'كلمة المرور غير صحيحة.': 'The password is not correct.',
  'البريد مؤكد بالفعل.': 'Your email is already confirmed.',
  'رابط الموقع العام غير مضبوط على الخادم.': 'The public site link is not set on the server.',
  'خدمة البريد غير مفعلة بعد. تواصل مع الدعم لتأكيد الحساب.': 'The email service is not switched on yet. Contact support to confirm your account.',
  'أرسلنا رابط التأكيد إلى بريدك.': 'We sent the confirmation link to your email.',
  'تعذر إرسال رسالة التأكيد الآن.': 'The confirmation email could not be sent right now.',
  'رابط التأكيد غير صالح.': 'The confirmation link is not valid.',
  'رابط التأكيد انتهى أو استُخدم من قبل.': 'The confirmation link has expired or was already used.',
  'تم تأكيد البريد بنجاح.': 'Your email was confirmed.',
  'لو البريد مسجل، ستصلك رسالة استعادة خلال دقائق.': 'If the email is registered, a recovery message will reach you within minutes.',
  'الرابط أو كلمة المرور غير صالحين.': 'The link or the password is not valid.',
  'الرابط انتهى أو استُخدم من قبل.': 'The link has expired or was already used.',
  'تم تغيير كلمة المرور. سجّل دخولك من جديد.': 'Your password was changed. Sign in again.',
  'اكتب عنوانًا ورسالة واضحة واختر نوع الطلب.': 'Write a clear subject and message, and choose the type of request.',
  'الإيصال يظهر بعد تأكيد الدفع.': 'The receipt appears after the payment is confirmed.',
  'أوقف الفريق الذكاء الاصطناعي المباشر مؤقتًا. التدريب الموجّه ما زال متاحًا.': 'The team has paused live AI for now. Guided practice is still available.',
  'المدرب المباشر متاح في باقة بلس. افتح صفحة حسابك لتغيير الباقة.': 'The live coach is part of the Plus plan. Open your account page to change your plan.',
  'طلبات كثيرة من هذا الجهاز. جرّب لاحقًا.': 'Too many requests from this device. Try again later.',
  'راجع الاسم والبريد ورقم الهاتف ونوع الطلب.': 'Check the name, email, phone number and type of request.',
  'اختار لغة صحيحة.': 'Choose a valid language.',
  'اختار باقة ومدة صحيحتين.': 'Choose a valid plan and period.',
  'اختار تاريخًا ووقتًا مفضلًا صالحين.': 'Choose a valid preferred date and time.',
  'تعذر حفظ الطلب الآن. حاول لاحقًا.': 'The request could not be saved right now. Try again later.',
  'الذكاء الاصطناعي المباشر غير مهيأ على هذا الخادم. التدريب الموجّه ما زال متاحًا.': 'Live AI is not set up on this server. Guided practice is still available.',
  'اكتب شيئًا للمدرب أولًا.': 'Write something to the coach first.',
  'المدرب غير متاح مؤقتًا. حاول بعد قليل، والتدريب الموجّه ما زال متاحًا.': 'The coach is not available for now. Try again in a moment; guided practice is still available.',
  'الدفع بالجنيه المصري فقط متاح الآن. تواصل معنا لإتمام الاشتراك.': 'Only payment in Egyptian pounds is available now. Contact us to complete the subscription.',
});
const PRICE_CHANGED = /^تغيّر السعر إلى (\S+) (جنيه|[A-Z]{3})\. راجع السعر الجديد ثم أكّد الطلب\.$/;
// The English twin of one text, or '' when there is none.
export function englishOf(text) {
  if (typeof text !== 'string') return '';
  if (Object.hasOwn(EN, text)) return EN[text];
  const m = PRICE_CHANGED.exec(text);
  return m ? `The price changed to ${m[1]} ${m[2] === 'جنيه' ? 'EGP' : m[2]}. Check the new price, then confirm the order.` : '';
}
// The answer with errorEn / messageEn added next to a known Arabic error / message. The same object is returned when nothing
// is added. Only own properties of a plain answer are read.
export function addEnglish(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
  let out = body;
  for (const [src, dst] of [['error', 'errorEn'], ['message', 'messageEn']]) {
    if (typeof body[src] === 'string' && typeof body[dst] !== 'string') { const en = englishOf(body[src]); if (en) out = {...out, [dst]: en}; }
  }
  return out;
}
