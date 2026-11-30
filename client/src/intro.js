// Landing intro (FE-10 / ENG-FE-08): when to show it. Pure, so tests/intro.test.mjs can run it in Node.
// Shown only on the landing page, once per visit (sessionStorage), and never when the visitor asks for reduced motion.
export const INTRO_KEY = 'usam.language.intro';
export const INTRO_MS = 5000; // same value as --usam-motion-duration-hero in styles/motion-tokens.css

export function prefersReducedMotion(win = globalThis) {
  try { return !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

// storage: sessionStorage (or a stand-in). If storage is blocked we cannot remember the visit, so we do not show it.
export function shouldShowIntro({page, storage, reducedMotion}) {
  if (page !== 'landing' || reducedMotion) return false;
  try { return storage?.getItem(INTRO_KEY) !== 'seen'; } catch { return false; }
}

export function markIntroSeen(storage) {
  try { storage?.setItem(INTRO_KEY, 'seen'); } catch {}
}
