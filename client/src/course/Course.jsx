// The course page (units and lessons), the lesson player, the library of all content and the upgrade panel.
// Texts come from client/src/i18n/areas/course.en.js through t(); lesson content (words, examples) is data.
import React, {useMemo, useState} from 'react';
import {ArrowRight, BookOpen, Check, Crown, GraduationCap, Layers3, Library as LibraryIcon, Lock, Map as MapIcon, MessagesSquare, Mic, Sparkles, Volume2, X, AudioLines, PenLine} from 'lucide-react';
import {t} from '../i18n/index.js';
import {useLang} from '../i18n/react.js';
import {COURSE, ALL_LESSONS, lessonById} from './courseData.js';
import {lessonQuiz, lessonRef, doneLessons, lessonLocked, unitProgress, courseTotals, nextLesson} from './course.js';
import {FREE_PLAN, isFree} from '../freePlan.js';
import {GoalCard, InviteCard, UnitTestPanel, UnitTestRow, useCustomLessons, useUnitTests} from './Extras.jsx';
import {TrialButton} from './Trial.jsx';
import {Tappable} from '../dict/Tappable.jsx';
import './course.css';

const PRACTICE_PAGE = {situation: 'situations', reader: 'reader', scenario: 'world'};

export function UpgradePanel({onClose, freePlan, trial, onTrial}) {
  useLang();
  const total = courseTotals();
  return <div className="cx-modal" role="dialog" aria-modal="true" aria-labelledby="cx-up-title" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="cx-modal-card">
      <button type="button" className="cx-close" aria-label={t('course.upgrade.close')} onClick={onClose}><X size={18}/></button>
      <span className="cx-crown"><Crown size={26}/></span>
      <h2 id="cx-up-title">{t('course.upgrade.title')}</h2>
      <p>{t('course.upgrade.lead')}</p>
      <ul className="cx-up-list">
        <li><Check size={16}/> {t('course.upgrade.lessons', {v0: total.lessons, v1: total.units})}</li>
        <li><Check size={16}/> {t('course.upgrade.situations')}</li>
        <li><Check size={16}/> {t('course.upgrade.reader')}</li>
        <li><Check size={16}/> {t('course.upgrade.voice')}</li>
        <li><Check size={16}/> {t('course.upgrade.social')}</li>
      </ul>
      {freePlan && trial && <TrialButton days={trial.days} onStarted={u => { onTrial?.(u); onClose(); }}/>}
      <a className={'cx-btn' + (freePlan && trial ? ' ghost' : '')} href="#account">{t('course.upgrade.cta')} <ArrowRight size={17}/></a>
      {freePlan && <small>{t('course.upgrade.keep')}</small>}
    </div>
  </div>;
}

function LockBadge() { return <span className="cx-lock" title={t('course.lock.title')}><Lock size={13}/> {t('course.lock.label')}</span>; }
function FreeBadge() { return <span className="cx-free">{t('course.lock.free')}</span>; }

