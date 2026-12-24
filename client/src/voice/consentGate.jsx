// Step 0.6: asks once, before the first AI message and before the first use of the browser's speech service.
// Nothing is ticked in advance; "Not now" keeps every guided activity open. The choice is kept with its version, on the
// server for a signed-in learner and in this browser for a visitor.
import React, {useEffect, useRef, useState} from 'react';
import {t} from '../i18n/index.js';

export const CONSENT_VERSION = '2026-12-24'; // same as server/consents.js (tests/data-consent.test.mjs)
const KEY = 'usam.language.dataConsent';
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v.version === CONSENT_VERSION ? v : {}; } catch { return {}; } };
const write = v => { try { localStorage.setItem(KEY, JSON.stringify({...v, version: CONSENT_VERSION})); } catch {} };
let save = null, open = null; // save(kind, choice): set by App for a signed-in learner; open: set by the dialog

export function connectConsents(saver, current) { save = saver; if (current) write({ai: current.ai, speech: current.speech}); }
export const hasConsent = kind => read()[kind] === true;
export async function setConsent(kind, yes) { if (save) await save(kind, yes ? 'yes' : 'no'); write({...read(), [kind]: yes}); }
// Resolves true when the learner agrees now or agreed before.
export const askConsent = kind => hasConsent(kind) ? Promise.resolve(true) : open ? open(kind) : Promise.resolve(false);

const AR = {
  ai: ['قبل أن تكلّم المدرب المباشر', ['ما الذي يُرسل: نص رسائلك ومستواك وهدفك. نخفي البريد وأرقام الهاتف والبطاقات قبل الإرسال.', 'إلى من: OpenAI، خارج مصر، ليكتب الرد.', 'كيف توقفه: من الإعدادات في أي وقت. التدريب الموجّه مفتوح لك بالكامل بدون موافقة.'], 'أوافق على إرسال رسائلي إلى مزوّد خارج مصر'],
  speech: ['قبل أن تستخدم الميكروفون', ['ما الذي يُرسل: صوتك وأنت تتكلم، إلى خدمة الكلام في متصفحك.', 'إلى من: الشركة صاحبة المتصفح (في Chrome هي Google)، وقد يكون ذلك خارج مصر. لا نحفظ صوتك عندنا.', 'كيف توقفه: من الإعدادات في أي وقت. يمكنك الكتابة بدل الكلام.'], 'أوافق على أن تسمع خدمة المتصفح صوتي'],
};
const EN = {ai: () => [t('app.consent.ai_title'), t('app.consent.ai_text'), t('app.consent.ai_label')], speech: () => [t('app.consent.speech_title'), t('app.consent.speech_text'), t('app.consent.speech_label')]};
export function ConsentDialog() {
  const [ask, setAsk] = useState(null), [ticked, setTicked] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), box = useRef(null);
  useEffect(() => { open = kind => new Promise(done => { setTicked(false); setError(''); setAsk({kind, done, back: document.activeElement}); }); return () => { open = null; }; }, []);
  useEffect(() => { if (ask) box.current?.showModal?.(); }, [ask]);
  if (!ask) return null;
  const close = yes => { box.current?.close?.(); ask.back?.focus?.(); setAsk(null); ask.done(yes); };
  const agree = async () => { setBusy(true); setError(''); try { await setConsent(ask.kind, true); close(true); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  const [title, points, label] = AR[ask.kind], en = EN[ask.kind]();
  return <dialog className="data-consent" ref={box} aria-labelledby="data-consent-title" onCancel={e => { e.preventDefault(); close(false); }}>
    <div lang="ar" dir="rtl"><h2 id="data-consent-title">{title}</h2><ul>{points.map(x => <li key={x}>{x}</li>)}</ul></div>
    <div lang="en" dir="ltr" className="data-consent-en"><b>{en[0]}</b><p>{en[1]}</p></div>
    <label><input type="checkbox" checked={ticked} onChange={e => setTicked(e.target.checked)}/><span><span lang="ar" dir="rtl">{label}</span><small lang="en" dir="ltr">{en[2]}</small></span></label>
    {error && <p className="inline-error" role="alert">{error}</p>}
    <div className="data-consent-actions"><button type="button" className="btn primary" disabled={!ticked || busy} onClick={agree}>{t('app.consent.agree')} · <span lang="ar">موافق</span></button><button type="button" className="btn secondary" onClick={() => close(false)}>{t('app.consent.later')} · <span lang="ar">ليس الآن</span></button></div>
  </dialog>;
}
// Settings: both choices, changeable at any time.
export function ConsentSettings() {
  const [, redraw] = useState(0), [error, setError] = useState('');
  const change = async kind => { setError(''); try { if (hasConsent(kind)) await setConsent(kind, false); else await askConsent(kind); redraw(n => n + 1); } catch (e) { setError(e.message); } };
  return <div className="data-consent-settings">{['ai', 'speech'].map(k => <label key={k} className="setting-check"><input type="checkbox" checked={hasConsent(k)} onChange={() => change(k)}/><span>{EN[k]()[2]}</span></label>)}{error && <p className="inline-error" role="alert">{error}</p>}</div>;
}
