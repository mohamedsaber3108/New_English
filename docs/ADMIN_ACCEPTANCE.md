# Admin acceptance set (TST-3)

Each case points to the test that proves it. Cases that already had a test are not repeated.
All of these run in `npm test`.

| Case | What must hold | Test (file: check) |
|---|---|---|
| No cookie | Every admin route except login, MFA step and logout answers 401 without a session cookie. | `tests/route-permissions.test.mjs`: "no cookie -> 401" for every route found in the router (the route list is read from Express, not typed by hand). |
| No cookie (other sessions) | A learner session or an unknown bearer token is not an admin session. | `tests/admin.test.mjs`: "a learner session cannot use the admin API", "shared bearer token is rejected by default". |
| Hidden URL | A guessed admin or API URL gives a JSON 404 and nothing else, with or without an owner cookie. Source, config and data files are never served. | `tests/admin-acceptance.test.mjs` part A (new). |
| Role tamper | A login or step-up body, extra cookies, headers or a query string that claim a higher role change nothing. A changed or made-up cookie gets 401. A viewer cannot raise its own role. | `tests/admin-acceptance.test.mjs` part B (new). Also `tests/admin.test.mjs`: "admin role cannot create administrators / owners", "an administrator cannot change their own role". |
| Last owner | The last active owner cannot be demoted or disabled: not by itself, and not by two crossed approvals. | `tests/admin-acceptance.test.mjs` part C (new). Server rule: `applyAdminUpdate` in `server/admin.js` ("At least one active owner must remain."). |
| Error, not zero | When the database fails, every admin read answers 5xx with an error and no numbers, and does not leak the database message. The overview screen and the engines card show the error instead of empty numbers. | `tests/admin-acceptance.test.mjs` part D (new). |
| Read-only role | Every write route answers 403 with the plain denied message for each role that lacks its permission (viewer has no write permission). | `tests/route-permissions.test.mjs`: role x route check for every route. Also `tests/admin.test.mjs`: "a viewer cannot approve", "legacy token is read-only (403 on writes)". |
| Export | There is no export route today; guessed export URLs answer 404. CSV export comes with its own permission and step-up in ADM-20. | `tests/admin-acceptance.test.mjs` part A (`/api/admin/export`, `/api/admin/users.csv`, `/api/admin/admins/export`). |

Result when added: all cases passed against the current code; no server change was needed.
