// SHC-2 UI kit: the keyboard and list rules as pure functions, so Node tests can check them without a browser.

// A key press with Alt, Ctrl or Meta (Cmd) held is a browser or system shortcut (Alt+Left is Back, Ctrl+Home scrolls ...): the
// kit's own key handling must leave it alone.
export const hasShortcutModifier = e => !!(e && (e.altKey || e.ctrlKey || e.metaKey));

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

// Toasts. Adds one to the list and keeps at most `max`. When there are too many, the OLDEST NON-ERROR toast goes first (an error
// is something the person must see, so it is only removed when every older toast is an error: then the oldest error goes).
// The toast just added is never the one removed. Returns a new list; the input is not changed.
export function addToast(list, toast, max = 5) {
  const out = [...list, toast];
  while (out.length > max) {
    const older = out.slice(0, -1), i = older.findIndex(t => t.kind !== 'error');
    out.splice(i >= 0 ? i : 0, 1);
  }
  return out;
}
// How long a toast stays when the caller does not say: an error stays until it is dismissed (0), the others 6 seconds.
export const defaultDuration = kind => kind === 'error' ? 0 : 6000;
