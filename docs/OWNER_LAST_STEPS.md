# Owner's last steps

Made from `server/golive.js` with `node scripts/golive.mjs docs > docs/OWNER_LAST_STEPS.md`. Do not edit it by hand.
The same list, with what is on now, is in the Control Center under **Go-live**.
Every command first copies `/etc/usam-language.env` to a dated backup, then restarts the site and checks it.

## Free plan (`free`)

- **For learners:** Learners open the first lessons and scenes before they pay.
- **You give:** your yes
- **On:** `sudo bash /opt/usam-language/current/scripts/enable.sh free`
- **Check:** the command ends with `OK: free is on`
- **Off:** `sudo bash /opt/usam-language/current/scripts/disable.sh free`

## 7-day trial (`trial`)

- **For learners:** A new learner gets the full course for 7 days, once.
- **You give:** your yes
- **On:** `sudo bash /opt/usam-language/current/scripts/enable.sh trial`
- **Check:** the command ends with `OK: trial is on`
- **Off:** `sudo bash /opt/usam-language/current/scripts/disable.sh trial`

## First-visit tour (`tour`)

- **For learners:** A short tour of the menu on the first visit.
- **You give:** your yes
- **On:** `sudo bash /opt/usam-language/current/scripts/enable.sh tour`
- **Check:** the command ends with `OK: tour is on`
- **Off:** `sudo bash /opt/usam-language/current/scripts/disable.sh tour`

## Tap a word (`translate`)

- **For learners:** Tapping a word in a lesson or scene shows its Arabic meaning.
- **You give:** your yes
- **On:** `sudo bash /opt/usam-language/current/scripts/enable.sh translate`
- **Check:** the command ends with `OK: translate is on`
- **Off:** `sudo bash /opt/usam-language/current/scripts/disable.sh translate`

## Unit tests (`unittests`)

- **For learners:** A test after each unit and a certificate for the level.
- **You give:** your yes
- **On:** `sudo bash /opt/usam-language/current/scripts/enable.sh unittests`
- **Check:** the command ends with `OK: unittests is on`
- **Off:** `sudo bash /opt/usam-language/current/scripts/disable.sh unittests`

## Streak freeze and daily goal (`streak`)

- **For learners:** A missed day does not break the streak; learners choose a daily goal.
- **You give:** your yes
- **On:** `sudo bash /opt/usam-language/current/scripts/enable.sh streak`
- **Check:** the command ends with `OK: streak is on`
- **Off:** `sudo bash /opt/usam-language/current/scripts/disable.sh streak`

## Invite a friend (`referrals`)

- **For learners:** A learner whose friend subscribes gets a free week.
- **You give:** your yes
- **On:** `sudo bash /opt/usam-language/current/scripts/enable.sh referrals`
- **Check:** the command ends with `OK: referrals is on`
- **Off:** `sudo bash /opt/usam-language/current/scripts/disable.sh referrals`

## Offline lessons (`offline`)

- **For learners:** Learners save lessons and practise without internet.
- **You give:** your yes
- **On:** `sudo bash /opt/usam-language/current/scripts/enable.sh offline`
- **Check:** the command ends with `OK: offline is on`
- **Off:** `sudo bash /opt/usam-language/current/scripts/disable.sh offline`

## Age question at sign-up (`age`)

- **For learners:** Sign-up asks the age range; under 18 means no live coach and no marketing messages.
- **You give:** your yes
- **Note:** Ask the lawyer first (docs/DATA_MAP.md).
- **On:** `sudo bash /opt/usam-language/current/scripts/enable.sh age`
- **Check:** the command ends with `OK: age is on`
- **Off:** `sudo bash /opt/usam-language/current/scripts/disable.sh age`

## Email (`ses`)

- **For learners:** Password reset and other messages arrive by email.
- **You give:** Amazon access key ID; Amazon secret access key; Amazon region, for example eu-central-1; Verified sender address
- **On:** `sudo bash /opt/usam-language/current/scripts/enable.sh ses`
- **Check:** the command ends with `OK: ses is on`
- **Off:** `sudo bash /opt/usam-language/current/scripts/disable.sh ses`

## Weekly progress email (`weekly`)

- **For learners:** One email a week with the learner's progress.
- **You give:** your yes
- **First:** turn on `ses`
- **On:** `sudo bash /opt/usam-language/current/scripts/enable.sh weekly`
- **Check:** the command ends with `OK: weekly is on`
- **Off:** `sudo bash /opt/usam-language/current/scripts/disable.sh weekly`

## Live AI coach (`ai`)

- **For learners:** The coach answers live; without it, guided practice stays open.
- **You give:** AI provider key
- **On:** `sudo bash /opt/usam-language/current/scripts/enable.sh ai`
- **Check:** the command ends with `OK: ai is on`
- **Off:** `sudo bash /opt/usam-language/current/scripts/disable.sh ai`

## Grammar check (`languagetool`)

- **For learners:** Writing gets grammar notes from a checker on our own server.
- **You give:** Address of the checker
- **On:** `sudo bash /opt/usam-language/current/scripts/enable.sh languagetool`
- **Check:** the command ends with `OK: languagetool is on`
- **Off:** `sudo bash /opt/usam-language/current/scripts/disable.sh languagetool`

## Example sentences (`sentences`)

- **For learners:** Real example sentences with Arabic under a word.
- **You give:** your yes
- **Note:** Import the sentences first: scripts/import-tatoeba.mjs.
- **On:** `sudo bash /opt/usam-language/current/scripts/enable.sh sentences`
- **Check:** the command ends with `OK: sentences is on`
- **Off:** `sudo bash /opt/usam-language/current/scripts/disable.sh sentences`

## Teacher mode (`teacher`)

- **For learners:** Teachers open classes and give assignments.
- **You give:** Teacher emails, with commas between them
- **On:** `sudo bash /opt/usam-language/current/scripts/enable.sh teacher`
- **Check:** the command ends with `OK: teacher is on`
- **Off:** `sudo bash /opt/usam-language/current/scripts/disable.sh teacher`

## Smarter review timing (`fsrs`)

- **For learners:** Each word comes back at a time that fits the learner's memory.
- **You give:** your yes
- **On:** `sudo bash /opt/usam-language/current/scripts/enable.sh fsrs`
- **Check:** the command ends with `OK: fsrs is on`
- **Off:** `sudo bash /opt/usam-language/current/scripts/disable.sh fsrs`

## Automatic learner messages (`automation`)

- **For learners:** The rules in Control Center, Automation, run by themselves.
- **You give:** your yes
- **On:** `sudo bash /opt/usam-language/current/scripts/enable.sh automation`
- **Check:** the command ends with `OK: automation is on`
- **Off:** `sudo bash /opt/usam-language/current/scripts/disable.sh automation`

## Push reminders (`push`)

- **For learners:** A reminder on the phone at the time the learner chose.
- **You give:** nothing yet, it is still being built

## Error tracking (`sentry`)

- **For learners:** Errors reach the team without personal data.
- **You give:** nothing yet, it is still being built

## Card payments (`payments`)

- **For learners:** Learners pay by card on the site.
- **You give:** Merchant ID from the bank; API password from the bank; Gateway host from the bank; Webhook secret from the bank (optional)
- **Note:** This is the last item to open.
- **On:** `sudo bash /opt/usam-language/current/scripts/enable.sh payments`
- **Check:** the command ends with `OK: payments is on`
- **Off:** `sudo bash /opt/usam-language/current/scripts/disable.sh payments`
