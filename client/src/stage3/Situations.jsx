// Stage 3 Situations: a gallery of branching role-plays and the live scene player (chat, voice, goals, hints, stars).
import {Tappable} from '../dict/Tappable.jsx';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {ArrowLeft,ArrowRight,Award,BookMarked,BriefcaseBusiness,Building2,Check,Clock3,Coffee,Compass,House,Lightbulb,LockKeyhole,MapPin,MapPinned,MessageCircle,MessagesSquare,Mic,Plane,PlugZap,RotateCcw,Send,ShieldCheck,Sparkles,Square,Star,Target,Users,UsersRound,Volume2,VolumeX,Zap} from 'lucide-react';
const Icons = {ArrowLeft,ArrowRight,Award,BookMarked,BriefcaseBusiness,Building2,Check,Clock3,Coffee,Compass,House,Lightbulb,LockKeyhole,MapPin,MapPinned,MessageCircle,MessagesSquare,Mic,Plane,PlugZap,RotateCcw,Send,ShieldCheck,Sparkles,Square,Star,Target,Users,UsersRound,Volume2,VolumeX,Zap};
import {platform, speak, recognise, speechSupport} from './platform.js';
import {confetti, CountUp} from './motion.jsx';
import {readCaps, saveCaps} from './captions.js';
import './stage3.css';
import {SayItHelp, Opening, Feeling, MapBar, MapTag, useSceneMap} from './ScenePlus.jsx';
import {ArHelp, ArHelpToggle, AR_HELP} from '../arHelp.jsx';
import {Again, NoteCard} from '../retry/Again.jsx';
import {suggestion, taskKey} from '../retry/again.js';
import {t} from '../i18n/index.js';

const Icon = ({name, size = 20}) => { const C = Icons[name] || Icons.MessagesSquare; return <C size={size}/>; };
const MOOD_FACE = {cheerful: '😊', happy: '😄', friendly: '🙂', professional: '🧑‍💼', calm: '😌', helpful: '🙂', concerned: '😟', apologetic: '😔', busy: '😅', curious: '🤔', surprised: '😮', determined: '😤', relaxed: '😎', scripted: '🎧', conciliatory: '🤝',
  angry: '😠', furious: '😡', annoyed: '😒', tense: '😐', worried: '😟', sorry: '😔', hopeful: '🙂', unsure: '🤨', kind: '😊', pleased: '😌', waiting: '🙂', joking: '😄'};
const LEVELS = ['All', 'A1', 'A2', 'B1', 'B2', 'C1'];

