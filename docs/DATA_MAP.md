# Data map

Every kind of personal data, where it is kept, for how long, who receives it and how it is deleted.
Written 2026-12-24 (step 0.6). A draft for the owner's lawyer, not legal advice. Retention details: `PRIVACY_RETENTION.md`.

| Data | Where | How long | Who receives it | Deleted |
|---|---|---|---|---|
| Name, email, phone, password (scrypt hash) | `users` | While the account exists | Email provider: address and message only | With the account |
| Age range (only with `AGE_ASK=on`) | `consents` | While the account exists | Nobody | With the account |
| Consent choices, text version, time | `consents` | While the account exists | Nobody | With the account |
| Lessons, scores, XP, streak, review words | `learning_activities`, `review_cards`, `review_events`, `assessments` | While the account exists | Nobody | With the account |
| Messages to the live coach and live scenes | Not stored. Only counts are kept in `ai_usage` | Counts: see `PRIVACY_RETENTION.md` | OpenAI, outside Egypt, after consent, with email, phone, ID and card numbers masked | Provider's own terms; set in its account |
| What scene partners remember (at most 20 short lines), scene results, how the learner felt (only with `SCENE_PLUS=on`) | `scene_memory`, `scene_plays` | While the account exists; the learner can remove any memory line in Settings | Nobody | With the account |
| Season days done and the honour-board choice, missions, weekly goals, the one-line real-life answer, common mistakes made (only with `SEASONS`, `MISSIONS`, `ERROR_BANK` on) | `season_members`, `season_days`, `mission_days`, `mission_weeks`, `error_events` | While the account exists | Nobody; the first name shows on the honour board only when the learner chose it | With the account |
| "About me" and season recordings | On the learner's device only | Until the learner clears the browser | Nobody | Not on our servers |
| Voice | Never stored by us | None | The browser's own speech service (Chrome: Google), after consent | By that company |
| Orders and payment replies | `orders`, `payment_events` | Kept for accounting; personal fields removed with the account | The payment gateway | Personal fields with the account |
| Support messages and contact requests | `support_tickets`, `leads` | See `PRIVACY_RETENTION.md` | Nobody | With the account (tickets) or by the admin (leads) |
| Friends, classes, duels, referral code | `friend_codes`, `friendships`, `duels`, `classes`, `class_members`, `referrals` | While the account exists | First name to friends and classmates | With the account |
| Sign-in sessions (device, last seen) | `sessions` | Until sign-out or expiry | Nobody | With the account |
| Usage events (no name) | `analytics_events` | 180 days | Nobody | Automatic |
| Admin actions | Audit log | See `PRIVACY_RETENTION.md` | Nobody | Pseudonymous ids only |
| Backups | Server disk, optional S3 | `BACKUP_RETENTION_DAYS` (30) | Storage provider if S3 is used | Automatic |

The learner can download everything (`GET /api/customer/export`) and delete the account from the account page.

## Questions for the lawyer (Law 151/2020)

1. Do we need a licence or permit from the Data Protection Centre?
2. Is consent enough to send text to a provider abroad?
3. What is the rule for learners under 18? Until answered: no live coach and no marketing for them.
4. Do we need a data protection officer?

The AI provider offers storage in the EU to approved customers only, through its sales team.
