// SHC-2 UI kit: Button. A real <button>, type="button" unless you say submit. `loading` keeps the button focusable (so a
// keyboard user does not lose their place) but blocks it: aria-disabled and aria-busy are set, and a click or Enter/Space does
// nothing (no onClick, no form submit). `disabled` is the normal disabled button. Colours come from the SHC-1 roles (ui.css).
import React, {forwardRef} from 'react';

export const BUTTON_VARIANTS = ['primary', 'secondary', 'danger', 'ghost'];
export const BUTTON_SIZES = ['sm', 'md'];

export const Button = forwardRef(function Button({variant = 'secondary', size = 'md', loading = false, disabled = false, type = 'button', icon = null, className = '', onClick, children, ...rest}, ref) {
  const v = BUTTON_VARIANTS.includes(variant) ? variant : 'secondary', s = BUTTON_SIZES.includes(size) ? size : 'md';
  const click = e => { if (loading) { e.preventDefault(); return; } onClick?.(e); }; // preventDefault also stops a submit button from sending its form
  return <button ref={ref} type={type} className={`usam-btn usam-btn-${v} usam-btn-${s} ${className}`.trim()} disabled={disabled} aria-disabled={loading || undefined} aria-busy={loading || undefined} onClick={click} {...rest}>
    {icon ? <span className="usam-btn-icon" aria-hidden="true">{icon}</span> : null}
    <span className="usam-btn-label">{children}</span>
  </button>;
});
