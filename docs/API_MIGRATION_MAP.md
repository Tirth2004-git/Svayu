# API migration map

Phase 2 design, 28 December 2026. Nothing here has been implemented.

## Summary

- All **98 routes** keep their method, address and answer format.
- Every route already uses MongoDB. What moves is the code behind it: from route files into controllers and services.
- **65 routes** behave exactly as before. **33** have a planned change, listed in the tables. Most fix a finding from the
  audit.
- Six optional new routes are proposed at the end. None replaces an existing one.

The routes and collection names were compared with the code by a script. The services are proposed names. For full
request and answer details, see [EXISTING_API_INVENTORY.md](EXISTING_API_INVENTORY.md).

## What must not change

| Part | Contract |
| --- | --- |
| Errors | `{ "error": "message" }`, plus `requestId` on unexpected errors |
| Status codes | 400 bad input, 401 not signed in, 403 not allowed, 404 not found, 409 changed elsewhere, 413 too large, 415 wrong file type, 429 too many tries, 502 storage failed, 503 not set up |
| Ids | Text, returned as `id` |
| Dashboard | `GET /api/patient/dashboard` keeps every key, because the app reads all of its state from it |
| Status words | As stored today. See rule R3 in [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) |
| Sign-in | `Authorization: Bearer <token>` |
| Another person's record | 404, so an answer never reveals that the record exists |

Installed copies of the app can stay on an older version for some time. Any new request field must therefore be
optional.

## Routes

"Writes to" lists the main collections. "Change" is what a caller could notice, or a fix behind the route.
"Repository directly" means a plain read that needs no service.

### System

Controller: `controllers/system.ts`

| Route | Handler | Service | Writes to | Change |
| --- | --- | --- | --- | --- |
| GET `/api/health` | `health` | `database/connection` | none | None |
| GET `/api/meta/districts` | `districts` | constant | none | None |

### Sign-in and admin sign-in

Controller: `controllers/auth.ts`

| Route | Handler | Service | Writes to | Change |
| --- | --- | --- | --- | --- |
| POST `/api/auth/register` | `register` | `auth.register` | `users`, `patients`, `audit_logs` | None |
| POST `/api/auth/login` | `login` | `auth.login` | `audit_logs` | None |
| GET `/api/admin/status` | `adminStatus` | `adminAuth.status` | none | None |
| POST `/api/admin/claim` | `adminClaim` | `adminAuth.claim` | `settings`, `audit_logs` | None |
| POST `/api/admin/login` | `adminLogin` | `adminAuth.login` | `audit_logs` | None |

### Patient

Controller: `controllers/patient.ts`

| Route | Handler | Service | Writes to | Change |
| --- | --- | --- | --- | --- |
| GET `/api/patient/dashboard` | `dashboard` | `patient.loadDashboard` | none | None |
| PUT `/api/patient/profile` | `updateProfile` | `patient.updateProfile` | `patients`, `audit_logs` | Limit of 50 allergies and 50 conditions |
| DELETE `/api/patient/data` | `eraseData` | `erase.erasePatientData` | all patient collections | None |
| GET `/api/patient/records/:kind` | `records` | repository directly | none | None |
| GET `/api/patient/doctors` | `listDoctors` | `doctorAccess.listForPatient` | none | None |
| POST `/api/patient/doctors` | `grantDoctor` | `doctorAccess.grant` | `doctor_grants`, `audit_logs` | None |
| DELETE `/api/patient/doctors/:doctorId` | `removeDoctor` | `doctorAccess.remove` | `doctor_grants`, `audit_logs` | None |

### Assistant

Controller: `controllers/assistant.ts`

| Route | Handler | Service | Writes to | Change |
| --- | --- | --- | --- | --- |
| POST `/api/ai/assistant` | `ask` | `assistant.answer` | `symptom_records`, `timeline_events` | Medicine doses also removed from nutrition advice |
| POST `/api/ai/tts` | `speak` | `ai/speech` | none | None |

### Reports and doctor summary

Controller: `controllers/reports.ts`

| Route | Handler | Service | Writes to | Change |
| --- | --- | --- | --- | --- |
| POST `/api/ai/report-analyze` | `analyze` | `reports.analyze` | `medical_reports`, `timeline_events`, `uploads` | Medicine doses removed from the explanation. Lab values stay |
| DELETE `/api/reports/:id` | `remove` | `reports.remove` | `medical_reports`, `uploads`, `file_deletions`, `audit_logs` | Now audited |
| POST `/api/ai/doctor-summary` | `createSummary` | `summaries.create` | `doctor_summaries`, `timeline_events` | AI observations lose doses. The patient's own medicine list keeps them |
| PATCH `/api/doctor-summary/:id/approve` | `approveSummary` | `summaries.approve` | `doctor_summaries`, `audit_logs` | None |

