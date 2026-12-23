// Learner screens for the server features in docs/UNIT_TESTS.md, docs/STREAK_GOAL.md, docs/REFERRALS.md and
// docs/LESSON_EDITOR.md. Each one asks its own API and hides itself when the server answers 404 (the feature is off),
// so nothing shows until the owner turns the switch on.
import React, {useEffect, useState} from 'react';
import {Award, Check, Copy, Flame, Gift, Snowflake, Target, Timer, X} from 'lucide-react';
import {t} from '../i18n/index.js';

export async function api(path, method = 'GET', body) {
  const r = await fetch('/api/customer/' + path, {method, credentials: 'same-origin', headers: body ? {'Content-Type': 'application/json'} : {}, body: body ? JSON.stringify(body) : undefined});
  let data = {};
  try { data = await r.json(); } catch {}
  if (!r.ok) throw Object.assign(Error(data.errorEn || data.error || t('course.extra.error')), {status: r.status, data});
  return data;
}

// Published lessons from the Control Center editor, fetched once per page load and shared.
let customCache = null;
export function loadCustomLessons() {
  if (!customCache) customCache = api('course-lessons').then(d => (Array.isArray(d.lessons) ? d.lessons.filter(l => l && l.id && l.unit && Array.isArray(l.words)) : [])).catch(() => []);
  return customCache;
}
export function useCustomLessons() {
  const [lessons, setLessons] = useState(null); // null until loaded
  useEffect(() => { let alive = true; loadCustomLessons().then(l => { if (alive) setLessons(l); }); return () => { alive = false; }; }, []);
  return lessons;
}

