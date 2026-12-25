# If personal data leaks: the first 72 hours

A draft until the owner's lawyer approves it. The owner names one person for each role; one person may hold several.

| When | Who | What |
|---|---|---|
| 0 to 1 hour | Whoever notices | Tell the owner by phone. Write down the time, what was seen and where. Do not delete anything |
| 0 to 4 hours | Technical lead | Stop the leak: `scripts/disable.sh <feature>`, change the leaked key, end admin sessions. Copy the logs and a database backup to a safe place |
| 4 to 24 hours | Technical lead | Find out which data, how many learners and since when. `docs/DATA_MAP.md` lists where each kind is kept |
| 4 to 24 hours | Owner | Call the lawyer: who must be told and by when. Ask before any public message |
| 24 to 48 hours | Owner and lawyer | Report to the Data Protection Centre if the lawyer says so |
| 24 to 72 hours | Support lead | Tell the learners affected, in simple Arabic: what happened, what we did, what they should do. No guesses |
| By 72 hours | Technical lead | Fix the cause and add a test for it |
| Within 2 weeks | Everyone | A one-page report: cause, effect, what changes |

Keys to change after a server break-in: database password, `AUDIT_HMAC_KEY` (keep the old one in
`AUDIT_HMAC_PREVIOUS_KEYS`), `ADMIN_MFA_KEY` (admins enrol again), the AI key, email keys and payment keys.
