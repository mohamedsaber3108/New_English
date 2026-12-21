// Stage 3 progress surfaces: the Trophy room (level, daily ring, achievements, weekly league), the "today" boost strip
// for the dashboard (daily challenge + quick launches), the announcement banner and the in-app message inbox.
import React, {useEffect, useRef, useState} from 'react';
import {ArrowRight, AudioLines, Award, Bell, CheckCircle2, Crown, Flame, Info, Layers3, MessagesSquare, Mic, PenLine, Snowflake, Sparkles, Sprout, Target, Trophy, X, Zap} from 'lucide-react';
import {platform} from './platform.js';
import {Ring, CountUp, confetti} from './motion.jsx';
import './stage3.css';
import {t} from '../i18n/index.js';

const ICON = {Sprout, Flame, Zap, MessagesSquare, Award, AudioLines, Mic, Layers3, Target};
const KIND_ICON = {speak: Mic, situation: MessagesSquare, listen: AudioLines, words: Sparkles, write: PenLine};

export function useStats(profile, gamification, refreshKey) {
  const [data, setData] = useState(null);
  useEffect(() => { let on = true; platform.me(profile, gamification).then(d => on && setData(d)).catch(() => {}); return () => { on = false; }; }, [refreshKey, profile?.xp, gamification?.levelBase, gamification?.dailyGoalXp]);
  return data;
}

// Celebrates achievements that unlock while the learner is on the page.
export function useUnlocks(data) {
  const seen = useRef(null), [toast, setToast] = useState(null);
  useEffect(() => {
    if (!data) return;
    const now = new Set(data.achievements.filter(a => a.unlocked).map(a => a.id));
    if (seen.current) { const fresh = data.achievements.find(a => a.unlocked && !seen.current.has(a.id)); if (fresh) { setToast(fresh); confetti({count: 120}); setTimeout(() => setToast(null), 4200); } }
    seen.current = now;
  }, [data]);
  return toast ? <div className="s3-toast" role="status"><span className="s3-medal"><Trophy size={30} color="var(--gold)"/></span><div><b>{t('trophy.useunlocks.1')}</b><div>{toast.title}: {toast.desc}</div></div></div> : null;
}

