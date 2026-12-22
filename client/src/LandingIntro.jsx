import {t, translatorFor} from './i18n/index.js';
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
  const skipRef = useRef(null), rootRef = useRef(null), restoreRef = useRef(() => {}), activeRef = useRef(false);
  // Ends the intro. The page under it stops being inert first, so focus can move there. Focus moves to the page h1
  // when it is on Skip, or nowhere (body / null, e.g. the browser took it): the visitor never chose a place in the page.
  const finish = () => {
    const a = document.activeElement, toHeading = a === skipRef.current || !a || a === document.body;
    activeRef.current = false;
    restoreRef.current();
    setShow(false);
    if (toHeading) requestAnimationFrame(focusPageHeading);
  };
  useEffect(() => {
    if (!show) return undefined;
    markIntroSeen(store()); // counted as seen as soon as it starts: leaving mid-intro does not replay it in this visit
    activeRef.current = true;
    // Inert on the page under the intro when the browser has it, and always the Tab loop and focus guards: with every
    // sibling inert, Skip is the only focusable element, so a plain Tab would leave the document (UX review, FE-10b).
    if (supportsInert(window)) restoreRef.current = inertSiblings(rootRef.current);
    const skip = () => skipRef.current, back = () => { if (activeRef.current) skip()?.focus({preventScroll: true}); };
    back();
    const end = finish;
    const timer = setTimeout(end, INTRO_MS);
    const onKey = e => { if (e.key === 'Escape') end(); else trapTab(e, skip()); };
    const onFocusIn = e => { if (rootRef.current && !rootRef.current.contains(e.target)) back(); };
    const onFocusOut = e => { if (!e.relatedTarget || !rootRef.current?.contains(e.relatedTarget)) setTimeout(back, 0); };
    addEventListener('keydown', onKey);
    document.addEventListener('focusin', onFocusIn);
    const s = skip(); s?.addEventListener('focusout', onFocusOut);
    return () => { activeRef.current = false; clearTimeout(timer); removeEventListener('keydown', onKey); document.removeEventListener('focusin', onFocusIn); s?.removeEventListener('focusout', onFocusOut); restoreRef.current(); };
  }, [show]);
  if (!show) return null;
  return <div className="m-intro" data-intro="on" ref={rootRef}>
    <button type="button" className="m-intro-skip" ref={skipRef} onClick={finish}>{t('intro.landing_intro.1')}</button>
    <div className="m-intro-stage" aria-hidden="true">
      <svg className="m-intro-wave" viewBox="0 0 120 24" focusable="false">{[8, 16, 10, 20, 12, 18, 9, 15, 11].map((h, i) => <rect key={i} x={i * 13 + 2} y={12 - h / 2} width="6" height={h} rx="3"/>)}</svg>
      <p className="m-intro-bubble m-intro-ar" lang="ar" dir="rtl">{translatorFor('ar').t('intro.landing_intro.2')}</p>
      <p className="m-intro-bubble m-intro-en" lang="en" dir="ltr">Hi! Ready to talk?</p>
      <span className="m-intro-typing"><i/><i/><i/></span>
    </div>
  </div>;
}
