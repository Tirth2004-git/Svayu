# Migration recovery

What to do when the migration does not go as planned. The JSON file is never changed, so you can always start again from
it.

## First

1. Do not delete anything.
2. Do not change `HEALTH_DATA_ENCRYPTION_KEY`.
3. Read the last lines on screen, and the newest `data/backups/migration-report-*.json`.

## Problems and answers

| What you see | What to do |
| --- | --- |
| `Please fix these settings` | Fill in the named settings in `.env` |
| `the server refused this computer` | In Atlas, open Network Access and add this computer's IP address |
| `the user name or password was refused` | Check the database user in Atlas, then `MONGO_URL` |
| `is not the key this database was saved with` | Use the key that database was made with. Never make a new one for existing data |
| `not valid JSON` | Restore the file from a backup (below) |
| `MIGRATION NOT COMPLETE` | Look at the failed checks and the listed records. Correct a **copy** of the file and run again with `--file <copy>` |
| It stopped halfway | Run it again. Finished records are recognised |

## Restore the JSON file from a backup

```bash
npm run migrate:mongodb -- --restore-backup data/backups/<name>.backup --to restored.json
```

- It needs the same `HEALTH_DATA_ENCRYPTION_KEY` that made the backup.
- It never replaces an existing file.
- The result is not encrypted. Delete it once you no longer need it.

This is tested: the restored file is identical to the original.

## Undo a migration

**This deletes data, so it needs your explicit approval each time.** No script does it for you.

| Has anyone used the new app? | What to do |
| --- | --- |
| No | Choose a new database name in `MONGO_URL` and run the migration again. The old database can stay until you are sure. Nothing needs deleting |
| Yes | Do not go back to the JSON file, because newer records would be lost. Correct the affected records, or restore an Atlas backup |

## Restore Atlas

1. Stop the app.
2. In Atlas, restore into a **new** cluster or database first, not over the current one.
3. Point `MONGO_URL` at it, with the same encryption key, and start the app.
4. Check a few accounts before switching over.
5. Repeat any "erase my data" requests made since that backup.

Atlas backups are not included in every plan. Check yours before real patients join.

## Keep safe

| Item | Where |
| --- | --- |
| Encryption key | A password manager, plus one more safe place. Not beside the backups |
| Original JSON file | Leave it where it is |
| `data/backups/` | Copy it to another disk or service |

**Without the encryption key, neither the database nor the backups can be read by anyone.**