export default function Situations({config = {}, voice = {}, situations = [], award, challenge, onChallengeDone, initial, locked, onLocked}) {
  const [level, setLevel] = useState('All'), [cat, setCat] = useState('All'), [open, setOpen] = useState(null), [ready, setReady] = useState(null);
  const map = useSceneMap(!!config.plus, open?.id || '');
  useEffect(() => { if (initial) { const s = situations.find(x => x.id === initial); if (s) setOpen(s); } }, [initial, situations.length]);
  const cats = useMemo(() => ['All', ...new Set(situations.map(s => s.category || 'Custom'))], [situations]);
  if (config.enabled === false) return <div className="page"><div className="s3-card s3-off"><Icons.MessagesSquare size={34}/><h2>{t('situations.situations.1')}</h2><p>{t('situations.situations.2')}</p></div></div>;
  if (open && config.plus && open.opening && ready !== open.id) return <div className="page scene"><button className="s3-btn ghost" onClick={() => setOpen(null)}><Icons.ArrowLeft size={16}/>{' '}{t('situations.sceneplayer.3')}</button><Opening s={open} accent={open.partner?.accent || voice.accent || 'en-US'} start={() => setReady(open.id)}/></div>;
  if (open) return <ScenePlayer s={open} config={config} voice={voice} award={award} challenge={challenge} onChallengeDone={onChallengeDone} back={() => { setOpen(null); setReady(null); }}/>;
  const list = situations.filter(s => (level === 'All' || s.level === level) && (cat === 'All' || (s.category || 'Custom') === cat));
  return <div className="page situations">
    <header className="s3-hero s3-rise">
      <div><span className="s3-eyebrow">{t('situations.situations.3')}</span><h1>{t('situations.situations.4')}{' '}<span className="s3-gradient-text">{t('situations.situations.5')}</span></h1><p className="s3-muted">{t('situations.situations.6')}</p><ArHelpToggle/><ArHelp>{AR_HELP.situations}</ArHelp></div>
      <div className="s3-hero-orb s3-float" aria-hidden="true"><Icons.MessagesSquare size={44}/><span/><span/><span/></div>
    </header>
    <MapBar map={map}/>
    <div className="s3-filters s3-rise">
      <div className="s3-row" role="group" aria-label={t('situations.situations.7')}>{LEVELS.map(l => <button key={l} className={'s3-chip ' + (level === l ? 'on' : '')} aria-pressed={level === l} onClick={() => setLevel(l)}>{l}</button>)}</div>
      <div className="s3-row" role="group" aria-label={t('situations.situations.8')}>{cats.map(c => <button key={c} className={'s3-chip ' + (cat === c ? 'on' : '')} aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}</div>
    </div>
    <div className="s3-grid three s3-stagger situation-grid" key={level + cat}>
      {list.map(s => <button key={s.id} className={'s3-card s3-lift situation-card c-' + (s.color || 'mint')} onClick={() => locked?.(s.id) ? onLocked?.() : setOpen(s)} data-locked={locked?.(s.id) ? 'true' : undefined}>{locked?.(s.id) && <span className="cx-lock s3-lock"><Icons.LockKeyhole size={12}/>{' '}{t('course.lock.label')}</span>}
        {challenge?.kind === 'situation' && challenge.situationId === s.id && <span className="s3-challenge-tag"><Icons.Sparkles size={13}/>{' '}{t('situations.situations.9')}</span>}
        <div className="sc-top"><span className="sc-icon"><Icon name={s.icon}/></span><span className="s3-chip">{s.level}</span></div>
        <h3>{s.title}</h3><MapTag map={map} id={s.id}/><p className="s3-muted">{s.goal}</p>
        <div className="sc-meta"><span><Icons.MapPin size={14}/> {s.place}</span><span><Icons.Clock3 size={14}/> {s.minutes || 6}{' '}{t('situations.situations.10')}</span></div>
        <div className="sc-partner"><span className="face">{MOOD_FACE[s.partner?.mood] || '🙂'}</span><span>{s.partner?.name} · {s.partner?.role}</span><Icons.ArrowRight size={16}/></div>
      </button>)}
      {!list.length && <p className="s3-muted">{t('situations.situations.11')}</p>}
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
  // Step 2.1: the partner's own accent, the help of this step, and whether any help was used since the last reply.
  const plus = !!config.plus, accent = s.partner?.accent || voice.accent || 'en-US', [help, setHelp] = useState(null), helped = useRef(false), quietTurns = useRef(0), [whisperOff, setWhisperOff] = useState(true);
  // Step 2.4 and 2.6: the mistake note of the last reply, and the two tries of this scene side by side.
  const [note, setNote] = useState(null), lastNote = useRef(null), hints = useRef(0), from = useRef(0), first = useRef(null), [second, setSecond] = useState(null);
  const talk = text => { if (!muted && config.voiceReplies !== false && voice.enabled !== false) speak(text, {rate: voice.ttsRate || .95, accent}); };
  const begin = async () => {
    refocus.current = true; setBusy(true); setSummary(null); setFeedback([]); setHint(null); setError('');
    try { const d = await platform.start(s.id); setState(d.waits ? {...d.state, waits: true} : d.state); setMsgs([{who: 'partner', text: d.reply, mood: d.state.transcript[0].mood}]); setSuggest(d.suggestions || []); setHelp(d.help || null); setWhisperOff(d.whisperOff !== false); helped.current = false; quietTurns.current = 0; setNote(null); lastNote.current = null; hints.current = 0; from.current = Date.now(); setSecond(null); }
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

  const send = async (text, silent = false) => {
    const reply = silent ? '' : String(text ?? input).trim();
    if ((!reply && !silent) || busy || !state || summary) return;
    if (silent) quietTurns.current++; else quietTurns.current = 0;
    setInput(''); refocus.current = true; if (!silent) setMsgs(m => [...m, {who: 'learner', text: reply}]); setBusy(true); setError('');
    try {
      await new Promise(r => setTimeout(r, 450)); // a short "typing" beat so the reply feels like a person
      const d = await platform.turn(s.id, state, reply, plus ? {silent, helped: helped.current} : undefined);
      if (helped.current) hints.current++; helped.current = false; setHelp(d.help || null); setNote(d.note || null); if (d.note) lastNote.current = d.note;
      setState(d); setHint(d.hint); setSuggest(d.suggestions || []); setFeedback(d.feedback || []);
      const last = d.transcript[d.transcript.length - 1];
      setMood(last.mood || mood);
      if (!d.matched && !silent) { setShake(true); setTimeout(() => setShake(false), 500); }
      setMsgs(m => [...m, {who: 'partner', text: d.reply, mood: last.mood, matched: d.matched}]);
      talk(d.reply);
      if (d.summary) {
        setSummary({...d.summary, tip: suggestion({missing: d.summary.missing, note: lastNote.current, unused: d.summary.unusedVocabulary})});
        const tried = {score: d.summary.score, goals: d.summary.goalsMet, hints: hints.current, seconds: Math.round((Date.now() - from.current) / 1000)}, attempt = first.current ? 2 : 1;
        if (first.current) setSecond(tried); else first.current = tried;
        if (d.summary.stars >= 2) confetti({count: 90 + d.summary.stars * 40});
        award?.({id: `situation-${s.id}`.slice(0, 40), title: s.title, date: new Date().toISOString(), words: d.summary.unusedVocabulary.slice(0, 6), summary: t('situations.sceneplayer.1', {v0: d.summary.stars, v1: d.summary.goalsMet, v2: d.summary.goalsTotal}), metrics: {score: d.summary.score, stars: d.summary.stars, engine: 'situations', turns: d.summary.turns, task: taskKey('situation', s.id), attempt, seconds: tried.seconds, ...(attempt === 2 ? {first: first.current.score} : {})}});
        if (challenge?.kind === 'situation' && (!challenge.situationId || challenge.situationId === s.id) && d.summary.stars >= (challenge.minStars || 2)) onChallengeDone?.(d.summary.score);
      }
    } catch (e) { setError(e.message); if (!silent) setMsgs(m => m.slice(0, -1)); setInput(reply); }
    setBusy(false);
  };
  // After 6 quiet seconds: a soft whisper of the first two words. It stops after three scenes done alone (the server counts).
  useEffect(() => {
    if (!plus || busy || summary || input || listening || muted || whisperOff || !help?.whisper) return;
    const id = setTimeout(() => speak(help.whisper, {rate: .8, accent, volume: .35}), 6000);
    return () => clearTimeout(id);
  }, [plus, busy, summary, input, listening, muted, whisperOff, help]);
  // A step where the partner loses patience: 20 quiet seconds are one silent turn, at most two in a row.
  useEffect(() => {
    if (!plus || busy || summary || input || listening || !state?.waits || quietTurns.current >= 2) return;
    const id = setTimeout(() => { if (!document.hidden) send('', true); }, 20000);
    return () => clearTimeout(id);
  }, [plus, busy, summary, input, listening, state]);
  const mic = () => {
    if (listening) { stopRec.current?.(); return; }
    let heard = false;
    const stop = recognise({accent: voice.accent || 'en-US', onInterim: x => { heard = heard || !!x; setInput(x); }, onFinal: x => { if (x) { heard = true; send(x); } }, onEnd: () => { setListening(false); if (plus && !heard && stopRec.current && quietTurns.current < 2) send('', true); }});
    if (!stop) { setError(t('situations.sceneplayer.2')); return; }
    stopRec.current = stop; setListening(true);
  };
  const goalsDone = new Set(state?.goals || []);

  const lastPartner = [...msgs].reverse().find(m => m.who === 'partner');
  return <div className="page scene">
    <div className="scene-head s3-rise">
      <button className="s3-btn ghost" onClick={back}><Icons.ArrowLeft size={16}/>{' '}{t('situations.sceneplayer.3')}</button>
      <div><span className="s3-eyebrow">{s.category || 'Situation'} · {s.level}</span><h2>{s.title}</h2><p className="s3-muted"><Icons.MapPin size={14}/> {s.place}</p></div>
      <button className="s3-btn ghost" onClick={() => { setMuted(!muted); globalThis.speechSynthesis?.cancel(); }} aria-label={t('situations.sceneplayer.4')} aria-pressed={!muted}>{muted ? <Icons.VolumeX size={16}/> : <Icons.Volume2 size={16}/>}{' '}{t('situations.sceneplayer.4')}</button>
      <div className="s3-row scene-caption-tools" role="group" aria-label={t('situations.sceneplayer.5')}>
        <button className="s3-btn ghost" aria-label={t('situations.sceneplayer.5')} aria-pressed={caps.on} onClick={() => setCapsSaved({...caps, on: !caps.on})}>{t('situations.sceneplayer.5')}{' '}<span aria-hidden="true">{caps.on ? '✓' : '○'}</span></button>
        <button className="s3-btn ghost" aria-pressed={caps.large} disabled={!caps.on} onClick={() => setCapsSaved({...caps, large: !caps.large})}>{t('situations.sceneplayer.6')}</button>
      </div>
    </div>
    <div className="scene-grid">
      <section className="s3-card scene-chat s3-rise">
        <div className="partner-bar">
          <span className={'partner-face mood-' + mood} key={mood}>{MOOD_FACE[mood] || '🙂'}</span>
          <div><b>{s.partner?.name}</b><small className="s3-muted">{s.partner?.role}{' '}{t('situations.sceneplayer.7')}{' '}{mood}</small></div>
          <span className="you-are">{t('situations.sceneplayer.8')}{' '}<b>{s.learnerRole || 'Yourself'}</b></span>
        </div>
        {caps.on && <div className={'scene-caption' + (caps.large ? ' large' : '')} data-testid="scene-caption" aria-hidden="true">{lastPartner ? <><b>{s.partner?.name}:</b> {lastPartner.text}</> : <span className="s3-muted">{t('situations.sceneplayer.9')}{' '}{s.partner?.name || 'your partner'}{' '}{t('situations.sceneplayer.10')}</span>}</div>}
        <div className="chat-log" ref={log} role="log" aria-label={t('situations.sceneplayer.11')} aria-live="polite" tabIndex={0}>
          {msgs.map((m, i) => <div key={i} className={'bubble ' + m.who + (m.matched ? ' matched' : '')}>
            {m.who === 'partner' && <button className="say-again" onClick={() => speak(m.text, {rate: voice.ttsRate || .95, accent})} aria-label={t('situations.sceneplayer.12')}><Icons.Volume2 size={14}/></button>}
            <span><span className="s3-sr">{m.who === 'partner' ? t('situations.sceneplayer.13', {v0: s.partner?.name || 'Partner'}) : t('situations.sceneplayer.14')}</span>{m.who === 'partner' ? <Tappable text={m.text} say={(w, r) => speak(w, {rate: r, accent: voice.accent || 'en-US'})}/> : m.text}</span>
            {m.matched && <small className="intent"><Icons.Check size={12}/> {m.matched.label}</small>}
          </div>)}
          {busy && msgs.length > 0 && !summary && <div className="bubble partner"><span className="s3-typing" aria-hidden="true"><i/><i/><i/></span></div>}
        </div>
        {hint && !summary && <div className="scene-hint s3-pop"><Icons.Lightbulb size={16}/> {hint}</div>}
        {plus && !summary && !busy && <SayItHelp help={help} accent={accent} onOpen={() => { helped.current = true; }} onUse={x => { setInput(x); inputRef.current?.focus(); }}/>}
        {!summary && <NoteCard note={note}/>}
        {feedback.length > 0 && !summary && <div className="scene-feedback s3-fade">{feedback.map(f => <span key={f} className="s3-chip">{f}</span>)}</div>}
        {!summary && config.showSuggestions !== false && suggest.length > 0 && <div className="s3-row suggestions" role="group" aria-label={t('situations.sceneplayer.15')}>{suggest.map(x => <button type="button" key={x} className="s3-chip ghost-chip" onClick={() => { helped.current = true; setInput(x); inputRef.current?.focus(); }}>💡 {x}</button>)}</div>}
        {error && <p className="s3-error" role="alert">{error}</p>}
        {summary ? <Summary summary={summary} first={first.current} second={second} retry={!!config.again} s={s} again={begin} back={back} headingRef={summaryRef}/> :
          <form className={'chat-input ' + (shake ? 's3-shake' : '')} onSubmit={e => { e.preventDefault(); send(); }}>
            {sup.stt && <button type="button" className={'s3-btn round ' + (listening ? 'rec' : 'ghost')} onClick={mic} aria-pressed={listening} aria-label={t('situations.sceneplayer.16')}>{listening ? <Icons.Square size={20}/> : <Icons.Mic size={22}/>}</button>}
            <input ref={inputRef} value={input} onChange={e => setInput(e.target.value)} placeholder={listening ? 'Listening…' : t('situations.sceneplayer.17')} aria-label={t('situations.sceneplayer.18')} maxLength={500} disabled={busy && !msgs.length}/>
            <button className="s3-btn" aria-label={t('situations.sceneplayer.19')} disabled={!input.trim() || busy}><Icons.Send size={18}/></button>
          </form>}
      </section>
      <aside className="s3-card scene-side s3-rise">
        <h3><Icons.Target size={18}/>{' '}{t('situations.sceneplayer.20')}</h3>
        <ul className="goal-list">{s.goals.map(g => <li key={g.id} className={goalsDone.has(g.id) ? 'done' : ''}><span className="tick" aria-hidden="true">{goalsDone.has(g.id) ? <Icons.Check size={14}/> : null}</span><span className="s3-sr">{goalsDone.has(g.id) ? 'Done: ' : 'To do: '}</span>{g.label}</li>)}</ul>
        <div className="goal-progress" role="progressbar" aria-label={t('situations.sceneplayer.21')} aria-valuemin={0} aria-valuemax={s.goals.length} aria-valuenow={goalsDone.size}><i style={{width: (goalsDone.size / s.goals.length * 100) + '%'}}/></div>
        <h3><Icons.BookMarked size={18}/>{' '}{t('situations.sceneplayer.22')}</h3>
        <div className="s3-row">{(s.vocabulary || []).map(v => <button key={v} className={'s3-chip ' + ((state?.vocabularyUsed || []).includes(v) ? 'on' : '')} onClick={() => speak(v, {rate: .8, accent: voice.accent || 'en-US'})}>{v}{(state?.vocabularyUsed || []).includes(v) && <span className="s3-sr">{' '}{t('situations.sceneplayer.23')}</span>}</button>)}</div>
        <div className="xp-live"><Icons.Zap size={18}/> <b><CountUp value={state?.xp || 0}/></b>{' '}{t('situations.sceneplayer.24')}</div>
        <p className="s3-muted small">{t('situations.sceneplayer.25')}{' '}{state?.turn || 0}{' '}{t('situations.sceneplayer.26')}{' '}{config.maxTurns || 12}{t('situations.sceneplayer.27')}</p>
      </aside>
    </div>
  </div>;
}

function Summary({summary, first, second, retry, s, again, back, headingRef}) {
  return <div className="scene-summary s3-pop">
    <div className="stars" aria-label={t('situations.summary.1', {v0: summary.stars})}>{[1, 2, 3].map(i => <Icons.Star key={i} size={40} className={i <= summary.stars ? 'lit' : ''} style={{animationDelay: i * .18 + 's'}}/>)}</div>
    <h3 ref={headingRef} tabIndex={-1}>{summary.status === 'success' ? t('situations.summary.2') : t('situations.summary.3')}</h3>
    <div className="summary-stats"><span><b><CountUp value={summary.score}/></b>{' '}{t('situations.summary.4')}</span><span><b>{summary.goalsMet}/{summary.goalsTotal}</b>{' '}{t('situations.summary.5')}</span><span><b><CountUp value={summary.xp}/></b>{' '}{t('situations.summary.6')}</span><span><b>{summary.turns}</b>{' '}{t('situations.summary.7')}</span></div>
    {summary.takeaway && <p className="sp-line"><small className="s3-muted">{t('situations.plus.25')}</small><br/>{summary.takeaway}</p>}
    <Feeling play={summary.play}/>
    {summary.missing.length > 0 && <p className="s3-muted">{t('situations.summary.8')}{' '}{summary.missing.join(', ')}.</p>}
    {summary.unusedVocabulary.length > 0 && <p className="s3-muted">{t('situations.summary.9')}{' '}{summary.unusedVocabulary.join(', ')}{' '}{t('situations.summary.10')}</p>}
    {retry && <Again tip={summary.tip} first={first} second={second} onAgain={again}/>}
    <div className="s3-row"><button className={'s3-btn' + (retry ? ' ghost' : '')} onClick={again}><Icons.RotateCcw size={16}/>{' '}{t('situations.summary.11')}</button><button className="s3-btn ghost" onClick={back}>{t('situations.summary.12')}</button></div>
  </div>;
}
