# Database schema

Phase 2 design, 28 December 2026. Nothing in this document has been implemented yet unless it says so.

## How to read this

The field tables were generated from the Mongoose models in `server/database/models/`, so they show what the code
enforces today. Proposed changes stand out in two ways:

- **(new)** is a field to add. There are 13, all optional.
- **(tighten)**, **(extend)** or **(fix)** is a rule to change.

"Stored" says how a value is kept:

- **Readable**: a plain value that MongoDB can search and sort.
- **Sealed**: part of one AES-256-GCM encrypted value, `sealed`. It cannot be searched in the database.

Validation happens twice: Zod checks what the browser sends, and Mongoose checks each record before it is saved.

## Rules for every collection

| Rule | Reason |
| --- | --- |
| `_id` is the app's own text id, such as `med-3f9c1a7b2d4e6f80` | Existing ids and links survive unchanged |
| Collection names and ids never change | Each sealed value is tied to `collection/_id`. After a rename it could not be opened |
| Unknown fields are refused (`strict: 'throw'`) | Mistakes show up at once instead of being saved |
| Days are text (`2026-12-28`) in the person's own time zone | A dose belongs to a local day, not to a moment in time |
| Moments are ISO text in UTC | This is the format the API already returns |
| References are checked by the code, not by MongoDB | MongoDB has no foreign keys |

Every collection except `settings`, `file_deletions` and `migrated_records` also has these storage fields. They never
leave the server.

| Field | Type | Purpose |
| --- | --- | --- |
| `_id` | String, required | The record's id. API answers show it as `id` |
| `sealed` | String | The encrypted fields |
| `rev` | Number | Goes up with every change, so two people cannot silently overwrite each other |
| `seq` | Number | Keeps the order of a list |
| `savedAt` | Date | Last saved |
| `expireAt` | Date | Only on records that are deleted automatically |
| `migratedFrom` | String | `seed`, or a fingerprint of the JSON file it came from |

## The requested schemas

| Requested | Main collection | Supporting collections |
| --- | --- | --- |
| Users | `users` | `doctor_grants` |
| Patients | `patients` | `symptom_records`, `timeline_events` |
| Medical Reports | `medical_reports` | `uploads`, `file_deletions` |
| Medicines | `medicines` | `medication_logs`, `medicine_references` |
| Prescriptions | `prescriptions` | `uploads` |
| Reminders | `diet_reminders`, `water_configs`; medicine times are in `medicines` | `diet_reminder_logs`, `water_logs`, `notification_preferences`, `push_subscriptions`, `push_deliveries` |
| Vitals | `vitals` | |
| Nutrition | `foods`, `food_logs`, `diet_plans` | `nutrition_preferences` |
| Recipes | `custom_recipes` | `foods` |
| Family Members | `family_members` | `family_devices`, `family_medicines`, `family_dose_logs`, `family_deliveries` |
| Hospitals | `hospitals` | |
| Doctor Summaries | `doctor_summaries` | |
| Audit Logs | `audit_logs` | |
| OTP | `otps` | |

**Why there is no single `reminders` collection:** a medicine's times are part of the medicine. A second copy could
disagree with the first, and a patient could be reminded at the wrong time.

## 1. Users

### `users`

- **From JSON:** `users` (a list)
- **Access:** Never sent whole to a browser. Only `{id, name, email, role}` leaves the server.
- **Indexes:** emailLookup **(unique, only when present)**; role + doctorStatus

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `email` | String | Yes | Sealed | Valid email, up to 180, saved in lower case |
| `emailLookup` | String | No | Readable | Keyed hash of the email, made by the server |
| `name` | String | Yes | Sealed | 2 to 120 characters |
| `role` | String | Yes | Readable | `user`, `doctor`, `super_admin`. Registration gives `user` or `doctor`, then fixed. A unique index allows one `super_admin` |
| `accountStatus` | String | No | Readable | `active`, `disabled` |
| `passwordHash` | String | Yes | Sealed | scrypt, 64 bytes. Never returned |
| `passwordSalt` | String | Yes | Sealed | 16 random bytes. Never returned |
| `doctorStatus` | String | No | Readable | `pending`, `approved`, `rejected`. Doctors only. Changed by an admin |
| `registrationNumber` | String | No | Sealed | Doctors only, required for them, up to 60 |
| `createdAt` | String | Yes | Readable | ISO date and time, set by the server |
| **`sessionVersion`** (new) | Number | No | Sealed | 0 or more, default 0. Raising it ends every session of this account |

### `doctor_grants`

- **From JSON:** `doctorGrants` (a list)
- **Access:** Created and removed only by the patient.
- **Indexes:** patientId + doctorUserId **(unique)**; doctorUserId

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `doctorUserId` | String → `users` | Yes | Readable | An approved doctor |
| `createdAt` | String | No | Sealed | ISO date and time, set by the server |

## 2. Patients

### `patients`

