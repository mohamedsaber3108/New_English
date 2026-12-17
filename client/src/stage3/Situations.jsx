// Stage 3 Situations: a gallery of branching role-plays and the live scene player (chat, voice, goals, hints, stars).
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {ArrowLeft,ArrowRight,Award,BookMarked,BriefcaseBusiness,Building2,Check,Clock3,Coffee,Compass,House,Lightbulb,LockKeyhole,MapPin,MapPinned,MessageCircle,MessagesSquare,Mic,Plane,PlugZap,RotateCcw,Send,ShieldCheck,Sparkles,Square,Star,Target,Users,UsersRound,Volume2,VolumeX,Zap} from 'lucide-react';
const Icons = {ArrowLeft,ArrowRight,Award,BookMarked,BriefcaseBusiness,Building2,Check,Clock3,Coffee,Compass,House,Lightbulb,LockKeyhole,MapPin,MapPinned,MessageCircle,MessagesSquare,Mic,Plane,PlugZap,RotateCcw,Send,ShieldCheck,Sparkles,Square,Star,Target,Users,UsersRound,Volume2,VolumeX,Zap};
import {platform, speak, recognise, speechSupport} from './platform.js';
import {confetti, CountUp} from './motion.jsx';
import {readCaps, saveCaps} from './captions.js';
import './stage3.css';
import {ArHelp, ArHelpToggle, AR_HELP} from '../arHelp.jsx';

const Icon = ({name, size = 20}) => { const C = Icons[name] || Icons.MessagesSquare; return <C size={size}/>; };
const MOOD_FACE = {cheerful: '😊', happy: '😄', friendly: '🙂', professional: '🧑‍💼', calm: '😌', helpful: '🙂', concerned: '😟', apologetic: '😔', busy: '😅', curious: '🤔', surprised: '😮', determined: '😤', relaxed: '😎', scripted: '🎧', conciliatory: '🤝'};
const LEVELS = ['All', 'A1', 'A2', 'B1', 'B2', 'C1'];

