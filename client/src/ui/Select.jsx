// SHC-2 UI kit: Select. A native <select> with a visible label, an optional hint and an error message wired with aria. Native on
// purpose: the keyboard, the screen reader, the phone picker and right-to-left all work without code of our own.
import React, {forwardRef, useId} from 'react';

export const Select = forwardRef(function Select({label, options = [], placeholder, hint, error, id, className = '', children, ...rest}, ref) {
  const auto = useId(), sid = id || 'usam-select-' + auto.replace(/:/g, ''), hintId = hint ? sid + '-hint' : null, errId = error ? sid + '-error' : null;
  const described = [hintId, errId].filter(Boolean).join(' ') || undefined;
  // with a placeholder and no value given, start on the placeholder (not on the first real option)
  const start = placeholder && rest.value === undefined && rest.defaultValue === undefined ? {defaultValue: ''} : {};
  return <div className={`usam-field ${error ? 'has-error' : ''} ${className}`.trim()}>
    <label className="usam-label" htmlFor={sid}>{label}</label>
    <select ref={ref} id={sid} className="usam-select" aria-invalid={error ? true : undefined} aria-describedby={described} {...start} {...rest}>
      {placeholder ? <option value="" disabled hidden>{placeholder}</option> : null}
      {children ?? options.map(o => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
    </select>
    {hint ? <p className="usam-hint" id={hintId}>{hint}</p> : null}
    {error ? <p className="usam-error" id={errId} role="alert">{error}</p> : null}
  </div>;
});