- **From JSON:** `patientProfiles` (an object keyed by patient id; the key becomes `_id`)
- **Access:** Owner only. A doctor gets selected fields, never phone or emergency contact.
- **Indexes:** `_id` only

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `id` | String → `users` | Yes | Sealed | Same as the user id |
| `fullName` | String | No | Sealed | Up to 120 |
| `age` | Number | No | Sealed | 0 to 125 |
| `sex` | String | No | Sealed | `male`, `female`, `other` |
| `bloodGroup` | String | No | Sealed | Up to 10 |
| `district` | String | No | Sealed | Up to 60 |
| `phone` | String | No | Sealed | Up to 24 characters |
| `heightCm` | Number | No | Sealed | 30 to 250, or empty |
| `weightKg` | Number | No | Sealed | 1 to 350, or empty |
| `allergies` | Array of String | No | Sealed | Each up to 80 **(tighten: at most 50)** |
| `existingConditions` | Array of String | No | Sealed | Each up to 100 **(tighten: at most 50)** |
| `emergencyContactName` | String | No | Sealed | Up to 100 |
| `emergencyContactPhone` | String | No | Sealed | Up to 24 |
| `doctorAccessConsent` | Boolean | Yes | Sealed | Default true, see open question Q1 |
| `shareReportsConsent` | Boolean | Yes | Sealed | Default true, see open question Q1 |
| `analyticsConsent` | Boolean | No | Sealed | Default false. Not used by any feature |
| `language` | String | No | Sealed | `en`, `gu`, `hi` |
| `updatedAt` | String | No | Sealed | ISO date and time, set by the server |
| **`photoUploadId`** (new) | String → `uploads` | No | Sealed | Must be the patient's own `profile` upload |

### `symptom_records`

- **From JSON:** `symptomHistory` (a list)
- **Access:** Owner only.
- **Indexes:** patientId + createdAt

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `createdAt` | String | Yes | Readable | ISO date and time, set by the server |
| `symptoms` | String | No | Sealed | 1 to 2,000 |
| `bodyLocation` | String | No | Sealed | Up to 100 |
| `duration` | String | No | Sealed | Up to 100 |
| `severity` | String | No | Sealed | `mild`, `moderate`, `severe` |
| `associatedSymptoms` | String | No | Sealed | Up to 500 |
| `followUpAnswers` | Array of Object | No | Sealed | Parts: question, answer. Built from the conversation |
| `aiSummary` | String | No | Sealed | Text from AI, shown as information only |
| `possibleConditions` | Array of String | No | Sealed | Text from AI, shown as information only |
| `recommendedSpecialist` | String | No | Sealed | Text from AI, shown as information only |
| `isEmergency` | Boolean | No | Sealed | Set by the emergency check or the AI |
| `helpful` | Boolean | No | Sealed | The patient's opinion of the answer. Absent until they give one |

### `timeline_events`

- **From JSON:** `timelineEvents` (a list)
- **Access:** Owner only.
- **Indexes:** patientId + date

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `date` | String | Yes | Readable | ISO date and time |
| `category` | String | No | Sealed | `symptom`, `report`, `medicine`, `vital`, `diet`, `doctor_visit` |
| `title` | String | No | Sealed | Written by the server |
| `detail` | String | No | Sealed | Written by the server |
| `source` | String | No | Sealed | Written by the server |

## 3. Medical reports

### `medical_reports`

- **From JSON:** `medicalReports` (a list)
- **Access:** Owner, plus granted doctors when `shareReportsConsent` is on.
- **Indexes:** patientId + uploadedAt

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `uploadedAt` | String | Yes | Readable | ISO date and time, set by the server |
| `reportDate` | String | No | Sealed | Read by AI, or today **(tighten: real date, not in the future)** |
| `reportType` | String | No | Sealed | Up to 80 from the form |
| `title` | String | No | Sealed | Text from AI, shown as information only |
| `labName` | String | No | Sealed | Text from AI, shown as information only |
| `fileName` | String | No | Sealed | Up to 200 |
| `mimeType` | String | No | Sealed | Detected from the file's first bytes |
| `sourceNote` | String | No | Sealed | Fixed warning to check the original |
| `extractedFacts` | Array of Object | No | Sealed | Parts: testName, result, numericValue, unit, referenceRange, status, explanation. Lab rows. Status is normal, high, low, borderline or unknown |
| `aiExplanation` | String | No | Sealed | Text from AI, shown as information only |
| `comparisonNote` | String | No | Sealed | Text from AI, shown as information only |
| `doctorQuestions` | Array of String | No | Sealed | Text from AI, shown as information only |
| `uploadId` | String → `uploads` | No | Sealed | The original file, if stored |
| `doctorReviewStatus` | String | No | Sealed | `not_reviewed`, `reviewed`. Always `not_reviewed` today |

### `uploads`

- **From JSON:** `uploads` (a list)
- **Access:** `publicId` stays on the server. Files open only through a short signed link.
- **Indexes:** patientId + createdAt

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `kind` | String | Yes | Readable | `report`, `prescription`, `profile`. **(extend: `attachment`)** |
| `publicId` | String | Yes | Sealed | Random Cloudinary name. Never returned |
| `resourceType` | String | Yes | Sealed | `image`, `raw` |
| `format` | String | Yes | Sealed | pdf, jpg, png or webp |
| `mimeType` | String | Yes | Sealed | Detected from the first bytes |
| `bytes` | Number | Yes | Sealed | Up to 10 MB |
| `fileName` | String | No | Sealed | Up to 200 |
| `createdAt` | String | Yes | Readable | ISO date and time, set by the server |

### `file_deletions`

- **From JSON:** none, new with MongoDB
- **Access:** Holds no patient reference on purpose, so it can outlive an erased account.
- **Indexes:** requestedAt

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `publicId` | String | Yes | Readable | Cloudinary name |
| `resourceType` | String | Yes | Readable | image or raw |
| `attempts` | Number | No | Readable | Counts failed tries |
| `requestedAt` | Date | No | Readable | Set by the server |

## 4. Medicines

### `medicines`

