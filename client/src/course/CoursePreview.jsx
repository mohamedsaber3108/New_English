// Landing page: "Inside the course". Real numbers and real lesson titles from the course data, the free lessons marked,
// and one "Start free" button. Texts are in the marketing tables (mkt.preview.*), both languages.
import React, {useEffect, useRef, useState} from 'react';
import {ArrowRight, BookOpen, Check, GraduationCap, MessagesSquare, Layers3, Lock} from 'lucide-react';
import {t} from '../i18n/index.js';
import {COURSE} from './courseData.js';
import {courseTotals} from './course.js';
import {isFree} from '../freePlan.js';
import {BUILTIN_COUNT} from './counts.js';

// Shows the real number from the first paint; when it scrolls into view it counts up to it once (not for reduced motion).
function Count({to}) {
  const [n, setN] = useState(to), ref = useRef(null);
  useEffect(() => {
    const el = ref.current, reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!el || reduce || !('IntersectionObserver' in globalThis)) return;
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return; io.disconnect();
      const t0 = performance.now(), step = now => { const p = Math.min(1, (now - t0) / 1100); setN(Math.round(to * (1 - Math.pow(1 - p, 3)))); if (p < 1) raf = requestAnimationFrame(step); };
      raf = requestAnimationFrame(step);
    }, {threshold: .4});
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [to]);
  return <b ref={ref}>{n}</b>;
}

export default function CoursePreview({start}) {
  const total = courseTotals();
  const stats = [[GraduationCap, total.lessons, t('mkt.preview.lessons')], [BookOpen, total.words, t('mkt.preview.words')], [MessagesSquare, BUILTIN_COUNT.situations, t('mkt.preview.situations')], [Layers3, COURSE.length, t('mkt.preview.levels')]];
  return <section className="m-section m-course-preview" aria-labelledby="m-cp-title">
    <div className="m-section-heading">
      <span className="m-eyebrow"><span/> {t('mkt.preview.eyebrow')}</span>
      <h2 id="m-cp-title">{t('mkt.preview.title')}{' '}<em>{t('mkt.preview.title_em')}</em></h2>
      <p>{t('mkt.preview.lead')}</p>
    </div>
    <div className="m-cp-stats">{stats.map(([I, n, label], i) => <div key={label} style={{'--i': i}}><span><I size={22}/></span><Count to={n}/><small>{label}</small></div>)}</div>
    <div className="m-cp-units">{COURSE.map((u, i) => <article key={u.id} className={'m-cp-unit m-cp-' + u.color} style={{'--i': i}}>
      <header><span className="m-cp-level">{u.level}</span><small>{t('mkt.preview.unit', {v0: i + 1})}</small></header>
      <h3 lang="en" dir="ltr">{u.title}</h3>
      <ul>{u.lessons.slice(0, 3).map(l => <li key={l.id} lang="en">{isFree('lessons', l.id) ? <Check size={14}/> : <Lock size={13}/>}<span dir="ltr">{l.title}</span>{isFree('lessons', l.id) && <em>{t('mkt.preview.free')}</em>}</li>)}</ul>
      {u.lessons.length > 3 && <p>{t('mkt.preview.more', {v0: u.lessons.length - 3})}</p>}
    </article>)}</div>
    <div className="m-cp-cta"><button type="button" className="m-action" onClick={start}>{t('mkt.preview.cta')} <ArrowRight size={18}/></button><a className="m-text-link" href="#pricing">{t('mkt.preview.plans')}</a><small>{t('mkt.preview.note')}</small></div>
  </section>;
}
