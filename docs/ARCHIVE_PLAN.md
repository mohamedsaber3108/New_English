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

XP totals, streaks and cohorts are computed from this table, so the order matters:

1. Build first (not built yet): a `learner_totals` table (a new additive migration) holding each learner's XP and
   active days from archived rows, and code that adds those totals to what it reads from this table.
2. Back up (`usam-language-backup.service`).
3. Copy rows older than 24 months to a file and to S3 (the backup bucket), for example with
   `COPY (SELECT * FROM learning_activities WHERE created_at < now() - interval '24 months') TO STDOUT` through `psql`.
4. Write their totals into `learner_totals`, check a few learners' XP is unchanged, then remove the copied rows in
   batches of 10,000 at a quiet time.

## Step 4: monthly partitions (only if step 2 is not enough)

Range-partition by `created_at` per month. This needs a new table, a copy of the data and a short write pause, so it
is a planned maintenance window with a tested restore. Not built yet.

## Decision for the owner

None needed today. Revisit when the size check above passes the thresholds.