- **From JSON:** `medicines` (a list)
- **Access:** Owner, plus granted doctors.
- **Indexes:** patientId + seq

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `name` | String | Yes | Sealed | 1 to 120 |
| `genericName` | String | No | Sealed | Up to 120 |
| `medicineType` | String | No | Sealed | `tablet`, `capsule`, `syrup`, `drops`, `injection`, `inhaler`, `powder`, `ointment`, `other` |
| `strength` | String | No | Sealed | Up to 60 |
| `prescribedDose` | String | No | Sealed | 1 to 80 through the API |
| `frequency` | String | No | Sealed | Up to 80 |
| `frequencyPreset` | String | No | Sealed | `once`, `twice`, `thrice`, `four`, `custom` |
| `slots` | Array of String | No | Sealed | `morning`, `afternoon`, `evening`, `night`. Worked out from the times |
| `reminderTimes` | Array of String | No | Sealed | Up to 12, each `HH:MM`, 00:00 to 23:59 |
| `foodTiming` | String | No | Sealed | `before_food`, `after_food`, `with_food` |
| `startDate` | String | No | Sealed | `YYYY-MM-DD`, in the person's time zone **(tighten on update)** |
| `endDate` | String | No | Sealed | `YYYY-MM-DD`, in the person's time zone or empty **(tighten: not before the start)** |
| `prescribingDoctor` | String | No | Sealed | Up to 120 |
| `instructions` | String | No | Sealed | Up to 300 |
| `enabled` | Boolean | No | Sealed | See rule R1 |
| `paused` | Boolean | No | Sealed | See rule R1 |
| `discontinued` | Boolean | No | Sealed | See rule R1 |
| `active` | Boolean | No | Sealed | See rule R1 |
| `createdAt` | String | No | Sealed | ISO date and time, set by the server |
| **`prescriptionId`** (new) | String → `prescriptions` | No | Sealed | The scanned prescription it came from |

### `medication_logs`

- **From JSON:** `medicationLogs` (a list)
- **Access:** Owner only.
- **Indexes:** patientId + date + status; patientId + medicineId + date + reminderTime **(unique, only when present)**

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `medicineId` | String → `medicines` | Yes | Readable | One of the patient's medicines |
| `medicineName` | String | No | Sealed | Copied when logged |
| `slot` | String | No | Sealed | `morning`, `afternoon`, `evening`, `night` |
| `reminderTime` | String | No | Readable | `HH:MM`, 00:00 to 23:59 |
| `status` | String | Yes | Readable | `taken`, `missed`, `skipped_instructed`, `delayed`, `pending` |
| `snoozedUntil` | String | No | Sealed | ISO date and time, worked out by the server |
| `snoozeMinutes` | Number | No | Sealed | 1 to 120 |
| `loggedAt` | String | No | Sealed | ISO date and time, set by the server |
| `date` | String | Yes | Readable | `YYYY-MM-DD`, in the person's time zone |
| `note` | String | No | Sealed | Up to 200 |
| **`answeredAt`** (new) | String | No | Sealed | When the person answered. An older answer never replaces a newer one |

### `medicine_references`

- **From JSON:** `medicineReference` (a list)
- **Access:** Read by signed-in patients. Only the server writes.
- **Indexes:** `_id` only

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `name` | String | Yes | Readable | Public data |
| `genericName` | String | No | Readable | Public data |
| `system` | String | No | Readable | `allopathic`, `ayurvedic`, `homeopathic`, `generic` |
| `evidenceLevel` | String | No | Readable | `evidence_supported`, `traditional_limited_evidence` |
| `drugClass` | String | No | Readable | Public data |
| `indications` | String | No | Readable | Public data |
| `contraindications` | String | No | Readable | Public data |
| `sideEffects` | String | No | Readable | Public data |
| `interactions` | String | No | Readable | Public data |
| `precautions` | String | No | Readable | Public data |
| `verified` | Boolean | No | Readable | On or off |

## 5. Prescriptions

### `prescriptions`

- **From JSON:** `prescriptions` (a list)
- **Access:** Owner only.
- **Indexes:** patientId + createdAt

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `createdAt` | String | Yes | Readable | ISO date and time, set by the server |
| `doctorName` | String | No | Sealed | Read by AI |
| `medicines` | Array of Object | No | Sealed | Parts: name, strength, prescribedDose, frequency, foodTiming, instructions. Read by AI. An unreadable dose stays empty |
| `uploadId` | String → `uploads` | No | Sealed | The original file, if stored |
| `verificationStatus` | String | Yes | Readable | `unverified`, `confirmed_by_patient`. Starts as `unverified` |

## 6. Reminders

### `diet_reminders`

- **From JSON:** `dietReminders` (a list)
- **Access:** Owner only.
- **Indexes:** patientId + enabled + time

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `mealType` | String | Yes | Readable | `early_water`, `breakfast`, `mid_morning`, `lunch`, `evening_snack`, `dinner`, `bedtime` |
| `label` | String | No | Sealed | 1 to 80 |
| `time` | String | No | Readable | `HH:MM`, 00:00 to 23:59 |
| `recommendedFood` | String | No | Sealed | Up to 300 |
| `useDietPlanFood` | Boolean | No | Sealed | On or off |
| `enabled` | Boolean | No | Readable | On or off |
| `snoozeMinutes` | Number | No | Sealed | 5 to 30 |
| `updatedAt` | String | No | Sealed | ISO date and time, set by the server |

### `diet_reminder_logs`

- **From JSON:** `dietReminderLogs` (a list)
- **Access:** Owner only.
- **Indexes:** patientId + date + reminderId **(unique)**

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `reminderId` | String → `diet_reminders` | Yes | Readable | One of the patient's reminders |
| `mealType` | String | No | Sealed | `early_water`, `breakfast`, `mid_morning`, `lunch`, `evening_snack`, `dinner`, `bedtime`. Copied from the reminder |
| `label` | String | No | Sealed | Copied from the reminder |
| `reminderTime` | String | No | Sealed | Copied from the reminder |
| `date` | String | Yes | Readable | `YYYY-MM-DD`, in the person's time zone |
| `status` | String | Yes | Readable | `completed`, `skipped`, `snoozed`, `missed`, `pending` |
| `snoozedUntil` | String | No | Sealed | ISO date and time, worked out by the server |
| `snoozeMinutes` | Number | No | Sealed | 1 to 120 |
| `note` | String | No | Sealed | Up to 200 |
| `loggedAt` | String | No | Sealed | ISO date and time, set by the server |
| **`answeredAt`** (new) | String | No | Sealed | As in `medication_logs` |

