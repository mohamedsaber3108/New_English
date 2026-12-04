// SHC-2 UI kit: Toast. Wrap the app once in <ToastProvider>, then call useToast().show('Saved') from any component.
// Two live regions exist from the start (a screen reader only hears text added to a region that is already there):
// role="status" (polite) for info and success, role="alert" (assertive) for errors. A toast goes away by itself after
// `duration` ms (default 6000; 0 keeps it until dismissed). An ERROR stays until it is dismissed unless you give it a duration.
// A timer never runs while the pointer is over the toast OR focus is inside it (two separate flags: leaving with the mouse
// does not restart the timer while focus is still inside, and the other way round). Every toast has a dismiss button. At most 5
// are shown; when there are more, the oldest non-error goes first (an error is removed only when every older toast is an error).
import React, {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {addToast, defaultDuration} from './keys.js';

export const TOAST_KINDS = ['info', 'success', 'error'];
const MAX = 5;
const ToastContext = createContext(null);
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast needs a <ToastProvider> above it.');
  return ctx;
}

function ToastItem({toast, onDismiss, dismissLabel}) {
  const timer = useRef(null), left = useRef(toast.duration), started = useRef(0), flags = useRef({hover: false, focus: false});
  const start = useCallback(() => { if (!(left.current > 0) || timer.current) return; started.current = Date.now(); timer.current = setTimeout(() => onDismiss(toast.id), left.current); }, [onDismiss, toast.id]);
  const pause = useCallback(() => { if (!timer.current) return; clearTimeout(timer.current); timer.current = null; left.current = Math.max(left.current - (Date.now() - started.current), 1000); }, []);
  const update = useCallback(() => { if (flags.current.hover || flags.current.focus) pause(); else start(); }, [pause, start]);
  useEffect(() => { start(); return () => { clearTimeout(timer.current); timer.current = null; }; }, [start]);
  return <div className={`usam-toast usam-toast-${toast.kind}`}
    onMouseEnter={() => { flags.current.hover = true; update(); }} onMouseLeave={() => { flags.current.hover = false; update(); }}
    onFocus={() => { flags.current.focus = true; update(); }} onBlur={e => { if (e.currentTarget.contains(e.relatedTarget)) return; flags.current.focus = false; update(); }}>
    <p className="usam-toast-text">{toast.message}</p>
    <button type="button" className="usam-toast-close" aria-label={dismissLabel} onClick={() => onDismiss(toast.id)}><span aria-hidden="true">×</span></button>
  </div>;
}

export function ToastProvider({children, label = 'الإشعارات', dismissLabel = 'إغلاق الإشعار', dir}) {
  const [items, setItems] = useState([]), seq = useRef(0);
  const dismiss = useCallback(id => setItems(list => list.filter(t => t.id !== id)), []);
  const show = useCallback((message, {kind = 'info', duration} = {}) => {
    const id = ++seq.current, k = TOAST_KINDS.includes(kind) ? kind : 'info';
    setItems(list => addToast(list, {id, message: String(message), kind: k, duration: Number(duration) >= 0 ? Number(duration) : defaultDuration(k)}, MAX));
    return id;
  }, []);
  const api = useMemo(() => ({show, dismiss, clear: () => setItems([])}), [show, dismiss]);
  const polite = items.filter(t => t.kind !== 'error'), urgent = items.filter(t => t.kind === 'error');
  return <ToastContext.Provider value={api}>
    {children}
    <div className="usam-toasts" role="region" aria-label={label} dir={dir}>
      <div role="status" aria-live="polite" aria-atomic="false">{polite.map(t => <ToastItem key={t.id} toast={t} onDismiss={dismiss} dismissLabel={dismissLabel}/>)}</div>
      <div role="alert" aria-live="assertive" aria-atomic="false">{urgent.map(t => <ToastItem key={t.id} toast={t} onDismiss={dismiss} dismissLabel={dismissLabel}/>)}</div>
    </div>
  </ToastContext.Provider>;
}
