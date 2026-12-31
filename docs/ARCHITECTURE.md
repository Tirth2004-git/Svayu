# Architecture

```
server.ts            Checks settings, connects, serves the app, stops cleanly
server/
  app.ts             Puts the middleware and routes together
  config.ts          Settings and SMS
  encryption.ts      AES-256-GCM encryption and keyed lookups
  database/          Connection, indexes and Mongoose models
  repositories/      The only code that reads and writes records
  services/          Sign-in, audit, vitals, uploads, erase, AI safety, startup
  middleware/        Sign-in guard, rate limits, security headers
  routes/            One file per area of the API
  cloudinary/        Private upload, signed links, deletion
  knowledge/         Checked health information with its sources
  ai.ts              AI prompts and answer shapes
  gemini/            Every Gemini request: the key, models, errors, usage and cost (GEMINI.md)
  family.ts push.ts  Family care and reminders
scripts/             Moving the JSON file into MongoDB
tests/
src/                 The React app
```

## How a request is handled

Security headers, same-site check, rate limit, sign-in and role check, body parsing, route (Zod checks the input),
repository, MongoDB. The account is read again on every request, so a disabled account stops at once.

## How a record is stored

```
{ _id, <fields needed for searching>, sealed, rev, seq }
```

- **`sealed`** holds every other field, encrypted. The encryption is tied to the collection and `_id`, so a value
  cannot be moved to another record. Email addresses and phone numbers are found through a keyed hash.
- **`rev`** goes up with each change. If two requests change one record at the same moment, the second is run again on
  the new version, so no change is lost. Changes to several records use a transaction.
- **`_id`** keeps the ids the app already had (`pat-...`, `med-...`) instead of new ObjectIds, so existing links,
  open sessions and saved data stay valid. Models still declare their references.

## Collections

| Collection | Main indexes |
| --- | --- |
| `audit_logs` | timestamp; target + actorRole + timestamp; expireAt (deletes old records) |
| `custom_recipes` | patientId + seq |
| `diet_plans` | patientId + seq |
| `diet_reminder_logs` | patientId + date + reminderId (unique) |
| `diet_reminders` | patientId + enabled + time |
| `doctor_grants` | patientId + doctorUserId (unique); doctorUserId |
| `doctor_summaries` | patientId + createdAt |
| `family_deliveries` | dedupeKey (unique); familyGroupId + seq; expireAt (deletes old records) |
| `family_devices` | memberId |
| `family_dose_logs` | familyGroupId + date; memberId + medicineId + date + scheduledTime (unique) |
| `family_medicines` | familyGroupId + seq; enabled + paused + discontinued |
| `family_members` | familyGroupId + status; phoneLookup + status; familyGroupId + phoneLookup (unique) |
| `file_deletions` | requestedAt |
| `food_logs` | patientId + date |
| `foods` | ownerId |
| `hospitals` | district + verificationStatus + name; verificationStatus |
| `medical_reports` | patientId + uploadedAt |
| `medication_logs` | patientId + date + status; patientId + medicineId + date + reminderTime (unique) |
| `medicine_references` | by id |
| `medicines` | patientId + seq |
| `migrated_records` | by id |
| `notification_preferences` | by id |
| `nutrition_preferences` | by id |
| `otps` | memberId + used + seq; expireAt (deletes old records) |
| `patients` | by id |
| `prescriptions` | patientId + createdAt |
| `push_deliveries` | tokenHash; patientId; subscriptionId + createdAt; expireAt (deletes old records) |
| `push_subscriptions` | endpointLookup (unique); patientId |
| `settings` | expireAt (deletes old records) |
| `symptom_records` | patientId + createdAt |
| `timeline_events` | patientId + date |
| `uploads` | patientId + createdAt |
| `users` | emailLookup (unique); role + doctorStatus |
| `vitals` | patientId + measuredAt |
| `water_configs` | by id |
| `water_logs` | patientId + date + scheduledTime (unique) |

Mongoose models list every field of a record and check it before it is saved.

## Files

A file is checked by its first bytes, not its name (PDF, JPEG, PNG, WebP, up to 10 MB), and uploaded with a random name
as a Cloudinary `authenticated` asset. MongoDB keeps its owner and details. The browser gets a signed link that lasts
5 minutes, after an ownership or consent check. Deleting a report, prescription or account queues its files for
deletion and keeps trying until Cloudinary confirms.

## AI safety

- Emergency words in three languages are checked before the AI is called, and lead to 108 and 112 at once.
- Amounts and times for a medicine are removed from AI answers by code, whatever the AI writes. Medicines that match a
  recorded allergy are removed.
- Checked facts from MedlinePlus and WHO are given to the AI and shown with links. If nothing matches, no source is
  shown. Facts not checked for a year are marked as possibly outdated.
- To add Indian guidelines or WHO classifications later, write another provider for the interface in
  `server/knowledge/types.ts` and add it in `server/knowledge/index.ts`.
