// Graded reader (feature 6) with listening and a clickable transcript (feature 18). Every control is a button, so the
// whole reader works by keyboard; Escape inside the reader closes the word card. Reading aloud uses the browser's own
// voice (no server, no cost); where the browser has none, the text still works and a note says so.
import React, {useEffect, useRef, useState} from 'react';
import {READER_TEXTS, READER_LEVELS, tokens, scoreAnswers} from './readerTexts.js';
import './reader.css';
import {ArHelp, ArHelpToggle, AR_HELP} from './arHelp.jsx';

const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
const stopSpeech = () => { if (canSpeak()) window.speechSynthesis.cancel(); };

export default function Reader({award}) {
  const [level, setLevel] = useState('A1'), [open, setOpen] = useState(null);
  return <div className="page reader-page">
    <div className="section-title"><span className="eyebrow">GRADED READER</span><h2>Read and listen at your level</h2><p>Short texts with meanings for the hard words. Tap a word to see its meaning, tap a sentence to hear it, and save words for review.</p><ArHelpToggle/><ArHelp>{AR_HELP.reader}</ArHelp></div>
    {!open ? <>
      <div className="reader-levels" role="group" aria-label="Level">{READER_LEVELS.map(l => <button key={l} aria-pressed={level === l} className={'chip' + (level === l ? ' active' : '')} onClick={() => setLevel(l)}>{l}</button>)}</div>
      <div className="reader-grid">{READER_TEXTS.filter(t => t.level === level).map(t => <button key={t.id} className="practice-card" onClick={() => setOpen(t)}><span className="pill-label">{t.level} · {t.minutes} min</span><h3>{t.title}</h3><p>{t.sentences[0]}</p><span>Open text</span></button>)}</div>
    </> : <ReaderText key={open.id} text={open} award={award} onBack={() => { stopSpeech(); setOpen(null); }}/>}
  </div>;
}

