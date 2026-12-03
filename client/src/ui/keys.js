// SHC-2 UI kit: the keyboard rules as pure functions, so Node tests can check them without a browser.

// Tabs. `dir` is the text direction of the tab list. In a right-to-left list the visual order is reversed, so ArrowRight goes
// to the PREVIOUS tab and ArrowLeft to the next one. Home and End go to the first and last tab. Any other key returns null.
export function tabKeyTarget(key, index, count, dir = 'ltr') {
  if (!(count > 0)) return null;
  const forward = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight', back = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === forward) return (index + 1) % count;
  if (key === back) return (index - 1 + count) % count;
  return null;
}

// Dialog focus trap. activeIndex is the position of the focused element among the dialog's focusable elements (-1 when focus is
// on the dialog itself or outside the list). Returns the index to focus, wrapping at both ends; null when nothing can be focused.
export function trapTabTarget(shift, activeIndex, count) {
  if (!(count > 0)) return null;
  if (activeIndex < 0) return shift ? count - 1 : 0;
  return shift ? (activeIndex - 1 + count) % count : (activeIndex + 1) % count;
}
