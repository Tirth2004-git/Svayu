# Svayu: project understanding

Phase 1 audit, 28 December 2026. No application code was changed.

Svayu is a personal healthcare web app for patients in Gujarat, in English, Gujarati and Hindi. A patient can check
symptoms with AI, store and explain lab reports, manage medicines and reminders, plan meals, record vitals, find
hospitals, look after family members, and share a record with a doctor. Doctors and an admin have their own areas.

Related documents:

- [CURRENT_ARCHITECTURE.md](CURRENT_ARCHITECTURE.md): how the parts fit together
- [EXISTING_API_INVENTORY.md](EXISTING_API_INVENTORY.md): all 98 routes
- [EXISTING_DATA_MODEL.md](EXISTING_DATA_MODEL.md): all 36 collections
- [MIGRATION_RISKS.md](MIGRATION_RISKS.md): what to settle before moving on

## 1. Read this first

**The project is further along than the Phase 1 brief describes.**

| The brief says | What the code has |
| --- | --- |
| 59 API routes | 98 API routes |
| `server/store.ts` and the JSON file are the data store | MongoDB is the data store. Nothing imports `store.ts`. The JSON file is read only by the migration script |
| A migration is still ahead | The MongoDB, Cloudinary and Web Push code is already written, with a migration script and tests |

`backup-before-mongodb.zip` holds the older version, with one large `server.ts`.

**The app cannot start on this computer at the moment**, for two separate reasons:

1. **Packages are missing from `node_modules`:** `mongoose`, `cloudinary`, `multer`, `helmet`, `express-rate-limit`,
   `web-push`, `mongodb-memory-server-core`, `@types/multer` and `@types/web-push`. They are listed in `package.json`,
   and the ones checked are in `bun.lock` too. The installed `esbuild` (0.25.12) is also older than `package.json` asks for (^0.28.0).
2. **Settings are missing from `.env`:** `SESSION_SECRET` is absent, `HEALTH_DATA_ENCRYPTION_KEY` is empty, and
   `APP_URL` still holds the placeholder `MY_APP_URL`. The server is written to refuse to start on each of these.

**Real-looking credentials are in `.env.example`** for Gemini, MongoDB and Cloudinary, identical to those in `.env`.
Example files are meant to be shared, so treat these credentials as exposed: replace them at each provider.

### How far these findings were tested

| Check | Result |
| --- | --- |
| Reading the server, frontend logic, models and scripts | Done. Large blocks of page markup and the test bodies were skimmed |
| Type-check (`tsc --noEmit`) | 48 errors, none in `src/`. 24 are missing packages. The other 24 are in files that use those packages, so most should clear after an install, but that is not confirmed |
| Importing the settings check | Failed: `cloudinary` is not installed |
| Tests, build, running the app | **Not run.** The first two need the missing packages or write files, and installing was not allowed |
| MongoDB, Cloudinary, Gemini connections | **Not tried** |

The bugs in section 5 therefore come from reading the code. None has been reproduced in a running app.

## 2. The people who use it

| Role | How they sign in | What they can reach |
| --- | --- | --- |
| Patient | Email and password | Their own record only |
| Doctor | Email and password, then admin approval | Patients who added them and allow doctor access |
| Admin | One passcode, no personal account | Hospitals, doctor approval, counts, admin audit entries. No health records |
| Family member | Phone number and SMS code | Their own family medicines and doses |
| Caregiver | Phone number and SMS code | View only, plus missed-dose alerts if the member agrees |
| Visitor | None | Hospital list and the sign-in forms |

Family members and caregivers are **not** user accounts. If someone is both a patient and a family member, Svayu treats
them as two unrelated people.

## 3. How each part works

### Sign-in and registration

