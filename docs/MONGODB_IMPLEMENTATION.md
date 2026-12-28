# MongoDB implementation (Phase 3)

28 December 2026. Design: [TARGET_ARCHITECTURE.md](TARGET_ARCHITECTURE.md) and [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md).

## 1. State

The backend runs on MongoDB through Mongoose. Most of it existed before this phase but had never been run here. This
phase installed the packages, proved the code works, and filled the gaps.

| Task | State |
| --- | --- |
| Mongoose installed | 9.13.7, from `bun.lock` |
| Connection management | Existed: `server/database/connection.ts`. Wrong error advice fixed |
| Checking settings at startup | Existed: `server/config.ts` |
| Models | 36 at the end of this phase, moved to `server/models/`. 13 approved optional fields added |
| Repositories | Existed: one generic repository for all collections |
| Services | 49 routes moved to 18 service files. Rest listed in section 5 |
| Indexes | Existed: created at startup, never dropped |
| Database error handling | New: `server/database/errors.ts` |
| Health check | Existed: `GET /api/health`. Now also says `database: up` or `down` |
| Clean shutdown | Existed. Now really tested, on Windows too |

`server.ts` was not changed. The JSON file and `server/store.ts` are still there, unused by the server.

## 2. Structure

| Folder | Holds |
| --- | --- |
| `server/database/` | Connection, indexes, error handling |
| `server/models/` | One Mongoose model per collection |
| `server/repositories/` | All reading and saving, encryption, protection against lost changes |
| `server/services/` | The rules of the app |
| `server/validators/` | Zod rules for input. `common.ts` has dates, times and time zones |
| `server/routes/` | Addresses, input checks, answers |

## 3. How your requirements are met

| Requirement | How |
| --- | --- |
| No credentials in code | `MONGO_URL` is read from the environment. Errors never show it |
| No mass assignment | Only fields named in a validator are used. Models refuse unknown fields |
| Password hashes hidden | Encrypted in the database. Answers contain only id, name, email and role |
| Only the owner's records | The owner is added last to every patient search, so no filter can widen it |
| Pagination | `GET /api/patient/records/:kind`, and limits on the dashboard lists. The admin's doctor list has no limit yet |

## 4. Changes a caller can notice

| Change | Reason |
| --- | --- |
| 400 for dates, times and time zones that do not exist, and readings dated in the future | Findings V2, V5 |
| 400 for more than 50 allergies or 50 conditions | Approved limit |
| Pausing with `PATCH` also switches reminders off, as `PUT` does | Finding B14 |
| 503 with a clear message when the database is away. It was 500 before | Phase 3, task 8 |
| 400 or 409 when the database refuses a record | Same |

A new medicine with a badly formed start date used to get today's date without a word. It is now refused.

## 5. Not done

- **Still inside route or module files:** AI routes, doctor routes, uploads, a few read-only lists, `family.ts` and
  `push.ts`. The last two contain the dose bugs B1 to B6. The approved plan fixes those, with tests, before moving them.
- **There is no `controllers/` folder.** Your Phase 3 structure did not list one, and the routes are now short.
- **The 13 new fields are not used yet,** except `photoUploadId`. Their three indexes were left out until a search
  needs them.
- **Limits for vitals** (rule R2) wait for a doctor's approval.
- **Unlimited repeat SMS invitations** (S3) and the other security findings are still open.

## 6. Test results

| Check | Result |
| --- | --- |
| `npm run lint` | Passes, no errors |
| `npm run build` | Passes. Warns that one script file is over 500 kB |
| All tests | **178 passed, 0 failed** (58 seconds) |
| Old and new server compared | 146 identical requests to both. **0 differences** |
| Connection to Atlas | Works, read-only. Nothing was written |

Before any change, 150 of 152 tests passed. The two failures came from the tests, not the app: Windows blocks a kind of
link they used, and does not deliver the stop signal. Both are fixed, and 9 access tests that could not start now run.

| You asked to test | Where |
| --- | --- |
| Connection, models, indexes, create/read/update/delete | `tests/database.test.ts` |
| Invalid data | `tests/database.test.ts`, `tests/server-safety.test.ts` |
| Access without permission | `tests/access-control.test.ts`, `tests/database.test.ts` |
| Losing the database, clean stop | `tests/database.test.ts`, `tests/server-safety.test.ts` |

Tests used a private MongoDB 6.0.14, already on this computer. Without `MONGOMS_VERSION=6.0.14`, `npm test` downloads
version 8.3.16 once.

## 7. Before the server can start

`.env` still needs `SESSION_SECRET` and `HEALTH_DATA_ENCRYPTION_KEY`, each at least 16 random characters. Keep a copy of
the second in a safe place. **If it is lost, the health data cannot be read.**
