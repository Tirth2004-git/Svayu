# Migration plan: JSON file to MongoDB Atlas

Phase 2 design, 28 December 2026. Nothing has been migrated and no database has been contacted.

## 1. Situation

- **Source:** `data/clinexa-store.json`, about 0.5 MB.
- **Target:** a MongoDB Atlas database.
- **Tool:** `scripts/migrate-json-to-mongodb.ts`. It is already written, with its own tests in
  `tests/migration.test.ts`. I have read it but not run it.

**This copy of the file has no accounts and no health records.** It holds:

| Content | Records |
| --- | --- |
| Foods | 632 |
| Hospitals | 21 |
| Default diet reminders | 7 |
| Medicine references | 6 |
| Default profile, water settings, notification settings | 1 each |

The server adds foods, hospitals and medicine references to an empty database by itself. **If no other copy exists, you
can start with an empty database and skip the migration.** If another copy has real accounts, follow every step below
with that file.

**Decision:** use the existing script, and do not write another. It already covers each point in the brief.

## 2. How the script meets the brief

| Requirement | How it works today |
| --- | --- |
| Repeatable | Each record keeps its id. A list of copied records, `migrated_records`, stops deleted records from coming back |
| Backup | An encrypted copy in `data/backups/`, read back and compared before anything is written |
| Dry run | `--dry-run` reads the file and the database, reports, and writes nothing |
| Validation | Every record is checked against its schema. Reasons name the field, never the value |
| Duplicates | See section 5 |
| Logs | A table on screen, and a full JSON report beside the backup. Ids only, no health data |
| Verification | Each record is read back, decrypted and compared with the file |
| Recovery | The JSON file is never changed. Backups can be restored to a new file |

## 3. Mapping

Records keep their id, order and links. Objects keyed by patient become one record per patient.

| JSON | Collection |
| --- | --- |
| `users` | `users` |
| `doctorGrants` | `doctor_grants` |
| `patientProfiles` (object) | `patients` |
| `symptomHistory` | `symptom_records` |
| `timelineEvents` | `timeline_events` |
| `medicalReports` | `medical_reports` |
| `prescriptions` | `prescriptions` |
| `uploads` | `uploads` |
| `medicines` | `medicines` |
| `medicationLogs` | `medication_logs` |
| `medicineReference` | `medicine_references` |
| `dietReminders` | `diet_reminders` |
| `dietReminderLogs` | `diet_reminder_logs` |
| `waterConfigs` (object) | `water_configs` |
| `waterLogs` | `water_logs` |
| `notificationPrefs` (object) | `notification_preferences` |
| `pushSubscriptions` | `push_subscriptions` |
| `pushDeliveries` | `push_deliveries` |
| `vitals` | `vitals` |
| `foodDatabase` | `foods` |
| `foodLogs` | `food_logs` |
| `dietPlans` | `diet_plans` |
| `nutritionPrefs` (object) | `nutrition_preferences` |
| `customRecipes` | `custom_recipes` |
| `familyMembers` | `family_members` |
| `familyOtpChallenges` | `otps` |
| `familyDevices` | `family_devices` |
| `familyMedicines` | `family_medicines` |
| `familyDoseLogs` | `family_dose_logs` |
| `familyDeliveries` | `family_deliveries` |
| `doctorSummaries` | `doctor_summaries` |
| `hospitals` | `hospitals` |
| `auditLogs` | `audit_logs` |
| `adminCredential` | `settings` |

Two values are changed on purpose:

- A recipe's entry in the food list gets its owner's id. In the old file, everyone could see it.
- Records past their retention time are deleted by MongoDB soon after copying. This affects old codes, deliveries and
  audit entries older than a year. **If old audit entries must be kept, decide so before the real run.**

Passwords keep working, because their hashes are copied as they are. New optional fields stay empty.

## 4. Steps

### Before

1. Find the right JSON file. Compare size and date if there are several.
2. Replace the exposed credentials. Create the final `HEALTH_DATA_ENCRYPTION_KEY` and store it in two safe places.
   **It must not change between the migration and real use.**
3. If the file itself is encrypted, the key that made it is needed. The script uses one key for both, so the same key
   must be kept.
4. Install packages. Type-check, tests and build must pass, `migration.test.ts` included.
5. Use a **new, empty** Atlas database. This makes going back simple.

