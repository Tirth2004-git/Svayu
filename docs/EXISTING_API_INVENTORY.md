# Existing API inventory

Phase 1 audit, 28 December 2026. The code defines **98 routes**, counted by script. The brief expected 59.

## How to read the tables

**Access**

| Label | Who may call it |
| --- | --- |
| Public | Anyone |
| Patient | A signed-in patient, for their own records only |
| Doctor | A signed-in doctor whom an admin has approved |
| Admin | A holder of the admin session |
| Family | The patient who owns the group, or a member or caregiver with a family token |

- **Data** lists MongoDB collections. *Settings group* means `patients`, `diet_reminders`, `water_configs` and
  `notification_preferences`, which are loaded together.
- **Response** is the successful answer, status 200 unless shown.
- **Depends on** lists outside services and special limits.
- † marks the 14 routes that the app does not call.

**Common to every route**

- Send the token as `Authorization: Bearer <token>`. Only the family stream takes it in the address (`?token=`).
- Errors are `{ "error": "message" }`: 400 bad input, 401 not signed in, 403 not allowed, 404 not found, 409 conflict,
  413 too large, 429 too many requests, 500 with a `requestId`.
- The general limit is 600 requests a minute per address. AI routes allow 60 an hour per patient; so do uploads.
- Bodies may be 3 MB, or 12 MB under `/api/ai`.

## System (2)

| Method | Endpoint | Purpose | Access | Data | Response | Depends on |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/health` † | Health check for hosting | Public | none | `{ok, app}`, or 503 | MongoDB connection |
| GET | `/api/meta/districts` † | Gujarat districts | Public | Constant in code | `{districts}` | none |

## Sign-in (5)

| Method | Endpoint | Purpose | Access | Data | Response | Depends on |
| --- | --- | --- | --- | --- | --- | --- |
| POST | `/api/auth/register` | Create a patient or doctor account | Public | `users`, `patients`, `audit_logs` | 201 `{token, user}` | 30 an hour per address |
| POST | `/api/auth/login` | Sign in | Public | `users`, `audit_logs` | `{token, user}` | 10 failures per account and 50 per address in 15 min |
| GET | `/api/admin/status` | Is the admin set up? | Public | `settings` | `{envPasscodeConfigured, claimed}` | `ADMIN_PASSCODE` |
| POST | `/api/admin/claim` | Set the first admin passcode | Public, development only | `settings`, `audit_logs` | `{token, user}` | 10 failures in 15 min |
| POST | `/api/admin/login` | Admin sign-in | Public | `settings`, `audit_logs` | `{token, user}` | `ADMIN_PASSCODE`, 10 failures in 15 min |

## Patient (7)

| Method | Endpoint | Purpose | Access | Data | Response | Depends on |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/patient/dashboard` | Everything the app shows after sign-in | Patient | Settings group and 11 record types | `{profile, symptomHistory, medicalReports, medicines, medicationLogs, dietReminders, dietReminderLogs, waterConfig, waterLogs, notificationPrefs, foodLogs, dietPlans, vitals, timelineEvents, doctorSummaries}` | none |
| PUT | `/api/patient/profile` | Save profile and consents | Patient | `patients`, `audit_logs` | `{profile}` | none |
| DELETE | `/api/patient/data` | Erase the account and all its data | Patient | All patient-owned collections | `{ok, accountDeleted}` | Cloudinary deletion queue |
| GET | `/api/patient/records/:kind` † | Page through a full history | Patient | One of 9 record types | `{records, page, limit, total, hasMore}` | none |
| GET | `/api/patient/doctors` | Doctors with access | Patient | `doctor_grants`, `users` | `{doctors: [{id, name, email, grantedAt}]}` | none |
| POST | `/api/patient/doctors` | Give a doctor access by email | Patient | `doctor_grants`, `users`, `audit_logs` | 201 `{doctor}` | Doctor must be approved |
| DELETE | `/api/patient/doctors/:doctorId` | Remove a doctor's access | Patient | `doctor_grants`, `audit_logs` | `{ok}` | none |

`:kind` is `symptoms`, `reports`, `medicine-logs`, `food-logs`, `diet-plans`, `vitals`, `timeline`, `summaries` or
`prescriptions`.

