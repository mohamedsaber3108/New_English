# Design tokens (SHC-1)

`client/src/styles/tokens.css` holds the colour roles and the type scale. Motion tokens are in
`client/src/styles/motion-tokens.css` (`docs/motion-tokens.json`). Both are imported first by `client/src/styles.css`.

## Colour roles

Dark is the default. Light applies under `:root[data-theme=light]`, the same switch the legacy variables use.

| Role | Used for | Dark | Light |
|---|---|---|---|
| `--usam-color-surface` | card and panel background | `#0d2925` | `#fff` |
| `--usam-color-text` | body text | `#eef6f2` | `#0a2c27` |
| `--usam-color-muted` | secondary text | `#9cb9b0` | `#59756c` |
| `--usam-color-accent` | links, icons, highlights | `#8fd6c2` | `#087c65` |
| `--usam-color-danger` | errors, destructive actions | `#efa899` | `#b55746` |
| `--usam-color-success` | confirmations, "done" | `#22a687` | `#0f846d` |
| `--usam-color-warning` | cautions, attention | `#e2b953` | `#b88727` |
| `--usam-color-focus` | keyboard focus ring | `#8de5b9` | `#087c65` |

**`focus` in light mode changed on purpose.** The old ring (`#8de5b9`) is about 1.5:1 on white, below the 3:1 that WCAG asks
for a focus indicator. Light now uses `#087c65`: about 5.2:1 on white and about 4.5:1 on every light surface (checked in
`tests/design-tokens.test.mjs` with a contrast calculation). Dark keeps `#8de5b9` (about 10:1). **Where this shows.** Only on a light
surface. The operations console can be shown in light (the page header has the theme switch): the page behind it is light, but
its cards, tables, quick-search panel and step-up dialog have **fixed dark fills in both themes**. So `admin.css` sets
`--usam-color-focus: #8de5b9` on those panels (`.x-card`, `.ad-table-wrap`, `.ad-pal`, `.ad-search`) and the ring inside them is unchanged,
while controls directly on the light page (the section tabs, the header buttons) get the darker ring. It is set per panel, not on
the console root, because a pale ring on the light page would be 1.4:1. `tests/e2e/admin.e2e.mjs` measures this in light mode:
every focusable control has a ring from the role, with at least 3:1 against the opaque colour right behind it, on the overview,
the KPI section, a table screen, the admins section with the permissions matrix, and the step-up dialog. Any new fixed-dark panel
must be added to that rule. The console sits inside `.marketing`, whose `button`, `input`, `select` and `textarea` focus ring is
the marketing `--m-lime` (`#b88727` in light, 2.9:1 on the light page). A second `admin.css` rule outranks it for every control
inside `.ad-page` and the step-up dialog, so they all use the role. The other roles are unchanged.

The older names now point at the roles with the same values: `--surface`, `--text`, `--muted`, `--mint` (accent), `--coral`
(danger), `--teal` (success), `--gold` (warning). New CSS should use the `--usam-color-*` names.

## Type scale

`--usam-text-2xs` 9px, `xs` 10, `sm` 11, `base` 12, `md` 13, `lg` 14, `xl` 16, `2xl` 18, `3xl` 20, `4xl` 22, `5xl` 24. Display
sizes above that (26px to 88px) are one-off and keep their own values.

## This change looks the same

The values were taken from what the screens already used. In `styles.css` only an exact match was swapped: a
`font-size` that equals a step, and, inside rules that apply to one theme only, a colour that equals that theme's role
value. A hard-coded colour in a rule that applies to both themes was left alone, because a role has a different value in
light. In `admin.css` only the four `outline: ... solid #8de5b9` focus rings now use the focus role, written
`var(--usam-color-focus, #8de5b9)` so the old colour is the fallback if the tokens file is ever missing.

`tests/design-tokens.test.mjs` proves it: it resolves every rule of `styles.css` and `admin.css` for the dark and the
light theme and compares it with the copy saved before the change (`tests/fixtures/*-before-tokens.css`). Delete those
two fixtures once the tokens are well established and a later change makes them out of date; until then, a change to a
value in either file is reported there.

## Not done here

- Many hard-coded colours remain in `styles.css`. Most are one-off shades with no role. Mapping them needs a design decision, not a mechanical swap.
- `marketing.css`, `landing.css` and `customer.css` still use their own focus colours (`#b8f3cf`, `#8de4b9`,
  `--m-lime`). They differ from the focus role, so changing them would change the look.
- No contrast change. Light-theme contrast of the roles is a separate pass.
