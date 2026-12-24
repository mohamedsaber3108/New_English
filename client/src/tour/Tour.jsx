// First-visit tour (server TOUR=on): five short steps that point at the main places in the sidebar. It shows once
// per device after the welcome questions, can be skipped at any step, and never shows again once closed.
import React, {useEffect, useLayoutEffect, useState} from 'react';
import {ArrowRight, X} from 'lucide-react';
import {t} from '../i18n/index.js';
import {useLang} from '../i18n/react.js';
import './tour.css';

export const TOUR_KEY = 'usam.tour.v1';
export const TOUR_STEPS = ['home', 'course', 'library', 'situations', 'voice'];
export const tourSeen = () => { try { return localStorage.getItem(TOUR_KEY) === 'done'; } catch { return true; } };

export function Tour({onClose}) {
  useLang();
  // The sidebar is in the DOM only after the first commit, so the steps are found in an effect.
  const [steps, setSteps] = useState(null), [i, setI] = useState(0), [box, setBox] = useState(null);
  useEffect(() => { setSteps(TOUR_STEPS.filter(id => document.querySelector(`[data-nav="${id}"]`))); }, []);
  const id = steps?.[i];
  const finish = () => { try { localStorage.setItem(TOUR_KEY, 'done'); } catch {} onClose?.(); };
  useLayoutEffect(() => {
    const el = id && document.querySelector(`[data-nav="${id}"]`);
    const place = () => { const r = el?.getBoundingClientRect(); setBox(r && r.width > 0 && r.left >= 0 && window.innerWidth >= 900 ? {top: r.top, left: r.left, width: r.width, height: r.height} : null); };
    place(); window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [id]);
  useEffect(() => { const esc = e => { if (e.key === 'Escape') finish(); }; document.addEventListener('keydown', esc); return () => document.removeEventListener('keydown', esc); });
  if (!steps?.length) return null;
  const last = i === steps.length - 1;
  const cardStyle = box ? {top: Math.max(12, Math.min(box.top - 8, window.innerHeight - 230)), left: box.left + box.width + 18} : undefined;
  return <div className="tour-layer" role="dialog" aria-modal="true" aria-labelledby="tour-title">
    {box ? <div className="tour-spot" style={{top: box.top - 4, left: box.left - 4, width: box.width + 8, height: box.height + 8}}/> : <div className="tour-dim"/>}
    <div className={'tour-card' + (box ? '' : ' center')} style={cardStyle} key={id}>
      <button type="button" className="tour-x" aria-label={t('tour.skip')} onClick={finish}><X size={16}/></button>
      <span className="tour-count">{t('tour.count', {v0: i + 1, v1: steps.length})}</span>
      <h2 id="tour-title">{t('tour.' + id + '.title')}</h2>
      <p>{t('tour.' + id + '.text')}</p>
      <div className="tour-dots" aria-hidden="true">{steps.map((s, j) => <i key={s} className={j === i ? 'on' : ''}/>)}</div>
      <div className="tour-actions">
        <button type="button" className="tour-skip" onClick={finish}>{t('tour.skip')}</button>
        <button type="button" className="tour-next" onClick={() => last ? finish() : setI(i + 1)}>{last ? t('tour.done') : t('tour.next')} <ArrowRight size={15}/></button>
      </div>
    </div>
  </div>;
}
