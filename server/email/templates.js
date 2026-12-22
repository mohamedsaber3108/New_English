// Email texts. Arabic and English are equal. All inserted values are escaped; the link must be http(s).
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const safeLink = u => { try { const x = new URL(String(u)); return x.protocol === 'https:' || x.protocol === 'http:' ? x.toString() : ''; } catch { return ''; } };

const TEXTS = {
  en: {subject: 'Reset your password', hi: n => `Hello ${n},`, body: 'Someone asked to reset the password for your account. Use this link within {m} minutes:', ignore: 'If you did not ask for this, ignore this email. Your password stays the same.', btn: 'Reset password', dir: 'ltr'},
  ar: {subject: 'إعادة تعيين كلمة المرور', hi: n => `مرحباً ${n}،`, body: 'طلب أحد إعادة تعيين كلمة المرور لحسابك. استخدم هذا الرابط خلال {m} دقيقة:', ignore: 'إذا لم تطلب ذلك، تجاهل هذه الرسالة. كلمة المرور لم تتغير.', btn: 'إعادة تعيين كلمة المرور', dir: 'rtl'}
};

export function passwordResetEmail({lang = 'ar', name = '', link, minutes = 30}) {
  const l = TEXTS[lang] || TEXTS.ar;
  const url = safeLink(link);
  if (!url) throw new Error('password reset link must be http or https');
  const who = String(name || '').trim().slice(0, 80);
  const m = String(Math.max(1, Math.min(1440, Math.round(Number(minutes) || 30))));
  const body = l.body.replace('{m}', m);
  const text = [l.hi(who), '', body, url, '', l.ignore].join('\n');
  const html = `<div dir="${l.dir}" style="font-family:Arial,sans-serif;line-height:1.6"><p>${esc(l.hi(who))}</p><p>${esc(body)}</p><p><a href="${esc(url)}">${esc(l.btn)}</a></p><p style="color:#555">${esc(l.ignore)}</p></div>`;
  return {subject: l.subject, text, html};
}
