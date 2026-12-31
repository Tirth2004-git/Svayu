# API

Requests and answers are JSON unless noted. Send the login as `Authorization: Bearer <token>`. All addresses start
with `/api`. An error is `{ "error": "message" }`.

| Status | Meaning |
| --- | --- |
| 400 | Something in the request is missing or not valid |
| 401 / 403 | Not signed in / not allowed, or consent is missing |
| 404 | Not there, or it belongs to someone else |
| 409 | Already exists |
| 413 / 415 | File too large / not a PDF or image |
| 429 | Too many requests |
| 502, 503 | Cloudinary failed / a service is not set up or MongoDB is unreachable |

## Without signing in

| Method | Address | |
| --- | --- | --- |
| GET | `/health` | 503 while MongoDB cannot be reached |
| GET | `/meta/districts` | |
| GET | `/hospitals` | `q`, `district` and other filters; optional `limit` and `offset` |
| POST | `/auth/register`, `/auth/login` | Return `token` and `user`, and set the refresh cookie. `remember: true` keeps it when the browser closes |
| POST | `/auth/refresh` | Uses the cookie. Returns `sessions`, with `token` and `user` for each kind. `as` asks for one: `patient`, `doctor`, `admin` or `family` |
| GET | `/auth/me` | The signed-in person and what they may open |
| POST | `/auth/logout` | Ends the session and removes its cookie. `as` as above, or `all` |
| GET, POST | `/push/config`, `/push/action`, `/push/renew`, `/push/unsubscribe` | Used by the service worker |

## Patient

| Method | Address | |
| --- | --- | --- |
| GET | `/patient/dashboard` | Everything the home screen needs |
| GET | `/patient/records/:kind` | **New.** One list in pages: `page`, `limit` |
| PUT | `/patient/profile` | Also holds the five sharing consents. See [PROFILE_PRIVACY_ACCOUNT.md](PROFILE_PRIVACY_ACCOUNT.md), also for `/account` and `/locations` |
| DELETE | `/patient/data` | Erases the account, records and files. Needs the password and the word DELETE |
| GET, POST, PATCH, DELETE | `/patient/doctors`, `/patient/doctors/:doctorId` | Doctors allowed to see the records, and what each may see |
| POST, DELETE | `/vitals`, `/vitals/:id` | |
| POST, PUT, PATCH, DELETE | `/medicines`, `/medicines/:id` | |
| POST | `/medicines/log` | One answer per medicine, date and time |
| GET | `/medicines/reference` | |
| GET, PATCH, DELETE | `/prescriptions`, `/prescriptions/:id/confirm`, `/prescriptions/:id` | **New.** Scanned prescriptions |
| DELETE | `/reports/:id` | Also deletes the original file |
| PATCH | `/doctor-summary/:id/approve` | |
| PUT, POST, GET | `/reminders/diet/:id`, `/reminders/diet/sync-plan`, `/reminders/diet/apply-suggestions`, `/reminders/diet/log`, `/reminders/water-config`, `/reminders/water/log`, `/reminders/prefs`, `/reminders/reports`, `/reminders/security-status` | |
| GET, PUT, POST, DELETE | `/nutrition/foods`, `/nutrition/stats`, `/nutrition/preferences`, `/nutrition/recipes`, `/nutrition/recipes/:id`, `/nutrition/custom-recipe`, `/nutrition/log`, `/nutrition/log/:id`, `/nutrition/progress` | |
| POST, PUT, DELETE | `/nutrition/diet-plan/manual`, `/nutrition/diet-plan/:id`, `/nutrition/diet-plan/:id/apply-reminders` | |

## AI (60 requests an hour for each patient)

`POST /ai/assistant`, `/ai/tts`, `/ai/report-analyze`, `/ai/prescription-scan`, `/ai/medicine-info`, `/ai/food-analyze`,
`/ai/diet-plan`, `/ai/vitals-analysis`, `/ai/doctor-summary`

`/ai/assistant` also takes `severityScore` (1 to 10). A body part or severity that is left out stays "not given". It returns
`recordId` when the consultation was saved, and `PUT /patient/symptoms/:id/feedback` with `{ helpful: true | false | null }`
keeps the patient's opinion of it.

`/ai/assistant` and `/ai/vitals-analysis` now also return `sources`: `{ title, publisher, url, ... }`. In suggested
medicines, `strength`, `typicalDose` and `reminderTimes` are always empty, because only a doctor decides them.

## Files (new)

| Method | Address | |
| --- | --- | --- |
| POST | `/uploads/report`, `/uploads/prescription`, `/uploads/profile` | `multipart/form-data` with one `file`, up to 10 MB. `profile` takes images only |
| GET | `/uploads` | The patient's files |
| GET | `/uploads/:id/access` | `{ url }`, a private link that works for 5 minutes |
| DELETE | `/uploads/:id` | |

## Doctor (approved by the admin and allowed by the patient)

| Method | Address |
| --- | --- |
| GET | `/doctor/patients`, `/doctor/patients/:patientId` |
| POST | `/doctor/patients/:patientId/vitals` |
| GET | `/doctor/patients/:patientId/reports/:reportId/file` (**new**) |
| PATCH | `/doctor/patients/:patientId/summaries/:summaryId/review` |

## Admin

| Method | Address |
| --- | --- |
| GET | `/admin/overview`, `/admin/ai-usage?days=30`, `/admin/doctors`, `/admin/hospitals/sample-csv`, `/admin/hospitals/export-csv`, `/admin/hospitals/:id` |
| PATCH | `/admin/doctors/:id`, `/admin/hospitals/:id/verify` |
| POST | `/admin/hospitals`, `/admin/hospitals/bulk-csv`, `/admin/hospitals/bulk-csv/preview` (saves nothing) |
| PUT | `/admin/hospitals/:id`: only the fields to change. `lat` and `lng` can be `null` |
| DELETE | `/admin/hospitals/:id` |
| DELETE | `/admin/hospitals/delete-all`: `{ confirmation: "DELETE ALL HOSPITALS", expectedCount }`. 409 when the directory no longer has that many |

Needs the saved role `super_admin`. Everyone else gets 403. The admin signs in at `/auth/login`.

The admin sees totals, doctors, hospitals and admin actions, not patients' health records.

## Family (`/family`)

`POST /members/invite`, `/otp/send`, `/otp/verify`, `/members/:id/respond`, `/members/:id/revoke`,
`/members/:id/test-alert`, `/devices/register`, `/medicines`, `/doses/ack` · `PUT /members/:id/consent`,
`/medicines/:id` · `GET /overview`, `/reports`, `/stream` (live updates)

Only the member can change their own consent.

## Reminders while the app is closed (`/push`)

`GET /config` · `POST /subscribe`, `/test`, `/renew`, `/unsubscribe`, `/action`