### Uploads

Controller: `controllers/uploads.ts`

| Route | Handler | Service | Writes to | Change |
| --- | --- | --- | --- | --- |
| POST `/api/uploads/report` | `upload` | `uploads.store` | `uploads` | None |
| POST `/api/uploads/prescription` | `upload` | `uploads.store` | `uploads` | None |
| POST `/api/uploads/profile` | `upload` | `uploads.store` | `uploads`, `patients` | Also sets `photoUploadId` and replaces the old photo |
| GET `/api/uploads` | `list` | repository directly | none | None |
| GET `/api/uploads/:id/access` | `access` | `uploads.openLink` | none | None |
| DELETE `/api/uploads/:id` | `remove` | `uploads.remove` | `uploads`, `medical_reports`, `prescriptions`, `file_deletions`, `audit_logs` | None |

### Medicines and prescriptions

Controller: `controllers/medicines.ts`

| Route | Handler | Service | Writes to | Change |
| --- | --- | --- | --- | --- |
| GET `/api/medicines/reference` | `searchReference` | repository directly | none | None |
| POST `/api/medicines` | `create` | `medicines.create` | `medicines`, `timeline_events` | Stricter dates. `prescriptionId` accepted |
| PUT `/api/medicines/:id` | `update` | `medicines.update` | `medicines` | Stricter dates |
| PATCH `/api/medicines/:id` | `update` | `medicines.update` | `medicines` | Same pause rule as PUT (bug B14) |
| DELETE `/api/medicines/:id` | `remove` | `medicines.remove` | `medicines`, `audit_logs` | Now audited |
| POST `/api/medicines/log` | `logDose` | `doses.record` | `medication_logs` | `answeredAt` accepted (bug B3) |
| POST `/api/ai/medicine-info` | `explain` | `ai/medicineInfo` | none | None |
| POST `/api/ai/prescription-scan` | `scan` | `prescriptions.scan` | `prescriptions`, `uploads` | File type checked first. 415 for other files |
| GET `/api/prescriptions` | `listPrescriptions` | repository directly | none | None |
| PATCH `/api/prescriptions/:id/confirm` | `confirmPrescription` | `prescriptions.confirm` | `prescriptions` | None |
| DELETE `/api/prescriptions/:id` | `removePrescription` | `prescriptions.remove` | `prescriptions`, `uploads`, `file_deletions`, `audit_logs` | Now audited |

### Reminders

Controller: `controllers/reminders.ts`

| Route | Handler | Service | Writes to | Change |
| --- | --- | --- | --- | --- |
| PUT `/api/reminders/diet/:id` | `updateDiet` | `dietReminders.update` | `diet_reminders` | None |
| POST `/api/reminders/diet/sync-plan` | `syncPlan` | `dietReminders.syncPlan` | `diet_reminders` | `morningSnack` goes to mid-morning (bug B12) |
| POST `/api/reminders/diet/apply-suggestions` | `applySuggestions` | `dietReminders.applySuggestions` | `diet_reminders` | None |
| POST `/api/reminders/diet/log` | `logDiet` | `dietReminders.record` | `diet_reminder_logs`, `food_logs` | Water counted correctly (bug B7). `answeredAt` accepted |
| PUT `/api/reminders/water-config` | `updateWater` | `water.updateSettings` | `water_configs` | None |
| POST `/api/reminders/water/log` | `logWater` | `water.record` | `water_logs`, `food_logs` | Water counted once (bug B8). `answeredAt` accepted |
| PUT `/api/reminders/prefs` | `updatePrefs` | `reminderSettings.update` | `notification_preferences` | Time zone must be real |
| GET `/api/reminders/security-status` | `securityStatus` | config | none | None |
| GET `/api/reminders/reports` | `reports` | `adherence.patientReport` | none | None |

### Nutrition

Controller: `controllers/nutrition.ts`

