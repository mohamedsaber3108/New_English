// D23: "View as this learner", read only. Shows what one learner sees (level, daily goal, achievements, league place,
// inbox, and which parts of the app are on for them). It only reads: no button here changes the learner's account,
// marks a message read or earns XP. Opening it is written to the audit log by the server.
import React, {useEffect, useState} from 'react';
import {adminApi, Badge, Notice} from './Admin.jsx';
import {LoadingState, ErrorState} from './AdminStates.jsx';
import {t} from './i18n/index.js';

const ENGINE_NAME = {situations: 'Situations', gamification: t('aslearner.engine_name.1'), voice: t('aslearner.engine_name.2'), announcements: 'Announcements', grammar: t('aslearner.engine_name.3'), reader: 'Reader', review: t('aslearner.engine_name.4')};
const nice = id => ENGINE_NAME[id] || String(id).replace(/[-_]/g, ' ').replace(/^./, c => c.toUpperCase());
const ZONE_TEXT = {promote: 'in the places that move up on Monday', demote: 'in the places that move down on Monday', stay: 'in the middle: stays in this league'};

export function AsLearnerView({id, onClose, onAuthLost}) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true; setData(null); setError('');
    adminApi(`users/${encodeURIComponent(id)}/as-learner`).then(d => { if (live) setData(d); }).catch(e => { if (e.status === 401) onAuthLost?.(); else if (live) setError(e.message || t('aslearner.aslearnerview.1')); });
    return () => { live = false; };
  }, [id, tick]);
  if (error) return <ErrorState message={error} onRetry={() => setTick(t => t + 1)}/>;
  if (!data) return <LoadingState text={t('aslearner.aslearnerview.2')}/>;
  const {learner, me, league, messages, enginesOn, enginesOff} = data, lv = me.level, ring = me.ring, unlocked = me.achievements.filter(a => a.unlocked).length;
  return <section className="ad-aslearner" aria-label={t('aslearner.aslearnerview.3', {v0: learner.name})}>
    <div className="ad-aslearner-banner" role="status"><b>{t('aslearner.aslearnerview.4')}{' '}{learner.name}{' '}{t('aslearner.aslearnerview.5')}</b>{' '}{t('aslearner.aslearnerview.6')}<button type="button" className="ad-btn ghost" onClick={onClose}>{t('aslearner.aslearnerview.7')}</button></div>
    {learner.status === 'suspended' && <Notice kind="error">{t('aslearner.aslearnerview.8')}</Notice>}
    <div className="ad-aslearner-grid">
      <div className="ad-aslearner-card"><h4>{t('aslearner.aslearnerview.9')}</h4>
        <p className="ad-aslearner-big">{t('aslearner.aslearnerview.9')}{' '}{lv.level}{lv.title ? ` · ${lv.title}` : ''}</p>
        <progress max={Math.max(1, lv.need)} value={Math.min(lv.into, lv.need)} aria-label={t('aslearner.aslearnerview.10')}/>
        <small>{me.stats.xp}{' '}{t('aslearner.aslearnerview.11')}{' '}{Math.max(0, lv.need - lv.into)}{' '}{t('aslearner.aslearnerview.12')}</small></div>
      <div className="ad-aslearner-card"><h4>{t('aslearner.aslearnerview.13')}</h4>
        <p className="ad-aslearner-big">{ring.xp} / {ring.goal}{' '}{t('aslearner.aslearnerview.14')}</p>
        <progress max={Math.max(1, ring.goal)} value={Math.min(ring.xp, ring.goal)} aria-label={t('aslearner.aslearnerview.15')}/>
        <small>{ring.done ? t('aslearner.aslearnerview.16') : t('aslearner.aslearnerview.17')}{' '}{t('aslearner.aslearnerview.18')}{' '}{me.stats.streak}{' '}{t('aslearner.aslearnerview.19')}{me.stats.streak === 1 ? '' : 's'}{me.stats.freezesLeft ? ` · ${me.stats.freezesLeft} streak freeze${me.stats.freezesLeft === 1 ? '' : 's'} left` : ''}</small></div>
      <div className="ad-aslearner-card"><h4>{t('aslearner.aslearnerview.20')}</h4>
        {league ? <><p className="ad-aslearner-big">{league.tierName}</p>
          <small>{league.rank ? t('aslearner.aslearnerview.21', {v0: league.rank, v1: league.size, v2: league.weekXp, v3: ZONE_TEXT[league.zone] || ''}) : t('aslearner.aslearnerview.22')}{league.moved ? ` Moved ${league.moved} this week.` : ''}</small></>
          : <small>{t('aslearner.aslearnerview.23')}</small>}</div>
    </div>
    <h4>{t('aslearner.aslearnerview.24')}{unlocked}{' '}{t('aslearner.aslearnerview.25')}{' '}{me.achievements.length})</h4>
    <ul className="ad-aslearner-ach">{me.achievements.map(a => <li key={a.id} className={a.unlocked ? 'on' : ''}><b>{a.title}</b> <span>{a.desc}</span> <Badge tone={a.unlocked ? 'good' : 'neutral'}>{a.unlocked ? 'Unlocked' : 'Locked'}</Badge></li>)}</ul>
    <h4>{t('aslearner.aslearnerview.26')}</h4>
    {messages.length ? <ul className="ad-aslearner-inbox" tabIndex={0} aria-label={t('aslearner.aslearnerview.27')}>{messages.map(m => <li key={m.id}><Badge tone={m.tone === 'warning' ? 'warn' : m.tone === 'success' ? 'good' : 'neutral'}>{m.read ? 'Read' : t('aslearner.aslearnerview.28')}</Badge> <b>{m.title}</b><p>{m.body}</p></li>)}</ul> : <p>{t('aslearner.aslearnerview.29')}</p>}
    <h4>{t('aslearner.aslearnerview.30')}</h4>
    <p>{enginesOn.length ? enginesOn.map(e => <Badge key={e} tone="good">{nice(e)}</Badge>) : 'None'}</p>
    {enginesOff.length > 0 && <><h4>{t('aslearner.aslearnerview.31')}</h4><p>{enginesOff.map(e => <Badge key={e} tone="warn">{nice(e)}</Badge>)}</p></>}
  </section>;
}
