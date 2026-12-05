// FEA-15: learner-facing text of the certificate, the verify page and the "My certificate" panel, English and Arabic
// (the judges review it). One copy for the server pages (server/certificates.js) and the app (MyCertificate.jsx).
// The wording says "CEFR-style level" and never "CEFR certified".
const T = (en, ar) => ({en, ar});
const deepFreeze = o => { Object.values(o).forEach(v => { if (v && typeof v === 'object') deepFreeze(v); }); return Object.freeze(o); };
export const CERTIFICATE_TEXT = deepFreeze({
  title: T('Certificate of English level', 'شهادة مستوى اللغة الإنجليزية'),
  level: T('CEFR-style level: {level}', 'المستوى وفق نمط CEFR: {level}'),
  basis: T('Based on the placement test on this platform. CEFR-style levels are our own estimate; this certificate is not issued or approved by the Council of Europe.', 'بناءً على اختبار تحديد المستوى في هذه المنصة. مستويات نمط CEFR تقدير منّا، ولا يصدر مجلس أوروبا هذه الشهادة ولا يعتمدها.'),
  holder: T('Holder: {name}', 'صاحب الشهادة: {name}'),
  issued: T('Issued on {date}', 'صدرت بتاريخ {date}'),
  number: T('Certificate number: {number}', 'رقم الشهادة: {number}'),
  verifyAt: T('Check this certificate at {url}', 'تحقّق من هذه الشهادة على {url}'),
  skills: T('Skills', 'المهارات'),
  print: T('Print or save as PDF', 'اطبع أو احفظ بصيغة PDF'),
  verifyTitle: T('Certificate check', 'التحقق من الشهادة'),
  valid: T('This certificate is valid.', 'هذه الشهادة صالحة.'),
  notValid: T('This certificate number is not valid. It may have been revoked or replaced, or the number may be wrong.', 'رقم الشهادة هذا غير صالح. ربما أُلغيت الشهادة أو استُبدلت، أو أن الرقم غير صحيح.'),
  shownOnly: T('This page shows only what the holder chose to share.', 'تعرض هذه الصفحة فقط ما اختار صاحب الشهادة مشاركته.'),
  myCertificate: T('My certificate', 'شهادتي'),
  intro: T('Get a certificate of your current CEFR-style level, with a number and a QR code anyone can check.', 'احصل على شهادة بمستواك الحالي وفق نمط CEFR، برقم ورمز QR يمكن لأي شخص التحقق منه.'),
  get: T('Get my certificate', 'احصل على شهادتي'),
  open: T('Open my certificate', 'افتح شهادتي'),
  shareName: T('Show my name on the certificate and its check page', 'اعرض اسمي على الشهادة وعلى صفحة التحقق منها'),
  privacy: T('The check page shows your level and the date. Your name appears only if you choose it here. Changing this choice gives a new number, and the old number stops working.', 'تعرض صفحة التحقق مستواك والتاريخ. لا يظهر اسمك إلا إذا اخترت ذلك هنا. تغيير هذا الاختيار يعطي رقمًا جديدًا، ويتوقف الرقم القديم عن العمل.'),
  noResult: T('Take the placement test first to get a certificate.', 'أجرِ اختبار تحديد المستوى أولًا لتحصل على شهادة.'),
  failed: T('The certificate is not available right now. Please try again.', 'الشهادة غير متاحة الآن. حاول مرة أخرى.'),
  skillNames: {
    Listening: T('Listening', 'الاستماع'), Reading: T('Reading', 'القراءة'), Grammar: T('Grammar', 'القواعد'), Vocabulary: T('Vocabulary', 'المفردات'),
  },
});
