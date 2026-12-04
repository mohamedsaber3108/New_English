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

// Focus stays inside the intro while it shows (UX review: Tab landed under the overlay).
// Preferred: make the page under it inert. Fallback when the browser has no `inert`: keep Tab on the only control.
export const supportsInert = (win = globalThis) => !!win.HTMLElement && 'inert' in win.HTMLElement.prototype;

// Marks every sibling of `el` inert and returns an undo function (safe to call twice).
// A sibling that was already inert is left alone and stays inert after the undo.
export function inertSiblings(el) {
  let changed = [];
  for (const s of el?.parentElement?.children || []) if (s !== el && !s.inert) { s.inert = true; changed.push(s); }
  return () => { changed.forEach(s => { s.inert = false; }); changed = []; };
}

// Fallback focus loop: Tab and Shift+Tab stay on `only`. Returns true when it handled the key.
export function trapTab(e, only) {
  if (e.key !== 'Tab' || !only) return false;
  e.preventDefault();
  only.focus({preventScroll: true});
  return true;
}
