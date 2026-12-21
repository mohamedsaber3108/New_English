// Arabic help for beginners (feature 20). The interface stays English; when the learner turns this on, short Arabic
// lines explain what to do on the Voice Studio, Situations and the graded reader. Stored in this browser only.
// English button names inside the Arabic lines are kept in English (wrapped in <bdi>), so the learner finds them.
import React, {useEffect, useState} from 'react';
import './arHelp.css';
import {t} from './i18n/index.js';

export const AR_HELP_KEY = 'usam.arhelp';
const read = () => { try { return localStorage.getItem(AR_HELP_KEY) === '1'; } catch { return false; } };
export function useArHelp() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(read());
    const f = () => setOn(read());
    const s = e => { if (e.key === AR_HELP_KEY || e.key === null) f(); };
    window.addEventListener('usam-arhelp', f); window.addEventListener('storage', s);
    return () => { window.removeEventListener('usam-arhelp', f); window.removeEventListener('storage', s); };
  }, []);
  const toggle = () => { try { localStorage.setItem(AR_HELP_KEY, read() ? '0' : '1'); } catch {} window.dispatchEvent(new Event('usam-arhelp')); };
  return [on, toggle];
}
// The name stays the same; aria-pressed carries on/off. The ✓ is only visual.
export function ArHelpToggle() {
  const [on, toggle] = useArHelp();
  return <button type="button" className="arhelp-toggle" aria-pressed={on} onClick={toggle}><span lang="ar" dir="rtl">مساعدة بالعربية</span>{on && <span aria-hidden="true"> ✓</span>}</button>;
}
export function ArHelp({children}) {
  const [on] = useArHelp();
  return on ? <p className="arhelp" lang="ar" dir="rtl" role="status">{children}</p> : null;
}
const En = ({children}) => <bdi lang="en" dir="ltr">{children}</bdi>;
export const AR_HELP = {
  voice: <>اختر جملة واضغط «<En>{t('arhelp.ar_help.1')}</En>» لتسمعها، ثم اضغط «<En>{t('arhelp.ar_help.2')}</En>» وقل الجملة. الكلمات الخضراء صحيحة، والذهبية قريبة، والمرجانية تحتاج محاولة أخرى، وستجد نصيحة للأصوات التي تحتاج تدريبًا. في «<En>{t('arhelp.ar_help.3')}</En>» اكتب ما تسمعه.</>,
  situations: <>اختر موقفًا وتحدث أو اكتب ردك بالإنجليزية. إذا لم تعرف ماذا تقول، استخدم الاقتراحات فوق مربع الكتابة. تحصل على نجوم عندما تُنجز أهداف الموقف.</>,
  reader: <>اختر مستواك ثم نصًا. اضغط على الكلمة المسطّرة لترى معناها، واضغط ▶ بجوار الجملة لتسمعها. احفظ الكلمات الجديدة لتعود إليك في المراجعة.</>,
};