## Assistant (2)

| Method | Endpoint | Purpose | Access | Data | Response | Depends on |
| --- | --- | --- | --- | --- | --- | --- |
| POST | `/api/ai/assistant` | Symptom conversation | Patient | Reads `patients`, `medicines`, `medicine_references`, `foods`; writes `symptom_records`, `timeline_events` | `{stage, reply, followUpQuestions, possibleConditions, warningSigns, recommendedSpecialist, suggestedMedicines, suggestedNutrition, homeCare, sources, …}` | Gemini. Emergencies are answered without it |
| POST | `/api/ai/tts` | Read text aloud | Patient | none | `{audioBase64, mimeType}` | Gemini speech |

`stage` is `followup`, `analysis` or `emergency`.

## Reports and doctor summary (4)

| Method | Endpoint | Purpose | Access | Data | Response | Depends on |
| --- | --- | --- | --- | --- | --- | --- |
| POST | `/api/ai/report-analyze` | Read, explain and save a report | Patient | `medical_reports`, `timeline_events`, `uploads` | 201 `{report}` | Gemini, Cloudinary (optional) |
| DELETE | `/api/reports/:id` | Delete a report and its file | Patient | `medical_reports`, `uploads`, `file_deletions` | `{ok}` | Cloudinary |
| POST | `/api/ai/doctor-summary` | Prepare a summary for a doctor | Patient | Reads `patients`, `symptom_records`, `medical_reports`, `medicines`, `vitals`; writes `doctor_summaries`, `timeline_events` | 201 `{summary}` | Gemini |
| PATCH | `/api/doctor-summary/:id/approve` | Let doctors see the summary | Patient | `doctor_summaries`, `patients`, `audit_logs` | `{summary}` | none |

## Uploads (6)

| Method | Endpoint | Purpose | Access | Data | Response | Depends on |
| --- | --- | --- | --- | --- | --- | --- |
| POST | `/api/uploads/report` † | Store a report file | Patient | `uploads` | 201 `{upload}` | Cloudinary (503 without it), 10 MB |
| POST | `/api/uploads/prescription` † | Store a prescription file | Patient | `uploads` | 201 `{upload}` | Same |
| POST | `/api/uploads/profile` † | Store a profile picture | Patient | `uploads` | 201 `{upload}` | Same |
| GET | `/api/uploads` † | List stored files | Patient | `uploads` | `{uploads}` | none |
| GET | `/api/uploads/:id/access` | Link to a file, valid 5 minutes | Patient | `uploads` | `{url, expiresAt, fileName, mimeType}` | Cloudinary |
| DELETE | `/api/uploads/:id` † | Delete a file and unlink it | Patient | `uploads`, `medical_reports`, `prescriptions`, `audit_logs` | `{ok}` | Cloudinary |

These uploads are `multipart/form-data` with the field `file`. The app stores files through the AI routes instead.

## Medicines and prescriptions (11)

