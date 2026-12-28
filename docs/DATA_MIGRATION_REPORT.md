# Data migration report (Phase 4)

28 December 2026.

## 1. Result

**The real migration has not been run.** The script is ready, and a full rehearsal with a copy of your file succeeded.
Only a read-only check was made against Atlas.

| Step | Database | Result |
| --- | --- | --- |
| Dry run | Private test database | 669 records ready |
| Real run on a copy of the file | Private test database | 669 of 669 copied, every check passed |
| Second real run | Same | 0 added, 669 recognised |
| Dry run | **Atlas**, database `svayu` | 669 ready, 0 conflicts. Nothing written |

It waits for one thing: `HEALTH_DATA_ENCRYPTION_KEY` is empty in `.env`. Health data is locked with this key for good, so
you should create and keep it. I used a throwaway key for the rehearsal.

## 2. What the file holds

`data/clinexa-store.json`, 506,198 bytes, not encrypted. It has 29 lists or settings. Seven hold records:

| List | Collection | Records |
| --- | --- | --- |
| `foodDatabase` | `foods` | 632 |
| `hospitals` | `hospitals` | 21 |
| `dietReminders` | `diet_reminders` | 7 |
| `medicineReference` | `medicine_references` | 6 |
| `patientProfiles` | `patients` | 1 |
| `waterConfigs` | `water_configs` | 1 |
| `notificationPrefs` | `notification_preferences` | 1 |
| **Total** | | **669** |

**There are no accounts, passwords or health records.** The profile, reminders and settings are the app's own starting
values under `patient-primary`, which belongs to no account. If you expected real patients here, this is not the right
file. The full mapping of all lists is in [MIGRATION_PLAN.md](MIGRATION_PLAN.md).

## 3. Verification in the rehearsal

| Check | Result |
| --- | --- |
| Records in the file | 669 |
| Records in MongoDB | 669 |
| Failed | 0 |
| Duplicates | 0 |
| Links between records | 9 of 9 work |
| Every record is accounted for | Pass |
| Same content as in the file | Pass |
| Opens and matches its schema | Pass |
| JSON file unchanged | Pass. Same checksum before and after |

## 4. What changed in the script

`scripts/migrate-json-to-mongodb.ts` already did the copying, backup, dry run and duplicate handling. I added:

| Addition | Before |
| --- | --- |
| `MIGRATION SUCCESSFUL` appears only when all seven checks pass. Otherwise `MIGRATION NOT COMPLETE` and an error code | Always said "Migration finished" |
| Links are checked in MongoDB after copying | Checked only inside the file |
| Every record is read back again at the end and checked against its schema | Compared once, while copying |
| Errors never quote the file or database | A damaged file could have shown patient details |
| The database name is shown first | Not shown |

## 5. Your safety rules

| Rule | How |
| --- | --- |
| Never delete the JSON file | It is only ever read |
| Never overwrite blindly | A record changed in the app is kept. Only untouched copies are updated |
| Never skip silently | Each record is counted once, and each problem is listed with its reason |
| No duplicates on reruns | Records keep their ids. Tested |
| No patient details in logs | Only ids, field names and counts. Ids are random codes |
| Not run at startup | Only by `npm run migrate:mongodb` |
| Passwords | Hashes are copied unchanged. Signing in with an old password is tested |

## 6. Tests

All 10 tests in `tests/migration.test.ts` pass. They use made-up accounts and faulty records: repeated ids, two accounts
with one email, wrong values, missing ids, broken links and a damaged file.

## 7. To run it

1. Put `SESSION_SECRET` and `HEALTH_DATA_ENCRYPTION_KEY` in `.env`, and save the key somewhere safe.
2. `npm run migrate:mongodb -- --dry-run`
3. `npm run migrate:mongodb`

The encrypted backup and the detailed report are saved in `data/backups/`. If something goes wrong, see
[MIGRATION_RECOVERY.md](MIGRATION_RECOVERY.md).

With this file, you may also skip the migration. The server adds foods, hospitals and medicine references to an empty
database by itself.
