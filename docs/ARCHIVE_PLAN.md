# Growth plan for `learning_activities` (upgrade 28)

Status: plan only. Nothing here runs by itself. It changes no data until the owner approves a step.

## When it matters

`learning_activities` gets one row per finished practice. At 10,000 active learners with 3 practices a day, that is
about 1 million rows a month. PostgreSQL handles tens of millions of rows here well, because every hot query uses an
index: `(user_id, client_id)`, `(ref text_pattern_ops)` (migration 017) and the per-user queries. Measure first:

```sql
SELECT pg_size_pretty(pg_total_relation_size('learning_activities')) AS size, count(*) AS rows FROM learning_activities;
```

Act only when the table passes about 50 million rows or 20 GB, or when the slow-query log shows it.

## Step 1 (no schema change): keep the small tables small

Already in place: inbox messages are pruned (Control Center, `messageRetentionDays`), scene funnel counts are
removed after 400 days, voice sound events after 120 days, audit entries follow `AUDIT_MAX_ENTRIES`.

## Step 2: archive old rows to cold storage

1. Back up first (`usam-language-backup.service`).
2. Copy rows older than 24 months to a file and to S3 (the backup bucket), for example with
   `COPY (SELECT * FROM learning_activities WHERE created_at < now() - interval '24 months') TO STDOUT` through `psql`.
3. Keep a per-learner summary (XP and day counts) so totals and streak history do not change, then remove the copied
   rows in batches of 10,000 at a quiet time.

XP totals are sums over this table, so step 3 needs a small `learner_totals` table first (a new additive migration),
and the code must read old totals from it. That change is not built yet.

## Step 3: monthly partitions (only if step 2 is not enough)

Range-partition by `created_at` per month. This needs a new table, a copy of the data and a short write pause, so it
is a planned maintenance window with a tested restore. Not built yet.

## Decision for the owner

None needed today. Revisit when the size check above passes the thresholds.
