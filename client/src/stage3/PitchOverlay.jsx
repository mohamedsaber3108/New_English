// C11: the shadowing pitch overlay. Two normalised pitch lines (semitones around each voice's own median):
// a model melody for the sentence and the learner's voice. It is feedback on intonation, not a pronunciation score.
import React, {useMemo} from 'react';
import {modelContour, compareContours, pitchFeedback} from './pitch.js';
import './pitch.css';
import {t} from '../i18n/index.js';

const W = 640, H = 190, PAD = 22;
const x = i => PAD + i / 63 * (W - 2 * PAD);
const y = v => H / 2 - v / 6 * (H / 2 - PAD);
const path = a => a.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');

export default function PitchOverlay({text, capture}) {
  const model = useMemo(() => modelContour(text), [text]);
  const learner = capture?.contour || null;
  const comparison = useMemo(() => learner ? compareContours(model, learner) : null, [model, learner]);
  return <section className="pitch-panel" aria-label={t('pitch.pitchoverlay.1')}>
    <div className="pitch-head"><div><h4>{t('pitch.pitchoverlay.1')}</h4><p className="s3-muted">{t('pitch.pitchoverlay.2')}</p></div></div>
    <svg className="pitch-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={learner ? t('pitch.pitchoverlay.3', {v0: comparison?.match ?? 0}) : t('pitch.pitchoverlay.4')}>
      {[-4, 0, 4].map(v => <g key={v}><line x1={PAD} x2={W - PAD} y1={y(v)} y2={y(v)} className={v === 0 ? 'pitch-axis' : 'pitch-grid'}/><text x={PAD} y={y(v) - 4} className="pitch-label">{v === 0 ? 'middle' : v > 0 ? 'higher' : 'lower'}</text></g>)}
      <path d={path(model)} className="pitch-model" fill="none"/>
      {learner && <path d={path(learner)} className="pitch-learner" fill="none"/>}
    </svg>
    <div className="pitch-legend"><span><i className="model"/>{' '}{t('pitch.pitchoverlay.5')}</span>{learner && <span><i className="learner"/>{' '}{t('pitch.pitchoverlay.6')}</span>}</div>
    {learner
      ? <div className="pitch-feedback" role="status" aria-live="polite"><b>{comparison ? t('pitch.pitchoverlay.7', {v0: comparison.match}) : t('pitch.pitchoverlay.8')}</b><p>{pitchFeedback(comparison)}</p>{comparison && <small className="s3-muted">{t('pitch.pitchoverlay.9')}{' '}{comparison.direction}{t('pitch.pitchoverlay.10')}{' '}{comparison.rangeSemitones}{' '}{t('pitch.pitchoverlay.11')}</small>}</div>
      : <p className="s3-muted pitch-hint" role="status">{capture ? (capture.unavailable ? t('pitch.pitchoverlay.12') : pitchFeedback(null)) : t('pitch.pitchoverlay.13')}</p>}
  </section>;
}