1. The browser sends the form to `/api/auth/register` or `/api/auth/login`.
2. The server hashes the password with scrypt and a salt. Passwords need at least 6 characters.
3. It returns a token signed with `SESSION_SECRET`, valid for 24 hours. It is the project's own format, not a JWT.
4. The browser keeps the token **in memory only**, so refreshing the page signs everyone out.
5. For patients and doctors, the server re-reads the account on every request, so a disabled account stops at once.

A doctor registers with a medical council number and waits as `pending` until an admin approves them. The admin
passcode comes from `ADMIN_PASSCODE`. Without it, the first visitor in development can claim the admin role; in
production claiming is blocked.

### Patient profile

Registering creates a profile with default values (age 34, male, Ahmedabad). The profile screen saves personal details,
allergies, conditions, emergency contact and three consents. `analyticsConsent` is stored but nothing uses it.
"Erase my data" deletes the account and everything linked to it, and queues stored files for deletion.

### Saving data

Every record goes through `server/repositories/records.ts` into MongoDB. Fields needed for searching stay readable;
everything else is encrypted. If two requests change one record together, the second is retried on the new version.

### Reports

1. The patient picks a PDF or photo, or pastes text. The file goes to `/api/ai/report-analyze` as base64.
2. The server checks the file's first bytes and sends it to Gemini with the last five reports for comparison.
3. The original is stored privately in Cloudinary if that is set up. If storage fails, the analysis is still kept.
4. The report and a timeline entry are saved. "View original" asks for a link that lasts five minutes.

### Prescriptions

A photo goes to `/api/ai/prescription-scan`. Gemini reads the doctor and medicines, and the result is saved as
`unverified`. The add-medicine form is filled with **only the first medicine**; the rest appear under saved
prescriptions. A dose that cannot be read is left empty. The patient confirms the prescription separately, which does
not create any medicines.

### Medicines

Patients add, edit, pause, stop or delete medicines with reminder times. Each dose is logged as taken, missed, skipped,
delayed or pending, one log per medicine, date and time. The library shows reference medicines and an AI lookup.

### Reminders

There are three separate reminder systems:

| System | Covers | Works when |
| --- | --- | --- |
| Browser timer (`useReminderEngine`) | Medicines, meals, water | The app is open and the patient is signed in |
| Web Push (`server/push.ts`, every 15 s) | The patient's medicines only | The app is closed, if VAPID keys are set and the device is turned on |
| Family live stream (`server/family.ts`, every 30 s) | Family medicines | The family member has a family panel open and is signed in |

The first two share a key for each dose so the same alert does not appear twice.

### Nutrition

There are 632 foods, mostly from Indian food composition tables. Patients can search, log meals, estimate food from a
photo or text, mark favourites, build recipes, get an AI diet plan for 1 to 4 weeks, or build a week by hand. A plan's
meals can be copied into the meal reminders.

### Vitals

Eight types: heart rate, blood pressure, temperature, glucose, weight, height, BMI and SpO2. Saving weight or height
recalculates BMI and updates the profile. The page shows charts, a CSV export and an AI explanation.

### Family invitation, consent and SMS code

1. The patient (owner) invites someone by phone. The server sends a 6-digit code by SMS and starts a pending membership.
2. The person enters the phone number and code on the Family page. The code lasts 10 minutes and allows 5 tries.
3. They receive a family token valid for 7 days. Their membership is checked again on every request.
4. Consent covers sharing the schedule (on), adherence reports (on) and missed-dose alerts (off). Only the member can
   change it.
5. The owner or the member can revoke access, which closes the live stream at once.

Without SMS settings, codes reach nobody, except the server console in development with `OTP_LOG_TO_CONSOLE=true`.

### Live updates (SSE)

`/api/family/stream` keeps a connection open and sends `reminder`, `missed_alert` and `dose_updated` events.
Connections are held in the memory of one server process, and access is re-checked every 25 seconds.

### Hospitals and admin

The list starts with 21 Gujarat hospitals, 18 marked verified. Visitors can filter it. The admin can add one hospital,
import a CSV, and set each to verified, pending or unverified. The admin also approves or rejects doctors.