// Daily goal in minutes and the weekly streak freeze (STREAK_FREEZE=on).
export function GoalCard() {
  const [g, setG] = useState(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  useEffect(() => { api('goal').then(setG).catch(() => setG(null)); }, []);
  if (!g) return null;
  const run = async p => { setBusy(true); setMsg(''); try { setG(await p); } catch (e) { setMsg(e.message); } finally { setBusy(false); } };
  const pct = g.goalMinutes ? Math.min(100, Math.round(100 * (g.todayMinutes || 0) / g.goalMinutes)) : 0;
  return <section className="cx-card cx-goal" aria-labelledby="cx-goal-h">
    <div className="cx-goal-head"><span className="cx-goal-icon"><Target size={20}/></span><div><h3 id="cx-goal-h">{t('course.goal.title')}</h3><p>{g.goalMinutes ? t('course.goal.today', {v0: g.todayMinutes || 0, v1: g.goalMinutes}) : t('course.goal.pick')}</p></div>{g.doneToday && <span className="cx-free"><Check size={12}/> {t('course.goal.done')}</span>}</div>
    {g.goalMinutes ? <div className="cx-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={t('course.goal.title')}><i style={{width: pct + '%'}}/></div> : null}
    <div className="cx-row cx-goal-pick">{[5, 10, 15, 20, 30].map(m => <button key={m} type="button" className={'cx-chip' + (g.goalMinutes === m ? ' on' : '')} disabled={busy} aria-pressed={g.goalMinutes === m} onClick={() => run(api('goal', 'PUT', {minutes: m}))}><Timer size={13}/> {t('course.goal.minutes', {v0: m})}</button>)}</div>
    {g.estimate && g.goalMinutes ? <small className="cx-muted">{t('course.goal.estimate')}</small> : null}
    {g.freeze?.available && <button type="button" className="cx-btn cx-btn-ghost" disabled={busy} onClick={() => run(api('streak/freeze', 'POST'))}><Snowflake size={15}/> {t('course.goal.freeze')}</button>}
    {(g.frozenDays || []).length > 0 && <small className="cx-muted"><Flame size={12}/> {t('course.goal.frozen', {v0: g.frozenDays.length})}</small>}
    {msg && <p className="cx-msg" role="status">{msg}</p>}
  </section>;
}

// Invite a friend (REFERRALS=on): the learner's own code, and a box to enter a friend's code.
export function InviteCard() {
  const [r, setR] = useState(null), [code, setCode] = useState(''), [msg, setMsg] = useState(''), [copied, setCopied] = useState(false), [busy, setBusy] = useState(false);
  const load = () => api('referral').then(setR).catch(() => setR(null));
  useEffect(() => { load(); }, []);
  if (!r) return null;
  const copy = async () => { try { await navigator.clipboard.writeText(r.code); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch {} };
  const redeem = async e => { e.preventDefault(); setBusy(true); setMsg(''); try { const d = await api('referral/redeem', 'POST', {code: code.trim().toUpperCase()}); setMsg(d.message || t('course.invite.redeemed')); setCode(''); load(); } catch (err) { setMsg(err.message); } finally { setBusy(false); } };
  return <section className="cx-card cx-invite" aria-labelledby="cx-inv-h">
    <div className="cx-goal-head"><span className="cx-goal-icon cx-gold"><Gift size={20}/></span><div><h3 id="cx-inv-h">{t('course.invite.title')}</h3><p>{t('course.invite.lead', {v0: r.rewardDays || 7})}</p></div></div>
    <div className="cx-row"><code className="cx-code" dir="ltr">{r.code}</code><button type="button" className="cx-btn cx-btn-ghost" onClick={copy}>{copied ? <Check size={15}/> : <Copy size={15}/>} {copied ? t('course.invite.copied') : t('course.invite.copy')}</button></div>
    <small className="cx-muted">{t('course.invite.count', {v0: r.invited || 0, v1: r.daysEarned || 0})}</small>
    <form className="cx-row cx-redeem" onSubmit={redeem}><label className="cx-sr" htmlFor="cx-ref">{t('course.invite.have')}</label><input id="cx-ref" dir="ltr" maxLength={12} placeholder={t('course.invite.have')} value={code} onChange={e => setCode(e.target.value)}/><button className="cx-btn" disabled={busy || code.trim().length < 6}>{t('course.invite.use')}</button></form>
    {msg && <p className="cx-msg" role="status">{msg}</p>}
  </section>;
}

// Unit tests (UNIT_TESTS=on): one row per unit on the course page, and the test itself in a panel.
export function useUnitTests() {
  const [units, setUnits] = useState(null);
  const load = () => api('unit-tests').then(d => setUnits(Object.fromEntries((d.units || []).map(u => [u.unit, u])))).catch(() => setUnits(null));
  useEffect(() => { load(); }, []);
  return [units, load];
}

export function UnitTestRow({unit, state, onOpen}) {
  if (!state) return null;
  return <div className={'cx-utest' + (state.passed ? ' passed' : '')}>
    <Award size={18}/>
    <div><b>{t('course.utest.title')}</b><small>{state.passed ? t('course.utest.passed', {v0: state.best}) : state.ready ? t('course.utest.ready') : t('course.utest.locked', {v0: unit.lessons.length})}</small></div>
    {state.ready && <button type="button" className="cx-btn" onClick={() => onOpen(unit)}>{state.passed ? t('course.utest.again') : t('course.utest.start')}</button>}
  </div>;
}

export function UnitTestPanel({unit, onClose, onDone}) {
  const [test, setTest] = useState(null), [answers, setAnswers] = useState({}), [result, setResult] = useState(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(true);
  useEffect(() => { api(`unit-tests/${unit.id}/start`, 'POST').then(setTest).catch(e => setMsg(e.message)).finally(() => setBusy(false)); }, [unit.id]);
  const all = test && test.questions.every(q => answers[q.id] != null);
  const submit = async () => { setBusy(true); setMsg(''); try { const r = await api(`unit-tests/${unit.id}/submit`, 'POST', {attemptId: test.attemptId, answers: test.questions.map(q => answers[q.id])}); setResult(r); onDone?.(); } catch (e) { setMsg(e.message); } finally { setBusy(false); } };
  return <div className="cx-modal" role="dialog" aria-modal="true" aria-labelledby="cx-ut-h" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="cx-modal-card cx-ut">
      <button type="button" className="cx-close" aria-label={t('course.upgrade.close')} onClick={onClose}><X size={18}/></button>
      <span className="cx-eyebrow">{unit.level} · {t('course.utest.title')}</span>
      <h2 id="cx-ut-h">{unit.title}</h2>
      {busy && !test && <p>{t('course.utest.loading')}</p>}
      {msg && <p className="cx-msg" role="status">{msg}</p>}
      {test && !result && <>
        <p className="cx-muted">{t('course.utest.rule', {v0: test.questions.length, v1: test.passPercent})}</p>
        <ol className="cx-ut-list">{test.questions.map(q => <li key={q.id}><p lang="en">{q.prompt}</p><div className="cx-options">{q.options.map(o => <button type="button" key={o} className={'cx-option' + (answers[q.id] === o ? ' picked' : '')} aria-pressed={answers[q.id] === o} onClick={() => setAnswers(a => ({...a, [q.id]: o}))}>{o}</button>)}</div></li>)}</ol>
        <button type="button" className="cx-btn" disabled={!all || busy} onClick={submit}>{t('course.utest.submit')}</button>
      </>}
      {result && <div className={'cx-ut-result' + (result.passed ? ' ok' : '')}>
        <b className="cx-ut-score">{result.score} / {result.total}</b>
        <p>{result.passed ? t('course.utest.win') : t('course.utest.lose', {v0: result.passPercent})}</p>
        {result.certificate && <p className="cx-cert"><Award size={16}/> {t('course.utest.cert', {v0: result.certificate.level, v1: result.certificate.number})}</p>}
        {!result.passed && <ul className="cx-ut-review">{(result.review || []).slice(0, 6).map((r, i) => <li key={i}><span lang="en">{r.prompt}</span> → <b lang="en">{r.answer}</b></li>)}</ul>}
        <button type="button" className="cx-btn" onClick={onClose}>{t('course.utest.close')}</button>
      </div>}
    </div>
  </div>;
}