| Method | Endpoint | Purpose | Access | Data | Response | Depends on |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/medicines/reference` | Search reference medicines | Patient | `medicine_references` | `{medicines}` | none |
| POST | `/api/medicines` | Add a medicine | Patient | `medicines`, `timeline_events`, settings group | 201 `{medicine}` | none |
| PUT | `/api/medicines/:id` | Edit, pause or stop | Patient | `medicines` | `{medicine}` | none |
| PATCH | `/api/medicines/:id` † | Change a few fields | Patient | `medicines` | `{medicine}` | none |
| DELETE | `/api/medicines/:id` | Delete a medicine | Patient | `medicines` | `{ok}` | none |
| POST | `/api/medicines/log` | Record a dose | Patient | `medication_logs`, `medicines`, settings group | 201 `{log}` | none |
| POST | `/api/ai/medicine-info` | Explain a medicine from its name or photo | Patient | Reads `patients` | `{name, genericName, system, evidenceLevel, drugClass, indications, contraindications, sideEffects, interactions, precautions, conditionNote, safetyDisclaimer}` | Gemini |
| POST | `/api/ai/prescription-scan` | Read a prescription photo | Patient | `prescriptions`, `uploads` | `{doctorName, medicines, prescriptionId}`. No id if nothing was found | Gemini, Cloudinary (optional) |
| GET | `/api/prescriptions` | Latest 100 prescriptions | Patient | `prescriptions` | `{prescriptions}` | none |
| PATCH | `/api/prescriptions/:id/confirm` | Mark as checked | Patient | `prescriptions` | `{prescription}` | none |
| DELETE | `/api/prescriptions/:id` | Delete with its file | Patient | `prescriptions`, `uploads`, `file_deletions` | `{ok}` | Cloudinary |

## Reminders (9)

| Method | Endpoint | Purpose | Access | Data | Response | Depends on |
| --- | --- | --- | --- | --- | --- | --- |
| PUT | `/api/reminders/diet/:id` | Edit a meal reminder | Patient | `diet_reminders` | `{reminder}` | none |
| POST | `/api/reminders/diet/sync-plan` | Copy the latest diet plan into reminders | Patient | `diet_reminders`, `diet_plans` | `{updatedCount, dietReminders, planLabel}` | A saved plan |
| POST | `/api/reminders/diet/apply-suggestions` | Add the assistant's meals | Patient | `diet_reminders` | `{updatedCount, dietReminders}` | none |
| POST | `/api/reminders/diet/log` | Record a meal reminder | Patient | `diet_reminder_logs`, `food_logs` | 201 `{log}` | none |
| PUT | `/api/reminders/water-config` | Water reminder settings | Patient | `water_configs` | `{waterConfig}` | none |
| POST | `/api/reminders/water/log` | Record a glass of water | Patient | `water_logs`, `food_logs` | 201 `{log}` | none |
| PUT | `/api/reminders/prefs` | Sound, voice, snooze, time zone | Patient | `notification_preferences` | `{notificationPrefs}` | none |
| GET | `/api/reminders/security-status` | Are encryption and SMS set up? | Patient | none | `{encryptionConfigured, smsConfigured, …}` | Server settings |
| GET | `/api/reminders/reports` | Weekly or monthly adherence | Patient | `medicines`, `medication_logs`, `diet_reminder_logs`, `water_logs`, settings group | `{range, daily, summary}` | none |

## Nutrition (16)

| Method | Endpoint | Purpose | Access | Data | Response | Depends on |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/nutrition/foods` | Search foods | Patient | `foods`, `nutrition_preferences` | `{foods, totalCount, filteredCount, categories}` | none |
| GET | `/api/nutrition/stats` † | Food database counts | Patient | `foods` | `{totalFoods, categoriesCount, sources, byCategory}` | none |
| GET | `/api/nutrition/preferences` | Read food preferences | Patient | `nutrition_preferences` | `{preferences}` | none |
| PUT | `/api/nutrition/preferences` | Save food preferences | Patient | `nutrition_preferences` | `{preferences}` | none |
| GET | `/api/nutrition/recipes` † | List own recipes | Patient | `custom_recipes` | `{recipes}` | none |
| POST | `/api/nutrition/custom-recipe` | Create a recipe | Patient | `custom_recipes`, `foods` | 201 `{recipe, foodItem}` | none |
| DELETE | `/api/nutrition/recipes/:id` † | Delete a recipe | Patient | `custom_recipes`, `foods` | `{ok}` | none |
| POST | `/api/nutrition/log` | Log a meal or water | Patient | `food_logs`, settings group | 201 `{log}` | none |
| DELETE | `/api/nutrition/log/:id` | Delete a food log | Patient | `food_logs` | `{ok}` | none |
| GET | `/api/nutrition/progress` | Weekly or monthly totals | Patient | `food_logs`, `water_logs`, settings group | `{range, timezone, daily, summary}` | none |
| POST | `/api/nutrition/diet-plan/manual` | Save a hand-made week | Patient | `diet_plans`, `foods` | 201 `{plan}` | none |
| PUT | `/api/nutrition/diet-plan/:id` | Edit one meal | Patient | `diet_plans` | `{plan}` | none |
| DELETE | `/api/nutrition/diet-plan/:id` | Delete a plan | Patient | `diet_plans` | `{ok}` | none |
| POST | `/api/nutrition/diet-plan/:id/apply-reminders` | Use one day's meals as reminders | Patient | `diet_plans`, `diet_reminders` | `{applied, day, dietReminders}` | none |
| POST | `/api/ai/diet-plan` | Create a 1 to 4 week plan | Patient | Reads `patients`, `medical_reports`, `medicines`, `foods`; writes `diet_plans` | 201 `{plan}` | Gemini |
| POST | `/api/ai/food-analyze` | Estimate nutrition from a photo or name | Patient | none; the result is not saved | `{foodName, estimatedServing, ingredients, calories, carbsG, proteinG, fatG, fiberG, vitamins, minerals, healthNote, needsConfirmation}` | Gemini |