export function TrophyRoom({profile, gamification = {}, refreshKey, go}) {
  const data = useStats(profile, gamification, refreshKey), [board, setBoard] = useState(null);
  useEffect(() => { platform.leaderboard(profile).then(setBoard).catch(() => setBoard({enabled: false, rows: []})); }, [refreshKey]);
  const toast = useUnlocks(data);
  if (gamification.enabled === false) return <div className="page"><div className="s3-card s3-off"><Trophy size={34}/><h2>{t('trophy.trophyroom.1')}</h2><p>{t('trophy.trophyroom.2')}</p></div></div>;
  if (!data) return <div className="page"><div className="s3-grid three">{[1, 2, 3].map(i => <div key={i} className="s3-shimmer" style={{height: 200}}/>)}</div></div>;
  const {stats, level, ring, achievements} = data, unlocked = achievements.filter(a => a.unlocked).length;
  return <div className="page trophy">
    <header className="s3-hero s3-rise">
      <div><span className="s3-eyebrow">{t('trophy.trophyroom.3')}</span><h1>{t('trophy.trophyroom.4')}{' '}{level.level}: <span className="s3-gradient-text">{level.title}</span></h1><p className="s3-muted">{level.need - level.into}{' '}{t('trophy.trophyroom.5')}{' '}{level.level + 1}{t('trophy.trophyroom.6')}{data.local ? ' Sign in to keep your progress on every device.' : ''}</p></div>
      <div className="level-badge s3-pop"><Crown size={22}/><b>{level.level}</b></div>
    </header>
    <div className="s3-grid three s3-stagger">
      <div className="s3-card stat-ring"><Ring value={level.progress} color="var(--gold)" label={t('trophy.trophyroom.7')} sub={t('trophy.trophyroom.31')}><b>{level.level}</b></Ring><div><h3>{t('trophy.trophyroom.7')}</h3><p className="s3-muted"><CountUp value={level.into}/> / {level.need}{' '}{t('trophy.trophyroom.8')}</p></div></div>
      <div className="s3-card stat-ring"><Ring value={ring.percent} color="var(--mint)" label={t('trophy.trophyroom.9')} sub={t('trophy.trophyroom.32')}><b><CountUp value={ring.percent} suffix="%"/></b></Ring><div><h3>{t('trophy.trophyroom.9')}</h3><p className="s3-muted"><CountUp value={ring.xp}/> / {ring.goal}{' '}{t('trophy.trophyroom.8')}{' '}{ring.done ? '· done!' : ''}</p></div></div>
      <div className="s3-card stat-ring"><div className="flame-big s3-breathe"><Flame size={54}/><b><CountUp value={stats.streak}/></b></div><div><h3>{t('trophy.trophyroom.10')}</h3><p className="s3-muted">{t('trophy.trophyroom.11')}</p>{(stats.freezesLeft > 0 || stats.frozenDays > 0) && <p className="s3-muted" data-testid="streak-freeze"><Snowflake size={14} aria-hidden="true"/> {stats.freezesLeft === 1 ? t('trophy.trophyroom.12') : t('trophy.trophyroom.13', {v0: stats.freezesLeft})}{stats.frozenDays ? ` · ${stats.frozenDays} missed day${stats.frozenDays === 1 ? '' : 's'} covered` : ''}</p>}</div></div>
    </div>
    <div className="s3-grid three s3-stagger kpis">
      {[[t('trophy.trophyroom.14'), stats.xp, Zap], ['Activities', stats.sessions, CheckCircle2], ['Situations', stats.situationsDone, MessagesSquare], [t('trophy.trophyroom.15'), stats.pronunciationBest, Mic], ['Challenges', stats.challengesDone, Target], [t('trophy.trophyroom.16'), stats.weekXp, Sparkles]].map(([k, v, I]) => <div key={k} className="s3-card kpi"><I size={20}/><b><CountUp value={v}/></b><span className="s3-muted">{k}</span></div>)}
    </div>
    <section className="s3-card s3-reveal">
      <div className="s3-row spread"><h2>{t('trophy.trophyroom.17')}</h2><span className="s3-chip">{unlocked} / {achievements.length}{' '}{t('trophy.trophyroom.18')}</span></div>
      <div className="ach-grid s3-stagger">{achievements.map(a => { const I = ICON[a.icon] || Award; return <div key={a.id} className={'ach ' + (a.unlocked ? 'on' : '')}><span className="ach-medal"><I size={26}/></span><b>{a.title}</b><small>{a.desc}</small></div>; })}</div>
    </section>
    {board?.enabled && <section className="s3-card s3-reveal league">
      <div className="s3-row spread"><h2><Trophy size={22}/> {board.tierName ? t('trophy.trophyroom.19', {v0: board.tierName}) : t('trophy.trophyroom.20')}</h2><span className="s3-chip">{board.demo ? t('trophy.trophyroom.21') : board.resetsInDays ? t('trophy.trophyroom.22', {v0: board.resetsInDays, v1: board.resetsInDays === 1 ? '' : 's'}) : t('trophy.trophyroom.16')}</span></div>
      {board.moved && <p className="s3-muted small league-moved" role="status">{board.moved === 'up' ? t('trophy.trophyroom.23', {v0: board.tierName}) : t('trophy.trophyroom.24', {v0: board.tierName})}</p>}
      <ol className="league-list s3-stagger">{board.rows.map(r => <li key={r.id} className={(r.me ? 'me ' : '') + r.zone}><span className="rank">{r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}</span><span className="avatar-s">{String(r.name)[0]}</span><span className="nm">{r.me ? 'You' : r.name}</span><span className="xp"><CountUp value={r.weekXp}/>{' '}{t('trophy.trophyroom.8')}{r.zone !== 'stay' && <> <span aria-hidden="true">{r.zone === 'promote' ? '▲' : '▼'}</span><span className="s3-sr">{r.zone === 'promote' ? ', moves up a league on Monday' : ', moves down a league on Monday'}</span></>}</span></li>)}</ol>
      <p className="s3-muted small">{t('trophy.trophyroom.25')}{' '}{board.demo ? '' : board.movesUp && board.movesDown ? t('trophy.trophyroom.26') : board.movesUp ? t('trophy.trophyroom.27') : board.movesDown ? t('trophy.trophyroom.28') : t('trophy.trophyroom.29', {v0: board.moveAt})}{t('trophy.trophyroom.30')}</p>
    </section>}
    {toast}
  </div>;
}