### Doctor portal

A doctor sees patients who added them, opens a record, adds a blood pressure reading and opens original reports.
Reports and summaries are hidden unless the patient shares reports. Opening a record is written to the audit log.
The server can mark a summary as reviewed, but no screen offers it.

### AI

All AI runs on the server through Google Gemini: symptom assistant, reports, food, diet plans, vitals, doctor summary,
prescriptions, medicine information and speech. Emergency words in three languages are checked **before** AI is called
and lead to 108/112. Medicines matching a recorded allergy are removed, and the assistant's medicine doses are blanked.
A doctor summary stays hidden from doctors until the patient approves it.

### PWA and offline

The app can be installed, and its pages, scripts and images are cached. **Health data is not available offline after a
restart:** API answers are not cached, and the sign-in token is lost when the page closes. If the connection drops while
the app is open, dose answers are queued in the browser and sent later.

## 4. Typical journeys

- **Patient:** register → fill in profile → check symptoms → add a medicine → answer reminders → upload a report →
  prepare a summary → approve it → give a doctor access.
- **Doctor:** register → wait for approval → choose a patient → read the record → add a reading.
- **Family member:** get an SMS code → sign in on the Family page → keep it open → answer dose reminders.
- **Admin:** enter passcode → approve doctors → add or verify hospitals.

## 5. Findings

Severity: **High** = data exposure, a safety effect or the app not working. **Medium** = wrong results or a real gap.
**Low** = small or cosmetic.

### Security

| ID | Severity | Finding | Where |
| --- | --- | --- | --- |
| S1 | High | Real-looking credentials in `.env.example` | `.env.example` |
| S2 | Medium | Tokens cannot be cancelled on the server. An admin token works for 24 hours even after the passcode changes | `server/services/auth.ts` |
| S3 | Medium | Invitations have no SMS limit of their own. Invite, revoke and re-invite can send repeated texts to one number | `server/family.ts:819` |
| S4 | Medium | The live stream carries the session token in its web address, which proxies may log | `src/components/FamilyView.tsx:281` |
| S5 | Medium | Patient sign-out leaves the family, doctor and admin sessions open in that browser tab until reload | `src/App.tsx:375` |
| S6 | Medium | Passwords may be as short as 6 characters, and there is no reset or email check | `server/routes/auth.ts:21` |
| S7 | Medium | Consent to doctor access and report sharing is on by default. A doctor still has to be added first | `server/services/patientDefaults.ts` |
| S8 | Low | The invite code is created and shown but never checked | `server/family.ts` |
| S9 | Low | The admin is one shared passcode, so the audit log cannot show who acted | `server/routes/auth.ts` |

### Bugs

