// The end-of-task panel (step 2.4): one thing to change, one button, and both tries side by side after the second.
import React from 'react';
import {RotateCcw} from 'lucide-react';
import {compare} from './again.js';
import {t} from '../i18n/index.js';
import '../practice/practice.css';

const LABEL = {goals: () => t('practice.again.4'), score: () => t('practice.again.5'), hints: () => t('practice.again.6'), words: () => t('practice.again.7'), seconds: () => t('practice.again.8')};
const change = s => s.kind === 'goal' ? t('practice.again.9', {v0: s.value}) : s.kind === 'mistake' ? t('practice.again.10', {v0: s.value}) : t('practice.again.11', {v0: s.value});
export function Again({tip, first, second, onAgain}) {
  const c = first && second ? compare(first, second) : null;
  if (!c && !tip && !onAgain) return null;
  return <section className="pr-again" aria-label={t('practice.again.12')}>
    {c && <><p role="status"><b>{c.result === 'better' ? t('practice.again.13', {v0: LABEL[c.best]?.() || ''}) : c.result === 'same' ? t('practice.again.14') : t('practice.again.15')}</b></p>
      <table><thead><tr><th scope="col"><span className="s3-sr">{t('practice.again.16')}</span></th><th scope="col">{t('practice.again.17')}</th><th scope="col">{t('practice.again.18')}</th></tr></thead><tbody>{c.rows.map(r => <tr key={r.key}><th scope="row">{LABEL[r.key]()}</th><td>{Math.round(r.first)}</td><td className={r.better > 0 ? 'up' : ''}>{Math.round(r.second)}</td></tr>)}</tbody></table></>}
    {!c && <p>{tip ? change(tip) : t('practice.again.19')}</p>}
    {onAgain && <button type="button" className="s3-btn" onClick={onAgain}><RotateCcw size={16}/> {t('practice.again.20')}</button>}
  </section>;
}
export function NoteCard({note}) {
  if (!note) return null;
  return <div className="pr-note" role="status"><span>{t('practice.note.1')} <b>{note.right}</b></span><small>{note.why.en}</small><small lang="ar" dir="rtl">{note.why.ar}</small></div>;
}
