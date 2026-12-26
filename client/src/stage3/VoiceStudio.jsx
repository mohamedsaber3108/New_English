// Stage 3 Voice Studio: listen, repeat, shadow, and listen-and-type, scored word by word by the pronunciation engine.
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AudioLines, Ear, Gauge, Headphones, Mic, MicOff, Play, RotateCcw, Snail, Sparkles, Square, Volume2, Wand2} from 'lucide-react';
import {platform, speak, recognise, micMeter, speechSupport} from './platform.js';
import {Ring, CountUp, confetti} from './motion.jsx';
import './stage3.css';
import {ArHelp, ArHelpToggle, AR_HELP} from '../arHelp.jsx';
import {focusSentences, ipaFor, cleanSounds} from '../../../server/stage3/soundlib.js';
import {capturePitch} from './pitch.js';
import PitchOverlay from './PitchOverlay.jsx';
import {Again} from '../retry/Again.jsx';
import {taskKey} from '../retry/again.js';
import {t} from '../i18n/index.js';

export const SENTENCE_LIBRARY = {
  Everyday: [['A1', 'Could I have a glass of water, please?'], ['A1', 'What time does the shop open?'], ['A2', 'I am looking for the nearest pharmacy.'], ['A2', 'Would you mind speaking a little slower?'], ['B1', 'I have been living here for about three years.']],
  Travel: [['A2', 'I would like to check in for my flight.'], ['A2', 'Is breakfast included in the price?'], ['B1', 'Could you tell me how to get to the city centre?'], ['B1', 'My luggage did not arrive with the flight.'], ['B2', 'I was wondering whether I could change my seat.']],
  Work: [['B1', 'Let me share my screen so everyone can see.'], ['B1', 'I will send you the report by Friday afternoon.'], ['B2', 'I see your point, but I have a different view.'], ['B2', 'Could we schedule a follow-up meeting next week?'], ['C1', 'Our priority is to deliver quality without missing the deadline.']],
  'Tricky sounds': [['A2', 'Three thin thieves thought a thousand thoughts.'], ['B1', 'She sells seashells by the seashore.'], ['B1', 'Very well, we will wait for the weather.'], ['B2', 'The thirty-third birthday was on Thursday.'], ['B2', 'Peter prepared a perfect pitch for the project.']],
};

const MODES = [{id: 'repeat', label: t('voice.modes.1'), icon: Mic}, {id: 'shadow', label: 'Shadowing', icon: Headphones}, {id: 'dictation', label: t('voice.modes.2'), icon: Ear}];
const tone = s => s === 'ok' ? 'ok' : s === 'close' ? 'close' : s === 'missed' ? 'missed' : 'extra';