export default function Situations({config = {}, voice = {}, situations = [], award, challenge, onChallengeDone, initial}) {
  const [level, setLevel] = useState('All'), [cat, setCat] = useState('All'), [open, setOpen] = useState(null);
  useEffect(() => { if (initial) { const s = situations.find(x => x.id === initial); if (s) setOpen(s); } }, [initial, situations.length]);
  const cats = useMemo(() => ['All', ...new Set(situations.map(s => s.category || 'Custom'))], [situations]);
  if (config.enabled === false) return <div className="page"><div className="s3-card s3-off"><Icons.MessagesSquare size={34}/><h2>Situations are resting</h2><p>The team has switched this engine off for a moment. Please try again later.</p></div></div>;
  if (open) return <ScenePlayer s={open} config={config} voice={voice} award={award} challenge={challenge} onChallengeDone={onChallengeDone} back={() => setOpen(null)}/>;
  const list = situations.filter(s => (level === 'All' || s.level === level) && (cat === 'All' || (s.category || 'Custom') === cat));
  return <div className="page situations">
    <header className="s3-hero s3-rise">
      <div><span className="s3-eyebrow">Situations engine</span><h1>Live the moment <span className="s3-gradient-text">before it happens.</span></h1><p className="s3-muted">Real conversations that branch with what you say. Reach every goal, use the key words, and earn up to three stars.</p><ArHelpToggle/><ArHelp>{AR_HELP.situations}</ArHelp></div>
      <div className="s3-hero-orb s3-float" aria-hidden="true"><Icons.MessagesSquare size={44}/><span/><span/><span/></div>
    </header>
    <div className="s3-filters s3-rise">
      <div className="s3-row" role="group" aria-label="Level">{LEVELS.map(l => <button key={l} className={'s3-chip ' + (level === l ? 'on' : '')} aria-pressed={level === l} onClick={() => setLevel(l)}>{l}</button>)}</div>
      <div className="s3-row" role="group" aria-label="Category">{cats.map(c => <button key={c} className={'s3-chip ' + (cat === c ? 'on' : '')} aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}</div>
    </div>
    <div className="s3-grid three s3-stagger situation-grid" key={level + cat}>
      {list.map(s => <button key={s.id} className={'s3-card s3-lift situation-card c-' + (s.color || 'mint')} onClick={() => setOpen(s)}>
        {challenge?.kind === 'situation' && challenge.situationId === s.id && <span className="s3-challenge-tag"><Icons.Sparkles size={13}/> Today's challenge</span>}
        <div className="sc-top"><span className="sc-icon"><Icon name={s.icon}/></span><span className="s3-chip">{s.level}</span></div>
        <h3>{s.title}</h3><p className="s3-muted">{s.goal}</p>
        <div className="sc-meta"><span><Icons.MapPin size={14}/> {s.place}</span><span><Icons.Clock3 size={14}/> {s.minutes || 6} min</span></div>
        <div className="sc-partner"><span className="face">{MOOD_FACE[s.partner?.mood] || '🙂'}</span><span>{s.partner?.name} · {s.partner?.role}</span><Icons.ArrowRight size={16}/></div>
      </button>)}
      {!list.length && <p className="s3-muted">No situations match these filters.</p>}
    </div>
  </div>;
}

function ScenePlayer({s, config, voice, award, challenge, onChallengeDone, back}) {
  const [state, setState] = useState(null), [msgs, setMsgs] = useState([]), [input, setInput] = useState(''), [busy, setBusy] = useState(true), [hint, setHint] = useState(null), [suggest, setSuggest] = useState([]),
    [feedback, setFeedback] = useState([]), [summary, setSummary] = useState(null), [mood, setMood] = useState(s.partner?.mood || 'friendly'), [listening, setListening] = useState(false), [error, setError] = useState(''), [muted, setMuted] = useState(false), [shake, setShake] = useState(false);
  const log = useRef(null), stopRec = useRef(null), sup = useMemo(speechSupport, []), inputRef = useRef(null), summaryRef = useRef(null), refocus = useRef(true);
  // D21: captions for the partner's voice (on by default, larger text on request). The choice is kept on this device.
  const [caps, setCaps] = useState(() => readCaps());
  const setCapsSaved = next => setCaps(saveCaps(next));
  const talk = text => { if (!muted && config.voiceReplies !== false && voice.enabled !== false) speak(text, {rate: voice.ttsRate || .95, accent: voice.accent || 'en-US'}); };
  const begin = async () => {
    refocus.current = true; setBusy(true); setSummary(null); setFeedback([]); setHint(null); setError('');
    try { const d = await platform.start(s.id); setState(d.state); setMsgs([{who: 'partner', text: d.reply, mood: d.state.transcript[0].mood}]); setSuggest(d.suggestions || []); }
    catch (e) { setError(e.message); }
    setBusy(false);
  };
  useEffect(() => { begin(); return () => { stopRec.current?.(); globalThis.speechSynthesis?.cancel(); }; }, [s.id]);
  useEffect(() => { log.current?.scrollTo({top: log.current.scrollHeight, behavior: 'smooth'}); }, [msgs.length, busy]);
  // Keyboard only: after a reply (or at the start) the cursor goes back to the reply box, and at the end to the result.
  useEffect(() => { if (busy || !refocus.current) return;
    // Only when the cursor is free (nothing focused, or already in the reply form): a learner who tabbed to a key word keeps their place.
    const at = document.activeElement; if (at && at !== document.body && !at.closest?.('.chat-input')) { refocus.current = false; return; }
    if (summary) { summaryRef.current?.focus({preventScroll: true}); refocus.current = false; } else if (state) { inputRef.current?.focus({preventScroll: true}); refocus.current = false; } }, [busy, summary, state]);
  // Esc stops the voice and the microphone (WCAG 1.4.2: the learner can always stop audio from the keyboard).
  const quiet = () => { stopRec.current?.(); globalThis.speechSynthesis?.cancel(); };
  useEffect(() => { const k = e => { if (e.key === 'Escape') quiet(); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, []);

  const send = async text => {
    const reply = String(text ?? input).trim();
    if (!reply || busy || !state || summary) return;
    setInput(''); refocus.current = true; setMsgs(m => [...m, {who: 'learner', text: reply}]); setBusy(true); setError('');
    try {
      await new Promise(r => setTimeout(r, 450)); // a short "typing" beat so the reply feels like a person
      const d = await platform.turn(s.id, state, reply);
      setState(d); setHint(d.hint); setSuggest(d.suggestions || []); setFeedback(d.feedback || []);
      const last = d.transcript[d.transcript.length - 1];
      setMood(last.mood || mood);
      if (!d.matched) { setShake(true); setTimeout(() => setShake(false), 500); }
      setMsgs(m => [...m, {who: 'partner', text: d.reply, mood: last.mood, matched: d.matched}]);
      talk(d.reply);
      if (d.summary) {
        setSummary(d.summary);
        if (d.summary.stars >= 2) confetti({count: 90 + d.summary.stars * 40});
        award?.({id: `situation-${s.id}`.slice(0, 40), title: s.title, date: new Date().toISOString(), words: d.summary.unusedVocabulary.slice(0, 6), summary: `${d.summary.stars} stars · ${d.summary.goalsMet}/${d.summary.goalsTotal} goals`, metrics: {score: d.summary.score, stars: d.summary.stars, engine: 'situations', turns: d.summary.turns}});
        if (challenge?.kind === 'situation' && (!challenge.situationId || challenge.situationId === s.id) && d.summary.stars >= (challenge.minStars || 2)) onChallengeDone?.(d.summary.score);
      }
    } catch (e) { setError(e.message); setMsgs(m => m.slice(0, -1)); setInput(reply); }
    setBusy(false);
  };
  const mic = () => {
    if (listening) { stopRec.current?.(); return; }
    const stop = recognise({accent: voice.accent || 'en-US', onInterim: setInput, onFinal: t => { if (t) send(t); }, onEnd: () => setListening(false)});
    if (!stop) { setError('Speech recognition is not available here. Type your reply instead.'); return; }
    stopRec.current = stop; setListening(true);
  };
  const goalsDone = new Set(state?.goals || []);

  const lastPartner = [...msgs].reverse().find(m => m.who === 'partner');
  return <div className="page scene">
    <div className="scene-head s3-rise">
      <button className="s3-btn ghost" onClick={back}><Icons.ArrowLeft size={16}/> All situations</button>
      <div><span className="s3-eyebrow">{s.category || 'Situation'} · {s.level}</span><h2>{s.title}</h2><p className="s3-muted"><Icons.MapPin size={14}/> {s.place}</p></div>
      <button className="s3-btn ghost" onClick={() => { setMuted(!muted); globalThis.speechSynthesis?.cancel(); }} aria-label="Voice" aria-pressed={!muted}>{muted ? <Icons.VolumeX size={16}/> : <Icons.Volume2 size={16}/>} {muted ? 'Voice off' : 'Voice on'}</button>
      <div className="s3-row scene-caption-tools" role="group" aria-label="Captions">
        <button className="s3-btn ghost" aria-label="Captions" aria-pressed={caps.on} onClick={() => setCapsSaved({...caps, on: !caps.on})}>Captions: {caps.on ? 'on' : 'off'}</button>
        <button className="s3-btn ghost" aria-pressed={caps.large} disabled={!caps.on} onClick={() => setCapsSaved({...caps, large: !caps.large})}>Large text</button>
      </div>
    </div>
    <div className="scene-grid">
      <section className="s3-card scene-chat s3-rise">
        <div className="partner-bar">
          <span className={'partner-face mood-' + mood} key={mood}>{MOOD_FACE[mood] || '🙂'}</span>
          <div><b>{s.partner?.name}</b><small className="s3-muted">{s.partner?.role} · feeling {mood}</small></div>
          <span className="you-are">You are: <b>{s.learnerRole || 'Yourself'}</b></span>
        </div>
        {caps.on && <div className={'scene-caption' + (caps.large ? ' large' : '')} data-testid="scene-caption" aria-hidden="true">{lastPartner ? <><b>{s.partner?.name}:</b> {lastPartner.text}</> : <span className="s3-muted">The captions of what {s.partner?.name || 'your partner'} says appear here.</span>}</div>}
        <div className="chat-log" ref={log} role="log" aria-label="Conversation" aria-live="polite" tabIndex={0}>
          {msgs.map((m, i) => <div key={i} className={'bubble ' + m.who + (m.matched ? ' matched' : '')}>
            {m.who === 'partner' && <button className="say-again" onClick={() => speak(m.text, {rate: voice.ttsRate || .95, accent: voice.accent || 'en-US'})} aria-label="Hear again"><Icons.Volume2 size={14}/></button>}
            <span><span className="s3-sr">{m.who === 'partner' ? `${s.partner?.name || 'Partner'} says: ` : 'You said: '}</span>{m.text}</span>
            {m.matched && <small className="intent"><Icons.Check size={12}/> {m.matched.label}</small>}
          </div>)}
          {busy && msgs.length > 0 && !summary && <div className="bubble partner"><span className="s3-typing" aria-hidden="true"><i/><i/><i/></span></div>}
        </div>
        {hint && !summary && <div className="scene-hint s3-pop"><Icons.Lightbulb size={16}/> {hint}</div>}
        {feedback.length > 0 && !summary && <div className="scene-feedback s3-fade">{feedback.map(f => <span key={f} className="s3-chip">{f}</span>)}</div>}
        {!summary && config.showSuggestions !== false && suggest.length > 0 && <div className="s3-row suggestions" role="group" aria-label="Ideas for your reply">{suggest.map(x => <button type="button" key={x} className="s3-chip ghost-chip" onClick={() => { setInput(x); inputRef.current?.focus(); }}>💡 {x}</button>)}</div>}
        {error && <p className="s3-error" role="alert">{error}</p>}
        {summary ? <Summary summary={summary} s={s} again={begin} back={back} headingRef={summaryRef}/> :
          <form className={'chat-input ' + (shake ? 's3-shake' : '')} onSubmit={e => { e.preventDefault(); send(); }}>
            {sup.stt && <button type="button" className={'s3-btn round ' + (listening ? 'rec' : 'ghost')} onClick={mic} aria-pressed={listening} aria-label="Speak your reply">{listening ? <Icons.Square size={20}/> : <Icons.Mic size={22}/>}</button>}
            <input ref={inputRef} value={input} onChange={e => setInput(e.target.value)} placeholder={listening ? 'Listening…' : 'Type or say your reply in English…'} aria-label="Your reply" maxLength={500} disabled={busy && !msgs.length}/>
            <button className="s3-btn" aria-label="Send reply" disabled={!input.trim() || busy}><Icons.Send size={18}/></button>
          </form>}
      </section>
      <aside className="s3-card scene-side s3-rise">
        <h3><Icons.Target size={18}/> Your goals</h3>
        <ul className="goal-list">{s.goals.map(g => <li key={g.id} className={goalsDone.has(g.id) ? 'done' : ''}><span className="tick" aria-hidden="true">{goalsDone.has(g.id) ? <Icons.Check size={14}/> : null}</span><span className="s3-sr">{goalsDone.has(g.id) ? 'Done: ' : 'To do: '}</span>{g.label}</li>)}</ul>
        <div className="goal-progress" role="progressbar" aria-label="Goals reached" aria-valuemin={0} aria-valuemax={s.goals.length} aria-valuenow={goalsDone.size}><i style={{width: (goalsDone.size / s.goals.length * 100) + '%'}}/></div>
        <h3><Icons.BookMarked size={18}/> Key words</h3>
        <div className="s3-row">{(s.vocabulary || []).map(v => <button key={v} className={'s3-chip ' + ((state?.vocabularyUsed || []).includes(v) ? 'on' : '')} onClick={() => speak(v, {rate: .8, accent: voice.accent || 'en-US'})}>{v}{(state?.vocabularyUsed || []).includes(v) && <span className="s3-sr"> (used)</span>}</button>)}</div>
        <div className="xp-live"><Icons.Zap size={18}/> <b><CountUp value={state?.xp || 0}/></b> XP in this scene</div>
        <p className="s3-muted small">Turn {state?.turn || 0} of {config.maxTurns || 12}. Polite words and questions earn extra points. Press Esc to stop the voice or the microphone.</p>
      </aside>
    </div>
  </div>;
}

function Summary({summary, s, again, back, headingRef}) {
  return <div className="scene-summary s3-pop">
    <div className="stars" aria-label={`${summary.stars} of 3 stars`}>{[1, 2, 3].map(i => <Icons.Star key={i} size={40} className={i <= summary.stars ? 'lit' : ''} style={{animationDelay: i * .18 + 's'}}/>)}</div>
    <h3 ref={headingRef} tabIndex={-1}>{summary.status === 'success' ? 'Scene complete!' : 'Good effort. Try it once more.'}</h3>
    <div className="summary-stats"><span><b><CountUp value={summary.score}/></b> score</span><span><b>{summary.goalsMet}/{summary.goalsTotal}</b> goals</span><span><b><CountUp value={summary.xp}/></b> XP</span><span><b>{summary.turns}</b> turns</span></div>
    {summary.missing.length > 0 && <p className="s3-muted">Next time: {summary.missing.join(', ')}.</p>}
    {summary.unusedVocabulary.length > 0 && <p className="s3-muted">Words to try: {summary.unusedVocabulary.join(', ')} (added to your review).</p>}
    <div className="s3-row"><button className="s3-btn" onClick={again}><Icons.RotateCcw size={16}/> Play again</button><button className="s3-btn ghost" onClick={back}>Choose another situation</button></div>
  </div>;
}
