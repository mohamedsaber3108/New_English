// Step 2.7: "My first month" on My course. Four promises; each is kept by something the learner did.
import React, {useEffect, useState} from 'react';
import {Check, ArrowRight} from 'lucide-react';
import {practice} from './api.js';
import {TaskBox, Clips} from './TaskBox.jsx';
import {t} from '../i18n/index.js';
import './practice.css';

export function FirstMonth({openSituation}) {
  const [d, setD] = useState(null), [rec, setRec] = useState(false), load = () => practice.firstMonth().then(setD);
  useEffect(() => { load(); }, []);
  if (!d?.weeks) return null;
  return <section className="s3-card pr-month" aria-labelledby="month-title"><h2 id="month-title">{t('practice.month.1')}</h2><p className="s3-muted">{t('practice.month.2')}</p>
    <ol>{d.weeks.map(w => <li key={w.week} className={w.week === d.now ? 'now' : ''}><span className="s3-eyebrow">{t('practice.month.3', {v0: w.week})}{w.done && ' ✓'}</span><h3>{w.title}</h3><span lang="ar" dir="rtl">{w.titleAr}</span>
      <ul>{w.steps.map((s, i) => <li key={i}>{s.done ? <span><Check size={15}/> {s.kind === 'scene' ? s.title : t('practice.month.4')}</span> : <button className="s3-btn ghost" onClick={() => s.kind === 'scene' ? openSituation(s.id) : setRec(true)}>{s.kind === 'scene' ? s.title : t('practice.month.4')} <ArrowRight size={15}/></button>}{s.twice && !s.done && <small className="s3-muted">{t('practice.month.5')}</small>}{s.alone && !s.done && <small className="s3-muted">{t('practice.month.6')}</small>}</li>)}</ul></li>)}</ol>
    {rec && <div><h3>{t('practice.month.7')}</h3><TaskBox type="speak" limit={20} keep="about-me" onDone={async (text, {seconds}) => { await practice.sample({kind: 'speak', text, seconds, about: true}); setRec(false); load(); }}/></div>}
    <Clips id="about-me"/></section>;
}
