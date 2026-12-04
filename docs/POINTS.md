# Learning points ledger (FEA-11)

`server/points.js` keeps a ledger of learning points in a new table, `points_ledger` (migration
`014_points_ledger.sql`, down file `014_points_ledger.down.sql`). It is **off by default**: `POINTS_LEDGER=true` turns
it on. With the flag off nothing is written, the points route is 404 and every answer has its old shape.

## Separate from money

Points reward learning only. The table has no amount, no currency and no link to `wallet_ledger`, orders or
entitlements, and nothing converts points into money or access (tested). XP (`learning_activities.xp`, with its own
daily cap) is unchanged; the ledger sits next to it.

## Rules

| Rule | Points | Daily cap (awards a day) | Earned by | Source (once per source) |
|---|---|---|---|---|
| practice | 10 | 10 | a finished activity | the activity ref and the learner day |
| speaking | 15 | 3 | a pronunciation activity | the activity ref and the learner day |
| pronunciation-improved | 20 | 2 | a pronunciation score above the learner's last scored one on that ref | the activity |
| retrieval | 2 | 50 | a review card graded "remembered" | the card and the learner day |

Default taken, owner may change. `POINTS_RULES` (JSON, for example `{"practice": {"points": 5, "dailyCap": 3}}`)
changes the points and the daily cap of a known rule: points from 1 to 100000 and from 1 to 100 awards a day, as
JSON numbers. A rule with any bad or oversized value keeps its default as a whole. Days are Cairo learner days.

## Anti-farming

- **Once per source.** `UNIQUE (user_id, rule, source)`: the same activity again on the same day, or the same card
  graded twice in a day, earns nothing more (tested: "repeat farming gives no points").
- **Daily caps** per rule and learner.
- **One transaction.** Points are written in the same transaction as the activity or the review, with the learner row
  locked first, so parallel requests cannot pass a cap together (tested: 6 parallel activities with distinct refs
  give at most the cap, 6 with the same ref give one, and one card graded 6 times at once gives one retrieval award).

## Manual change (admins)

`POST /api/admin/users/:id/points` with `{delta, reason, note?}`:

- needs `users.write` (owner and administrator) and a fresh step-up;
- `delta` is a JSON whole number from -10000 to 10000, not 0 (`true`, `[5]`, `"5"` and `2.5` are refused); the balance cannot go below 0 (409);
- `reason` is one of `correction`, `goodwill`, `data-error`, `other`; a 3-200 character note only with `other`;
- writes a ledger row (rule `manual`, with the admin and the reason) and an audit row `points_adjusted` (who, the
  learner, the delta, the balance before and after, the reason). With the flag off it is refused (409).

## Data export

`/api/customer/export` has `points`: the total and every row (`rule`, `delta`, `source`, `day`, `createdAt`). It is
there with the flag off too, as long as the table exists; after the 014 down file it is `{total: 0, rows: []}`
(tested). The admin id and the
reason of a manual change stay in the audit log; the export shows the row as `manual`. Tested.

## The learner's own points

`GET /api/customer/learning/points` (flag first: 404 for everyone when off; then sign-in, 401): the balance, today's
count per rule with its cap, and the 20 latest rows (`rule`, `delta`, `day`, `createdAt`). No admin id and no reason are shown.
Read-only; `no-store`.

## Not done here

- No learner screen and no admin screen (API only).
- No streak bonus or badges.
