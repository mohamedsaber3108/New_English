# Curriculum tables (FEA-1)

Status: the tables and the repo layer exist; **nothing uses them yet**. Learners still see the lessons that are written
in `client/src/data.js` (`units` for the Path screen, `scenarios` for the Immersion world, `activities` for Practice).
`server/index.js` also reads `scenarios` from there to build the AI scene prompts. All of that is unchanged.

## Tables (migration `010_curriculum.sql`, rollback in `migrations-down/`)

| Table | Holds | Key columns |
|---|---|---|
| `units` | a chapter of the path | `slug` (unique), `title`, `summary`, `level`, `position`, `status` |
| `lessons` | one lesson in a unit | `unit_id` (FK), `slug` (unique), `title`, `summary`, `level`, `position`, `status` |
| `exercises` | one exercise in a lesson | `lesson_id` (FK), `kind`, `position`, `content` (jsonb), `status` |

- `status` is `draft` or `published` (a CHECK); `published_at` is set when a row is published and cleared when it goes
  back to draft. New rows are always drafts.
- Order is `position`, then `id`, so rows with the same position always come out in the same order.
- Foreign keys use `ON DELETE RESTRICT`: a unit that still has lessons, or a lesson that still has exercises, cannot be
  deleted by mistake.
- No existing table or row changes. The migration runner applies it by name.

## Repo layer (`server/db/repo.js`, `curriculum`)

- **Learner reads** (`publishedUnits`, `publishedLessons`, `publishedLesson`, `publishedExercises`, `publishedTree`)
  return a row only when it and every parent above it is published, so a published lesson inside a draft unit stays
  hidden. They never return an exercise's answer key: the keys `answer`, `answers` and `solution` are removed from
  `content` (answers are checked on the server, as the placement assessment is today).
- **Admin reads and writes** (`list*`, `get*`, `create*`, `update*`, `set*Status`, `remove*`) see every row. Callers pass
  their own transaction handle. No route or screen calls them yet; the admin screen is a later PR and must audit its
  changes like every other admin action.
- Publishing is only a status change. Nothing yet checks that a lesson has exercises or that a unit has lessons before
  it is published; add that rule with the admin screen.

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
