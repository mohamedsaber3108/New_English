# Shared USAM kit (order 018)

These files are exact copies of the shared kit. Do not edit them here: change the kit and copy again.

## Logo (UI-01, owner go-ahead)

| Copy in this repo | Kit source | Size | sha256 |
|---|---|---|---|
| `client/public/brand/usam-logo.png` | `/home/ec2-user/projects/usam-ops-status/outputs/_shared/kit/usam-logo.png` | 900 x 491 | `1ed14839f7eef7c398fcfeb7914549178635c8b9211a0117858ee7769c8d34bd` |
| `client/public/brand/usam-navigation-logo.png` | `/home/ec2-user/projects/usam-ops-status/outputs/_shared/kit/usam-navigation-logo.png` | 1000 x 559 | `16a845fe41d0ea3ba754b9110fcb76180cb100dbe63e1eaade8e86e9b0c6ccee` |

Kit commit: `73eb3bf` is the latest commit of `outputs/_shared/kit`, but the two PNGs were not committed in the kit yet
when they were copied (2026-11-30, `git status` showed them untracked). The sha256 values above identify the exact files.
Copied byte for byte with `cp`; not edited, traced or redrawn.

Use: `client/src/Logo.jsx` (`<Logo variant="nav">` in headers and the workspace sidebar, `<Logo variant="full">` in
footers and onboarding). The PNG is black on white: on the dark theme it sits on a light rounded chip; on the light theme
it is shown plain. No colour filters. The old `client/public/brand/usam-wordmark.png` is kept (no longer referenced).
