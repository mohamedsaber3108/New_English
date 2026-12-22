# Shared USAM kit (order 018)

These files are exact copies of the shared kit. Do not edit them here: change the kit and copy again.

## Motion tokens and admin AI contract (ENL-UI-01)

| Copy in this repo | Kit source |
|---|---|
| `client/src/styles/motion-tokens.css` | `/home/ec2-user/projects/usam-ops-status/outputs/_shared/kit/motion-tokens.css` |
| `docs/motion-tokens.json` | `/home/ec2-user/projects/usam-ops-status/outputs/_shared/kit/motion-tokens.json` |
| `docs/ADMIN_AI_CONTRACT.json` | `/home/ec2-user/projects/usam-ops-status/outputs/_shared/kit/ADMIN_AI_CONTRACT.json` |

Kit commit: `73eb3bf` (`git -C /home/ec2-user/projects/usam-ops-status log -1 --format=%h -- outputs/_shared/kit`), copied 2026-11-28.

Use: `client/src/styles.css` imports `motion-tokens.css` once. The main hover transitions (`styles.css`, `landing.css`,
`marketing.css`) use `--usam-motion-duration-hover` and `--usam-motion-easing-standard`. The reduced-motion rules (U-3)
stay in place; the kit file also sets every duration to `0.01ms` under `prefers-reduced-motion`.

## Logo (UI-01, owner go-ahead)

| Copy in this repo | Kit source | Size | sha256 |
|---|---|---|---|
| `client/public/brand/usam-logo.png` | `/home/ec2-user/projects/usam-ops-status/outputs/_shared/kit/usam-logo.png` | 900 x 491 | `1ed14839f7eef7c398fcfeb7914549178635c8b9211a0117858ee7769c8d34bd` |
| `client/public/brand/usam-navigation-logo.png` | `/home/ec2-user/projects/usam-ops-status/outputs/_shared/kit/usam-navigation-logo.png` | 1000 x 559 | `16a845fe41d0ea3ba754b9110fcb76180cb100dbe63e1eaade8e86e9b0c6ccee` |

Kit commit: `73eb3bf` is the latest commit of `outputs/_shared/kit`, but the two PNGs were not committed in the kit yet
when they were copied (2026-11-30, `git status` showed them untracked). The sha256 values above identify the exact files.
Copied byte for byte with `cp`; not edited, traced or redrawn.

On screen since 2026-12-22 (owner asked for a full logo change): `client/src/Logo.jsx` draws a vector mark (a speech
bubble with a sound wave and a gold dot, on a mint gradient tile) and the USAM wordmark in live text (DM Sans 800).
`<Logo variant="nav">` in headers and the workspace sidebar, `<Logo variant="full">` in footers and onboarding. The
wordmark takes the text colour, so there is no white chip on the dark theme. The two kit PNGs above stay in the repo
unchanged (print, partners); they and the old `usam-wordmark.png` are no longer shown in the app.