### `water_configs`

- **From JSON:** `waterConfigs` (an object keyed by patient id; the key becomes `_id`)
- **Access:** Owner only.
- **Indexes:** `_id` only

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `enabled` | Boolean | No | Sealed | On or off |
| `intervalMinutes` | Number | No | Sealed | 15 to 360 |
| `startTime` | String | No | Sealed | `HH:MM`, 00:00 to 23:59 |
| `endTime` | String | No | Sealed | `HH:MM`, 00:00 to 23:59 |
| `dailyGoalGlasses` | Number | No | Sealed | 1 to 24 |
| `glassMl` | Number | No | Sealed | 100 to 1,000 |
| `updatedAt` | String | No | Sealed | ISO date and time, set by the server |

### `water_logs`

- **From JSON:** `waterLogs` (a list)
- **Access:** Owner only.
- **Indexes:** patientId + date + scheduledTime **(unique)**

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `date` | String | Yes | Readable | `YYYY-MM-DD`, in the person's time zone |
| `scheduledTime` | String | Yes | Readable | `HH:MM`, 00:00 to 23:59 |
| `status` | String | Yes | Readable | `completed`, `skipped`, `snoozed`, `missed` |
| `snoozedUntil` | String | No | Sealed | ISO date and time, worked out by the server |
| `snoozeMinutes` | Number | No | Sealed | 1 to 120 |
| `loggedAt` | String | No | Sealed | ISO date and time, set by the server |
| **`answeredAt`** (new) | String | No | Sealed | As in `medication_logs` |

### `notification_preferences`

- **From JSON:** `notificationPrefs` (an object keyed by patient id; the key becomes `_id`)
- **Access:** Owner only.
- **Indexes:** `_id` only

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `medicineChannelEnabled` | Boolean | No | Sealed | On or off |
| `dietChannelEnabled` | Boolean | No | Sealed | On or off |
| `waterChannelEnabled` | Boolean | No | Sealed | On or off |
| `medicineSound` | String | No | Sealed | gentle, chime, bell, drop or silent |
| `dietSound` | String | No | Sealed | gentle, chime, bell, drop or silent |
| `waterSound` | String | No | Sealed | gentle, chime, bell, drop or silent |
| `vibrationEnabled` | Boolean | No | Sealed | On or off |
| `voiceEnabled` | Boolean | No | Sealed | On or off |
| `missedAlertAfterMinutes` | Number | No | Sealed | 5 to 180 |
| `defaultSnoozeMinutes` | Number | No | Sealed | 5, 10 or 15 |
| `timezone` | String | No | Sealed | Valid IANA time zone **(tighten: any text is accepted today)** |
| `language` | String | No | Sealed | `en`, `gu`, `hi` |
| `updatedAt` | String | No | Sealed | ISO date and time, set by the server |

### `push_subscriptions`

- **From JSON:** `pushSubscriptions` (a list)
- **Access:** The address is a secret. Never logged.
- **Indexes:** endpointLookup **(unique)**; patientId

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `endpoint` | String | Yes | Sealed | Address at a known push service |
| `endpointLookup` | String | No | Readable | Keyed hash, made by the server |
| `keys` | Object | Yes | Sealed | Parts: p256dh, auth. From the browser |
| `createdAt` | String | No | Sealed | ISO date and time, set by the server |
| `lastSeenAt` | String | No | Sealed | ISO date and time, set by the server |

### `push_deliveries`

- **From JSON:** `pushDeliveries` (a list)
- **Access:** Only a hash of the button token is saved.
- **Kept for:** 3 days
- **Indexes:** tokenHash; patientId; subscriptionId + createdAt; expireAt (automatic deletion)

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `key` | String | Yes | Sealed | Dose key, shared with the app's own alerts |
| `subscriptionId` | String → `push_subscriptions` | Yes | Readable | |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `medicineId` | String → `medicines` | Yes | Readable | |
| `slot` | String | No | Sealed | `morning`, `afternoon`, `evening`, `night` |
| `reminderTime` | String | No | Sealed | `HH:MM`, 00:00 to 23:59 |
| `date` | String | No | Sealed | `YYYY-MM-DD`, in the person's time zone |
| `tokenHash` | String | Yes | Readable | Hash of the one-time button token |
| `usedAction` | String | No | Sealed | The button already used |
| `status` | String | Yes | Readable | `retry`, `sent`, `failed` |
| `attempts` | Number | No | Sealed | |
| `nextAttemptAt` | Number | No | Readable | Milliseconds |
| `createdAt` | Number | No | Readable | Milliseconds |

## 7. Vitals

### `vitals`

