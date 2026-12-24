// 7-day trial (server TRIAL=on). The button starts the trial once per account; the server answers 404 when the
// trial is off and 409 when the account already had a plan, and the button then hides itself.
import React, {useState} from 'react';
import {Gift, Timer} from 'lucide-react';
import {t} from '../i18n/index.js';
import {useLang} from '../i18n/react.js';

export async function startTrial() {
  const r = await fetch('/api/customer/trial/start', {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: '{}'});
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(body.error || t('course.trial.error')), {status: r.status});
  return body;
}

export function TrialButton({days = 7, onStarted}) {
  useLang();
  const [state, setState] = useState('idle'), [msg, setMsg] = useState('');
  if (state === 'gone') return null;
  const go = async () => {
    setState('busy'); setMsg('');
    try { const d = await startTrial(); setState('done'); onStarted?.(d.user); }
    catch (e) { if (e.status === 404 || e.status === 409) setState('gone'); else { setState('idle'); setMsg(e.message); } }
  };
  return <div className="cx-trial">
    <button type="button" className="cx-btn" disabled={state !== 'idle'} onClick={go}><Gift size={17}/> {state === 'busy' ? t('course.trial.starting') : t('course.trial.cta', {v0: days})}</button>
    <small>{t('course.trial.note', {v0: days})}</small>
    {msg && <p className="cx-msg" role="alert">{msg}</p>}
  </div>;
}

// Sidebar note while the trial runs.
export function TrialBadge({endsAt, onUpgrade}) {
  useLang();
  const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 86400000));
  return <div className="cx-side-free cx-side-trial"><b><Timer size={15}/> {t('course.trial.badge')}</b><p>{left === 1 ? t('course.trial.left_one') : t('course.trial.left', {v0: left})}</p><button type="button" onClick={onUpgrade}>{t('course.trial.keep')}</button></div>;
}
