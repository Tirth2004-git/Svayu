# Existing data model

Phase 1 audit, 28 December 2026. Taken from `server/types.ts`, `server/repositories/records.ts` and
`server/database/models/`. No database was opened.

The data lives in **36 MongoDB collections**: 33 for app records and 3 for the server's own use.

## 1. How a record is stored

```
{ _id, <readable fields>, sealed, rev, seq, savedAt, expireAt? }
```

| Field | Meaning |
| --- | --- |
| `_id` | Text id such as `med-1a2b…`, not an ObjectId |
| Readable fields | Only those needed for searching, listed below |
| `sealed` | All other fields, encrypted together with AES-256-GCM and tied to this collection and `_id` |
| `rev` | Goes up on each change, so two changes at once cannot overwrite each other |
| `seq` | Keeps records in order |
| `savedAt` | When it was last written |
| `expireAt` | Only on records that MongoDB deletes automatically |
| `migratedFrom` | Only on records copied from the JSON file |

Encrypted fields **cannot be searched, sorted or indexed** by MongoDB. Email, phone and push address are found through
a keyed hash instead (`emailLookup`, `phoneLookup`, `endpointLookup`).

Every schema rejects unknown fields (`strict: 'throw'`), so a new field must be added to its model first.

## 2. How records relate

```
users (patient) ──same id── patients
   │
   ├── patientId ──> medicines ──medicineId──> medication_logs
   ├── patientId ──> diet_reminders ──reminderId──> diet_reminder_logs
   ├── patientId ──> water_configs, water_logs, notification_preferences
   ├── patientId ──> symptom_records, timeline_events, vitals, doctor_summaries
   ├── patientId ──> medical_reports ──uploadId──> uploads
   ├── patientId ──> prescriptions ───uploadId──> uploads
   ├── patientId ──> food_logs, diet_plans, custom_recipes, nutrition_preferences
   ├── ownerId ────> foods (the patient's own recipes only)
   ├── patientId ──> push_subscriptions ──subscriptionId──> push_deliveries
   ├── patientId ──> doctor_grants <──doctorUserId── users (doctor)
   └── familyGroupId ──> family_members
                            ├── memberId ──> otps
                            ├── memberId ──> family_devices
                            ├── memberId ──> family_medicines ──> family_dose_logs
                            └── memberId ──> family_deliveries
```

- **One id does four jobs.** A patient's user id is also their profile id, `patientId`, and `familyGroupId`.
- **Links are only by id.** MongoDB does not enforce them; the server code does.
- **Family members have no link to `users`,** even when they also have a Svayu account.
- **Names are copied into logs.** `medication_logs.medicineName` keeps the old name if a medicine is renamed.
- **Deleting a medicine keeps its logs.**

## 3. Accounts and access

| Collection | Main fields | Readable fields | Unique rule |
| --- | --- | --- | --- |
| `users` | email, name, role, passwordHash, passwordSalt, accountStatus, doctorStatus, registrationNumber, createdAt | role, accountStatus, doctorStatus, createdAt | Email |
| `patients` | fullName, age, sex, bloodGroup, district, phone, heightCm, weightKg, allergies, existingConditions, emergency contact, 3 consents, language | none | One per patient |
| `doctor_grants` | patientId, doctorUserId, createdAt | patientId, doctorUserId | Patient + doctor |
| `audit_logs` | timestamp, actorRole, actorName, action, target, detail | timestamp, actorRole, action, target | none |

Allowed values: role `patient`, `doctor`, `admin`; accountStatus `active`, `disabled`; doctorStatus `pending`,
`approved`, `rejected`. The admin is not stored in `users`.

## 4. Health records

