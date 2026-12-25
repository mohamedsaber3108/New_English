// The cards of the practice loop on Today: a season ("Day 3 of 7"), today's three missions, the week, and last week's task.
import React, {useEffect, useState} from 'react';
import {ArrowRight, Award, Check, Clock3, MoonStar, RefreshCw, RotateCcw, Target} from 'lucide-react';
import {practice} from './api.js';
import {TaskBox, Clips} from './TaskBox.jsx';
import {confetti} from '../stage3/motion.jsx';
import {t} from '../i18n/index.js';
import './practice.css';

const Ar = ({children, as: Tag = 'span'}) => { if (!children) return null; return <Tag lang="ar" dir="rtl">{children}</Tag>; };
const ROUTE = {review: 'review', situation: 'situations', retry: 'situations'};

export function SeasonCards({openSituation, onProgress}) {
  const [d, setD] = useState(null), load = () => practice.seasons().then(setD);
  useEffect(() => { load(); }, []);
  if (!d?.seasons?.length) return null;
  return d.seasons.map(s => <SeasonCard key={s.id} s={s} set={x => setD({...d, seasons: d.seasons.map(y => y.id === x.id ? {...y, ...x} : y)})} openSituation={openSituation} onProgress={onProgress}/>);
}
function SeasonCard({s, set, openSituation, onProgress}) {
  const [honour, setHonour] = useState(false), [day, setDay] = useState(null), [msg, setMsg] = useState(''), [error, setError] = useState('');
  const task = day ? {...s.tasks.find(x => x.day === day)} : s.task, now = day && s.task?.day !== day ? null : s.task;
  const act = async fn => { setError(''); try { await fn(); } catch (e) { setError(e.message); throw e; } };
  const done = async text => act(async () => { const r = await practice.day(s.id, (now || task).day, text); set(r.season); setDay(null); onProgress?.(r.progress); setMsg(r.reward ? t('practice.season.1') : t('practice.season.2')); if (r.reward) confetti({count: 200}); });
  return <section className="s3-card pr-season" aria-labelledby={'season-' + s.id}>
    <div className="pr-head"><span className="pr-icon"><MoonStar size={22}/></span><div><span className="s3-eyebrow">{s.day < 1 ? t('practice.season.3', {v0: s.start}) : t('practice.season.4', {v0: Math.min(s.day, s.length), v1: s.length})}</span><h3 id={'season-' + s.id}>{s.title}</h3><Ar>{s.titleAr}</Ar></div></div>
    {!s.joined ? <><p>{s.about}</p><Ar as="p">{s.aboutAr}</Ar><label className="pr-check"><input type="checkbox" checked={honour} onChange={e => setHonour(e.target.checked)}/> {t('practice.season.5')}</label><button className="s3-btn" onClick={() => act(async () => set((await practice.join(s.id, honour)).season)).catch(() => {})}>{t('practice.season.6')}</button></>
      : <><div className="pr-dots" role="img" aria-label={t('practice.season.7', {v0: s.done.length, v1: s.length})}>{Array.from({length: s.length}, (_, i) => <i key={i} className={s.done.includes(i + 1) ? 'done' : i + 1 === s.day ? 'now' : ''}/>)}</div><p className="s3-muted">{s.finished ? t('practice.season.8') : t('practice.season.9', {v0: s.done.length, v1: s.finish})}</p>
        {s.finished && s.number && <a className="s3-btn ghost" href={'/season/' + s.number} target="_blank" rel="noopener"><Award size={16}/> {t('practice.season.10')}</a>}
        {now ? <div className="pr-now"><b>{now.day === s.day ? t('practice.season.11') : t('practice.season.12', {v0: now.day})}</b><p>{now.title}</p><Ar as="p">{now.titleAr}</Ar>
          {now.kind === 'scene' ? <div className="s3-row"><button className="s3-btn" onClick={() => openSituation(now.ref)}>{t('practice.season.13')} <ArrowRight size={16}/></button><button className="s3-btn ghost" onClick={() => done().catch(() => {})}>{t('practice.season.14')}</button></div>
            : <TaskBox key={now.day} type={now.kind} text={now.text} need={now.minWords || now.count} keep={now.kind === 'speak' ? `season-${s.id}-${now.day === s.length ? 1 : now.day}` : null} onDone={done}/>}
          {now.day === s.length && <Clips id={`season-${s.id}-1`}/>}</div> : s.day > 0 && <p>{t('practice.season.15')}</p>}
        {s.missed.length > 0 && now?.day === s.day && <p className="s3-muted">{t('practice.season.16', {v0: s.missed.length})}</p>}</>}
    {msg && <p role="status">{msg}</p>}{error && now?.kind === 'scene' && <p className="s3-error" role="alert">{error}</p>}
    {s.board?.length > 0 && <p className="s3-muted">{t('practice.season.17')} {s.board.join(', ')}</p>}
  </section>;
}

