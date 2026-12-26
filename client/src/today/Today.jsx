// Step 2.8: Today, top to bottom: one next step, the missions, words due, progress. One main button.
import React, {useEffect, useState} from 'react';
import {ArrowRight, X} from 'lucide-react';
import {practice} from '../practice/api.js';
import {MissionsCard, SeasonCards, LastWeekCard} from '../practice/Cards.jsx';
import {t} from '../i18n/index.js';
import '../practice/practice.css';

const ROUTE = {review: 'review', simulation: 'situations', coach: 'coach', story: 'reader', writing: 'writing', pronunciation: 'voice'};
const KIND = {review: () => t('practice.today.1'), simulation: () => t('practice.today.2'), coach: () => t('practice.today.3'), story: () => t('practice.today.4'), writing: () => t('practice.today.5'), pronunciation: () => t('practice.today.6')};
export function Today({profile, name, lesson, coachOn, on = {}, go, openLesson, openSituation, onProgress}) {
  const [plan, setPlan] = useState(undefined);
  useEffect(() => { practice.plan().then(setPlan); }, []);
  // A mistake made twice is the next step. A live coach that is not open is never the next step: the lesson is.
  const missed = plan?.missed && on.errors, kind = plan?.next?.kind, usable = kind && ROUTE[kind] && (kind !== 'coach' || coachOn);
  const first = missed || !profile.sessions.length || !usable ? null : kind, due = profile.reviews.filter(r => !r.due || r.due <= Date.now()).length;
  const title = missed ? t('practice.today.7') : first ? KIND[first]() : lesson ? lesson.title : t('practice.today.2');
  const start = () => missed ? go('drills') : first ? go(ROUTE[first]) : lesson ? openLesson(lesson.id) : go('situations');
  return <div className="page today">
    <section className="td-next" aria-labelledby="today-title" aria-busy={plan === undefined}><span className="s3-eyebrow">{name ? t('practice.today.8', {v0: name}) : t('practice.today.9')}</span>
      {plan === undefined ? <div className="s3-shimmer" style={{height: 110}}/> : <><h1 id="today-title">{title}</h1><p>{(missed || first) && plan?.because ? plan.because : lesson ? lesson.goal : t('practice.today.10')}</p><button className="s3-btn" data-testid="today-start" onClick={start}>{t('practice.today.11')} <ArrowRight size={18}/></button></>}</section>
    {on.missions && <MissionsCard openSituation={openSituation} go={go} onProgress={onProgress}/>}
    {on.seasons && <SeasonCards openSituation={openSituation} onProgress={onProgress}/>}
    {on.again && <LastWeekCard openSituation={openSituation} go={go}/>}
    {due > 0 && <section className="s3-card pr-line"><div><b>{t('practice.today.12', {v0: due})}</b></div><button className="s3-btn ghost" onClick={() => go('review')}>{t('practice.today.13')}</button></section>}
    <section className="td-stats" aria-label={t('practice.today.14')}>{[[profile.streak, t('practice.today.15')], [profile.xp, t('practice.today.16')], [profile.sessions.length, t('practice.today.17')], [profile.level, t('practice.today.18')]].map(([n, label]) => <div className="s3-card" key={label}><b>{n}</b><small className="s3-muted">{label}</small></div>)}</section>
    <div className="s3-row"><button className="s3-btn ghost" onClick={() => go('course')}>{t('practice.today.19')}</button><button className="s3-btn ghost" onClick={() => go('progress')}>{t('practice.today.20')}</button></div>
  </div>;
}

const GO = {mistakes: 'drills', situations: 'situations', voice: 'voice', writing: 'writing'};
export function ReportCard({id, onClose, go}) {
  const [d, setD] = useState(null), [more, setMore] = useState(false);
  useEffect(() => { let live = true; setD(null); setMore(false); practice.report(id).then(x => { if (live) x?.short ? setD(x) : onClose(); }); return () => { live = false; }; }, [id]);
  if (!d) return null;
  const s = d.short, r = d.report;
  return <aside className="s3-card td-report" aria-label={t('practice.report.1')}><button className="icon-button" style={{float: 'right'}} aria-label={t('practice.report.2')} onClick={onClose}><X size={16}/></button>
    <dl role="status"><dt>{t('practice.report.3')}</dt><dd>{s.well}</dd>{s.fix && <><dt>{t('practice.report.4')}</dt><dd>{s.fix.text}</dd></>}{s.back && <><dt>{t('practice.report.5')}</dt><dd>{s.back.text}</dd></>}</dl>
    {more && <ul>{r.skills.map(x => <li key={x.skill}>{x.name.en}{x.score == null ? '' : `: ${x.score} / 100`}</li>)}{r.newWords.length > 0 && <li>{t('practice.report.6')} {r.newWords.join(', ')}</li>}</ul>}
    <div className="s3-row">{s.fix && <button className="s3-btn" onClick={() => { onClose(); go(GO[s.fix.go]); }}>{t('practice.report.7')}</button>}<button className="s3-btn ghost" aria-expanded={more} onClick={() => setMore(!more)}>{t('practice.report.8')}</button></div></aside>;
}