| Route | Handler | Service | Writes to | Change |
| --- | --- | --- | --- | --- |
| GET `/api/nutrition/foods` | `searchFoods` | `foods.search` | none | None |
| GET `/api/nutrition/stats` | `stats` | `foods.stats` | none | None |
| GET `/api/nutrition/preferences` | `getPreferences` | `nutrition.preferences` | none | None |
| PUT `/api/nutrition/preferences` | `updatePreferences` | `nutrition.updatePreferences` | `nutrition_preferences` | None |
| GET `/api/nutrition/recipes` | `listRecipes` | repository directly | none | None |
| POST `/api/nutrition/custom-recipe` | `createRecipe` | `recipes.create` | `custom_recipes`, `foods` | None |
| DELETE `/api/nutrition/recipes/:id` | `removeRecipe` | `recipes.remove` | `custom_recipes`, `foods` | None |
| POST `/api/ai/food-analyze` | `analyzeFood` | `ai/food` | none | None |
| POST `/api/nutrition/log` | `logFood` | `nutrition.logFood` | `food_logs` | None |
| DELETE `/api/nutrition/log/:id` | `removeLog` | `nutrition.removeLog` | `food_logs` | None |
| GET `/api/nutrition/progress` | `progress` | `nutrition.progress` | none | None |
| POST `/api/nutrition/diet-plan/manual` | `createManualPlan` | `dietPlans.createManual` | `diet_plans` | 400 for an unknown food instead of dropping it (bug B13) |
| PUT `/api/nutrition/diet-plan/:id` | `updatePlan` | `dietPlans.updateMeal` | `diet_plans` | None |
| DELETE `/api/nutrition/diet-plan/:id` | `removePlan` | `dietPlans.remove` | `diet_plans` | None |
| POST `/api/nutrition/diet-plan/:id/apply-reminders` | `applyPlan` | `dietReminders.applyPlanDay` | `diet_reminders` | None |
| POST `/api/ai/diet-plan` | `createAiPlan` | `dietPlans.createWithAi` | `diet_plans` | Medicine doses removed. Food amounts stay |

### Vitals

Controller: `controllers/vitals.ts`

| Route | Handler | Service | Writes to | Change |
| --- | --- | --- | --- | --- |
| POST `/api/vitals` | `create` | `vitals.record` | `vitals`, `patients`, `timeline_events`, `audit_logs` | 400 for impossible values (rule R2) |
| DELETE `/api/vitals/:id` | `remove` | `vitals.remove` | `vitals`, `audit_logs` | None |
| POST `/api/ai/vitals-analysis` | `analyze` | `vitals.analyze` | none | None |

### Hospitals

Controller: `controllers/hospitals.ts`

| Route | Handler | Service | Writes to | Change |
| --- | --- | --- | --- | --- |
| GET `/api/hospitals` | `search` | `hospitals.search` | none | `lat` and `lng` may be missing when unknown |

### Doctor

Controller: `controllers/doctor.ts`

| Route | Handler | Service | Writes to | Change |
| --- | --- | --- | --- | --- |
| GET `/api/doctor/patients` | `listPatients` | `doctorAccess.listForDoctor` | none | None |
| GET `/api/doctor/patients/:patientId` | `openPatient` | `doctorAccess.openRecord` | `audit_logs` | None |
| POST `/api/doctor/patients/:patientId/vitals` | `addVital` | `vitals.record` | `vitals`, `patients`, `timeline_events`, `audit_logs` | 400 for impossible values (rule R2) |
| GET `/api/doctor/patients/:patientId/reports/:reportId/file` | `openReportFile` | `uploads.openLink` | `audit_logs` | None |
| PATCH `/api/doctor/patients/:patientId/summaries/:summaryId/review` | `reviewSummary` | `summaries.review` | `doctor_summaries`, `audit_logs` | None |

### Admin

Controller: `controllers/admin.ts`

| Route | Handler | Service | Writes to | Change |
| --- | --- | --- | --- | --- |
| GET `/api/admin/overview` | `overview` | `admin.overview` | none | None |
| GET `/api/admin/doctors` | `listDoctors` | `admin.listDoctors` | none | None |
| PATCH `/api/admin/doctors/:id` | `reviewDoctor` | `admin.reviewDoctor` | `users`, `audit_logs` | None |
| PATCH `/api/admin/hospitals/:id/verify` | `verifyHospital` | `hospitals.verify` | `hospitals`, `audit_logs` | None |
| POST `/api/admin/hospitals` | `addHospital` | `hospitals.add` | `hospitals`, `audit_logs` | No false Ahmedabad position (bug B10) |
| GET `/api/admin/hospitals/sample-csv` | `sampleCsv` | constant | none | None |
| POST `/api/admin/hospitals/bulk-csv` | `importCsv` | `hospitals.importCsv` | `hospitals`, `audit_logs` | A row cannot mark itself verified (V3). The admin's chosen default still applies |

### Family

Controller: `controllers/family.ts`

