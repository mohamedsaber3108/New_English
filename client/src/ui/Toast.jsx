// SHC-2 UI kit: Toast. Wrap the app once in <ToastProvider>, then call useToast().show('Saved') from any component.
// Two live regions exist from the start (a screen reader only hears text added to a region that is already there):
// role="status" (polite) for info and success, role="alert" (assertive) for errors. A toast goes away by itself after
// `duration` ms (default 6000; 0 keeps it until dismissed), but NOT while the pointer is over it or focus is inside it,
// and it always has a dismiss button. At most 5 are shown; the oldest goes first.
import React, {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';

export const TOAST_KINDS = ['info', 'success', 'error'];
const MAX = 5;
const ToastContext = createContext(null);
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast needs a <ToastProvider> above it.');
  return ctx;
}

function ToastItem({toast, onDismiss, dismissLabel}) {
  const timer = useRef(null), left = useRef(toast.duration), started = useRef(0);
  const start = useCallback(() => { if (!(left.current > 0) || timer.current) return; started.current = Date.now(); timer.current = setTimeout(() => onDismiss(toast.id), left.current); }, [onDismiss, toast.id]);
  const pause = useCallback(() => { if (!timer.current) return; clearTimeout(timer.current); timer.current = null; left.current = Math.max(left.current - (Date.now() - started.current), 1000); }, []);
  useEffect(() => { start(); return () => { clearTimeout(timer.current); timer.current = null; }; }, [start]);
  return <div className={`usam-toast usam-toast-${toast.kind}`} onMouseEnter={pause} onMouseLeave={start} onFocus={pause} onBlur={start}>
    <p className="usam-toast-text">{toast.message}</p>
    <button type="button" className="usam-toast-close" aria-label={dismissLabel} onClick={() => onDismiss(toast.id)}><span aria-hidden="true">×</span></button>
  </div>;
}

export function ToastProvider({children, label = 'الإشعارات', dismissLabel = 'إغلاق الإشعار', dir}) {
  const [items, setItems] = useState([]), seq = useRef(0);
  const dismiss = useCallback(id => setItems(list => list.filter(t => t.id !== id)), []);
  const show = useCallback((message, {kind = 'info', duration = 6000} = {}) => {
    const id = ++seq.current;
    setItems(list => [...list, {id, message: String(message), kind: TOAST_KINDS.includes(kind) ? kind : 'info', duration: Number(duration) >= 0 ? Number(duration) : 6000}].slice(-MAX));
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
