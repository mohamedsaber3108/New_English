# Lesson editor in the Control Center (STATUS 4.9)

Admin only, no flag. Control Center, tab **Lessons**. No migration: lessons are stored in the `meta` table (key `course-lessons`, at most 200). The built-in course (`client/src/course/courseData.js`) is never changed and stays the default.

## What an administrator does

1. Fill the form: id (`custom-...`), unit, title, goal, 4 to 8 words (`English | Arabic | example` per line, at least 3 examples must contain their word because the quiz uses them), the sentence pattern with 2 to 4 examples, a speaking line, and the practice (kind and id).
2. **Save.** A new lesson is a **draft**. Drafts are never returned to learners.
3. **Publish** when it is ready. **Unpublish** to pull it back. A published lesson must be unpublished before it can be deleted. Editing a published lesson keeps it published.
4. Every save, publish, unpublish and delete needs a written reason and is written to the audit log (`course_lesson_*`). Permission: `dashboard.read` to look, `content.write` to change.

## Routes

| Route | Use |
|---|---|
| `GET /api/admin/control/course-lessons` | units and all custom lessons |
| `PUT /api/admin/control/course-lessons/:id` | save (create or update) |
| `POST .../:id/publish`, `POST .../:id/unpublish`, `DELETE .../:id` | status and delete |
| `GET /api/customer/course-lessons` | signed-in learners: the published lessons (empty until one is published) |

## For Claude

The learner course screen (`client/src/course/**`) does not read `GET /api/customer/course-lessons` yet. Each lesson has the same shape as a built-in lesson plus `unit`, `level` and `custom: true`; the quiz and the page can use it as is. Completion refs are `lesson-<id>` like the built-in ones.

## Undo

Unpublish or delete the lessons in the editor. Removing the code leaves the stored rows unused.
