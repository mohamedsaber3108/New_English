// SHC-2 UI kit: Dialog (modal). role=dialog, aria-modal, named by its title (aria-labelledby) and described by `description`.
// Keyboard: Tab and Shift+Tab stay inside (focus trap), Esc closes. Focus moves in when it opens (an element marked
// data-autofocus, else the first focusable one, else the dialog) and returns to the element that opened it when it closes. The
// page behind does not scroll. Clicking the dim backdrop closes it (turn off with closeOnBackdrop={false} for a form that
// must not be lost). It is drawn in a portal on document.body; `dir` sets the direction (the close button sits at the
// inline-end, so it is on the left in Arabic).
import React, {useEffect, useId, useRef} from 'react';
import {createPortal} from 'react-dom';
import {trapTabTarget} from './keys.js';

export const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const visible = el => !el.hidden && (el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0);

export function Dialog({open, onClose, title, description, children, actions, closeLabel = 'إغلاق', closeOnBackdrop = true, dir, className = '', initialFocus}) {
  const panel = useRef(null), returnTo = useRef(null), uid = useId().replace(/:/g, ''), titleId = 'usam-dialog-title-' + uid, descId = 'usam-dialog-desc-' + uid;
  useEffect(() => {
    if (!open) return undefined;
    returnTo.current = document.activeElement;
    const el = panel.current, items = [...el.querySelectorAll(FOCUSABLE)].filter(visible);
    (initialFocus?.current || el.querySelector('[data-autofocus]') || items[0] || el).focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      const back = returnTo.current;
      if (back && typeof back.focus === 'function' && document.contains(back)) back.focus();
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- runs when it opens or closes only
  if (!open) return null;
  const onKeyDown = e => {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); onClose?.(); return; }
    if (e.key !== 'Tab') return;
    const items = [...panel.current.querySelectorAll(FOCUSABLE)].filter(visible), at = items.indexOf(document.activeElement);
    const next = trapTabTarget(e.shiftKey, at, items.length);
    e.preventDefault();
    (next === null ? panel.current : items[next]).focus();
  };
  const body = <div className="usam-dialog-backdrop" onMouseDown={e => { if (closeOnBackdrop && e.target === e.currentTarget) { e.preventDefault(); /* keep the browser from moving focus to the page, so focus can return to the opener */ onClose?.(); } }}>
    <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descId : undefined} tabIndex={-1} dir={dir} className={`usam-dialog ${className}`.trim()} onKeyDown={onKeyDown}>
      <div className="usam-dialog-head">
        <h2 id={titleId} className="usam-dialog-title">{title}</h2>
        <button type="button" className="usam-dialog-close" aria-label={closeLabel} onClick={() => onClose?.()}><span aria-hidden="true">×</span></button>
      </div>
      {description ? <p id={descId} className="usam-dialog-desc">{description}</p> : null}
      <div className="usam-dialog-body">{children}</div>
      {actions ? <div className="usam-dialog-actions">{actions}</div> : null}
    </div>
  </div>;
  return typeof document === 'undefined' ? body : createPortal(body, document.body);
}