| Collection | Main fields | Readable fields besides patientId |
| --- | --- | --- |
| `symptom_records` | symptoms, bodyLocation, duration, severity, followUpAnswers, aiSummary, possibleConditions, recommendedSpecialist, isEmergency | createdAt |
| `medical_reports` | reportDate, reportType, title, labName, fileName, extractedFacts[], aiExplanation, comparisonNote, doctorQuestions, uploadId, doctorReviewStatus | uploadedAt |
| `prescriptions` | doctorName, medicines[], uploadId, verificationStatus | createdAt, verificationStatus |
| `vitals` | type, value, valueSecondary, unit, measuredAt, source, enteredBy, context, notes | measuredAt |
| `timeline_events` | date, category, title, detail, source | date |
| `doctor_summaries` | extractedFacts, aiObservations, medicationsList, abnormalLabs, vitalsSnapshot, questionsForDoctor, approvedByPatient, reviewedByDoctorId, reviewedAt | createdAt, approvedByPatient |
| `uploads` | kind, publicId, resourceType, format, mimeType, bytes, fileName | kind, createdAt |

- A lab row in `extractedFacts` has testName, result, numericValue, unit, referenceRange, status and explanation.
- Vital `type`: `heart_rate`, `blood_pressure`, `temperature`, `blood_glucose`, `weight`, `height`, `bmi`, `spo2`.
  Blood pressure keeps systolic in `value` and diastolic in `valueSecondary`.
- Vital `source`: `self_reported`, `doctor_entered`, `device`.
- `uploads` holds only details. The file itself is in Cloudinary.

## 5. Medicines and reminders

| Collection | Main fields | Readable fields besides patientId | Unique rule |
| --- | --- | --- | --- |
| `medicines` | name, genericName, medicineType, strength, prescribedDose, frequency, slots, reminderTimes, foodTiming, startDate, endDate, prescribingDoctor, instructions, enabled, paused, discontinued, active | none | none |
| `medication_logs` | medicineId, medicineName, slot, reminderTime, status, snoozedUntil, snoozeMinutes, date, note | medicineId, date, reminderTime, status | Patient + medicine + date + time |
| `diet_reminders` | mealType, label, time, recommendedFood, useDietPlanFood, enabled, snoozeMinutes | mealType, time, enabled | none |
| `diet_reminder_logs` | reminderId, mealType, reminderTime, date, status, snoozedUntil, note | reminderId, date, status | Patient + date + reminder |
| `water_configs` | enabled, intervalMinutes, startTime, endTime, dailyGoalGlasses, glassMl | none | One per patient |
| `water_logs` | date, scheduledTime, status, snoozedUntil | date, scheduledTime, status | Patient + date + time |
| `notification_preferences` | 3 channel switches, 3 sounds, vibration, voice, missedAlertAfterMinutes, defaultSnoozeMinutes, timezone, language | none | One per patient |
| `push_subscriptions` | endpoint, keys, createdAt, lastSeenAt | none | Push address |
| `push_deliveries` | key, slot, reminderTime, date, tokenHash, usedAction, status, attempts, nextAttemptAt | subscriptionId, medicineId, tokenHash, status, nextAttemptAt, createdAt | Device + dose |

**The same idea has different names in different places:**

| Meaning | Patient medicine | Meal | Water | Family medicine |
| --- | --- | --- | --- | --- |
| Done | `taken` | `completed` | `completed` | `taken` |
| Postponed | `delayed` | `snoozed` | `snoozed` | `snoozed` |
| Skipped | `skipped_instructed` | `skipped` | `skipped` | `skipped` |
| Missed | `missed` | `missed` | `missed` | `missed` |
| No answer | `pending` | `pending` | none | `pending` |

A medicine's state is spread over four switches (`enabled`, `paused`, `discontinued`, `active`) that can contradict
each other.

## 6. Nutrition

| Collection | Main fields | Readable fields |
| --- | --- | --- |
| `foods` | name, regionalNames, category, dietType, servingSize, calories, macros, minerals, suitableFor, source, dataQuality, ownerId | All for public foods. Only ownerId for a patient's recipe |
| `custom_recipes` | name, servings, totalWeightG, ingredients[] | patientId |
| `food_logs` | date, mealType, foodName, serving, calories, macros, isPhotoEstimate, confirmedByUser | patientId, date, mealType |
| `diet_plans` | sourceType, goal, conditions, dietType, targets, days[], weeks[], shoppingList, diseaseGuidance, notes | patientId, createdAt |
| `nutrition_preferences` | favouriteFoodIds, dislikedFoods, preferredFoods, dailyBudgetInr, mealsPerDay | patientId |