function ReaderText({text, award, onBack}) {
  // run: each play gets a number; a newer play (or Stop) makes older callbacks do nothing.
  // utter: the utterance being spoken, held so the browser cannot drop it (and its onend) before it finishes.
  const run = useRef(0), utter = useRef(null), cardRef = useRef(null), lastFocus = useRef(null);
  const [word, setWord] = useState(null), [saved, setSaved] = useState([]), [playing, setPlaying] = useState(-1), [mode, setMode] = useState(null), [answers, setAnswers] = useState({}), [done, setDone] = useState(null);
  const speak = (s, rate, onend) => {
    if (!canSpeak()) { onend?.(); return; }
    const u = new window.SpeechSynthesisUtterance(s);
    u.lang = 'en-US'; u.rate = rate; u.onend = () => onend?.(); u.onerror = () => onend?.();
    utter.current = u; window.speechSynthesis.speak(u);
  };
  const stopAll = () => { run.current++; stopSpeech(); setPlaying(-1); setMode(null); };
  useEffect(() => () => { run.current++; stopSpeech(); }, []);
  useEffect(() => { if (word) cardRef.current?.focus(); }, [word]);
  const playAll = () => {
    stopSpeech(); const r = ++run.current; setMode('all');
    const step = k => { if (r !== run.current) return; if (k >= text.sentences.length) { setPlaying(-1); setMode(null); return; } setPlaying(k); speak(text.sentences[k], 0.95, () => step(k + 1)); };
    step(0);
  };
  const playOne = i => { stopSpeech(); const r = ++run.current; setMode('one'); setPlaying(i); speak(text.sentences[i], 0.95, () => { if (r === run.current) { setPlaying(-1); setMode(null); } }); };
  const sayWord = w => { stopAll(); speak(w, 0.8); };
  const closeCard = () => { setWord(null); lastFocus.current?.focus(); };
  const showWord = (key, e) => { lastFocus.current = e.currentTarget; setWord(key); };
  const [fullNote, setFullNote] = useState(false);
  const toggleSave = key => {
    if (saved.includes(key)) { setSaved(saved.filter(x => x !== key)); setFullNote(false); }
    else if (saved.length >= 12) setFullNote(true);
    else { setSaved([...saved, key]); setFullNote(false); }
  };
  const finish = () => {
    const score = scoreAnswers(text, answers), total = text.questions.length;
    setDone({score, total});
    award?.({id: 'reader', title: `Reader: ${text.title}`, date: new Date().toISOString(), words: saved, summary: `${score}/${total} answers right · ${saved.length} word${saved.length === 1 ? '' : 's'} saved`, metrics: {score: Math.round(100 * score / total), level: text.level, text: text.id}});
  };
  const m = word && text.glossary[word], answered = Object.keys(answers).length;
  return <div className="reader-text" onKeyDown={e => { if (e.key === 'Escape' && word) { e.stopPropagation(); closeCard(); } }}>
    <button className="back-link" onClick={onBack}>← All texts</button>
    <h2>{text.title} <small className="pill-label">{text.level}</small></h2>
    <div className="reader-controls">
      <button className="btn" onClick={() => (mode === 'all' ? stopAll() : playAll())}>{mode === 'all' ? 'Stop' : 'Listen to all'}</button>
      {!canSpeak() && <span className="muted">This browser cannot read aloud. Read the text yourself.</span>}
    </div>
    <p className="sr-only" aria-live="polite">{playing >= 0 ? `Reading sentence ${playing + 1} of ${text.sentences.length}` : ''}</p>
    <ol className="reader-sentences">{text.sentences.map((s, i) => <li key={i} aria-current={playing === i ? 'step' : undefined} className={playing === i ? 'playing' : ''}>
      <button className="reader-play" aria-label={`Listen to sentence ${i + 1}`} aria-pressed={playing === i} onClick={() => (playing === i ? stopAll() : playOne(i))}>▶</button>
      <span>{tokens(s, text.glossary).map((t, j) => t.key ? <button key={j} className={'reader-word' + (saved.includes(t.key) ? ' saved' : '')} aria-describedby="reader-word-hint" onClick={e => showWord(t.key, e)}>{t.text}{saved.includes(t.key) && <span aria-hidden="true"> ✓</span>}</button> : <React.Fragment key={j}>{t.text}</React.Fragment>)}</span>
    </li>)}</ol>
    <span id="reader-word-hint" className="sr-only">Show the meaning</span>
    {m && <div key={word} className="reader-card" role="dialog" aria-labelledby="reader-card-title" tabIndex={-1} ref={cardRef}>
      <h3 id="reader-card-title">{word}</h3><p>{m.en}</p><p dir="rtl" lang="ar" className="reader-ar">{m.ar}</p>
      <div className="reader-card-actions"><button className="btn" onClick={() => sayWord(word)}>Listen</button><button className="btn" aria-pressed={saved.includes(word)} onClick={() => toggleSave(word)}>{saved.includes(word) ? 'Saved for review' : 'Save for review'}</button><button className="btn ghost" onClick={closeCard}>Close</button></div>
      {fullNote && <p role="status" className="reader-note">You can save 12 words at a time. Remove one first.</p>}
    </div>}
    <section className="reader-questions" aria-label="Check your understanding"><h3>Check your understanding</h3>
      {text.questions.map((q, i) => <fieldset key={i}><legend>{q.q}</legend>{q.options.map((o, j) => <label key={j} className={done ? (j === q.answer ? 'right' : answers[i] === j ? 'wrong' : '') : ''}><input type="radio" name={`q${i}`} checked={answers[i] === j} disabled={!!done} onChange={() => setAnswers(a => ({...a, [i]: j}))}/> {o}{done && j === q.answer && <span className="reader-mark"> (correct answer)</span>}{done && answers[i] === j && j !== q.answer && <span className="reader-mark"> (your answer)</span>}</label>)}</fieldset>)}
      {!done ? <><button className="btn" disabled={answered < text.questions.length} aria-describedby="reader-finish-hint" onClick={finish}>Finish</button><span id="reader-finish-hint" className="muted">{answered < text.questions.length ? ` Answer all ${text.questions.length} questions to finish.` : ''}</span></>
        : <p role="status">{done.score} of {done.total} right. {saved.length ? `${saved.length} saved word${saved.length === 1 ? '' : 's'} will come back in Review.` : 'Save a few words next time to review them later.'}</p>}
    </section>
  </div>;
}
