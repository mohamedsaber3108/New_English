// D23: "View as this learner", read only. Shows what one learner sees (level, daily goal, achievements, league place,
// inbox, and which parts of the app are on for them). It only reads: no button here changes the learner's account,
// marks a message read or earns XP. Opening it is written to the audit log by the server.
import React, {useEffect, useState} from 'react';
import {adminApi, Badge, Notice} from './Admin.jsx';
import {LoadingState, ErrorState} from './AdminStates.jsx';

const ENGINE_NAME = {situations: 'Situations', gamification: 'Levels and achievements', voice: 'Voice and pronunciation', announcements: 'Announcements', grammar: 'Grammar checks', reader: 'Reader', review: 'Review cards'};
const nice = id => ENGINE_NAME[id] || String(id).replace(/[-_]/g, ' ').replace(/^./, c => c.toUpperCase());
const ZONE_TEXT = {promote: 'in the places that move up on Monday', demote: 'in the places that move down on Monday', stay: 'in the middle: stays in this league'};

export function AsLearnerView({id, onClose, onAuthLost}) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true; setData(null); setError('');
    adminApi(`users/${encodeURIComponent(id)}/as-learner`).then(d => { if (live) setData(d); }).catch(e => { if (e.status === 401) onAuthLost?.(); else if (live) setError(e.message || 'Could not load this view.'); });
    return () => { live = false; };
  }, [id, tick]);
  if (error) return <ErrorState message={error} onRetry={() => setTick(t => t + 1)}/>;
  if (!data) return <LoadingState text="Loading the learner's view…"/>;
  const {learner, me, league, messages, enginesOn, enginesOff} = data, lv = me.level, ring = me.ring, unlocked = me.achievements.filter(a => a.unlocked).length;
  return <section className="ad-aslearner" aria-label={`What ${learner.name} sees (read only)`}>
    <div className="ad-aslearner-banner" role="status"><b>Read-only view of what {learner.name} sees.</b> Nothing here changes their account. Opening this view is recorded in the audit log.
      <button type="button" className="ad-btn ghost" onClick={onClose}>Close</button></div>
    {learner.status === 'suspended' && <Notice kind="error">This account is suspended: the learner cannot sign in.</Notice>}
    <div className="ad-aslearner-grid">
      <div className="ad-aslearner-card"><h4>Level</h4>
        <p className="ad-aslearner-big">Level {lv.level}{lv.title ? ` · ${lv.title}` : ''}</p>
        <progress max={Math.max(1, lv.need)} value={Math.min(lv.into, lv.need)} aria-label="Progress to the next level"/>
        <small>{me.stats.xp} XP in total · {Math.max(0, lv.need - lv.into)} XP to the next level</small></div>
      <div className="ad-aslearner-card"><h4>Today</h4>
        <p className="ad-aslearner-big">{ring.xp} / {ring.goal} XP</p>
        <progress max={Math.max(1, ring.goal)} value={Math.min(ring.xp, ring.goal)} aria-label="Daily goal"/>
        <small>{ring.done ? 'Daily goal reached' : 'Daily goal not reached yet'} · streak {me.stats.streak} day{me.stats.streak === 1 ? '' : 's'}{me.stats.freezesLeft ? ` · ${me.stats.freezesLeft} streak freeze${me.stats.freezesLeft === 1 ? '' : 's'} left` : ''}</small></div>
      <div className="ad-aslearner-card"><h4>League</h4>
        {league ? <><p className="ad-aslearner-big">{league.tierName}</p>
          <small>{league.rank ? `Place ${league.rank} of ${league.size} this week with ${league.weekXp} XP, ${ZONE_TEXT[league.zone] || ''}.` : 'No XP this week yet, so not in the table.'}{league.moved ? ` Moved ${league.moved} this week.` : ''}</small></>
          : <small>The weekly league is switched off.</small>}</div>
    </div>
    <h4>Achievements ({unlocked} of {me.achievements.length})</h4>
    <ul className="ad-aslearner-ach">{me.achievements.map(a => <li key={a.id} className={a.unlocked ? 'on' : ''}><b>{a.title}</b> <span>{a.desc}</span> <Badge tone={a.unlocked ? 'good' : 'neutral'}>{a.unlocked ? 'Unlocked' : 'Locked'}</Badge></li>)}</ul>
    <h4>Inbox (newest first)</h4>
    {messages.length ? <ul className="ad-aslearner-inbox" tabIndex={0} aria-label="The learner's messages">{messages.map(m => <li key={m.id}><Badge tone={m.tone === 'warning' ? 'warn' : m.tone === 'success' ? 'good' : 'neutral'}>{m.read ? 'Read' : 'Not read'}</Badge> <b>{m.title}</b><p>{m.body}</p></li>)}</ul> : <p>No messages.</p>}
    <h4>Parts of the app that are on for them</h4>
    <p>{enginesOn.length ? enginesOn.map(e => <Badge key={e} tone="good">{nice(e)}</Badge>) : 'None'}</p>
    {enginesOff.length > 0 && <><h4>Switched off for them</h4><p>{enginesOff.map(e => <Badge key={e} tone="warn">{nice(e)}</Badge>)}</p></>}
  </section>;
}
