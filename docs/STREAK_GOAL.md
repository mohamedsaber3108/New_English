# Streak freeze and daily goal in minutes (STATUS 4.7)

Off unless `STREAK_FREEZE=on`. No migration: one `meta` row per learner (`streak-freeze:<user id>`).

## Rules (defaults taken, owner may change)

- **Freeze:** the learner can freeze yesterday when they missed it, were active the day before, and have not used a freeze in the same Monday-to-Sunday week (Cairo days). It counts as an active day in the streak (the dashboard progress and the Trophy room). The Control Center freeze setting (automatic, per 30 days) is separate and still works.
- **Daily goal:** the learner picks 5 to 120 minutes (or clears it). Today's minutes are an **estimate**: an activity counts `metrics.minutes` when the app sends it (1 to 60), otherwise 5 for simulation and coach, 4 story, 6 writing, 3 pronunciation, 3 other. Minutes give no XP.

## API (signed-in learner, 404 when off)

| Call | Answer |
|---|---|
| `GET /api/customer/goal` | `{goalMinutes, todayMinutes, doneToday, estimate, freeze: {available, day, reason}, frozenDays}` |
| `PUT /api/customer/goal` `{minutes}` | same shape; `null` clears; 400 outside 5 to 120 |
| `POST /api/customer/streak/freeze` | same shape; 409 with a reason when nothing can be frozen |

## For Claude (client files are yours)

The screens are not in this PR. Show the goal picker and a "Freeze yesterday" button from `client/src/stage3/` or the course page, and send `metrics.minutes` when a lesson ends if the app times it.

## Undo

Delete `STREAK_FREEZE` from `/etc/usam-language.env` and restart. Frozen days then stop counting; nothing else changes.
