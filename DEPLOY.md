# DEPLOY.md: USAM Language (English) on the AWS server

Prepared 2026-12-15 (overnight). Nothing was deployed by the agent. The owner runs these steps.

## What will go live

| Part | Pull request | Database change |
|---|---|---|
| Pack 1: streak freeze, broadcast preview, weekly message cap, practice limit, light-device motion | PR 112 (already on `main`) | none |
| Pack 2: graded reader with clickable-transcript listening | PR 113 | none |
| Pack 3: scene drop-off report, challenge calendar, scene import/export, message preview | PR 114 | `020_situation_funnel` (new table) |
| Pack 4: learner timeline, bulk actions | PR 115 | none |
| Pack 5: weak-sounds history, sound practice with IPA | PR 116 | `021_voice_sounds` (new table) |
| Pack 6: scheduled settings changes, OR groups in rules, idle-start canvas | PR 119 | none |
| Pack 7: calendar-week league, retention cohorts, load script, archive plan | PR 120 | `022_activity_day_index` (new index) |
| Pack 8: Arabic help for beginners, Stage 3 browser tests | PR 121 | none |
| Pack 9: adaptive hints in scenes, hidden achievements | PR 122 | none |
| Pack 10: AI scene drafts (needs a key), grammar checks for signed-in learners (needs LanguageTool) | [#123](https://github.com/mohamedsaber3108/New_English/pull/123) | none |
| Pack 11: per-learner FSRS review timing (on when `SCHEDULER=fsrs`) | [#124](https://github.com/mohamedsaber3108/New_English/pull/124) | `023_fsrs_learner_fit` (two new tables; review history stays per learner) |
| Pack 12: shadowing with a pitch overlay | [#125](https://github.com/mohamedsaber3108/New_English/pull/125) | none (pitch is measured in the browser; no audio is uploaded) |
| Pack 13: friends by code and seven-day duels | [#128](https://github.com/mohamedsaber3108/New_English/pull/128) | `024_friends_duels` (three new tables and indexes) |
| Pack 14: teacher mode (off unless `TEACHER_MODE=on`) | [#129](https://github.com/mohamedsaber3108/New_English/pull/129) | `025_teacher_mode` (four new tables) |
| Pack 15: A/B tests on engine settings (Control Center > Experiments; nothing runs until an admin starts a test) | [#130](https://github.com/mohamedsaber3108/New_English/pull/130) | `026_experiments` (one new table) |
| Pack 16: visual scene editor (Control Center > Situations; scenes are saved by the same route as before) | [#131](https://github.com/mohamedsaber3108/New_English/pull/131) | none |
| Pack 17: editable achievements (Control Center > Achievements; with no edits learners see the same texts as before) | [#133](https://github.com/mohamedsaber3108/New_English/pull/133) | none |
| Pack 18: leagues with promotion and demotion (top places go up on Monday, bottom places go down) | [#134](https://github.com/mohamedsaber3108/New_English/pull/134) | `027_league_tiers` (two new tables) |
| Pack 19: custom audiences for broadcasts (Control Center > Broadcast > Audience > Custom) | [#135](https://github.com/mohamedsaber3108/New_English/pull/135) | none |
| Pack 20: captions and keyboard use in the scene player | [#136](https://github.com/mohamedsaber3108/New_English/pull/136) | none |
| Pack 21: view as the learner, read only (Learners > View as this learner) | [#137](https://github.com/mohamedsaber3108/New_English/pull/137) | none |
| Pack 22: security fixes from the review (see `docs/SECURITY_REVIEW.md`) | [#138](https://github.com/mohamedsaber3108/New_English/pull/138) | none |
| Pack 23: step-up needs the authenticator code too for administrators with MFA | [#139](https://github.com/mohamedsaber3108/New_English/pull/139) | none |
| Pack 24: architecture notes and the progress summary (documents only) | [#140](https://github.com/mohamedsaber3108/New_English/pull/140) | none |
| Pack 25: fixes from the late review of packs 2-9 (funnel counts, scheduled changes, reader, small texts) | [#141](https://github.com/mohamedsaber3108/New_English/pull/141) | none (migration 022 now says `IF NOT EXISTS`) |
| i18n runtime (no visible change): English and Arabic message tables, language store | PR for branch `english/feat-i18n-runtime` | none |
| Marketing, account and trust pages in English by default, EN \| ع switch, English texts for API errors | PR for branch `english/feat-marketing-english` (needs the i18n runtime PR first) | none. Visitors now see English first; the choice is kept on the device |
| C1 proposal (documents only): `docs/C1_SOUND_SCORING_PROPOSAL.md` | PR for branch `english/docs-c1-proposal` | none |

Live today: `94c2bea` (Mastercard code, payments off). Packs 2-11 are on the branch `english/integration` and in
[PR 118](https://github.com/mohamedsaber3108/New_English/pull/118).
All new migrations only add tables and indexes. Payments, certificates and automatic messages stay off. FSRS review timing stays off until `SCHEDULER=fsrs` is set.

## Step 1. Merge on GitHub (your computer, browser)

Open [PR 118](https://github.com/mohamedsaber3108/New_English/pull/118) (`english/integration` into `main`) and merge it (button "Merge pull request").
Then note the new `main` commit. On your computer:

```bash
git ls-remote https://github.com/mohamedsaber3108/New_English refs/heads/main
```

The first 40 characters are the commit to deploy. Steps below use `main`, and step 6 checks it.

## Step 2. Connect to the server (your computer)

```bash
ssh ubuntu@16.171.70.129
```

## Step 3. Load the database setting (on the server)

```bash
export DATABASE_URL="$(sudo grep -E '^DATABASE_URL=' /etc/usam-language.env | cut -d= -f2- | sed 's/^"//; s/"$//')"
[ -n "$DATABASE_URL" ] && echo "DATABASE_URL loaded" || echo "STOP: still empty"
```

## Step 4. Back up and check (on the server)

```bash
if sudo test -r /opt/usam-language/current/REVISION; then
  sudo cat /opt/usam-language/current/REVISION > "$HOME/english-prev-live.txt"
  echo "LIVE=$(cat $HOME/english-prev-live.txt)"
  if [ "$(df --output=pcent / | tail -1 | tr -dc 0-9)" -lt 85 ]; then
    echo "DISK OK"
    if [ "$(sudo grep -c -E '^(CERTIFICATES|PAYMENTS_ENABLED|POINTS_LEDGER|WORD_ENTRIES|SCENARIO_ENGINE|SESSION_REPORT|PLACEMENT_V2|NEXT_ACTIVITY_PLAN)=true|^STAGE3_AUTOMATION=on|^SCHEDULER=fsrs' /etc/usam-language.env)" = "0" ]; then
      echo "FLAGS OK"
      if sudo systemctl start usam-language-backup.service; then
        echo "BACKUP OK"
        sudo ls -lt /var/backups/usam-language | head -3
        echo "STEP 4 OK"
      else
        echo "STOP: backup failed."
        sudo journalctl -u usam-language-backup.service -n 15 --no-pager
      fi
    else
      echo "STOP: a flag is on in /etc/usam-language.env."
    fi
  else
    echo "STOP: disk is 85 percent full or more."
  fi
else
  echo "STOP: REVISION cannot be read."
fi
```

## Step 5. Pull, install, build, migrate, restart (on the server; paste once)

`deploy.sh` does all of it: it fetches `main`, installs packages (`npm ci`), builds the site, switches the release,
restarts the `usam-language` service and waits for `/api/ready`. Migrations 020, 021, 022, 023, 024, 025, 026 and 027 run when the app starts. Migration 024 builds its index on `learning_activities` inside the start-up migration; run the deploy in the low-traffic window you use for schema changes.
If the app is not ready, it puts the old release back by itself.

```bash
if [ -s "$HOME/english-prev-live.txt" ]; then
  if sudo -u usam-language DEPLOY_REF=main /opt/usam-language/repo/scripts/deploy.sh; then
    echo "DEPLOYED=$(sudo cat /opt/usam-language/current/REVISION)"
    psql "$DATABASE_URL" -c "SELECT name FROM schema_migrations WHERE name IN ('020_situation_funnel.sql', '021_voice_sounds.sql', '022_activity_day_index.sql', '023_fsrs_learner_fit.sql', '024_friends_duels.sql', '025_teacher_mode.sql', '026_experiments.sql', '027_league_tiers.sql') ORDER BY name;"
    sudo systemctl status usam-language --no-pager | head -3
    echo "STEP 5 OK"
  else
    echo "STOP: deploy failed; deploy.sh put the old release back. Send the output."
  fi
else
  echo "STOP: run step 4 first."
fi
```

You should see all eight migration names. The line `curl: (7) Failed to connect` during the restart is normal.

## Step 6. Check that the site works (on the server)

```bash
ORIGIN=http://127.0.0.1:4100
curl -sS -m 10 -o /dev/null -w "ready %{http_code}\n" "$ORIGIN/api/ready"
curl -sS -m 10 -o /dev/null -w "home %{http_code}\n" "$ORIGIN/"
curl -sS -m 10 -o /dev/null -w "admin funnel %{http_code}\n" "$ORIGIN/api/admin/control/funnel"
curl -sS -m 10 -o /dev/null -w "my sounds %{http_code}\n" "$ORIGIN/api/platform/me/sounds"
curl -sS -m 10 "$ORIGIN/api/health" | grep -o '"revision":"[a-f0-9]\{7\}\|"paymentConfigured":[a-z]*'
sudo journalctl -u usam-language --since "15 min ago" --no-pager | grep -i -c -E "error|fatal"
```

Expected: `ready 200`, `home 200`, `admin funnel 401`, `my sounds 401`, the new revision (the
first 7 characters of the commit from step 1), `"paymentConfigured":false`, and an error count of 0.
In a browser: Practice studio shows "Graded reader"; the Voice Studio has a "For you" tab; the admin Control Center
has a "Calendar" tab; the Users screen has select boxes.

## Undo (only if a check fails)

```bash
sudo -u usam-language DEPLOY_REF="$(cat $HOME/english-prev-live.txt)" /opt/usam-language/repo/scripts/deploy.sh
echo "REVISION NOW: $(sudo cat /opt/usam-language/current/REVISION)  WANTED: $(cat $HOME/english-prev-live.txt)"
```

The new tables stay; the old code does not use them. The step 4 backup is only for a data problem.

## Things only the owner can set (none are needed for this deploy)

| Setting (`/etc/usam-language.env`) | When |
|---|---|
| `PRACTICE_RATE_LIMIT_PER_MIN` | optional, default 40 |
| `SCRYPT_CONCURRENCY`, `SCRYPT_QUEUE`, `ORDER_CREATE_LIMIT`, `ROOM_SOCKETS_PER_IP` | optional, defaults 4, 64, 10 an hour, 100: limits from the security review (`docs/SECURITY_REVIEW.md`) |
| `ADMIN_STEP_UP_CODE=off` | optional, on by default: administrators with MFA now enter the authenticator code (or a recovery code) as well as the password at a step-up (refunds, prices, broadcasts, exports, publishing). Tell the administrators before the deploy |
| `SITE_ORIGIN`, `AUDIT_HMAC_KEY` | make sure both are set (the review asks for it); check with `sudo grep -c -E '^(SITE_ORIGIN|AUDIT_HMAC_KEY)=' /etc/usam-language.env` (it should print 2) |
| `OPENAI_API_KEY` | optional: turns on "Draft with AI" in Control Center (and the AI coach); set a spend limit first |
| `LANGUAGETOOL_URL` | optional: turns on "Check grammar" in the writing studio, for example `http://127.0.0.1:8010` if you run LanguageTool on this server. Plain `http` works only for a local, private or container address; use `https` for anything else. No user, password or `?query` in the address |
| `GRAMMAR_RATE_LIMIT_PER_MIN` | optional, default 10: grammar checks per minute per address (at most 4 run at once) |
| `SCENE_DRAFT_LIMIT_PER_HOUR` | optional, default 10: AI scene drafts per hour per address |
| `TEACHER_MODE=on` and `TEACHER_EMAILS` | optional, off by default: turns on classes. `TEACHER_EMAILS` is a comma-separated list of verified learner emails that may create classes; nobody else can. Learners can join a class with its code |
| `SCHEDULER=fsrs` | optional, off by default: switches review timing from SM-2 to FSRS-6. Per-learner fits start after 60 reviews; leave it off to keep the current schedule |
| `STAGE3_AUTOMATION=on` | only after a dry run in Control Center |
| `PAYMENT_PROVIDER=mpgs`, `MPGS_MERCHANT_ID`, `MPGS_API_PASSWORD`, `MPGS_GATEWAY_HOST`, `MPGS_WEBHOOK_SECRET` | from Bank of Alexandria; see `docs/PAYMENTS_MPGS.md` |
| `PAYMENTS_ENABLED=true` | only after the bank sandbox test and the new privacy text |

No new port, AWS security group or DNS change is needed. After editing the env file:
`sudo systemctl restart usam-language`.
