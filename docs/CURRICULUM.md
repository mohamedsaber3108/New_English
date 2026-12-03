# Curriculum tables (FEA-1)

Status: the tables and the repo layer exist; **nothing uses them yet**. Learners still see the lessons that are written
in `client/src/data.js` (`units` for the Path screen, `scenarios` for the Immersion world, `activities` for Practice).
`server/index.js` also reads `scenarios` from there to build the AI scene prompts. All of that is unchanged.

## Tables (migration `010_curriculum.sql`, rollback in `migrations-down/`)

| Table | Holds | Key columns |
|---|---|---|
| `curriculum_units` | a chapter of the path | `slug` (unique), `title`, `summary`, `level`, `position`, `status` |
| `curriculum_lessons` | one lesson in a unit | `unit_id` (FK), `slug` (unique), `title`, `summary`, `level`, `position`, `status` |
| `curriculum_exercises` | one exercise in a lesson | `lesson_id` (FK), `kind`, `position`, `content` (jsonb, public), `answer_key` (jsonb, private), `status` |

- `status` is `draft` or `published` (a CHECK); `published_at` is set exactly when `status = 'published'` (a CHECK on
  each table) and cleared when a row goes back to draft. New rows are always drafts.
- `slug` has a CHECK: `^[a-z0-9][a-z0-9_-]{1,39}$` (lower-case letters, digits, `_` and `-`, 2 to 40 characters,
  starting with a letter or digit). It is the same rule as the activity ref in `server/learning.js` (`parseActivity`), so a
  lesson slug can always be saved as a learner's activity ref. `Cafe`, `café` and a 50-character slug are refused.
- Names are prefixed `curriculum_` so they cannot clash with other tables later.
- Order is `position`, then `id`, so rows with the same position always come out in the same order.
- Foreign keys use `ON DELETE RESTRICT`: a unit that still has lessons, or a lesson that still has exercises, cannot be
  deleted by mistake.
- No existing table or row changes. The migration runner applies it by name.

## Repo layer (`server/db/repo.js`, `curriculum`)

- **Learner reads** (`publishedUnits`, `publishedLessons`, `publishedLesson`, `publishedExercises`, `publishedTree`)
  return a row only when it and every parent above it is published, so a published lesson inside a draft unit stays
  hidden. They never return an exercise's answer key. The key is stored in its own column, `answer_key`, and learner
  reads list the columns they select and leave `answer_key` out, so there is no list of "secret key names" to keep up
  to date (a key such as `correct`, `isCorrect`, `correctIndex`, `accept`, `expected` or a nested `options[].correct`
  goes in `answerKey`). `content` is the public part; as a second guard the repo refuses to write `content` that has one of
  those names at any depth. Answers are checked on the server, as the placement assessment is today.
- **Who may write.** Every write (`create*`, `update*`, `set*Status`, `remove*`) and every read of `answerKey` needs a new
  `curriculum.write` permission, held by owner and admin only, with a step-up and an audit row for each change; learner
  routes must never call the admin functions (`list*`, `get*`, `create*`, `update*`, `set*Status`, `remove*`). The
  permission and the admin routes come with the admin screen PR; today no route calls any of them. Learner reads name
  their columns (`UNIT_PUBLIC`, `LESSON_PUBLIC`, `EXERCISE_PUBLIC`), and a source test fails if `SELECT *` or `alias.*`
  appears in a `published*` function.
- `create*` makes the row id itself. Its `id` argument is for imports and tests only: a route must never pass an id from
  a request body.
- `update*` accepts only the columns in the repo's field map (own keys only, so `constructor` and `__proto__` are refused).
- **Admin reads and writes** (`list*`, `get*`, `create*`, `update*`, `set*Status`, `remove*`) see every row. Callers pass
  their own transaction handle. No route or screen calls them yet; the admin screen is a later PR and must audit its
  changes like every other admin action.
- Publishing is only a status change. Nothing yet checks that a lesson has exercises or that a unit has lessons before
  it is published; add that rule with the admin screen.

## Deploy note (database roles)

Run `npm run db:migrate` **as the owner role first** (the role that may create tables), then **re-run
`docs/audit-roles.sql`** as the database administrator. That file already grants the app role read and write on every
table, and it says to re-run it after any migration that adds tables; do not write a hand `GRANT` for these three tables.
Until then an app role without DDL rights cannot create or read them. Nothing reads these tables yet, so a missed grant
breaks nothing today; it matters from the first PR that reads them.

## Reserved lesson slugs

A lesson slug is the ref that `learning_activities` store, and `server/learning.js` already treats the refs `coach`,
`story`, `writing` and `pronunciation` as activity kinds. Migration `011_curriculum_reserved_slugs.sql` refuses those four
and `other` as a lesson slug (a CHECK on `curriculum_lessons`). Unit slugs are not refs and are not restricted.

## Development databases that applied the OLD 010

The first version of migration 010 created unprefixed tables (`units`, `lessons`, `exercises`) with the answers inside
`content`. The migration file was edited before it reached main, so a development database that already ran the old one
keeps the old tables and a `010_curriculum.sql` record, and the new 010 would not run. On such a database only, by hand
(this deletes the curriculum rows in it; copy them out first if they matter):

```sql
DROP TABLE IF EXISTS exercises;
DROP TABLE IF EXISTS lessons;
DROP TABLE IF EXISTS units;
DELETE FROM schema_migrations WHERE name = '010_curriculum.sql';
```

Then run `npm run db:migrate` again. Do not run this on any database that holds the new `curriculum_*` tables or other
data in tables named `units`, `lessons` or `exercises`.

## Rollback

`migrations-down/010_curriculum.down.sql` needs no app rollback first only until the first PR that reads these tables is
released. After that, roll the app back before running it, and copy the rows out first.

## How the switch happens later (not in this PR)

1. **Seed.** An admin import (or a one-off script) writes the current `units`, `scenarios` and exercises into these tables
   as drafts, then publishes them. Use each scenario's id as the lesson `slug` (`cafe`, `airport`, ...): learners'
   saved activities (`learning_activities.ref`) already use those ids, so their history stays valid.
2. **Read API.** Add `GET /api/curriculum` (the published tree) and `GET /api/curriculum/lessons/:slug`, built on
   `curriculum.publishedTree` and `publishedLesson`. Cache-Control `no-store`, as the other learner routes.
3. **Client.** The Path and World screens read the API and fall back to `data.js` while the API has nothing or fails, so
   an outage never empties the path. Remove the fallback only after the API has been live and checked.
4. **Server prompts.** `server/index.js` keeps its `scenarioById` map from `data.js` until the scene content (opening,
   goal, words, event) is also stored in the tables; switch it in the same PR that moves that content, never before.
5. **Retire** `data.js` lists last, once nothing imports them.

Each step is its own PR and keeps the old path working until the next one is checked.
