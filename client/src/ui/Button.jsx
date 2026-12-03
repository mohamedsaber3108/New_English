// SHC-2 UI kit: Button. A real <button>, type="button" unless you say submit. `loading` disables it and sets aria-busy, so
// a second click cannot happen and a screen reader hears that it is working. Colours come from the SHC-1 roles (ui.css).
import React, {forwardRef} from 'react';

export const BUTTON_VARIANTS = ['primary', 'secondary', 'danger', 'ghost'];
export const BUTTON_SIZES = ['sm', 'md'];

export const Button = forwardRef(function Button({variant = 'secondary', size = 'md', loading = false, disabled = false, type = 'button', icon = null, className = '', children, ...rest}, ref) {
  const v = BUTTON_VARIANTS.includes(variant) ? variant : 'secondary', s = BUTTON_SIZES.includes(size) ? size : 'md';
  return <button ref={ref} type={type} className={`usam-btn usam-btn-${v} usam-btn-${s} ${className}`.trim()} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
    {icon ? <span className="usam-btn-icon" aria-hidden="true">{icon}</span> : null}
    <span className="usam-btn-label">{children}</span>
  </button>;
});
