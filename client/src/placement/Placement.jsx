// Step 2.7: the adaptive level test, one question at a time. The server holds the answers and chooses the next questions.
import React, {useEffect, useRef, useState} from 'react';
import {ArrowRight, Volume2} from 'lucide-react';
import {practice} from '../practice/api.js';
import {TaskBox} from '../practice/TaskBox.jsx';
import {speak} from '../stage3/platform.js';
import {t} from '../i18n/index.js';
import '../practice/practice.css';

const UNKNOWN = 9, ABOUT = 16; // an answer no question has: it counts as "not known"; most learners see about 16 questions
const PROMPTS = {speak: () => [t('practice.place.1'), t('practice.place.2'), t('practice.place.3')], write: () => [t('practice.place.4'), t('practice.place.5')]};
export function Placement({signedIn, onDone, onSkip, onFail}) {
  const [queue, setQueue] = useState([]), [answers, setAnswers] = useState({}), [stage, setStage] = useState('test'), [result, setResult] = useState(null), [bands, setBands] = useState({}), [topic, setTopic] = useState(0), [busy, setBusy] = useState(true), head = useRef(null);
  const ask = async a => { setBusy(true); try { const d = await practice.placement({answers: a}); if (d.done) { setResult(d); setStage(signedIn ? 'speak' : 'result'); } else setQueue(d.next); } catch { onFail(); } setBusy(false); };
  useEffect(() => { ask({}); return () => globalThis.speechSynthesis?.cancel(); }, []);
  useEffect(() => { head.current?.focus(); }, [queue[0]?.id, stage]);
  const answer = i => { if (busy) return; const a = {...answers, [queue[0].id]: i}; setAnswers(a); if (queue.length > 1) setQueue(queue.slice(1)); else ask(a); };
  const q = queue[0], n = Object.keys(answers).length;
  if (stage === 'test') return <div className="onboard-body" aria-busy={busy}><span className="eyebrow">{t('practice.place.6', {v0: n + 1, v1: Math.max(ABOUT, n + 1)})}</span>
    {q && <><h2 ref={head} tabIndex={-1}>{q.question}</h2>{q.text && <p lang="en">{q.text}</p>}{q.audio && <button className="listen-question" onClick={() => speak(q.audio, {rate: .9})}><Volume2 size={18}/> {t('practice.taskbox.2')}</button>}
      <div className="answer-options">{q.options.map((x, i) => <button key={x} disabled={busy} onClick={() => answer(i)}><span>{String.fromCharCode(65 + i)}</span>{x}</button>)}<button disabled={busy} onClick={() => answer(UNKNOWN)}><span>?</span>{t('practice.place.7')}</button></div></>}
    <button className="pl-skip" onClick={onSkip}>{t('practice.place.8')}</button></div>;
  if (stage !== 'result') { const list = PROMPTS[stage](), next = () => { setTopic(0); setStage(stage === 'speak' ? 'write' : 'result'); };
    return <div className="onboard-body"><span className="eyebrow">{t('practice.place.9')}</span><h2 ref={head} tabIndex={-1}>{list[topic]}</h2><button className="pl-skip" onClick={() => setTopic((topic + 1) % list.length)}>{t('practice.place.10')}</button>
      <TaskBox key={stage + topic} type={stage} limit={30} onDone={async (text, {seconds}) => { const r = await practice.sample({kind: stage, text, seconds}); setBands({...bands, [stage]: r.band}); next(); }}/><button className="pl-skip" onClick={next}>{t('practice.place.11')}</button></div>; }
  const sorted = Object.entries(result.skillLevels).sort((a, b) => result.skills[b[0]] - result.skills[a[0]]), word = {starting: t('practice.place.12'), building: t('practice.place.13'), comfortable: t('practice.place.14')};
  return <div className="onboard-body result-body"><span className="eyebrow">{t('practice.place.15')}</span><h1 ref={head} tabIndex={-1}>{t('practice.place.16', {v0: result.level})}</h1><p>{t('practice.place.17', {v0: sorted[0][0]})}</p><p>{t('practice.place.18', {v0: sorted[sorted.length - 1][0]})}</p>
    {(bands.speak || bands.write) && <ul>{bands.speak && <li>{t('practice.place.19')} {word[bands.speak]}</li>}{bands.write && <li>{t('practice.place.20')} {word[bands.write]}</li>}</ul>}
    <button className="btn primary" onClick={() => onDone(result)}>{t('practice.place.21')} <ArrowRight size={17}/></button></div>;
}