| ID | Severity | Finding | Where |
| --- | --- | --- | --- |
| B1 | High | A family dose snoozed until 30 minutes or more after its time is marked missed in the same moment its reminder is sent | `server/family.ts`, `sendDueReminders` |
| B2 | High | Any failed dose answer is treated as "offline" and queued, even when the server rejected it. Rejected answers are retried again and again, and the family page says "saved locally" | `useReminderEngine.ts:146`, `FamilyView.tsx`, `handleAck` |
| B3 | Medium | Queued answers do not carry the time they were given. Sent late, they can replace a newer answer from another device, and a snooze restarts from the sending time | `useReminderEngine.ts:50` |
| B4 | Medium | Late-evening doses are dropped at midnight by the in-app timer and the family check. Web Push handles this correctly | `useReminderEngine.ts:240`, `server/family.ts` |
| B5 | Medium | Family devices look offline after 5 minutes, because the live connection does not refresh "last seen". Deliveries are then recorded as `queued` | `server/family.ts` |
| B6 | Medium | Family reports use UTC dates, and the family overview uses India time instead of the member's time zone | `server/family.ts:1610` |
| B7 | Medium | "Early water" snoozed first and then completed is not counted in nutrition | `server/routes/reminders.ts:144` |
| B8 | Medium | Water changed from completed to skipped still counts, and completing it again counts twice | `server/routes/reminders.ts:251` |
| B9 | Medium | Someone invited by two families can only sign in to the newest one | `server/family.ts`, `findMembersByPhone` |
| B10 | Medium | Hospitals added without coordinates are placed in Ahmedabad, whatever their district | `server/routes/admin.ts:94`, `server/csv.ts` |
| B11 | Medium | Home-page calories use the UTC date, so they are wrong in India between midnight and 05:30 | `src/components/HomeView.tsx:50` |
| B12 | Low | Syncing a diet plan puts the plan's snack in mid-morning and ignores `morningSnack` | `server/routes/reminders.ts:39` |
| B13 | Low | A manual diet plan silently drops unknown foods | `server/routes/nutrition.ts:442` |
| B14 | Low | Pausing through `PATCH /medicines/:id` skips the pause/enabled link that `PUT` applies. The app itself uses `PUT` | `server/routes/medicines.ts:244` |
| B15 | Low | The language goes back to English on every reload, although the profile stores a choice | `src/App.tsx:132` |
| B16 | Low | The admin page signs out if loading fails for any reason, including a network drop | `DoctorAdminViews.tsx:273` |
| B17 | Low | `doctorReviewStatus` on reports is only ever `not_reviewed` | `server/routes/reports.ts:84` |

### Missing validation

| ID | Severity | Finding |
| --- | --- | --- |
| V1 | Medium | Vitals have no realistic limits, so an impossible heart rate is accepted |
| V2 | Medium | Family medicine times accept impossible values such as `99:99` |
| V3 | Medium | A CSV row can mark its own hospital as verified |
| V4 | Low | Prescription scan sends a file to Gemini before checking its type. Report upload checks first |
| V5 | Low | Time zones, `measuredAt` and the dates in medicine updates are accepted as free text |

### AI safety

| ID | Severity | Finding |
| --- | --- | --- |
| A1 | High | `docs/ARCHITECTURE.md` says code removes medicine amounts from all AI answers. It does so for the assistant's medicines, vitals and medicine information, but not for report explanations, doctor summaries, diet plans or the assistant's nutrition advice |
| A2 | Medium | `docs/DEPLOYMENT.md` says a doctor should review the emergency words, health facts and AI answers before real use. Nothing in the repository shows this has happened |

### Duplicate and unused code

- `server/store.ts` is unused. It repeats password, token, audit, id and default-record code that now lives elsewhere.
- The time-of-day rule exists in at least five places, and they disagree for 00:00 to 03:59: `useReminderEngine.ts` and
  `push.ts` say morning, while `MedicinesView`, `RemindersView` and `server/utils/time.ts` say night.
- The medicine schedule and form logic is repeated in `MedicinesView`, `RemindersView` and, for family, `FamilyView`.
- `MedicinesView` calls a dose pending after a fixed 30 minutes, while `RemindersView` uses the patient's setting.
- `src/types.ts` and `server/types.ts` are maintained by hand and have drifted apart.
- `svayu_reminders_cache_v1` is written to the browser but never read.
- 14 routes are not used by the app; see the API inventory.

### Performance

- Every small action reloads the whole dashboard: up to 2,000 rows for each of six lists, each decrypted separately.
- Food, medicine and hospital searches send a request on every key press, and an older answer can replace a newer one.
- Hospital and medicine-reference searches load every record and filter in memory.
- Opening the family overview also runs a full reminder check.

## 6. Suggested order for Phase 2

1. Replace the exposed credentials (S1), then fill in `.env` and install the packages.
2. Run the type-check, tests and build, so there is a known starting point.
3. Fix the dose-tracking bugs (B1 to B4) and the AI dose gap (A1), because they affect patient safety.
4. Settle the open questions in [MIGRATION_RISKS.md](MIGRATION_RISKS.md).
5. Then take the remaining Medium items.