## Vitals (3)

| Method | Endpoint | Purpose | Access | Data | Response | Depends on |
| --- | --- | --- | --- | --- | --- | --- |
| POST | `/api/vitals` | Add a reading, and BMI when possible | Patient | `vitals`, `patients`, `timeline_events`, `audit_logs` | 201 `{vital, autoBmi, profile}` | none |
| DELETE | `/api/vitals/:id` | Delete a reading | Patient | `vitals`, `audit_logs` | `{ok}` | none |
| POST | `/api/ai/vitals-analysis` | Explain trends | Patient | Reads `vitals`, `patients` | `{overview, urgentFlag, trends, abnormalReadings, nextSteps, sources}` | Gemini |

## Hospitals (1)

| Method | Endpoint | Purpose | Access | Data | Response | Depends on |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/hospitals` | Search by text, district, type, specialty | Public | `hospitals` | `{hospitals, totalCount, districts}` | none |

## Doctor (5)

Every route except the patient list also needs the patient's grant and `doctorAccessConsent`.

| Method | Endpoint | Purpose | Access | Data | Response | Depends on |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/doctor/patients` | Patients who gave access | Doctor | `doctor_grants`, `patients` | `{patients: [{id, fullName}]}` | none |
| GET | `/api/doctor/patients/:patientId` | Open a record | Doctor | `patients`, `vitals`, `medical_reports`, `medicines`, `doctor_summaries`, `audit_logs` | `{profile, vitals, reports, reportsWithheld, medicines, auditLogs, …}` | Audited |
| POST | `/api/doctor/patients/:patientId/vitals` | Add a doctor's reading | Doctor | `vitals`, `patients`, `timeline_events`, `audit_logs` | 201 `{vital, autoBmi}` | Audited |
| GET | `/api/doctor/patients/:patientId/reports/:reportId/file` | Link to an original report | Doctor | `medical_reports`, `uploads`, `audit_logs` | `{url, expiresAt, fileName, mimeType}` | Cloudinary, report consent |
| PATCH | `/api/doctor/patients/:patientId/summaries/:summaryId/review` † | Mark a summary reviewed | Doctor | `doctor_summaries`, `audit_logs` | `{summary}` | Report consent |

## Admin (7)