- **From JSON:** `vitals` (a list)
- **Access:** Owner, plus granted doctors.
- **Indexes:** patientId + measuredAt

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `type` | String | Yes | Sealed | `heart_rate`, `blood_pressure`, `temperature`, `blood_glucose`, `weight`, `height`, `bmi`, `spo2` |
| `value` | Number | Yes | Sealed | Positive **(tighten: limits per type, rule R2)** |
| `valueSecondary` | Number | No | Sealed | Diastolic pressure **(tighten: required for blood pressure, below `value`)** |
| `unit` | String | No | Sealed | Up to 24 **(tighten: fixed units per type)** |
| `measuredAt` | String | Yes | Readable | ISO date and time **(tighten: real, not in the future)** |
| `source` | String | No | Sealed | `self_reported`, `doctor_entered`, `device`. `doctor_entered` only through the doctor route |
| `enteredBy` | String | No | Sealed | Set by the server |
| `deviceName` | String | No | Sealed | Up to 120 |
| `context` | String | No | Sealed | Up to 100 |
| `notes` | String | No | Sealed | Up to 300 |
| `createdAt` | String | No | Sealed | ISO date and time, set by the server |

## 8. Nutrition

### `foods`

- **From JSON:** `foodDatabase` (a list)
- **Access:** Public entries are readable by every patient. An entry with `ownerId` is sealed and visible only to its owner.
- **Indexes:** ownerId

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `ownerId` | String → `patients` | No | Readable | Only on a patient's own recipe |
| `code` | String | No | Readable | Public data |
| `name` | String | Yes | Readable | For a recipe, 2 to 100 |
| `regionalNames` | String | No | Readable | Public data |
| `scientificName` | String | No | Readable | Public data |
| `category` | String | No | Readable | Public data |
| `dietType` | String | No | Readable | `veg`, `non_veg`. Public data |
| `servingSize` | String | No | Readable | Public data |
| `basis` | String | No | Readable | Public data |
| `ingredients` | String | No | Readable | Public data |
| `calories` | Number | No | Readable | 0 or more |
| `carbsG` | Number | No | Readable | 0 or more |
| `proteinG` | Number | No | Readable | 0 or more |
| `fatG` | Number | No | Readable | 0 or more |
| `fiberG` | Number | No | Readable | 0 or more |
| `calciumMg` | Number | No | Readable | 0 or more |
| `ironMg` | Number | No | Readable | 0 or more |
| `vitaminCMg` | Number | No | Readable | 0 or more |
| `vitamins` | String | No | Readable | Public data |
| `minerals` | String | No | Readable | Public data |
| `suitableFor` | Array of String | No | Readable | |
| `source` | String | No | Readable | Such as IFCT2017 |
| `dataQuality` | String | No | Readable | Public data |

### `food_logs`

- **From JSON:** `foodLogs` (a list)
- **Access:** Owner only.
- **Indexes:** patientId + date

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `date` | String | Yes | Readable | `YYYY-MM-DD`, in the person's time zone |
| `mealType` | String | Yes | Readable | `breakfast`, `lunch`, `snack`, `dinner`, `water` |
| `foodName` | String | No | Sealed | 1 to 160 |
| `serving` | String | No | Sealed | Up to 100 |
| `calories` | Number | No | Sealed | 0 to 5,000 |
| `carbsG` | Number | No | Sealed | 0 to 1,000 |
| `proteinG` | Number | No | Sealed | 0 to 500 |
| `fatG` | Number | No | Sealed | 0 to 500 |
| `fiberG` | Number | No | Sealed | 0 to 200 |
| `isPhotoEstimate` | Boolean | No | Sealed | On or off |
| `confirmedByUser` | Boolean | No | Sealed | On or off |
| `createdAt` | String | No | Sealed | ISO date and time, set by the server |

### `diet_plans`

- **From JSON:** `dietPlans` (a list)
- **Access:** Owner only.
- **Indexes:** patientId + seq

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `createdAt` | String | Yes | Readable | ISO date and time, set by the server |
| `sourceType` | String | No | Sealed | `ai`, `manual` |
| `title` | String | No | Sealed | 2 to 120 |
| `goal` | String | No | Sealed | Up to 80 |
| `condition` | String | No | Sealed | Up to 150 |
| `conditions` | Array of String | No | Sealed | Up to 15, each up to 80 |
| `dietType` | String | No | Sealed | Up to 60 |
| `cuisineFocus` | String | No | Sealed | Up to 60 |
| `allergies` | Array of String | No | Sealed | Up to 30, each up to 60 |
| `dislikedFoods` | Array of String | No | Sealed | Up to 40, each up to 60 |
| `dailyBudgetInr` | Number | No | Sealed | 20 to 10,000 |
| `estimatedWeeklyBudgetInr` | Number | No | Sealed | Worked out by the server or AI |
| `mealsPerDay` | Number | No | Sealed | 2 to 7 |
| `kidneyContext` | Mixed | No | Sealed | stage, onDialysis, labNotes |
| `weeksCount` | Number | No | Sealed | 1 to 4 |
| `dailyCalories` | Number | No | Sealed | Worked out by the server or AI |
| `proteinTargetG` | Number | No | Sealed | Worked out by the server or AI |
| `carbsTargetG` | Number | No | Sealed | Worked out by the server or AI |
| `fatTargetG` | Number | No | Sealed | Worked out by the server or AI |
| `fiberTargetG` | Number | No | Sealed | Worked out by the server or AI |
| `focusNutrients` | Array of String | No | Sealed | Worked out by the server or AI |
| `recommendedFoods` | Array of Mixed | No | Sealed | Worked out by the server or AI |
| `diseaseGuidance` | Mixed | No | Sealed | Worked out by the server or AI |
| `shoppingList` | Array of Mixed | No | Sealed | Worked out by the server or AI |
| `alternatives` | Array of String | No | Sealed | Worked out by the server or AI |
| `notes` | String | No | Sealed | Up to 600 for a manual plan |
| `days` | Array of Object | No | Sealed | Parts: day, breakfast, morningSnack, lunch, snack, dinner, mealTimings, totalCalories, proteinG, carbsG, fatG, fiberG, calciumMg, ironMg, vitaminCMg, keyFoods. 1 to 7 days, copy of the first week |
| `weeks` | Array of Mixed | No | Sealed | 1 to 4 weeks of days |
| `groundedFoodCount` | Number | No | Sealed | Worked out by the server or AI |

