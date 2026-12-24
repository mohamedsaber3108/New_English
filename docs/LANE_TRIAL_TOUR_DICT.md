# 7-day trial, first-visit tour, tap-to-translate, natural voice (2026-12-24)

All four are learner-facing. The first three are off until their switch is set in `/etc/usam-language.env`.

| Feature | Switch | What the learner sees |
|---|---|---|
| 7-day trial | `TRIAL=on` (`TRIAL_DAYS`, default 7, 1 to 30) | On the free plan, "Unlock everything" offers "Try the full course free for 7 days". One press opens every lesson, situation, text and scene for 7 days. A sidebar card shows the days left. |
| First-visit tour | `TOUR=on` | After the welcome questions, five short steps point at Today, My course, Library, Situations and Voice studio. Shows once per device; can be skipped. |
| Tap-to-translate | `TAP_TRANSLATE=on` | In lesson examples, the speaking sentence and the partner's lines in situations, known words are underlined. A tap shows the Arabic meaning, an example and a listen button. |
| Natural voice | always on | Everywhere the app reads English aloud, it picks the most natural English voice the device has (Edge "Natural", Chrome "Google", Apple "Premium"/Siri). |

## Trial rules (server/customer.js)

- `trialActive(user)` and `trialState(user)` are small functions so other code (for example the plan catalog) can count a running trial as access.
- A trial is an ordinary `essential` entitlement with `source: 'trial'`, so every access rule, expiry and later payment works unchanged.
- One trial per account: any earlier English entitlement (paid, granted or trial, even expired) means no trial (409).
- `GET /api/customer/trial` gives `{available, active, used, days, endsAt}`. `POST /api/customer/trial/start` answers 201, 404 when `TRIAL` is off, 409 when already used.
- When the trial ends the learner is back on the free plan, with all progress kept.

## Files

- `client/src/course/Trial.jsx`, `client/src/tour/*`, `client/src/dict/*`, `client/src/voice/naturalVoice.js`
- Tests: `tests/trial.test.mjs`, `tests/lane-dict-voice.test.mjs`
