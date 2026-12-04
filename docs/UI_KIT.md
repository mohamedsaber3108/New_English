# UI kit (SHC-2)

`client/src/ui/`: Button, Dialog, Toast, Tabs and Select. **No existing screen uses them yet** (a test fails if one imports
the kit). They are the building blocks for later screens, so each new screen does not write its own dialog or tabs.

The kit takes every colour, font size and animation time from the SHC-1 design tokens (`docs/DESIGN_TOKENS.md`), which are
already on main.

```js
import {Button, Dialog, ToastProvider, useToast, Tabs, Select} from './ui/index.js';
```

`index.js` also loads `ui.css`. The kit has no outside package.

## What every component promises

- **Right to left works with no extra code.** The styles use logical properties only (`padding-inline`, `inset-inline-end`,
  `border-inline-start`), so Arabic and English both lay out correctly. A test fails if `ui.css` uses `left`, `right`,
  `margin-left` and the like.
- **Colours are roles, not hex values** (`--usam-color-surface`, `text`, `muted`, `accent`, `danger`, `success`, `focus`),
  so light and dark both work. Sizes are the type scale (`--usam-text-*`), timing is the motion tokens. A test fails if
  `ui.css` has a hex colour or a font size outside the scale.
- **A visible focus ring** from the `focus` role on every control: `#8de5b9` in dark, the darker `#087c65` in light (over 4.4:1 on every light surface; the old pale ring was 1.5:1). A kit component placed on a panel that is dark in both themes (the operations console's cards) must sit under a rule that sets `--usam-color-focus: #8de5b9` on that panel, as `admin.css` does.
- **Reduced motion** is honoured through the motion tokens (their durations become near zero).

## Components

| Component | Use | Roles and keyboard |
|---|---|---|
| `Button` | `variant`: `primary`, `secondary` (default), `danger`, `ghost`; `size`: `md`, `sm`; `loading`; `icon` | A real `<button type="button">` (`type="submit"` on request). `loading` keeps it focusable (so a keyboard user does not lose their place) but sets `aria-disabled` and `aria-busy` and blocks the click, Enter and Space (no `onClick`, no form submit). `disabled` is the normal disabled button. An icon is `aria-hidden`. |
| `Dialog` | `open`, `onClose`, `title`, `description`, `actions`, `closeOnBackdrop`, `dir`, `initialFocus` | `role="dialog"`, `aria-modal`, `aria-labelledby` (title), `aria-describedby` (description). **Tab and Shift+Tab stay inside the dialog; Esc closes it.** Focus goes to `data-autofocus`, else the first control; on close it returns to what opened the dialog. The page behind does not scroll. The close button is at the inline-end (left in Arabic). |
| `ToastProvider`, `useToast()` | `show(message, {kind: 'info'\|'success'\|'error', duration})`, `dismiss(id)`, `clear()` | A labelled region with two live regions that exist from the start: `role="status"` (polite) for info and success, `role="alert"` for errors. An ordinary toast times out (default 6 s, `0` = stay); **an error stays until dismissed** unless you give it a duration. The timer does not run while the pointer is over the toast **or** focus is inside it (two separate flags). Every toast has a dismiss button. At most 5 at a time: the **oldest non-error goes first**, an error only when every older toast is an error. |
| `Tabs` | `tabs=[{id, label, panel}]`, `value`, `onChange`, `label`, `dir` | `tablist` / `tab` / `tabpanel`, `aria-selected`, `aria-controls`, `aria-labelledby`. Only the selected tab is in the tab order. Arrow keys move and select; **in a right-to-left list ArrowLeft is next and ArrowRight is previous**; Home and End jump. With **Alt, Ctrl or Meta held** the tabs do nothing and do not call `preventDefault`, so browser shortcuts (Alt+Left, Ctrl+Home) keep working. Every panel is in the page (the others are `hidden`). |
| `Select` | `label`, `options=[{value, label, disabled}]` or `<option>` children, `placeholder`, `hint`, `error` | A native `<select>` with a visible `<label for>`. `error` sets `aria-invalid` and is announced (`role="alert"`); hint and error are in `aria-describedby`. Native on purpose: keyboard, screen reader and phone picker come for free. |

The keyboard rules are in `ui/keys.js` as small pure functions (`tabKeyTarget`, `trapTabTarget`).

## Tests

- `tests/ui-kit.test.mjs` (part of `npm test`): the keyboard rules, the markup and aria roles of every component
  (server-rendered), the style rules (tokens only, logical properties only) and that no screen uses the kit yet.
- `tests/e2e/ui-kit.e2e.mjs` (part of `npm run test:e2e`, needs Chrome): the real behaviour in a browser, right to left:
  the focus trap, Esc, focus return, arrow keys in a right-to-left tab list, toasts, the select, the focus ring colour in
  both themes. It builds a small test page from `tests/e2e/ui-kit-harness/`; that page is test code, not a demo for users.

## Not in this PR

- No screen was switched over (`Admin.jsx`, the palette, the step-up dialog and the learner screens keep their own markup).
  Switch them one at a time, each with its own check.
- No `Menu`, `Tooltip`, `Checkbox` or `Input` yet. Add them when a screen needs one.
- The kit sets no document language or direction. The screen (or `dir` on a component) does.
