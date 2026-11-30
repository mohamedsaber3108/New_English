// Landing intro (FE-10 / ENG-FE-08): two speech bubbles, Arabic then English, for about 5 seconds, over the landing page.
// The page renders underneath from the start (the intro only overlays it), so the page's own paint is not delayed.
// Shown once per visit and never under reduced motion (see intro.js). Skip is first in the tab order and gets focus when
// the intro starts. Skip, Esc or the timer end it; focus moves to the page h1 only if it was still on Skip (UX review).
import React, {useEffect, useRef, useState} from 'react';
import './intro.css';
import {INTRO_MS, inertSiblings, markIntroSeen, prefersReducedMotion, shouldShowIntro, supportsInert, trapTab} from './intro.js';

const store = () => { try { return window.sessionStorage; } catch { return null; } };

function focusPageHeading() {
  const h = document.querySelector('main h1');
  if (!h) return;
  if (!h.hasAttribute('tabindex')) { h.setAttribute('tabindex', '-1'); h.addEventListener('blur', () => h.removeAttribute('tabindex'), {once: true}); }
  h.focus({preventScroll: true});
}

export default function LandingIntro() {
  const [show, setShow] = useState(() => shouldShowIntro({page: 'landing', storage: store(), reducedMotion: prefersReducedMotion(window)}));
  const skipRef = useRef(null), rootRef = useRef(null), restoreRef = useRef(() => {});
  // Ends the intro. The page under it stops being inert first, so focus can move there. Focus moves to the page h1
  // only when it was still on the Skip button (in practice always, since focus cannot leave the intro while it shows).
  const finish = () => {
    const onSkip = document.activeElement === skipRef.current;
    restoreRef.current();
    setShow(false);
    if (onSkip) requestAnimationFrame(focusPageHeading);
  };
  useEffect(() => {
    if (!show) return undefined;
    markIntroSeen(store()); // counted as seen as soon as it starts: leaving mid-intro does not replay it in this visit
    const useInert = supportsInert(window);
    if (useInert) restoreRef.current = inertSiblings(rootRef.current);
    skipRef.current?.focus({preventScroll: true});
    const end = finish;
    const timer = setTimeout(end, INTRO_MS);
    const onKey = e => { if (e.key === 'Escape') end(); else if (!useInert) trapTab(e, skipRef.current); };
    addEventListener('keydown', onKey);
    return () => { clearTimeout(timer); removeEventListener('keydown', onKey); restoreRef.current(); };
  }, [show]);
  if (!show) return null;
  return <div className="m-intro" data-intro="on" ref={rootRef}>
    <button type="button" className="m-intro-skip" ref={skipRef} onClick={finish}>تخطي المقدمة</button>
    <div className="m-intro-stage" aria-hidden="true">
      <svg className="m-intro-wave" viewBox="0 0 120 24" focusable="false">{[8, 16, 10, 20, 12, 18, 9, 15, 11].map((h, i) => <rect key={i} x={i * 13 + 2} y={12 - h / 2} width="6" height={h} rx="3"/>)}</svg>
      <p className="m-intro-bubble m-intro-ar" lang="ar" dir="rtl">أهلًا! جاهز تتكلم؟</p>
      <p className="m-intro-bubble m-intro-en" lang="en" dir="ltr">Hi! Ready to talk?</p>
      <span className="m-intro-typing"><i/><i/><i/></span>
    </div>
  </div>;
}