### `nutrition_preferences`

- **From JSON:** `nutritionPrefs` (an object keyed by patient id; the key becomes `_id`)
- **Access:** Owner only.
- **Indexes:** `_id` only

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `favouriteFoodIds` | Array of String | No | Sealed | Up to 300 |
| `dislikedFoods` | Array of String | No | Sealed | Up to 100, each up to 80 |
| `preferredFoods` | Array of String | No | Sealed | Up to 100, each up to 80 |
| `dailyBudgetInr` | Number | No | Sealed | 20 to 10,000 |
| `mealsPerDay` | Number | No | Sealed | 2 to 7 |
| `updatedAt` | String | No | Sealed | ISO date and time, set by the server |

## 9. Recipes

### `custom_recipes`

- **From JSON:** `customRecipes` (a list)
- **Access:** Owner only.
- **Indexes:** patientId + seq

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `name` | String | No | Sealed | 2 to 100 |
| `servings` | Number | No | Sealed | 1 to 20 |
| `totalWeightG` | Number | No | Sealed | Worked out by the server |
| `ingredients` | Array of Object | No | Sealed | Parts: foodId, name, grams, calories, proteinG, carbsG, fatG, fiberG, calciumMg, ironMg, vitaminCMg. 1 to 30, each above 0 and up to 5,000 g |
| `createdAt` | String | No | Sealed | ISO date and time, set by the server |

## 10. Family members

### `family_members`

- **From JSON:** `familyMembers` (a list)
- **Access:** Owner and members of the group. The full phone number is never returned.
- **Indexes:** familyGroupId + status; phoneLookup + status; familyGroupId + phoneLookup **(unique, only while invited)**

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `familyGroupId` | String → `patients` | Yes | Readable | The owner's patient id |
| `ownerUserId` | String → `users` | No | Sealed | Same as `familyGroupId` |
| `linkedUserId` | String | No | Sealed | Family identity, `fusr-<member id>`. Not a user account |
| `name` | String | Yes | Sealed | 2 to 100 |
| `relationship` | String | No | Sealed | 2 to 60 |
| `phoneHash` | String | Yes | Sealed | SHA-256 without a key, so always kept encrypted |
| `phoneLookup` | String | No | Readable | Keyed hash, made by the server |
| `phoneMasked` | String | No | Sealed | Shows only the last 3 digits |
| `phoneEncrypted` | String | No | Sealed | Encrypted a second time inside the record |
| `role` | String | Yes | Readable | `family_member`, `caregiver` |
| `status` | String | Yes | Readable | `invited`, `otp_verified`, `active`, `declined`, `revoked` |
| `inviteCode` | String | No | Sealed | Made by the server. Not checked today |
| `consent` | Object | Yes | Sealed | Parts: shareScheduleWithOwner, shareAdherenceReports, missedDoseAlertsToCaregivers, updatedAt. Three switches. Changed only by the member |
| `language` | String | No | Sealed | `en`, `gu`, `hi` |
| `timezone` | String | No | Sealed | Valid IANA time zone **(tighten: any text is accepted today)** |
| `createdAt` | String | No | Sealed | ISO date and time, set by the server |
| `acceptedAt` | String | No | Sealed | ISO date and time, set by the server |
| `revokedAt` | String | No | Sealed | ISO date and time, set by the server |
| **`sessionVersion`** (new) | Number | No | Sealed | As in `users` |

### `family_devices`

- **From JSON:** `familyDevices` (a list)
- **Access:** The member, and the owner in summary.
- **Indexes:** memberId

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `memberId` | String → `family_members` | Yes | Readable | Must belong to the same family group |
| `userId` | String | No | Sealed | The family identity |
| `label` | String | No | Sealed | 2 to 80 |
| `platform` | String | No | Sealed | `android`, `ios`, `web` |
| `pushTokenMasked` | String | No | Sealed | Random label. Not a real push address |
| `notificationsEnabled` | Boolean | No | Sealed | On or off |
| `lastSeenAt` | String | No | Sealed | ISO date and time, set by the server **(fix: refresh while connected)** |
| `createdAt` | String | No | Sealed | ISO date and time, set by the server |

### `family_medicines`

- **From JSON:** `familyMedicines` (a list)
- **Access:** The member. The owner and caregivers only while schedule sharing is on.
- **Indexes:** familyGroupId + seq; enabled + paused + discontinued

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `familyGroupId` | String → `patients` | Yes | Readable | Set from the session |
| `memberId` | String → `family_members` | Yes | Readable | Must belong to the same family group |
| `name` | String | Yes | Sealed | 2 to 120 |
| `strength` | String | No | Sealed | Up to 60 |
| `medicineType` | String | No | Sealed | `tablet`, `capsule`, `syrup`, `drops`, `injection`, `inhaler`, `powder`, `ointment`, `other` |
| `prescribedDose` | String | No | Sealed | 1 to 80 |
| `frequencyPreset` | String | No | Sealed | `once`, `twice`, `thrice`, `four`, `custom` |
| `reminderTimes` | Array of String | No | Sealed | 1 to 8, each `HH:MM` **(tighten: `99:99` passes today)** |
| `foodTiming` | String | No | Sealed | `before_food`, `after_food`, `with_food` |
| `startDate` | String | No | Sealed | `YYYY-MM-DD`, in the person's time zone |
| `endDate` | String | No | Sealed | `YYYY-MM-DD`, in the person's time zone or empty |
| `prescribingDoctor` | String | No | Sealed | Up to 100 |
| `instructionsEncrypted` | String | No | Sealed | Up to 300, encrypted a second time |
| `enabled` | Boolean | No | Readable | On or off |
| `paused` | Boolean | No | Readable | On or off |
| `discontinued` | Boolean | No | Readable | On or off |
| `createdByRole` | String | No | Sealed | Set by the server |
| `createdAt` | String | No | Sealed | ISO date and time, set by the server |
| `updatedAt` | String | No | Sealed | ISO date and time, set by the server |

