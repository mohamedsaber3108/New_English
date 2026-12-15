// Graded reader (feature 6) with listening and a clickable transcript (feature 18). Every control is a button, so the
// whole reader works by keyboard; Escape closes the word card. Reading aloud uses the browser's own voice (no server,
// no cost); where the browser has none, the text still works and a note says so.
import React, {useEffect, useRef, useState} from 'react';
import {READER_TEXTS, READER_LEVELS, tokens, scoreAnswers} from './readerTexts.js';
import './reader.css';

const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
function speak(text, {rate = 0.95, onend} = {}) {
  if (!canSpeak()) { onend?.(); return; }
  const u = new window.SpeechSynthesisUtterance(text);
  u.lang = 'en-US'; u.rate = rate; u.onend = () => onend?.(); u.onerror = () => onend?.();
  window.speechSynthesis.speak(u);
}
const stop = () => { if (canSpeak()) window.speechSynthesis.cancel(); };

export default function Reader({award}) {
  const [level, setLevel] = useState('A1'), [open, setOpen] = useState(null);
  return <div className="page reader-page">
    <div className="section-title"><span className="eyebrow">GRADED READER</span><h2>Read and listen at your level</h2><p>Short texts with meanings for the hard words. Tap a word to see its meaning, tap a sentence to hear it, and save words for review.</p></div>
    {!open ? <>
      <div className="reader-levels" role="tablist" aria-label="Level">{READER_LEVELS.map(l => <button key={l} role="tab" aria-selected={level === l} className={'chip' + (level === l ? ' active' : '')} onClick={() => setLevel(l)}>{l}</button>)}</div>
      <div className="reader-grid">{READER_TEXTS.filter(t => t.level === level).map(t => <button key={t.id} className="practice-card" onClick={() => setOpen(t)}><span className="pill-label">{t.level} · {t.minutes} min</span><h3>{t.title}</h3><p>{t.sentences[0]}</p><span>Open text</span></button>)}</div>
    </> : <ReaderText text={open} award={award} onBack={() => { stop(); setOpen(null); }}/>}
  </div>;
}

function ReaderText({text, award, onBack}) {
  const [word, setWord] = useState(null), [saved, setSaved] = useState([]), [playing, setPlaying] = useState(-1), [answers, setAnswers] = useState({}), [done, setDone] = useState(null);
  const cardRef = useRef(null), lastFocus = useRef(null);
  useEffect(() => () => { run.current++; stop(); }, []);
  useEffect(() => { if (word) cardRef.current?.focus(); }, [word]);
  useEffect(() => { const k = e => { if (e.key === 'Escape' && word) { setWord(null); lastFocus.current?.focus(); } }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [word]);
  // Each play gets a run number; a newer play (or Stop) makes older callbacks do nothing.
  const run = useRef(0);
  const stopAll = () => { run.current++; stop(); setPlaying(-1); };
  const playFrom = i => {
    stop(); const r = ++run.current;
    const step = k => { if (r !== run.current) return; if (k >= text.sentences.length) { setPlaying(-1); return; } setPlaying(k); speak(text.sentences[k], {onend: () => step(k + 1)}); };
    step(i);
  };
  const playOne = i => { stop(); const r = ++run.current; setPlaying(i); speak(text.sentences[i], {onend: () => { if (r === run.current) setPlaying(-1); }}); };
  const showWord = (key, e) => { lastFocus.current = e.currentTarget; setWord(key); };
  const toggleSave = key => setSaved(s => s.includes(key) ? s.filter(x => x !== key) : [...s, key].slice(0, 12));
  const finish = () => {
    const score = scoreAnswers(text, answers), total = text.questions.length;
    setDone({score, total});
    award?.({id: 'reader', title: `Reader: ${text.title}`, date: new Date().toISOString(), words: saved, summary: `${score}/${total} answers right · ${saved.length} word${saved.length === 1 ? '' : 's'} saved`, metrics: {score: Math.round(100 * score / total), level: text.level, text: text.id}});
  };
  const m = word && text.glossary[word];
  return <div className="reader-text">
    <button className="back-link" onClick={onBack}>← All texts</button>
    <h2>{text.title} <small className="pill-label">{text.level}</small></h2>
    <div className="reader-controls">
      <button className="btn" onClick={() => (playing >= 0 ? stopAll() : playFrom(0))}>{playing >= 0 ? 'Stop' : 'Listen to all'}</button>
      {!canSpeak() && <span className="muted">This browser cannot read aloud. Read the text yourself.</span>}
    </div>
    <ol className="reader-sentences">{text.sentences.map((s, i) => <li key={i} aria-current={playing === i ? 'true' : undefined} className={playing === i ? 'playing' : ''}>
      <button className="reader-play" aria-label={`Listen to sentence ${i + 1}`} onClick={() => playOne(i)}>▶</button>
      <span>{tokens(s, text.glossary).map((t, j) => t.key ? <button key={j} className={'reader-word' + (saved.includes(t.key) ? ' saved' : '')} aria-label={`Meaning of ${t.text}`} onClick={e => showWord(t.key, e)}>{t.text}</button> : <React.Fragment key={j}>{t.text}</React.Fragment>)}</span>
    </li>)}</ol>
    {m && <div className="reader-card" role="dialog" aria-label={`Meaning of ${word}`} tabIndex={-1} ref={cardRef}>
      <b>{word}</b><p>{m.en}</p><p dir="rtl" lang="ar">{m.ar}</p>
      <div className="reader-card-actions"><button className="btn" onClick={() => speak(word, {rate: 0.8})}>Listen</button><button className="btn" aria-pressed={saved.includes(word)} onClick={() => toggleSave(word)}>{saved.includes(word) ? 'Saved for review' : 'Save for review'}</button><button className="btn ghost" onClick={() => { setWord(null); lastFocus.current?.focus(); }}>Close</button></div>
    </div>}
    <section className="reader-questions" aria-label="Check your understanding"><h3>Check your understanding</h3>
      {text.questions.map((q, i) => <fieldset key={i}><legend>{q.q}</legend>{q.options.map((o, j) => <label key={j} className={done ? (j === q.answer ? 'right' : answers[i] === j ? 'wrong' : '') : ''}><input type="radio" name={`q${i}`} checked={answers[i] === j} disabled={!!done} onChange={() => setAnswers(a => ({...a, [i]: j}))}/> {o}</label>)}</fieldset>)}
      {!done ? <button className="btn" disabled={Object.keys(answers).length < text.questions.length} onClick={finish}>Finish</button>
        : <p role="status">{done.score} of {done.total} right. {saved.length ? `${saved.length} saved word${saved.length === 1 ? '' : 's'} will come back in Review.` : 'Save a few words next time to review them later.'}</p>}
    </section>
  </div>;
}
