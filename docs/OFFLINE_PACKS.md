# Offline lesson packs (C16)

Off by default. Turn on with `OFFLINE_PACKS=on` in `/etc/usam-language.env`, then `sudo systemctl restart usam-language`.
Turning it off hides the panel again after a restart; packs already saved on a device keep working on the offline page.

## What the learner sees

- Practice > **Offline lessons**: four packs by level (A1, A2, B1, B2 and above). Each shows its conversations, texts and size (5-15 KB). Buttons: Save offline, Update (when the course changed), Remove.
- With no internet, the site opens the offline page. Under the usual message it now lists the saved lessons:
  - conversations: type a reply; the partner answers, goals tick, hints appear after a miss, and the scene ends within 12 turns with stars;
  - reading: tap a sentence to hear it (when the device has a voice), see the word list with English and Arabic meanings, answer the questions.
- A finished lesson is kept on the device and added to progress the next time the same learner is online and signed in.

## How it works

| Part | File |
| --- | --- |
| Pack builder (public course content only: built-in situations and reader texts) | `server/offlinePacks.js` |
| Build step: writes `dist/packs/index.json` and `dist/packs/<id>.json` | `vite.config.js` (plugin `offline-packs`) |
| Save, update, remove; send finished lessons | `client/src/offline/packs.js`, `client/src/offline/OfflinePacks.jsx` |
| Offline player (plain script, no network calls) | `client/public/offline-practice.js`, `client/public/offline.html` |
| Service worker: precaches the player, keeps the packs bucket on a new release and at sign-out | `client/public/sw.js`, `client/public/sw-policy.js` |
| Flag | `GET /api/health` field `offlinePacks` |

## Privacy and safety rules

- Packs hold public course content only. No learner data, no admin-made scenes, nothing from `/api`. Pages and `/api` are still never cached.
- Scenes an admin hid in Control Center are removed from a pack before it is saved.
- The offline queue holds the lesson name, a score and the scene's words. Nothing the learner typed is kept.
- The queue belongs to the learner who saved the packs (a hash marker, not the account id). If another person signs in on that device, the queue is dropped, not sent to their account. Sign-out deletes the queue.
- Each finished lesson has its own client id, so sending it twice never counts twice. XP follows the normal daily rules.
- Accepted risk: built-in scene answers (the keyword lists) are readable in the pack files. Scene stars are practice only; XP comes from the normal activity route, which anyone signed in can already call.

## Tests

`tests/offline-packs.test.mjs` (builder, player logic, queue and owner rules, service-worker wiring, flag) and `tests/sw-policy.test.mjs`.
Checked by hand in Chrome on 2026-12-20: saved the A1 pack, cut the network, finished "Order at a café" with 3 stars on the offline page, and the result was queued.