export function MissionsCard({openSituation, go, onProgress}) {
  const [d, setD] = useState(null), [open, setOpen] = useState(0), [error, setError] = useState(''), [answer, setAnswer] = useState('');
  useEffect(() => { practice.missions().then(setD); }, []);
  if (!d?.missions?.length) return null;
  const run = async fn => { setError(''); try { const r = await fn(); setD(r); if (r.progress) onProgress?.(r.progress); return r; } catch (e) { setError(e.message); throw e; } };
  const start = async (m, x) => { await run(() => practice.mission(m.slot, 'start', {id: x.id})); const k = x.check.type; if (k === 'situation' || k === 'retry') openSituation(x.check.id); else if (k === 'review') go('review'); else setOpen(m.slot); };
  const left = d.missions.filter(m => !m.done).length, w = d.week;
  return <section className="s3-card pr-missions" aria-labelledby="missions-title">
    <div className="pr-head"><span className="pr-icon"><Target size={22}/></span><div><span className="s3-eyebrow">{t('practice.missions.1')}</span><h3 id="missions-title">{left ? t('practice.missions.2', {v0: d.missions.length - left, v1: d.missions.length}) : t('practice.missions.3')}</h3></div></div>
    <ol>{d.missions.map(m => <li key={m.slot} className={m.done ? 'done' : ''}>
      {m.options ? <><span className="s3-eyebrow">{t('practice.missions.4')}</span><div className="pr-choice">{m.options.map(x => <button key={x.id} className="s3-btn ghost" onClick={() => start(m, x).catch(() => {})}><span>{x.title}<Ar>{x.titleAr}</Ar></span></button>)}</div></>
        : <><div className="pr-mission"><span className="pr-tick" aria-hidden="true">{m.done && <Check size={15}/>}</span><div><b>{m.mission.title}</b> <Ar>{m.mission.titleAr}</Ar><p className="s3-muted">{m.done ? m.line : m.mission.do}</p></div>
          {!m.done && open !== m.slot && <span className="s3-muted pr-min"><Clock3 size={13}/> {m.mission.minutes}</span>}</div>
          {!m.done && open !== m.slot && <div className="s3-row"><button className="s3-btn" onClick={() => start(m, m.mission).catch(() => {})}>{t('practice.missions.5')}</button>
            {ROUTE[m.mission.check.type] && <button className="s3-btn ghost" onClick={() => run(() => practice.mission(m.slot, 'complete')).catch(() => {})}>{t('practice.missions.6')}</button>}
            {d.canSwap && <button className="s3-btn ghost" aria-label={t('practice.missions.7', {v0: m.mission.title})} onClick={() => run(() => practice.mission(m.slot, 'swap')).catch(() => {})}><RefreshCw size={15}/> {t('practice.missions.8')}</button>}</div>}
          {!m.done && open === m.slot && <TaskBox type={m.mission.check.type} text={m.mission.check.text} need={m.mission.check.minWords} onDone={text => run(() => practice.mission(m.slot, 'complete', {text})).then(() => setOpen(0))}/>}</>}
    </li>)}</ol>
    {error && !open && <p className="s3-error" role="alert">{error}</p>}
    <div className="pr-week"><span className="s3-eyebrow">{t('practice.missions.9')}</span>
      {w.goal ? <p><b>{w.goal.title}</b> <Ar>{w.goal.titleAr}</Ar> · {w.goal.done ? t('practice.missions.10') : `${w.goal.now} / ${w.goal.count}`}</p>
        : <div className="pr-choice" role="group" aria-label={t('practice.missions.11')}>{w.choices.map(g => <button key={g.id} className="s3-btn ghost" onClick={() => run(() => practice.week('goal', {id: g.id})).catch(() => {})}><span>{g.title}<Ar>{g.titleAr}</Ar></span></button>)}</div>}
      {w.real && <details><summary>{t('practice.missions.12')} {w.real.task} {w.real.done && '✓'}</summary><Ar as="p">{w.real.taskAr}</Ar>{!w.real.done && <form className="pr-real" onSubmit={e => { e.preventDefault(); run(() => practice.week('real', {id: w.real.id, answer})).then(() => setAnswer('')).catch(() => {}); }}><label>{w.real.question}<input lang="en" value={answer} maxLength={300} onChange={e => setAnswer(e.target.value)}/></label><button className="s3-btn" disabled={!answer.trim()}>{t('practice.missions.13')}</button></form>}</details>}
      {w.realBadges > 0 && <small className="s3-muted">{t('practice.missions.14', {v0: w.realBadges})}</small>}</div>
  </section>;
}

export function LastWeekCard({openSituation, go}) {
  const [a, setA] = useState(null);
  useEffect(() => { practice.again().then(d => setA(d?.again || null)); }, []);
  if (!a) return null;
  const [kind, id] = a.task.split(':');
  return <section className="s3-card pr-line"><RotateCcw size={20}/><div><b>{kind === 'situation' ? t('practice.again.1') : t('practice.again.2')}</b><p className="s3-muted">{a.title}</p></div><button className="s3-btn ghost" onClick={() => kind === 'situation' ? openSituation(id) : go(kind === 'writing' ? 'writing' : kind === 'coach' ? 'coach' : 'voice')}>{t('practice.again.3')}</button></section>;
}