- A recipe is stored twice: in `custom_recipes`, and in `foods` so that search finds it.
- Water is also stored twice: in `water_logs`, and in `food_logs` with `mealType: 'water'`. They can disagree
  (bugs B7 and B8).

## 7. Family

| Collection | Main fields | Readable fields | Unique rule |
| --- | --- | --- | --- |
| `family_members` | name, relationship, phoneHash, phoneMasked, phoneEncrypted, role, status, inviteCode, consent, language, timezone | familyGroupId, role, status | Group + phone, while invited |
| `otps` | phoneHash, codeHash, codeSalt, expiresAt, attempts, maxAttempts, used | memberId, used, expiresAt | none |
| `family_devices` | label, platform, notificationsEnabled, lastSeenAt | memberId | none |
| `family_medicines` | Like `medicines`, with encrypted instructions | familyGroupId, memberId, enabled, paused, discontinued | none |
| `family_dose_logs` | medicineName, scheduledTime, date, status, snoozedUntil | familyGroupId, memberId, medicineId, date, scheduledTime, status | Member + medicine + date + time |
| `family_deliveries` | targetRole, recipientLabel, kind, channel, status, timestamps | dedupeKey, familyGroupId, memberId, medicineId, date, scheduledTime, kind, status | `dedupeKey` |

Member status: `invited`, `otp_verified`, `active`, `declined`, `revoked`.

## 8. Shared and internal data

| Collection | Holds |
| --- | --- |
| `hospitals` | name, type, district, address, phone, opdTimings, emergencyAvailable, departments, specialties, doctors, lat, lng, verificationStatus, verifiedAt, sourceRef. Not encrypted |
| `medicine_references` | Reference medicines with uses, side effects and evidence level. Not encrypted |
| `settings` | Hashed admin passcode, and a marker that proves the encryption key is the right one |
| `file_deletions` | Cloudinary files waiting to be deleted |
| `migrated_records` | Which JSON records have been copied |

## 9. How long data is kept

| Data | Deleted automatically |
| --- | --- |
| SMS codes | 1 day after they expire |
| Push deliveries | 3 days |
| Family deliveries | 30 days |
| Audit log | 365 days |
| Everything else | Only when the patient deletes it or erases the account |

## 10. The old JSON file

`data/clinexa-store.json` now matters only to the migration script. Counts from this copy:

| Content | Count |
| --- | --- |
| User accounts | 0 |
| Health records | 0 |
| Default settings for the placeholder `patient-primary` | 1 profile, 7 meal reminders, 1 water setting, 1 notification setting |
| Hospitals | 21 (18 verified, 3 pending) |
| Foods | 632 |
| Reference medicines | 6 |

The server adds the shared lists to an empty database by itself.

## 11. Data in the browser

Kept in `localStorage`, unencrypted:

| Key | Holds | Removed at patient sign-out |
| --- | --- | --- |
| `svayu_pending_actions_v1` | Dose answers waiting to be sent | Yes |
| `svayu_fired_notifs_v1` | Alerts already shown | Yes |
| `svayu_reminders_cache_v1` | Medicines and reminders. Written but never read | Yes |
| `svayu_family_schedule_cache_v1` | Family schedule for offline viewing | Yes |
| `svayu_family_ack_queue_v1` | Family dose answers waiting to be sent | Yes |
| `svayu_local_data_owner_v1` | Whose data this is | Yes |
| `svayu_push_state_v1`, `svayu_push_endpoint_v1` | Push status of the device | No |
| `svayu_speaking_mode` | Voice answers on or off | No |

Session tokens are never stored here. If a session ends by expiring, health data stays until the next sign-in by
someone else clears it.

## 12. Type differences between frontend and server

The two type files are maintained separately. `src/types.ts` lacks `reviewedAt` and `reviewedByDoctorId` on summaries,
`ownerId` on foods, `checkedOn` on knowledge sources, and `doctorReviewStatus` on reports.