| Method | Endpoint | Purpose | Access | Data | Response | Depends on |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/admin/overview` | Counts, hospitals, admin audit entries | Admin | `users`, `hospitals`, `foods`, `medicine_references`, `audit_logs` | `{metrics, hospitals, medicineReference, auditLogs}` | none |
| GET | `/api/admin/doctors` | List doctor accounts | Admin | `users` | `{doctors: [{id, name, email, registrationNumber, status, createdAt}]}` | none |
| PATCH | `/api/admin/doctors/:id` | Approve or reject a doctor | Admin | `users`, `audit_logs` | `{ok, status}` | none |
| PATCH | `/api/admin/hospitals/:id/verify` | Set verification | Admin | `hospitals`, `audit_logs` | `{hospital}` | none |
| POST | `/api/admin/hospitals` | Add a hospital | Admin | `hospitals`, `audit_logs` | 201 `{hospital}` | none |
| GET | `/api/admin/hospitals/sample-csv` | Example import file | Admin | Constant in code | CSV text | none |
| POST | `/api/admin/hospitals/bulk-csv` | Import hospitals, up to 2 MB | Admin | `hospitals`, `audit_logs` | 201 `{totalRows, addedCount, updatedCount, skippedCount, errorCount, errors, totalHospitals}` | none |

## Family (14)

| Method | Endpoint | Purpose | Access | Data | Response | Depends on |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/family/stream` | Live events | Family | `family_devices` | Event stream: `reminder`, `missed_alert`, `dose_updated` | Memory of one process |
| GET | `/api/family/overview` | Members, today's doses, medicines | Family, filtered by role and consent | All `family_*` except codes | `{session, encryptionEnabled, smsConfigured, today, members, todaySchedule, medicines, doseLogs, …}` | Also runs a reminder check |
| POST | `/api/family/members/invite` | Invite by phone | Owner | `family_members`, `otps`, `family_deliveries`, `audit_logs` | 201 `{member, smsSent, smsError, expiresInMinutes}` | SMS provider |
| POST | `/api/family/otp/send` | Send a new code | Public | `otps`, `family_members` | `{message}`, the same whether or not the number is known | SMS provider (503 without it), 5 an hour per phone |
| POST | `/api/family/otp/verify` | Check the code and sign in | Public | `otps`, `family_members`, `family_devices`, `audit_logs` | `{token, session, member}` | 30 in 15 min per address |
| POST | `/api/family/members/:id/respond` † | Accept or decline | That member | `family_members`, `audit_logs` | `{ok, status, consent}` | none |
| PUT | `/api/family/members/:id/consent` | Change consent | That member | `family_members`, `audit_logs` | `{ok, consent}` | none |
| POST | `/api/family/members/:id/revoke` | End access | Owner or that member | `family_members`, `audit_logs` | `{ok, status}` | Closes live streams |
| POST | `/api/family/members/:id/test-alert` | Send a test reminder | Owner with consent, or that member | `family_deliveries` | `{ok, deliveryId}` | Live stream |
| POST | `/api/family/devices/register` | Register a phone | Owner, or that member | `family_devices`, `family_members` | `{ok, device}` | none |
| POST | `/api/family/medicines` | Add a medicine | Owner with consent, or that member | `family_medicines`, `audit_logs` | 201 `{id, medicine}` | none |
| PUT | `/api/family/medicines/:id` | Edit, pause or stop | Owner with consent, or that member | `family_medicines`, `audit_logs` | `{ok, id}` | none |
| POST | `/api/family/doses/ack` | Record a dose | Owner with consent, or that member | `family_dose_logs`, `family_deliveries` | `{ok, log: {id, status, snoozedUntil}}` | Live stream |
| GET | `/api/family/reports` | Weekly or monthly adherence | Family, filtered by consent | `family_medicines`, `family_dose_logs` | `{range, daily, memberStats}` | none |

## Push (6)

| Method | Endpoint | Purpose | Access | Data | Response | Depends on |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/push/config` | Is push set up? | Public | none | `{configured, publicKey}` | VAPID settings |
| POST | `/api/push/subscribe` | Turn on for this device | Patient | `push_subscriptions`, `push_deliveries` | 201 `{ok}` | VAPID settings |
| POST | `/api/push/test` | Send a delayed test | Patient | `push_subscriptions` | 202 `{delaySeconds}` | Browser push service |
| POST | `/api/push/renew` | Replace an expired address | Public, needs the old address | `push_subscriptions` | `{ok}` | Service worker |
| POST | `/api/push/unsubscribe` | Turn off | Public, needs the address | `push_subscriptions`, `push_deliveries` | `{ok}` | none |
| POST | `/api/push/action` | Answer from a notification | Public, needs its one-time token | `push_deliveries`, `medicines`, `medication_logs` | 201 `{ok}`, or 410 if expired | Service worker |

## Routes the app does not use

14 routes, marked † above:

- **Probably for hosting:** `/api/health`
- **Finished on the server with no screen:** `/api/patient/records/:kind`, the summary review, recipe list and delete,
  the five upload routes other than `/access`, `/api/family/members/:id/respond`
- **Duplicates or extras:** `PATCH /api/medicines/:id`, `/api/nutrition/stats`, `/api/meta/districts`

Tests or outside tools may still use them, so check before removing any.

## Count

2 + 5 + 7 + 2 + 4 + 6 + 11 + 9 + 16 + 3 + 1 + 5 + 7 + 14 + 6 = **98**