### Rehearsal

6. Point `MONGO_URL` at a test database and work on a copy of the file: `--file <copy>`.
7. Dry run, real run, then the dry run again. The last one must show no records to move or update.
8. Start the app against the test database. Sign in and compare several patients with the old app.
9. Write down how long it took, then delete the test database, because it holds real health data.

### Real run

10. **Stop the old app**, so the file cannot change.
11. `npm run migrate:mongodb -- --dry-run`, and read the whole table.
12. Correct any failures in a copy of the file, never in the only original.
13. `npm run migrate:mongodb`
14. Copy the backup and report to a second safe place.
15. If the report lists health records without an account, find out whose they are before using
    `--assign-unclaimed-to=<email>`. They could belong to more than one person, and it cannot be undone easily.
16. Verify (section 6), then start the new app.

## 5. Duplicates and problems

| Case | Result |
| --- | --- |
| Same id, same content | Copied once, reported |
| Same id, different content | The first is copied. The other is reported as failed, for a person to decide |
| Two records for one dose, day and time | The newer one is kept, reported |
| Email already used by another account in MongoDB | Reported as failed. Never merged |
| Already in MongoDB and unchanged there | Updated from the file if different |
| Already in MongoDB and changed in the app | MongoDB's version is kept |
| Copied earlier, then deleted in the app | Stays deleted |
| Breaks a rule of the schema | Not copied, reported with the field name |
| Unknown field or list | Not copied, counted. Still in the file and backup |
| Link to a record that is missing | Copied and counted |

Any failed record makes the script end with an error code, so an incomplete run cannot pass unnoticed.

## 6. Verification

| Check | Passes when |
| --- | --- |
| Script result | Exit code 0 and `failed` is 0 for every list |
| Counts | `in file` equals moved, updated, already there, kept, deleted in app and duplicate together |
| Second dry run | Nothing left to move or update |
| Reading back | `checked in MongoDB` equals the records copied or already present |
| Encryption | A record opened in Atlas shows `sealed`, and no health details |
| Sign-in | A patient, a doctor and an admin can sign in |
| Access | A patient cannot open another's record. A doctor sees only patients who added them |
| Reminders | A test medicine sends one reminder, not two |

Real accounts are used only with their owner's agreement. Otherwise use test accounts.

## 7. Recovery

| Situation | What to do |
| --- | --- |
| The script stops halfway | Fix the cause and run it again. Finished records are recognised |
| Verification fails before opening | Keep the app closed. Drop the **new** database, fix, and start again. The JSON file is untouched |
| A problem appears after opening | Do not go back to the JSON file, because newer records would be lost. Fix it, or restore Atlas to a moment before the fault |
| The JSON file is damaged | `npm run migrate:mongodb -- --restore-backup <file> --to restored.json`. It never overwrites a file |
| The encryption key is wrong | The script and server refuse to start. Find the right key. Never create a new one for existing data |

**Point of no return:** the first real change a user makes in the new app. All checks must be complete before then.

Turn on Atlas backups before opening, and check which plans include them. After restoring any backup, repeat the
erasures made since it was taken, or erased patients would return. That requires a list of erasures kept outside the
database, holding ids only.

## 8. Afterwards

- Keep the JSON file and its backup, offline and encrypted, for an agreed time. I suggest 90 days. Then delete both.
- Keep `migrated_records` until then. It prevents deleted records from returning if someone runs the script again.
- `backup-before-mongodb.zip` in the project folder holds the old app's code and no data file. It is useful for comparing
  the old app with the new one during the rehearsal.

## 9. Later changes to the database

The new fields and indexes in [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) are optional, so old records stay valid and need
no conversion.

1. Take a backup.
2. Release the version that knows the new fields.
3. Create the new indexes. The server does this on start and never removes any.
4. Release the version that writes the new fields.

A change that rewrites records, such as a new encryption key, needs its own script with the same qualities as this one:
dry run, backup, repeatable, checked and logged.

## 10. Improvements to the script

It is usable as it is. Two small additions would help, and need approval:

| Addition | Why |
| --- | --- |
| Refuse to run if another server has used the database in the last minute | Today the plan relies on someone remembering to stop the app |
| Ask for confirmation, showing the database name, before a real run | Prevents writing to the wrong database |