export function CoursePage({profile, freePlan, openLesson, onUpgrade, month}) {
  useLang();
  const done = doneLessons(profile), next = nextLesson(profile, freePlan), total = courseTotals();
  const custom = useCustomLessons(), [tests, reloadTests] = useUnitTests(), [testing, setTesting] = useState(null);
  return <div className="page cx-page">
    <header className="cx-hero">
      <div>
        <span className="eyebrow">{t('course.page.eyebrow')}</span>
        <h1>{t('course.page.title')}</h1>
        <p>{t('course.page.lead', {v0: total.units, v1: total.lessons, v2: total.words})}</p>
        {next && <button type="button" className="cx-btn" onClick={() => openLesson(next.id)}>{done.size ? t('course.page.continue') : t('course.page.start')}: {next.title} <ArrowRight size={17}/></button>}
      </div>
      <div className="cx-ring" style={{'--p': Math.round(done.size / total.lessons * 100)}}><b>{done.size}</b><small>/ {total.lessons}</small><span>{t('course.page.done')}</span></div>
    </header>
    {freePlan && <div className="cx-freebar"><Sparkles size={18}/><p>{t('course.page.free_note', {v0: FREE_PLAN.lessons.length})}</p><button type="button" onClick={onUpgrade}>{t('course.page.unlock')} <ArrowRight size={15}/></button></div>}
    <div className="cx-extras"><GoalCard/><InviteCard/></div>
    {month}
    <div className="cx-units">{COURSE.map((u, ui) => {
      const extra = (custom || []).filter(l => l.unit === u.id), lessons = [...u.lessons, ...extra];
      const pr = unitProgress({...u, lessons}, done);
      return <section key={u.id} className={'cx-unit cx-' + u.color} style={{'--i': ui}} aria-labelledby={'cx-u-' + u.id}>
        <div className="cx-unit-head">
          <span className="cx-level">{u.level}</span>
          <div><h2 id={'cx-u-' + u.id}>{t('course.page.unit', {v0: ui + 1})}: {u.title}</h2><p>{u.desc}</p></div>
          <span className="cx-count">{pr.done} / {pr.total}</span>
        </div>
        <div className="cx-bar"><i style={{width: pr.done / pr.total * 100 + '%'}}/></div>
        <ol className="cx-lessons">{lessons.map((l, i) => {
          const locked = lessonLocked(l.id, freePlan), isDone = done.has(l.id);
          return <li key={l.id}><button type="button" className={'cx-lesson' + (isDone ? ' done' : '') + (locked ? ' locked' : '')} onClick={() => locked ? onUpgrade() : openLesson(l.id)}>
            <span className="cx-num">{isDone ? <Check size={16}/> : locked ? <Lock size={14}/> : i + 1}</span>
            <span className="cx-lesson-text"><b>{l.title}</b><small>{l.goal}</small></span>
            {freePlan && !locked && <FreeBadge/>}{locked && <LockBadge/>}
          </button></li>;
        })}</ol>
        <UnitTestRow unit={u} state={tests?.[u.id]} onOpen={setTesting}/>
      </section>;
    })}</div>
    {testing && <UnitTestPanel unit={testing} onClose={() => setTesting(null)} onDone={reloadTests}/>}
  </div>;
}

function Steps({step}) {
  const names = [t('course.lesson.step_words'), t('course.lesson.step_pattern'), t('course.lesson.step_quiz'), t('course.lesson.step_speak')];
  return <ol className="cx-steps" aria-label={t('course.lesson.steps')}>{names.map((n, i) => <li key={n} className={i < step ? 'done' : i === step ? 'now' : ''} aria-current={i === step ? 'step' : undefined}><span>{i < step ? <Check size={13}/> : i + 1}</span>{n}</li>)}</ol>;
}