export function TodayBoost({profile, config, challenge, challengeDone, go, openSituation}) {
  const g = config?.engines?.gamification || {}, data = useStats(profile, g, profile?.xp);
  const KI = challenge ? KIND_ICON[challenge.kind] || Target : Target;
  const toast = useUnlocks(data);
  return <section className="page boost-page"><div className="today-boost s3-stagger">
    {challenge && config?.engines?.challenges?.enabled !== false && <div className={'s3-card boost challenge ' + (challengeDone ? 'done' : '')}>
      <span className="boost-icon"><KI size={22}/></span>
      <div><span className="s3-eyebrow">{t('trophy.todayboost.1')}{challenge.rewardXp}{' '}{t('trophy.todayboost.2')}</span><h3>{challenge.title}</h3><p className="s3-muted">{challenge.desc}</p>{challenge.target && challenge.kind === 'speak' && <q>{challenge.target}</q>}{challenge.words && <div className="s3-row">{challenge.words.map(w => <span key={w} className="s3-chip">{w}</span>)}</div>}</div>
      {challengeDone ? <span className="s3-chip on"><CheckCircle2 size={14}/>{' '}{t('trophy.todayboost.3')}</span> : <button className="s3-btn gold" onClick={() => challenge.kind === 'situation' && challenge.situationId ? openSituation(challenge.situationId) : go(challenge.route)}>{t('trophy.todayboost.4')}{' '}<ArrowRight size={16}/></button>}
    </div>}
    {data && g.enabled !== false && <div className="s3-card boost rings" onClick={() => go('achievements')} role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go('achievements'); } }}>
      <Ring value={data.ring.percent} size={92} stroke={9} label={t('trophy.todayboost.5')}><b style={{fontSize:"1.15rem"}}><CountUp value={data.ring.percent} suffix="%"/></b></Ring>
      <div><span className="s3-eyebrow">{t('trophy.todayboost.6')}{' '}{data.level.level} · {data.level.title}</span><h3><CountUp value={data.ring.xp}/> / {data.ring.goal}{' '}{t('trophy.todayboost.7')}</h3><div className="mini-bar"><i style={{width: data.level.progress + '%'}}/></div><small className="s3-muted">{data.level.need - data.level.into}{' '}{t('trophy.todayboost.8')}{' '}{data.level.level + 1}</small></div>
    </div>}
    <div className="boost-launch">
      {config?.engines?.voice?.enabled !== false && <button className="s3-card s3-lift launch voice" onClick={() => go('voice')}><Mic size={22}/><b>{t('trophy.todayboost.9')}</b><small>{t('trophy.todayboost.10')}</small></button>}
      {config?.engines?.situations?.enabled !== false && <button className="s3-card s3-lift launch sit" onClick={() => go('situations')}><MessagesSquare size={22}/><b>{t('trophy.todayboost.11')}</b><small>{config?.situations?.length || 12}{' '}{t('trophy.todayboost.12')}</small></button>}
    </div>
    </div>{toast}
  </section>;
}

export function AnnouncementBanner({a}) {
  const key = 'usam.s3.banner.' + (a?.text || '').slice(0, 40), [hidden, setHidden] = useState(() => { try { return sessionStorage.getItem(key) === '1'; } catch { return false; } });
  if (!a?.enabled || !a.text || hidden) return null;
  return <div className={'s3-banner ' + (a.tone || 'info')} role="status"><Info size={16}/><span>{a.text}</span>{a.link && <a href={a.link} target={a.link.startsWith('http') ? '_blank' : undefined} rel="noreferrer">{t('trophy.announcementbanner.1')}</a>}<button className="icon-button" aria-label={t('trophy.announcementbanner.2')} onClick={() => { setHidden(true); try { sessionStorage.setItem(key, '1'); } catch {} }}><X size={15}/></button></div>;
}

export function Inbox({live}) {
  const [open, setOpen] = useState(false), [items, setItems] = useState([]);
  const load = () => platform.messages().then(d => setItems(d.messages || []));
  useEffect(() => { if (live) { load(); const t = setInterval(load, 120000); return () => clearInterval(t); } }, [live]);
  if (!live) return null;
  const unread = items.filter(m => !m.read).length;
  const readAll = async () => { for (const m of items.filter(x => !x.read)) await platform.read(m.id).catch(() => {}); load(); };
  return <>
    <button className="icon-button s3-bell" onClick={() => { setOpen(true); }} aria-label={`Messages${unread ? `, ${unread} unread` : ''}`}><Bell size={19}/>{unread > 0 && <span className="dot"/>}</button>
    {open && <><div className="s3-drawer-backdrop" onClick={() => { setOpen(false); readAll(); }}/><aside className="s3-drawer" role="dialog" aria-modal="true" aria-label={t('trophy.inbox.1')}>
      <div className="s3-row spread"><h2>{t('trophy.inbox.1')}</h2><button className="icon-button" onClick={() => { setOpen(false); readAll(); }} aria-label={t('trophy.inbox.2')}><X size={18}/></button></div>
      <div className="s3-stagger">{items.length ? items.map(m => <div key={m.id} className={'s3-msg ' + (m.read ? '' : 'unread')}><span className={'s3-chip t-' + m.tone}>{m.source === 'broadcast' ? t('trophy.inbox.3') : 'For you'}</span><h4>{m.title}</h4><p>{m.body}</p><small className="s3-muted">{new Date(m.createdAt).toLocaleString('en', {dateStyle: 'medium', timeStyle: 'short'})}</small></div>) : <p className="s3-muted">{t('trophy.inbox.4')}</p>}</div>
    </aside></>}
  </>;
}
