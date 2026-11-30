# Shared USAM kit (order 018)

These files are exact copies of the shared kit. Do not edit them here: change the kit and copy again.

| Copy in this repo | Kit source |
|---|---|
| `client/src/styles/motion-tokens.css` | `/home/ec2-user/projects/usam-ops-status/outputs/_shared/kit/motion-tokens.css` |
| `docs/motion-tokens.json` | `/home/ec2-user/projects/usam-ops-status/outputs/_shared/kit/motion-tokens.json` |
| `docs/ADMIN_AI_CONTRACT.json` | `/home/ec2-user/projects/usam-ops-status/outputs/_shared/kit/ADMIN_AI_CONTRACT.json` |

Kit commit: `73eb3bf` (`git -C /home/ec2-user/projects/usam-ops-status log -1 --format=%h -- outputs/_shared/kit`), copied 2026-11-28.

Use: `client/src/styles.css` imports `motion-tokens.css` once. The main hover transitions (`styles.css`, `landing.css`,
`marketing.css`) use `--usam-motion-duration-hover` and `--usam-motion-easing-standard`. The reduced-motion rules (U-3)
stay in place; the kit file also sets every duration to `0.01ms` under `prefers-reduced-motion`.

Not used yet: the USAM logo (the PNG is not available to this repo yet; tracing it to SVG needs the owner's OK).
