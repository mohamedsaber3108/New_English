// Arabic help for beginners (feature 20). The interface stays English; when the learner turns this on, short Arabic
// lines explain what to do on the Voice Studio, Situations and the graded reader. Stored in this browser only.
import React, {useEffect, useState} from 'react';
import './arHelp.css';

const KEY = 'usam.arhelp';
const read = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
export function useArHelp() {
  const [on, setOn] = useState(read);
  useEffect(() => { const f = () => setOn(read()); window.addEventListener('usam-arhelp', f); window.addEventListener('storage', f); return () => { window.removeEventListener('usam-arhelp', f); window.removeEventListener('storage', f); }; }, []);
  const toggle = () => { try { localStorage.setItem(KEY, read() ? '0' : '1'); } catch {} window.dispatchEvent(new Event('usam-arhelp')); };
  return [on, toggle];
}
export function ArHelpToggle() {
  const [on, toggle] = useArHelp();
  return <button type="button" className="s3-chip arhelp-toggle" aria-pressed={on} onClick={toggle}><span lang="ar" dir="rtl">مساعدة بالعربية</span> {on ? 'on' : 'off'}</button>;
}
export function ArHelp({children}) {
  const [on] = useArHelp();
  return on ? <p className="arhelp" lang="ar" dir="rtl">{children}</p> : null;
}
export const AR_HELP = {
  voice: 'اختر جملة واضغط «استمع»، ثم سجّل صوتك وأنت تقولها. ستظهر الكلمات التي قلتها صحيحة باللون الأخضر، وستجد نصيحة للأصوات التي تحتاج تدريبًا. في «Listen & type» اكتب ما تسمعه.',
  situations: 'اختر موقفًا وتحدث أو اكتب ردك بالإنجليزية. إذا لم تعرف ماذا تقول، استخدم الاقتراحات أسفل الصندوق. تكسب نجومًا عندما تحقق أهداف الموقف.',
  reader: 'اختر مستواك ثم نصًا. اضغط على الكلمة المسطّرة لترى معناها، واضغط ▶ لتسمع الجملة. احفظ الكلمات الجديدة لتعود إليك في المراجعة.',
};
