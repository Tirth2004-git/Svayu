# Migration risks

Phase 1 audit, 28 December 2026.

## 1. Where the migration stands

The brief treats the move from the JSON file as future work. Most of it is **already written**:

| Part | State |
| --- | --- |
| MongoDB models, indexes, encryption, repository | Written and used by every route |
| Cloudinary storage | Written and used by reports and prescriptions |
| Web Push | Written, needs keys |
| Script to copy the JSON data | Written, with a dry run, encrypted backup and check after copying |
| Tests | Written, not run in this audit |
| Running against the real MongoDB, Cloudinary and Gemini accounts | **Unknown.** No connection was tried |

**Recommendation:** do not write a second migration. Get the existing code running, prove it with its tests, and fix
the problems found.

This copy of the JSON file has no accounts and no health records, only default settings and shared lists that the server
adds by itself. If it is the only copy, **there is no patient data to migrate**. If the app was ever used elsewhere,
that file needs to be found first.

## 2. Must be fixed before the app can run

| # | Problem | What to do |
| --- | --- | --- |
| 1 | Credentials in `.env.example` | Create new ones at Google, MongoDB and Cloudinary, cancel the old ones, and put placeholders in the file. If the folder or its Git history was shared, assume they were seen |
| 2 | Seven packages and two type packages missing | Run one install, after your approval |
| 3 | `SESSION_SECRET` missing | Create a long random value |
| 4 | `HEALTH_DATA_ENCRYPTION_KEY` empty | Create a long random value and store it safely **before** saving any data |
| 5 | `APP_URL` is a placeholder | Set a full address, or leave it empty |

`bun.lock` is the only lock file, but `DEPLOYMENT.md` says to use `npm install`, which ignores it and may choose other
versions. Pick one tool and use it everywhere.

## 3. Risks

### High

| ID | Risk | Effect | How to reduce it |
| --- | --- | --- | --- |
| M1 | The encryption key is lost or changed | Every sealed field becomes unreadable, backups included | Keep it in a password manager, apart from backups. Test a restore |
| M2 | Real use starts with no backups | Lost health records | Turn on Atlas backup, or schedule `mongodump` |
| M3 | Existing bugs are carried into new code | Wrong missed or taken doses | Fix B1 to B4 first, with a test for each |
| M4 | Health data goes to Google, Cloudinary, MongoDB and an SMS provider | Legal and privacy duties | Check each provider's terms and get advice on India's data protection law |

### Medium

| ID | Risk | Effect | How to reduce it |
| --- | --- | --- | --- |
| M5 | More than one server copy is started | Missed live alerts, weaker limits | Stay on one copy, or move shared state to something like Redis first |
| M6 | Hosting that sleeps | No reminders | Use an always-on plan |
| M7 | MongoDB without a replica set | Transactions fail | Use Atlas, or a replica set locally |
| M8 | The two type files drift further | Hidden mistakes between app and server | Share one set of types |
| M9 | New features need to search encrypted fields | Slow in-memory searching, or a data change later | Decide the searchable fields early |
| M10 | Dashboard size grows | Slow app for long-term users | Use the existing paged route `/api/patient/records/:kind` |
| M11 | `SESSION_SECRET` is changed | Everyone is signed out | Do it at a quiet time |
| M12 | An old backup is restored | Erased patients come back | Keep a list of erasures to repeat |

### Low

| ID | Risk | Effect | How to reduce it |
| --- | --- | --- | --- |
| M13 | `server/store.ts` is mistaken for live code | Changes with no effect | Remove it, once approved |
| M14 | Old `patient-primary` settings belong to nobody | None expected | The script reports unclaimed health records and can assign them |
| M15 | Seeded hospitals are marked verified without proof | Patients trust wrong details | Check the list by hand |

## 4. If a different target is planned

If Phase 2 means moving to another database, framework or sign-in service, these parts need the most care:

- **Ids.** One id serves as user, profile, patient and family group. Keep the text ids.
- **Encryption.** Each value is tied to its collection and `_id`. Moving or renaming either means decrypting and
  encrypting again.
- **Lookup hashes.** Email and phone searches depend on the key as well.
- **Unique rules.** They prevent double dose logs, so they must exist before data is copied.
- **Passwords.** Hashes use scrypt with a separate salt. A new system must support this, or users must reset.
- **Dates.** Days are stored as text in the patient's time zone, not as moments in time.
- **Two status vocabularies.** For example `delayed` and `snoozed` mean the same thing.
- **Doubled data.** Recipes and water are each stored in two places.
- **API shape.** The app relies on the exact dashboard response, and installed apps can keep an older version for a while.

## 5. Safe order of work

1. Replace the credentials and fill in `.env`.
2. Install packages. Then run the type-check, tests and build, and write down the results.
3. Start against an **empty test database**, never the real one.
4. Walk through each journey: patient, doctor, admin and family.
5. Fix the High findings, each with a test.
6. If a JSON file with real data exists, do a dry run on a copy and read its table before the real run.
7. Turn on backups and practise a restore.
8. Only then invite real users.

## 6. Decisions needed from you

1. **What should Phase 2 be?** The migration in the brief is largely written. I suggest getting it running and fixing the
   findings. Is there another target in mind?
2. **Is there another copy of the data** with real accounts?
3. **Which package tool,** Bun or npm?
4. **Which SMS provider?** Family sign-in does not work without one.
5. **May the missing packages be installed** at the start of Phase 2?