export default function VoiceStudio({config = {}, again, award, challenge, onChallengeDone}) {
  const support = useMemo(speechSupport, []);
  const accent = config.accent || 'en-US', rate = config.ttsRate || .95, slow = config.slowRate || .7;
  const [mode, setMode] = useState('repeat'), [cat, setCat] = useState('Everyday'), [target, setTarget] = useState(challenge?.kind === 'speak' || challenge?.kind === 'listen' ? challenge.target : SENTENCE_LIBRARY.Everyday[0][1]);
  const [custom, setCustom] = useState(''), [speaking, setSpeaking] = useState(-1), [recording, setRecording] = useState(false), [interim, setInterim] = useState('');
  const [levels, setLevels] = useState(Array(24).fill(.2)), [result, setResult] = useState(null), [busy, setBusy] = useState(false), [typed, setTyped] = useState(''), [history, setHistory] = useState([]), [error, setError] = useState('');
  const stopRec = useRef(null), stopMeter = useRef(null), pitchStop = useRef(null), startedAt = useRef(0);
  const mounted = useRef(true), sessionId = useRef(0), starting = useRef(false);
  // Upgrades 12 and 13: the learner's weak sounds (signed in) and sentences that practise them.
  const [weak, setWeak] = useState(null), [soundsTick, setSoundsTick] = useState(0);
  const [pitch, setPitch] = useState(null);
  useEffect(() => { let live = true; platform.mySounds?.().then(d => { if (live) setWeak(d); }).catch(() => {}); return () => { live = false; }; }, [soundsTick]);
  const forYou = focusSentences((weak?.sounds || []).map(s => s.id));
  const words = target.split(/\s+/), tries = useRef(null), [second, setSecond] = useState(null); // step 2.4: the first and the last try of this sentence
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; sessionId.current++; stopRec.current?.(); stopMeter.current?.(); pitchStop.current?.stop(); globalThis.speechSynthesis?.cancel(); }; }, []);
  useEffect(() => { tries.current = null; setSecond(null); sessionId.current++; setResult(null); setInterim(''); setTyped(''); setPitch(null); pitchStop.current?.stop(); pitchStop.current = null; stopMeter.current?.(); stopMeter.current = null; setLevels(Array(24).fill(.2)); }, [target, mode]);
  if (config.enabled === false) return <div className="page"><div className="s3-card s3-off"><AudioLines size={34}/><h2>{t('voice.voicestudio.1')}</h2><p>{t('voice.voicestudio.2')}</p></div></div>;

  // map a character index from the speech engine to the word being spoken (for the karaoke highlight)
  const wordAt = idx => { let n = 0; for (let i = 0; i < words.length; i++) { if (idx < n + words[i].length + 1) return i; n += words[i].length + 1; } return -1; };
  const play = (r = rate, then) => { setError(''); const okTts = speak(target, {rate: r, accent, onBoundary: i => setSpeaking(wordAt(i)), onEnd: () => { setSpeaking(-1); then?.(); }}); if (!okTts) setError(t('voice.voicestudio.3')); };

  const score = async (transcript, confidence = null) => {
    setBusy(true);
    try {
      const r = await platform.score({target, transcript, durationMs: Date.now() - startedAt.current, confidence});
      setResult(r); const tried = {score: r.score, seconds: (Date.now() - startedAt.current) / 1000}; setSecond(tries.current ? tried : null); 
      setHistory(h => [{score: r.score, at: Date.now()}, ...h].slice(0, 12));
      // Every scored attempt, passed or not, adds its sounds to the learner's history; then the history is read again.
      const named = cleanSounds((r.sounds || []).map(x => x.id));
      if (named.length) platform.recordSounds?.(named).then(() => setSoundsTick(t => t + 1));
      if (r.score >= 90) confetti({count: 160});
      if (r.passed) {
        award?.({id: 'pronunciation', title: mode === 'dictation' ? t('voice.voicestudio.4') : mode === 'shadow' ? t('voice.voicestudio.5') : t('voice.voicestudio.6'), date: new Date().toISOString(), words: r.words.filter(w => w.status === 'missed').map(w => w.word).filter(w => w.length > 3).slice(0, 5), summary: t('voice.voicestudio.7', {v0: r.score, v1: target.slice(0, 80)}), metrics: {score: r.score, engine: 'voice', mode, task: taskKey('voice', target), attempt: tries.current ? 2 : 1, ...(tries.current ? {first: tries.current.score} : {})}});
        if (challenge && (challenge.kind === 'speak' || challenge.kind === 'listen') && challenge.target === target && r.score >= (challenge.passScore || 70)) onChallengeDone?.(r.score);
      }
      tries.current ||= tried;
    } catch (e) { setError(e.message); }
    setBusy(false);
  };

  const finishPitch = async session => {
    const cap = pitchStop.current; pitchStop.current = null;
    if (!cap) return;
    const p = await cap.stop();
    if (mounted.current && (session === undefined || session === sessionId.current)) setPitch(p);
  };
  const record = async () => {
    if (recording) { stopRec.current?.(); finishPitch(sessionId.current); return; }
    if (starting.current) return; // a start is already awaiting microphone permission or setup
    setError(''); setResult(null); setInterim('');
    if (!support.stt) { setError(t('voice.voicestudio.8')); return; }
    starting.current = true;
    const session = sessionId.current;
    try {
      startedAt.current = Date.now();
      const meter = await micMeter(setLevels);
      if (!mounted.current || session !== sessionId.current) { meter?.(); return; }
      stopMeter.current = meter;
      // C11: shadowing also records the pitch contour locally, for the overlay. It is never uploaded.
      if (mode === 'shadow') {
        setPitch(null);
        const cap = await capturePitch();
        if (!mounted.current || session !== sessionId.current) { cap?.stop(); stopMeter.current?.(); stopMeter.current = null; return; }
        pitchStop.current = cap;
        if (!cap) setPitch({unavailable: true});
      }
      const stop = recognise({accent, onInterim: setInterim, onFinal: (text, conf) => { if (text) score(text, conf); else setError(t('voice.voicestudio.9')); }, onEnd: () => { setRecording(false); stopMeter.current?.(); setLevels(Array(24).fill(.2)); finishPitch(session); }});
      if (!stop) { stopMeter.current?.(); finishPitch(session); setError(t('voice.voicestudio.10')); return; }
      stopRec.current = stop; setRecording(true);
    } finally { starting.current = false; }
  };
  const shadow = () => play(rate, () => record());
  const checkTyped = () => { if (typed.trim()) { startedAt.current = Date.now(); score(typed); } };
  const pickSentence = s => { setTarget(s); setCustom(''); };

  return <div className="page voice-studio">
    <header className="s3-hero s3-rise">
      <div><span className="s3-eyebrow">{t('voice.voicestudio.11')}</span><h1>{t('voice.voicestudio.12')}{' '}<span className="s3-gradient-text">{t('voice.voicestudio.13')}</span></h1><p className="s3-muted">{t('voice.voicestudio.14')}</p><ArHelpToggle/><ArHelp>{AR_HELP.voice}</ArHelp></div>
      <div className="s3-hero-orb s3-float" aria-hidden="true"><AudioLines size={44}/><span/><span/><span/></div>
    </header>

    <div className="s3-tabs s3-rise" role="tablist" aria-label={t('voice.voicestudio.15')}>{MODES.filter(m => m.id !== 'dictation' || config.listeningDrills !== false).filter(m => m.id !== 'shadow' || config.shadowing !== false).map(m => <button key={m.id} role="tab" aria-selected={mode === m.id} className={mode === m.id ? 'on' : ''} onClick={() => setMode(m.id)}><m.icon size={16}/>{m.label}</button>)}</div>

    <div className="s3-grid voice-grid">
      <section className="s3-card s3-rise voice-stage">
        {challenge && (challenge.kind === 'speak' || challenge.kind === 'listen') && challenge.target === target && <div className="s3-challenge-tag"><Sparkles size={14}/>{' '}{t('voice.voicestudio.16')}{' '}{challenge.passScore}+</div>}
        {mode === 'dictation'
          ? <div className="dictation-target" aria-live="polite">{result ? target : <span className="s3-muted">{t('voice.voicestudio.17')}</span>}</div>
          : <p className="voice-target" lang="en">{words.map((w, i) => <span key={i} className={'vw ' + (speaking === i ? 'speaking ' : '') + (result ? tone(result.words.filter(x => x.word !== null)[i]?.status) : '')}>{w} </span>)}</p>}
          {mode !== 'dictation' && ipaFor(target) && <p className="voice-ipa"><span className="s3-muted">{t('voice.voicestudio.18')}{' '}</span><span lang="en-fonipa">{ipaFor(target)}</span></p>}
        <div className="s3-row voice-controls">
          <button className="s3-btn ghost" onClick={() => play(rate)}><Volume2 size={18}/>{' '}{t('voice.voicestudio.19')}</button>
          <button className="s3-btn ghost" onClick={() => play(slow)}><Snail size={18}/>{' '}{t('voice.voicestudio.20')}</button>
          {mode === 'shadow' && <button className="s3-btn gold" onClick={shadow} disabled={recording}><Headphones size={18}/>{' '}{t('voice.voicestudio.21')}</button>}
        </div>
        {mode !== 'dictation' ? <div className="mic-zone">
          <button className={'s3-btn big ' + (recording ? 'rec' : 'live')} onClick={record} aria-pressed={recording} aria-label={recording ? t('voice.voicestudio.22') : t('voice.voicestudio.23')}>{recording ? <Square size={30}/> : <Mic size={34}/>}</button>
          <div className={'s3-bars ' + (recording ? '' : 'idle')} aria-hidden="true">{levels.map((l, i) => <span key={i} style={{transform: `scaleY(${recording ? Math.max(.12, l) : .3})`}}/>)}</div>
          <p className="interim" aria-live="polite">{recording ? (interim || 'Listening…') : interim ? t('voice.voicestudio.24', {v0: interim}) : support.stt ? t('voice.voicestudio.25') : t('voice.voicestudio.26')}</p>
        </div> : <form className="dictation" onSubmit={e => { e.preventDefault(); checkTyped(); }}>
          <input value={typed} onChange={e => setTyped(e.target.value)} placeholder={t('voice.voicestudio.27')} aria-label={t('voice.voicestudio.28')} autoComplete="off"/>
          <button className="s3-btn" disabled={!typed.trim() || busy}>{t('voice.voicestudio.29')}</button>
        </form>}
        {mode === 'shadow' && <PitchOverlay text={target} capture={pitch}/>}
        {busy && <div className="s3-shimmer" style={{height: 90, marginTop: 16}}/>}
        {error && <p className="s3-error s3-shake" role="alert">{error}</p>}
        {result && !busy && <div className="voice-result s3-pop">
          <Ring value={result.score} color={result.score >= 85 ? 'var(--mint)' : result.score >= 60 ? 'var(--gold)' : 'var(--coral)'} label={t('voice.voicestudio.30')} sub={result.verdict.replace('-', ' ').toUpperCase()}/>
          <div className="voice-breakdown">
            {[['Accuracy', result.accuracy, Gauge], ['Completeness', result.completeness, Wand2], ...(result.fluency != null ? [['Fluency', result.fluency, AudioLines]] : [])].map(([k, v, I]) => <div key={k} className="meter"><span><I size={14}/> {k}</span><div className="bar"><i style={{width: v + '%'}}/></div><b><CountUp value={v}/></b></div>)}
            <div className="word-chips">{result.words.filter(w => w.word).map((w, i) => <button key={i} className={'s3-chip w-' + tone(w.status)} onClick={() => speak(w.word, {rate: slow, accent})} title={w.heard ? t('voice.voicestudio.31', {v0: w.heard}) : t('voice.voicestudio.32')}>{w.word}</button>)}</div>
            <ul className="tips">{result.tips.map(t => <li key={t}>{t}</li>)}</ul>
            {again && <Again first={tries.current} second={second} onAgain={record}/>}
            {result.sounds?.length > 0 && <div className="sound-chips" role="group" aria-label={t('voice.voicestudio.33')}>{result.sounds.map(x => <span key={x.id} className="sound-chip" title={x.tip}><b>{x.sound}</b> {x.word} → {x.heard}</span>)}</div>}
            <button className="s3-btn ghost" onClick={() => { setResult(null); setInterim(''); setTyped(''); setPitch(null); }}><RotateCcw size={16}/>{' '}{t('voice.voicestudio.34')}</button>
          </div>
        </div>}
      </section>

      <aside className="s3-card s3-rise library">
        <h3>{t('voice.voicestudio.35')}</h3>
        <div className="s3-row" role="group" aria-label={t('voice.voicestudio.36')}>{Object.keys(SENTENCE_LIBRARY).map(c => <button key={c} className={'s3-chip ' + (cat === c ? 'on' : '')} aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}<button className={'s3-chip ' + (cat === 'For you' ? 'on' : '')} aria-pressed={cat === 'For you'} onClick={() => setCat('For you')}>{t('voice.voicestudio.37')}</button></div>
          {cat === 'For you' && <div className="s3-foryou"><p className="s3-muted">{weak?.sounds?.length ? t('voice.voicestudio.38') : t('voice.voicestudio.39')}</p>{forYou.map(s => <button key={s.text} className={'s3-chip' + (target === s.text ? ' on' : '')} aria-pressed={target === s.text} onClick={() => pickSentence(s.text)}>{s.text}</button>)}</div>}
          {weak?.sounds?.length > 0 && <div className="s3-weak" role="group" aria-label={t('voice.voicestudio.40')}><b>{t('voice.voicestudio.41')}</b>{weak.sounds.slice(0, 4).map(s => <div key={s.id} className="s3-weak-row"><span>{s.label || s.id}</span><span className="s3-weak-bars" aria-hidden="true">{s.weeks.map((n, i) => <i key={i} style={{height: Math.min(100, n * 25) + '%'}}/>)}</span><span>{s.total}{' '}{t('voice.voicestudio.42')}{s.total === 1 ? '' : 's'}<span className="s3-sr">{t('voice.voicestudio.43')}{' '}{s.weeks.join(', ')}</span></span></div>)}</div>}
        <div className="s3-stagger lib-list" key={cat}>{(SENTENCE_LIBRARY[cat] || []).map(([lvl, s]) => <button key={s} className={'lib-item ' + (s === target ? 'on' : '')} onClick={() => pickSentence(s)}><span className="lvl">{lvl}</span><span>{s}</span><Play size={14}/></button>)}</div>
        <form className="custom-sentence" onSubmit={e => { e.preventDefault(); if (custom.trim().split(/\s+/).length >= 2) pickSentence(custom.trim().slice(0, 200)); }}>
          <label>{t('voice.voicestudio.44')}<input value={custom} onChange={e => setCustom(e.target.value)} placeholder={t('voice.voicestudio.45')} maxLength={200}/></label>
          <button className="s3-btn ghost" disabled={custom.trim().split(/\s+/).length < 2}>{t('voice.voicestudio.46')}</button>
        </form>
        {history.length > 0 && <div className="history"><h4>{t('voice.voicestudio.47')}</h4><div className="spark">{history.slice().reverse().map((h, i) => <i key={i} style={{height: Math.max(8, h.score) + '%'}} title={h.score + ''} className={h.score >= 85 ? 'hi' : h.score >= 60 ? 'mid' : 'lo'}/>)}</div><small className="s3-muted">{t('voice.voicestudio.48')}{' '}{Math.max(...history.map(h => h.score))} · {history.length}{' '}{t('voice.voicestudio.49')}</small></div>}
        {!support.stt && <p className="s3-note"><MicOff size={14}/>{' '}{t('voice.voicestudio.50')}</p>}
      </aside>
    </div>
  </div>;
}