| Route | Handler | Service | Writes to | Change |
| --- | --- | --- | --- | --- |
| GET `/api/family/stream` | `stream` | `notifications/eventHub` | `family_devices` | "Last seen" stays fresh (bug B5). A ticket is accepted as well as the token |
| GET `/api/family/overview` | `overview` | `family/overview` | none | "Today" uses each member's time zone (bug B6) |
| POST `/api/family/members/invite` | `invite` | `family/members.invite` | `family_members`, `otps`, `family_deliveries`, `audit_logs` | 429 after 5 codes an hour for one number (S3) |
| POST `/api/family/otp/send` | `sendCode` | `family/otp.send` | `otps` | Limit survives a restart |
| POST `/api/family/otp/verify` | `verifyCode` | `family/otp.verify` | `otps`, `family_members`, `family_devices`, `audit_logs` | Tries every open membership of the number (bug B9) |
| POST `/api/family/members/:id/respond` | `respond` | `family/members.respond` | `family_members`, `audit_logs` | None |
| PUT `/api/family/members/:id/consent` | `updateConsent` | `family/members.updateConsent` | `family_members`, `audit_logs` | None |
| POST `/api/family/members/:id/revoke` | `revoke` | `family/members.revoke` | `family_members`, `audit_logs` | None |
| POST `/api/family/members/:id/test-alert` | `testAlert` | `family/members.testAlert` | `family_deliveries` | None |
| POST `/api/family/devices/register` | `registerDevice` | `family/devices.register` | `family_devices` | None |
| POST `/api/family/medicines` | `addMedicine` | `family/medicines.create` | `family_medicines`, `audit_logs` | 400 for impossible times (V2) |
| PUT `/api/family/medicines/:id` | `updateMedicine` | `family/medicines.update` | `family_medicines`, `audit_logs` | 400 for impossible times (V2) |
| POST `/api/family/doses/ack` | `answerDose` | `doses.recordFamily` | `family_dose_logs`, `family_deliveries` | `answeredAt` accepted. Time must belong to the medicine |
| GET `/api/family/reports` | `reports` | `adherence.familyReport` | none | Days use the member's time zone (bug B6) |

### Push

Controller: `controllers/push.ts`

| Route | Handler | Service | Writes to | Change |
| --- | --- | --- | --- | --- |
| GET `/api/push/config` | `config` | `notifications/push` | none | None |
| POST `/api/push/subscribe` | `subscribe` | `pushDevices.subscribe` | `push_subscriptions`, `push_deliveries` | None |
| POST `/api/push/test` | `test` | `pushDevices.sendTest` | none | None |
| POST `/api/push/renew` | `renew` | `pushDevices.renew` | `push_subscriptions` | None |
| POST `/api/push/unsubscribe` | `unsubscribe` | `pushDevices.unsubscribe` | `push_subscriptions`, `push_deliveries` | None |
| POST `/api/push/action` | `action` | `doses.recordFromPush` | `push_deliveries`, `medication_logs` | None |

## Changes that callers may notice

| Change | Who is affected | Why it is acceptable |
| --- | --- | --- |
| 400 for impossible vitals, dates and times | Anyone sending bad values | These values are wrong health data |
| 415 for a prescription that is not a PDF or image | Same | Report upload already does this |
| 400 for unknown foods in a manual plan | Same | Today the food disappears without a word |
| 429 for repeated family invitations | An owner inviting the same number again and again | Prevents SMS abuse and cost |
| Doses replaced by "ask your doctor" in more AI texts | Readers of reports, summaries and plans | Closes a safety gap (A1) |
| Hospitals without a known position | Nobody today. The app never uses the position, and its map links search by name and address | A missing position is better than a wrong one |

## Proposed new routes

These need your approval. Some also need a change in the frontend before anyone can use them.

| Route | Purpose | Finding |
| --- | --- | --- |
| `POST /api/auth/change-password` | Change a password and end other sessions | S6 |
| `POST /api/auth/sign-out-everywhere` | End every session of an account | S2 |
| `POST /api/auth/password-reset/request` | Send a reset link. Needs an email provider | S6 |
| `POST /api/auth/password-reset/confirm` | Set a new password with that link | S6 |
| `POST /api/family/stream-ticket` | One-use, 60-second ticket for the live stream, so the session token stays out of addresses | S4 |
| `POST /api/uploads/attachment` | Store other medical files | Your brief |

## How each route is moved

1. Confirm that a test covers the route's current answer. Add one if not.
2. Move the Zod rules to `validators/`, the logic to `services/`, and leave a short handler in `controllers/`.
3. Run the same test. The answer must be identical.
4. Make the behaviour change, if any, as a separate step with its own test.

Moving and changing code in separate steps makes it clear which of the two caused a problem.

Suggested order, from least to most risk: system, hospitals, admin, vitals, uploads, reports, nutrition, patient, doctor,
assistant, sign-in, medicines, reminders, push, family.