export function LessonPage({id, profile, freePlan, award, say, listen, go, onUpgrade}) {
  useLang();
  const custom = useCustomLessons();
  const lesson = lessonById(id) || (custom || []).find(l => l.id === id) || null;
  const quiz = useMemo(() => lesson ? lessonQuiz(lesson) : [], [lesson]);
  const [step, setStep] = useState(0), [q, setQ] = useState(0), [picked, setPicked] = useState(null), [right, setRight] = useState(0);
  const [heard, setHeard] = useState(''), [mic, setMic] = useState(false), [finished, setFinished] = useState(false);
  if (!lesson && custom === null && String(id).startsWith('custom-')) return <div className="page"><p>{t('course.utest.loading')}</p></div>;
  if (!lesson) return <div className="page"><p>{t('course.lesson.missing')}</p><button type="button" className="cx-btn" onClick={() => go('course')}>{t('course.lesson.back')}</button></div>;
  if (lessonLocked(lesson.id, freePlan)) return <div className="page cx-locked-page"><Lock size={30}/><h1>{lesson.title}</h1><p>{t('course.lesson.locked')}</p><button type="button" className="cx-btn" onClick={onUpgrade}>{t('course.page.unlock')} <ArrowRight size={17}/></button> <button type="button" className="cx-link" onClick={() => go('course')}>{t('course.lesson.back')}</button></div>;
  const idx = ALL_LESSONS.findIndex(l => l.id === lesson.id), following = idx >= 0 ? ALL_LESSONS[idx + 1] : null;
  const item = quiz[q];
  const choose = opt => { if (picked !== null) return; setPicked(opt); if (opt === item.answer) setRight(r => r + 1); };
  const nextQ = () => { setPicked(null); if (q < quiz.length - 1) setQ(q + 1); else setStep(3); };
  const speak = () => { setHeard(''); const okListen = listen(text => setHeard(text), () => setMic(false)); setMic(!!okListen); };
  const words = s => s.toLowerCase().replace(/[^a-z' ]/g, '').split(/\s+/).filter(Boolean);
  const target = words(lesson.speak), said = new Set(words(heard)), match = heard ? Math.round(target.filter(w => said.has(w)).length / target.length * 100) : 0;
  const finish = () => {
    if (finished) return; setFinished(true);
    award({id: lessonRef(lesson.id), title: t('course.lesson.award', {v0: lesson.title}), words: lesson.words.map(w => w.en), summary: t('course.lesson.summary', {v0: right, v1: quiz.length})});
  };
  return <div className="page cx-lesson-page">
    <button type="button" className="cx-link" onClick={() => go('course')}>← {t('course.lesson.back')}</button>
    <header className="cx-lesson-head"><span className="eyebrow">{lesson.level} · {t('course.lesson.label', {v0: lesson.index})}</span><h1>{lesson.title}</h1><p>{lesson.goal}</p></header>
    <Steps step={finished ? 4 : step}/>
    {step === 0 && <section className="cx-card" aria-labelledby="cx-words"><h2 id="cx-words">{t('course.lesson.words_title')}</h2><p className="cx-hint">{t('course.lesson.words_hint')}</p>
      <div className="cx-words">{lesson.words.map((w, i) => <button type="button" key={w.en} className="cx-word" style={{'--i': i}} onClick={() => say(w.ex, .9)}>
        <span className="cx-word-top"><b lang="en">{w.en}</b><Volume2 size={16}/></span><span className="cx-ar" lang="ar" dir="rtl">{w.ar}</span><small lang="en">{w.ex}</small></button>)}</div>
      <button type="button" className="cx-btn" onClick={() => setStep(1)}>{t('course.lesson.next')} <ArrowRight size={17}/></button></section>}
    {step === 1 && <section className="cx-card" aria-labelledby="cx-pattern"><h2 id="cx-pattern">{t('course.lesson.pattern_title')}</h2>
      <p className="cx-pattern" lang="en">{lesson.pattern.form}</p>
      <ul className="cx-examples">{lesson.pattern.examples.map(e => <li key={e}><button type="button" onClick={() => say(e, .9)} aria-label={t('course.lesson.listen_to', {v0: e})}><Volume2 size={16}/></button><Tappable text={e} say={say}/></li>)}</ul>
      <button type="button" className="cx-btn" onClick={() => setStep(2)}>{t('course.lesson.to_quiz')} <ArrowRight size={17}/></button></section>}
    {step === 2 && item && <section className="cx-card" aria-labelledby="cx-quiz"><h2 id="cx-quiz">{t('course.lesson.quiz_title', {v0: q + 1, v1: quiz.length})}</h2>
      <p className="cx-question">{item.kind === 'meaning' ? t('course.lesson.q_meaning', {v0: item.prompt}) : t('course.lesson.q_gap')}</p>
      {item.kind === 'gap' && <p className="cx-gap" lang="en">{item.prompt}</p>}
      <div className="cx-options">{item.options.map(o => <button type="button" key={o} className={'cx-option' + (picked !== null && o === item.answer ? ' right' : '') + (picked === o && o !== item.answer ? ' wrong' : '')} onClick={() => choose(o)} disabled={picked !== null} lang={item.kind === 'meaning' ? 'ar' : 'en'} dir={item.kind === 'meaning' ? 'rtl' : 'ltr'}>{o}</button>)}</div>
      <p role="status" className="cx-feedback">{picked === null ? '' : picked === item.answer ? t('course.lesson.right') : t('course.lesson.wrong', {v0: item.answer})}</p>
      {picked !== null && <button type="button" className="cx-btn" onClick={nextQ}>{q < quiz.length - 1 ? t('course.lesson.next') : t('course.lesson.to_speak')} <ArrowRight size={17}/></button>}</section>}
    {step === 3 && !finished && <section className="cx-card" aria-labelledby="cx-speak"><h2 id="cx-speak">{t('course.lesson.speak_title')}</h2>
      <p className="cx-pattern" lang="en"><Tappable text={lesson.speak} say={say}/></p>
      <div className="cx-row"><button type="button" className="cx-btn ghost" onClick={() => say(lesson.speak, .85)}><Volume2 size={17}/> {t('course.lesson.listen')}</button>
        <button type="button" className={'cx-btn' + (mic ? ' live' : '')} onClick={speak}><Mic size={17}/> {mic ? t('course.lesson.listening') : t('course.lesson.speak')}</button></div>
      {heard && <p className="cx-heard"><span>{t('course.lesson.heard')}</span> <q lang="en">{heard}</q> <b>{t('course.lesson.match', {v0: match})}</b></p>}
      <button type="button" className="cx-btn" onClick={finish}>{t('course.lesson.finish')} <Check size={17}/></button>
      <small className="cx-hint">{t('course.lesson.speak_note')}</small></section>}
    {finished && <section className="cx-card cx-done" aria-labelledby="cx-done"><span className="cx-burst"><Sparkles size={28}/></span><h2 id="cx-done">{t('course.lesson.done_title')}</h2>
      <p>{t('course.lesson.done_text', {v0: right, v1: quiz.length})}</p>
      <div className="cx-row">
        <button type="button" className="cx-btn" onClick={() => go(PRACTICE_PAGE[lesson.practice.kind] || 'practice')}>{t('course.lesson.practice_' + lesson.practice.kind)} <ArrowRight size={17}/></button>
        {following && <button type="button" className="cx-btn ghost" onClick={() => lessonLocked(following.id, freePlan) ? onUpgrade() : go('lesson/' + following.id)}>{t('course.lesson.next_lesson')}: {following.title}</button>}
      </div></section>}
  </div>;
}

export function LibraryPage({situations = [], readerTexts = [], scenes = [], freePlan, go, onUpgrade}) {
  useLang();
  const total = courseTotals();
  const open = (kind, id, page) => freePlan && !isFree(kind, id) ? onUpgrade() : go(page);
  const Row = ({kind, id, title, meta, page}) => { const locked = freePlan && !isFree(kind, id); return <li><button type="button" className={'cx-lib-item' + (locked ? ' locked' : '')} onClick={() => open(kind, id, page)}><b>{title}</b><small>{meta}</small>{freePlan && (locked ? <LockBadge/> : <FreeBadge/>)}</button></li>; };
  const cards = [
    {icon: GraduationCap, title: t('course.library.course'), n: t('course.library.course_n', {v0: total.lessons, v1: total.units}), page: 'course'},
    {icon: MessagesSquare, title: t('course.library.situations'), n: t('course.library.items', {v0: situations.length}), page: 'situations'},
    {icon: BookOpen, title: t('course.library.reader'), n: t('course.library.items', {v0: readerTexts.length}), page: 'reader'},
    {icon: MapIcon, title: t('course.library.scenes'), n: t('course.library.items', {v0: scenes.length}), page: 'world'},
    {icon: AudioLines, title: t('course.library.voice'), n: t('course.library.voice_n'), page: 'voice'},
    {icon: PenLine, title: t('course.library.writing'), n: t('course.library.writing_n'), page: 'writing'},
    {icon: Layers3, title: t('course.library.review'), n: t('course.library.review_n'), page: 'review'},
  ];
  return <div className="page cx-page">
    <header className="cx-hero"><div><span className="eyebrow">{t('course.library.eyebrow')}</span><h1>{t('course.library.title')}</h1><p>{t('course.library.lead')}</p></div><span className="cx-lib-icon"><LibraryIcon size={46}/></span></header>
    {freePlan && <div className="cx-freebar"><Sparkles size={18}/><p>{t('course.library.free_note')}</p><button type="button" onClick={onUpgrade}>{t('course.page.unlock')} <ArrowRight size={15}/></button></div>}
    <div className="cx-lib-cards">{cards.map(({icon: I, title, n, page}, i) => <button type="button" key={page} className="cx-lib-card" style={{'--i': i}} onClick={() => go(page)}><I size={24}/><b>{title}</b><small>{n}</small></button>)}</div>
    <section className="cx-lib-section" aria-labelledby="cx-lib-course"><h2 id="cx-lib-course">{t('course.library.course')}</h2>
      {COURSE.map(u => <div key={u.id} className="cx-lib-unit"><h3>{u.level} · {u.title}</h3><ul className="cx-lib-list">{u.lessons.map(l => <Row key={l.id} kind="lessons" id={l.id} title={l.title} meta={l.goal} page={'lesson/' + l.id}/>)}</ul></div>)}</section>
    <section className="cx-lib-section" aria-labelledby="cx-lib-sit"><h2 id="cx-lib-sit">{t('course.library.situations')}</h2><ul className="cx-lib-list">{situations.map(s => <Row key={s.id} kind="situations" id={s.id} title={s.title} meta={[s.level, s.category].filter(Boolean).join(' · ')} page="situations"/>)}</ul></section>
    <section className="cx-lib-section" aria-labelledby="cx-lib-read"><h2 id="cx-lib-read">{t('course.library.reader')}</h2><ul className="cx-lib-list">{readerTexts.map(r => <Row key={r.id} kind="reader" id={r.id} title={r.title} meta={r.level} page="reader"/>)}</ul></section>
    <section className="cx-lib-section" aria-labelledby="cx-lib-scenes"><h2 id="cx-lib-scenes">{t('course.library.scenes')}</h2><ul className="cx-lib-list">{scenes.map(s => <Row key={s.id} kind="scenarios" id={s.id} title={s.title} meta={s.level + ' · ' + s.desc} page="world"/>)}</ul></section>
  </div>;
}

// Sidebar card on the free plan.
export function FreePlanCard({onUpgrade}) {
  useLang();
  return <div className="cx-side-free"><b><Crown size={15}/> {t('course.side.title')}</b><p>{t('course.side.text')}</p><button type="button" onClick={onUpgrade}>{t('course.side.cta')}</button></div>;
}

// Today page: the next course lesson, first thing a learner sees.
export function NextLessonCard({profile, freePlan, openLesson, go}) {
  useLang();
  const next = nextLesson(profile, freePlan), done = doneLessons(profile).size, total = courseTotals().lessons;
  return <><section className="cx-next" aria-labelledby="cx-next-title">
    <span className="cx-next-icon"><GraduationCap size={26}/></span>
    <div><span className="eyebrow">{t('course.next.eyebrow', {v0: done, v1: total})}</span>
      <h2 id="cx-next-title">{next ? next.title : t('course.next.all_done')}</h2>
      <p>{next ? next.goal : t('course.next.all_done_text')}</p></div>
    {next ? <button type="button" className="cx-btn" onClick={() => openLesson(next.id)}>{done ? t('course.page.continue') : t('course.page.start')} <ArrowRight size={17}/></button>
      : <button type="button" className="cx-btn ghost" onClick={() => go('course')}>{t('course.next.open')}</button>}
  </section><GoalCard/></>;
}
