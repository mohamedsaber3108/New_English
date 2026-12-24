// Graded reader (feature 6) with listening and a clickable transcript (feature 18). Every control is a button, so the
// whole reader works by keyboard; Escape inside the reader closes the word card. Reading aloud uses the browser's own
// voice (no server, no cost); where the browser has none, the text still works and a note says so.
import {englishUtterance} from './voice/naturalVoice.js';
import React, {useEffect, useRef, useState} from 'react';
import {READER_TEXTS, READER_LEVELS, tokens, scoreAnswers} from './readerTexts.js';
import './reader.css';
import {ArHelp, ArHelpToggle, AR_HELP} from './arHelp.jsx';
import {t} from './i18n/index.js';

const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
const stopSpeech = () => { if (canSpeak()) window.speechSynthesis.cancel(); };

export default function Reader({award, locked, onLocked}) {
  const [level, setLevel] = useState('A1'), [open, setOpen] = useState(null);
  return <div className="page reader-page">
    <div className="section-title"><span className="eyebrow">{t('reader.reader.1')}</span><h2>{t('reader.reader.2')}</h2><p>{t('reader.reader.3')}</p><ArHelpToggle/><ArHelp>{AR_HELP.reader}</ArHelp></div>
    {!open ? <>
      <div className="reader-levels" role="group" aria-label={t('reader.reader.4')}>{READER_LEVELS.map(l => <button key={l} aria-pressed={level === l} className={'chip' + (level === l ? ' active' : '')} onClick={() => setLevel(l)}>{l}</button>)}</div>
      <div className="reader-grid">{READER_TEXTS.filter(t => t.level === level).map(x => <button key={x.id} className="practice-card" onClick={() => locked?.(x.id) ? onLocked?.() : setOpen(x)} data-locked={locked?.(x.id) ? 'true' : undefined}>{locked?.(x.id) && <span className="cx-lock">{t('course.lock.label')}</span>}<span className="pill-label">{x.level} · {x.minutes}{' '}{t('reader.reader.min')}</span><h3>{x.title}</h3><p>{x.sentences[0]}</p><span>{t('reader.reader.open_text')}</span></button>)}</div>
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
    const u = englishUtterance(s, {rate}); u.onend = () => onend?.(); u.onerror = () => onend?.();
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
    award?.({id: 'reader', title: t('reader.readertext.1', {v0: text.title}), date: new Date().toISOString(), words: saved, summary: t('reader.readertext.2', {v0: score, v1: total, v2: saved.length, v3: saved.length === 1 ? '' : 's'}), metrics: {score: Math.round(100 * score / total), level: text.level, text: text.id}});
  };
  const m = word && text.glossary[word], answered = Object.keys(answers).length;
  return <div className="reader-text" onKeyDown={e => { if (e.key === 'Escape' && word) { e.stopPropagation(); closeCard(); } }}>
    <button className="back-link" onClick={onBack}>{t('reader.readertext.3')}</button>
    <h2>{text.title} <small className="pill-label">{text.level}</small></h2>
    <div className="reader-controls">
      <button className="btn" onClick={() => (mode === 'all' ? stopAll() : playAll())}>{mode === 'all' ? 'Stop' : t('reader.readertext.4')}</button>
      {!canSpeak() && <span className="muted">{t('reader.readertext.5')}</span>}
    </div>
    <p className="sr-only" aria-live="polite">{playing >= 0 ? t('reader.readertext.6', {v0: playing + 1, v1: text.sentences.length}) : ''}</p>
    <ol className="reader-sentences">{text.sentences.map((s, i) => <li key={i} aria-current={playing === i ? 'step' : undefined} className={playing === i ? 'playing' : ''}>
      <button className="reader-play" aria-label={t('reader.readertext.7', {v0: i + 1})} aria-pressed={playing === i} onClick={() => (playing === i ? stopAll() : playOne(i))}>▶</button>
      <span>{tokens(s, text.glossary).map((t, j) => t.key ? <button key={j} className={'reader-word' + (saved.includes(t.key) ? ' saved' : '')} aria-describedby="reader-word-hint" onClick={e => showWord(t.key, e)}>{t.text}{saved.includes(t.key) && <span aria-hidden="true"> ✓</span>}</button> : <React.Fragment key={j}>{t.text}</React.Fragment>)}</span>
    </li>)}</ol>
    <span id="reader-word-hint" className="sr-only">{t('reader.readertext.8')}</span>
    {m && <div key={word} className="reader-card" role="dialog" aria-labelledby="reader-card-title" tabIndex={-1} ref={cardRef}>
      <h3 id="reader-card-title">{word}</h3><p>{m.en}</p><p dir="rtl" lang="ar" className="reader-ar">{m.ar}</p>
      <div className="reader-card-actions"><button className="btn" onClick={() => sayWord(word)}>{t('reader.readertext.9')}</button><button className="btn" aria-pressed={saved.includes(word)} onClick={() => toggleSave(word)}>{saved.includes(word) ? t('reader.readertext.10') : t('reader.readertext.11')}</button><button className="btn ghost" onClick={closeCard}>{t('reader.readertext.12')}</button></div>
      {fullNote && <p role="status" className="reader-note">{t('reader.readertext.13')}</p>}
    </div>}
    <section className="reader-questions" aria-label={t('reader.readertext.14')}><h3>{t('reader.readertext.14')}</h3>
      {text.questions.map((q, i) => <fieldset key={i}><legend>{q.q}</legend>{q.options.map((o, j) => <label key={j} className={done ? (j === q.answer ? 'right' : answers[i] === j ? 'wrong' : '') : ''}><input type="radio" name={`q${i}`} checked={answers[i] === j} disabled={!!done} onChange={() => setAnswers(a => ({...a, [i]: j}))}/> {o}{done && j === q.answer && <span className="reader-mark">{' '}{t('reader.readertext.15')}</span>}{done && answers[i] === j && j !== q.answer && <span className="reader-mark">{' '}{t('reader.readertext.16')}</span>}</label>)}</fieldset>)}
      {!done ? <><button className="btn" disabled={answered < text.questions.length} aria-describedby="reader-finish-hint" onClick={finish}>{t('reader.readertext.17')}</button><span id="reader-finish-hint" className="muted">{answered < text.questions.length ? ` Answer all ${text.questions.length} questions to finish.` : ''}</span></>
        : <p role="status">{done.score}{' '}{t('reader.readertext.18')}{' '}{done.total}{' '}{t('reader.readertext.19')}{' '}{saved.length ? t('reader.readertext.20', {v0: saved.length, v1: saved.length === 1 ? '' : 's'}) : t('reader.readertext.21')}</p>}
    </section>
  </div>;
}
