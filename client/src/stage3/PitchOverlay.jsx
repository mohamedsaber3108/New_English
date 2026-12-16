// C11: the shadowing pitch overlay. Two normalised pitch lines (semitones around each voice's own median):
// a model melody for the sentence and the learner's voice. It is feedback on intonation, not a pronunciation score.
import React, {useMemo} from 'react';
import {modelContour, compareContours, pitchFeedback} from './pitch.js';
import './pitch.css';

const W = 640, H = 190, PAD = 22;
const x = i => PAD + i / 63 * (W - 2 * PAD);
const y = v => H / 2 - v / 6 * (H / 2 - PAD);
const path = a => a.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');

export default function PitchOverlay({text, capture}) {
  const model = useMemo(() => modelContour(text), [text]);
  const learner = capture?.contour || null;
  const comparison = useMemo(() => learner ? compareContours(model, learner) : null, [model, learner]);
  return <section className="pitch-panel" aria-label="Pitch overlay">
    <div className="pitch-head"><div><h4>Pitch overlay</h4><p className="s3-muted">The model line shows the melody of the sentence. Your line is your voice, moved to the same middle note.</p></div></div>
    <svg className="pitch-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={learner ? `Model melody and your pitch. Match ${comparison?.match ?? 0} out of 100.` : 'Model melody for this sentence. Record yourself to add your pitch line.'}>
      {[-4, 0, 4].map(v => <g key={v}><line x1={PAD} x2={W - PAD} y1={y(v)} y2={y(v)} className={v === 0 ? 'pitch-axis' : 'pitch-grid'}/><text x={PAD} y={y(v) - 4} className="pitch-label">{v === 0 ? 'middle' : v > 0 ? 'higher' : 'lower'}</text></g>)}
      <path d={path(model)} className="pitch-model" fill="none"/>
      {learner && <path d={path(learner)} className="pitch-learner" fill="none"/>}
    </svg>
    <div className="pitch-legend"><span><i className="model"/> Model melody</span>{learner && <span><i className="learner"/> Your pitch</span>}</div>
    {learner
      ? <div className="pitch-feedback" role="status" aria-live="polite"><b>{comparison ? `Intonation match: ${comparison.match}%` : 'Pitch captured'}</b><p>{pitchFeedback(comparison)}</p>{comparison && <small className="s3-muted">Rising and falling in the same places: {comparison.direction}% · Pitch range (middle 80%): {comparison.rangeSemitones} semitones</small>}</div>
      : <p className="s3-muted pitch-hint" role="status">{capture ? (capture.unavailable ? 'Pitch needs microphone access. Allow it in your browser and try again.' : pitchFeedback(null)) : 'Press “Play, then record” and shadow the sentence. Your pitch line appears here. The model is a guide, not a recording of a teacher.'}</p>}
  </section>;
}