### `family_dose_logs`

- **From JSON:** `familyDoseLogs` (a list)
- **Access:** As `family_medicines`. Reports also need `shareAdherenceReports`.
- **Indexes:** familyGroupId + date; memberId + medicineId + date + scheduledTime **(unique, only when present)**

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `familyGroupId` | String → `patients` | Yes | Readable | Set from the session |
| `memberId` | String → `family_members` | Yes | Readable | Must belong to the same family group |
| `medicineId` | String → `family_medicines` | No | Readable | One of the member's medicines |
| `medicineName` | String | No | Sealed | Copied when logged |
| `prescribedDose` | String | No | Sealed | Copied when logged |
| `scheduledTime` | String | No | Readable | `HH:MM` **(tighten: must be one of the medicine's times)** |
| `date` | String | No | Readable | `YYYY-MM-DD`, in the person's time zone |
| `status` | String | No | Readable | `taken`, `snoozed`, `skipped`, `missed`, `pending` |
| `snoozeMinutes` | Number | No | Sealed | 5 to 15 |
| `snoozedUntil` | String | No | Sealed | ISO date and time, worked out by the server |
| `acknowledgedByMemberId` | String | No | Sealed | Who answered |
| `noteEncrypted` | String | No | Sealed | Up to 200, encrypted a second time |
| `loggedAt` | String | No | Sealed | ISO date and time, set by the server |
| **`answeredAt`** (new) | String | No | Sealed | As in `medication_logs` |

### `family_deliveries`

- **From JSON:** `familyDeliveries` (a list)
- **Access:** Missed-dose alerts go out only with the member's consent.
- **Kept for:** 30 days
- **Indexes:** dedupeKey **(unique, only when present)**; familyGroupId + seq; expireAt (automatic deletion)

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `dedupeKey` | String | No | Readable | One per alert, so none is sent twice |
| `familyGroupId` | String → `patients` | Yes | Readable | Set from the session |
| `memberId` | String → `family_members` | Yes | Readable | Must belong to the same family group |
| `targetRole` | String | No | Sealed | Written by the server |
| `recipientLabel` | String | No | Sealed | Written by the server |
| `medicineId` | String | No | Readable | Written by the server |
| `medicineName` | String | No | Sealed | Written by the server |
| `prescribedDose` | String | No | Sealed | Written by the server |
| `scheduledTime` | String | No | Readable | `HH:MM`, 00:00 to 23:59 |
| `date` | String | No | Readable | `YYYY-MM-DD`, in the person's time zone |
| `kind` | String | No | Readable | `dose_reminder`, `caregiver_missed_alert`, `invitation`. Written by the server |
| `channel` | String | No | Sealed | Written by the server |
| `status` | String | No | Readable | queued, delivered, acknowledged, snoozed, skipped, missed or blocked_no_consent |
| `deviceId` | String | No | Sealed | Written by the server |
| `createdAt` | String | No | Sealed | ISO date and time, set by the server |
| `deliveredAt` | String | No | Sealed | Written by the server |
| `acknowledgedAt` | String | No | Sealed | Written by the server |

## 11. Hospitals

### `hospitals`

- **From JSON:** `hospitals` (a list)
- **Access:** Public. Only admins write.
- **Indexes:** district + verificationStatus + name; verificationStatus

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `name` | String | Yes | Readable | 2 to 160 |
| `type` | String | No | Readable | `Government`, `Private`, `Multispecialty`, `Super-specialty`, `Medical College`, `CHC`, `PHC` |
| `district` | String | Yes | Readable | 2 to 60 **(tighten: one of the known districts)** |
| `address` | String | No | Readable | 4 to 240 |
| `phone` | String | No | Readable | 5 to 40 |
| `opdTimings` | String | No | Readable | Public data |
| `emergencyAvailable` | Boolean | No | Readable | Public data |
| `departments` | Array of String | No | Readable | Public data |
| `specialties` | Array of String | No | Readable | At least 1 |
| `doctors` | Array of String | No | Readable | Public data |
| `lat` | Number | No | Readable | -90 to 90 **(fix: leave empty when unknown)** |
| `lng` | Number | No | Readable | -180 to 180 **(fix: leave empty when unknown)** |
| `verificationStatus` | String | Yes | Readable | `verified`, `pending`, `unverified`. Changed by an admin **(tighten: CSV rows cannot set it)** |
| `verifiedAt` | String | No | Readable | Date of verification |
| `sourceRef` | String | No | Readable | Where the entry came from |

## 12. Doctor summaries

### `doctor_summaries`

- **From JSON:** `doctorSummaries` (a list)
- **Access:** Owner. Doctors only after patient approval and with report sharing on.
- **Indexes:** patientId + createdAt

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `patientId` | String → `patients` | Yes | Readable | Set from the session, never from the request |
| `createdAt` | String | Yes | Readable | ISO date and time, set by the server |
| `extractedFacts` | Array of String | No | Sealed | Text from AI, shown as information only |
| `aiObservations` | Array of String | No | Sealed | Text from AI, shown as information only |
| `medicationsList` | Array of String | No | Sealed | Text from AI, shown as information only |
| `abnormalLabs` | Array of String | No | Sealed | Text from AI, shown as information only |
| `vitalsSnapshot` | Array of String | No | Sealed | Text from AI, shown as information only |
| `questionsForDoctor` | Array of String | No | Sealed | Text from AI, shown as information only |
| `approvedByPatient` | Boolean | Yes | Readable | Starts false. Doctors see it only when true |
| `reviewedByDoctorId` | String → `users` | No | Sealed | Set by the doctor route |
| `reviewedAt` | String | No | Sealed | ISO date and time, set by the server |

## 13. Audit logs

### `audit_logs`

- **From JSON:** `auditLogs` (a list)
- **Access:** Added, never edited, through the app. Deleted after 365 days, or when the patient erases their account.
- **Kept for:** 365 days
- **Indexes:** timestamp; target + actorRole + timestamp; expireAt (automatic deletion); **New:** patientId + timestamp; **New:** actorId + timestamp

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `timestamp` | String | Yes | Readable | ISO date and time, set by the server |
| `actorRole` | String | Yes | Readable | `patient`, `doctor`, `admin`. **(extend: `family_member`, `caregiver`, `system`)** |
| `actorName` | String | No | Sealed | Copied at the time |
| `action` | String | Yes | Readable | Fixed list in code, such as `DOCTOR_READ` |
| `target` | String | No | Readable | Id of the affected record or person |
| `detail` | String | No | Sealed | Short text. Keep readings and medicine names out **(tighten)** |
| **`actorId`** (new) | String | No | Readable | Who acted |
| **`patientId`** (new) | String → `patients` | No | Readable | Whose data was touched |
| **`outcome`** (new) | String | No | Sealed | `allowed` or `refused` |
| **`requestId`** (new) | String | No | Sealed | Matches the server log |

## 14. OTP

### `otps`

- **From JSON:** `familyOtpChallenges` (a list)
- **Access:** Never returned. Five tries, ten minutes, one use.
- **Kept for:** 1 day after the code expires
- **Indexes:** memberId + used + seq; expireAt (automatic deletion); **New:** phoneLookup + expiresAt

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `memberId` | String → `family_members` | Yes | Readable | The invited person |
| `phoneHash` | String | No | Sealed | See `family_members.phoneHash` |
| `codeHash` | String | Yes | Sealed | scrypt. The code itself is never saved |
| `codeSalt` | String | Yes | Sealed | Random |
| `expiresAt` | String | Yes | Readable | 10 minutes after sending |
| `attempts` | Number | No | Sealed | 0 or more |
| `maxAttempts` | Number | No | Sealed | 5 |
| `used` | Boolean | Yes | Readable | True after success or when a newer code is sent |
| `createdAt` | String | No | Sealed | ISO date and time, set by the server |
| **`phoneLookup`** (new) | String | No | Readable | Keyed hash. Lets SMS limits be counted per phone |

## 15. Server records

### `settings`

- **From JSON:** `adminCredential`
- **Access:** Server only.
- **Indexes:** expireAt (automatic deletion)

| Field | Type | Required | Stored | Validation and notes |
| --- | --- | --- | --- | --- |
| `value` | String | No | Readable | Encrypted marker for the key check |
| `hash` | String | No | Readable | Admin passcode, scrypt |
| `salt` | String | No | Readable | Random |
| `claimedAt` | String | No | Readable | ISO date and time, set by the server |

### `migrated_records`

- **From JSON:** none, new with MongoDB
- **Access:** Migration script only.
- **Indexes:** `_id` only

Holds only an `_id` for each copied record, in the form `collection/id`.

## Shared rules

### R1. State of a medicine

Four switches describe one state today, which allows combinations that make no sense. The fields stay, because the app
reads them. One function will set them together, and both `PUT` and `PATCH` will use it (this fixes B14).

| State | `active` | `enabled` | `paused` | `discontinued` | Reminders |
| --- | --- | --- | --- | --- | --- |
| In use | true | true | false | false | Yes |
| In use, reminders off | true | false | false | false | No |
| Paused | true | false | true | false | No |
| Stopped | false | false | false | true | No |

### R2. Limits for vitals

These only catch typing mistakes. They are **not** medical advice or normal ranges. **A doctor should approve them
before they are built.**

| Type | Accepted value | Units |
| --- | --- | --- |
| Heart rate | 20 to 300 | bpm |
| Blood pressure | Upper 40 to 300, lower 20 to 200, lower below upper | mmHg |
| Temperature | 25 to 45, or 77 to 113 | °C, °F |
| Blood glucose | 10 to 1,500, or 0.5 to 85 | mg/dL, mmol/L |
| Weight | 1 to 350 | kg |
| Height | 30 to 250 | cm |
| BMI | 5 to 200 | kg/m² |
| Oxygen level | 30 to 100 | % |

Older readings outside these limits are kept and shown. The limits apply only to new entries.

### R3. Status words

Stored words and API answers stay as they are. Shared dose code will translate them to one set of meanings.

| Meaning | `medication_logs` | `family_dose_logs` | Diet and water logs |
| --- | --- | --- | --- |
| Done | `taken` | `taken` | `completed` |
| Later | `delayed` | `snoozed` | `snoozed` |
| Skipped on purpose | `skipped_instructed` | `skipped` | `skipped` |
| Missed | `missed` | `missed` | `missed` |
| No answer yet | `pending` or no log | no log | `pending` or no log |

### R4. Adding fields safely

Because unknown fields are refused, an older version of the server cannot save a record that holds a new field. New
fields therefore go live in two releases: the first knows the field, and the second starts writing it. Going back one
release is then always safe.

### R5. When to add an index

The indexes above match the searches the code makes now. Each index slows down saving and takes space, so another one
should be added only with a search that needs it. Sealed fields cannot be indexed.
