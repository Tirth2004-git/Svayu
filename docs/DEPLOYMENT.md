# Deployment

## 1. MongoDB Atlas

1. Create a cluster. Every Atlas cluster is a replica set, which Svayu needs for transactions.
2. **Database Access**: add a user with only the role `readWrite` on the `svayu` database. Do not use an Atlas admin user.
3. **Network Access**: allow only your server's outgoing addresses. Avoid `0.0.0.0/0`.
4. Copy the connection string into `MONGO_URL`, with the database name: `...mongodb.net/svayu?retryWrites=true&w=majority`.

Indexes are created when the server starts.

## 2. Cloudinary

Put the API environment variable from the dashboard into `CLOUDINARY_URL`. No upload preset is needed. Every file is
uploaded as `authenticated`, so it has no public address. If PDFs do not open, check that PDF delivery is allowed
under the Cloudinary account's Security settings.

## 3. Move the JSON data

Stop the old app first, so nothing changes during the copy. Use the same `HEALTH_DATA_ENCRYPTION_KEY` as before if
the file was saved with one.

```
npm run migrate:mongodb -- --dry-run
npm run migrate:mongodb
```

- The dry run writes nothing. Read its table before the real run.
- The real run saves an encrypted backup in `data/backups/`, copies the records, then reads each one back and compares it.
- The JSON file is never changed or deleted.
- You can run it again. Records changed in the app since are kept, and records deleted in the app do not return.
- Records that could not be copied are listed with the reason, and the command ends with exit code 1.
- Records saved before sign-in existed belong to no account, and nobody can open them. To give them to a patient who
  has registered: `npm run migrate:mongodb -- --assign-unclaimed-to=their@email`. Check who they belong to first.
- To open a backup: `npm run migrate:mongodb -- --restore-backup data/backups/<file> --to restored.json`.

`data/clinexa-store.json` is part of the existing Git history. To stop tracking it and keep the file, run
`git rm --cached data/clinexa-store.json`. If it ever held real patients, clean the history too.

## 4. Host the server

1. Install with `npm install`, build with `npm run build`, and start with `NODE_ENV=production npm start`.
2. Set the environment variables from `.env.example` in the host's own settings.
3. Serve over HTTPS behind one proxy. With another number of proxies, change `trust proxy` in `server/app.ts`.
4. Use `/api/health` as the health check. It answers 503 while MongoDB cannot be reached.
5. Sign-in cookies need `NODE_ENV=production` and HTTPS, and the app and its API at one address. No cookie domain or CORS
   setting is needed. Session lengths can be changed with the five settings in `docs/AUTHENTICATION_SECURITY.md`.
   Changing `SESSION_SECRET` signs everyone out.
6. Keep **one** copy of the server running all the time. Rate limits, live family updates and the reminder checks
   run inside that one process. Hosting that sleeps sends no reminders.

7. Make the Super Admin and move the saved roles: see section 8 of [AUTHENTICATION_SECURITY.md](AUTHENTICATION_SECURITY.md).

On SIGTERM the server finishes the requests under way, closes MongoDB and exits within 10 seconds.

## 5. Backups

- Turn on Atlas Cloud Backup, with point-in-time restore if your plan has it. The free tier has no automatic
  backups: run `mongodump` on a schedule there.
- Keep `HEALTH_DATA_ENCRYPTION_KEY` in a password manager, apart from the backups. Without it a backup is useless.
- Practise a restore into a separate cluster before launch, and every few months.
- After restoring an old backup, patients who erased their data since will be back. Erase them again.
- Files in Cloudinary are not in the MongoDB backup. Cloudinary has its own backup setting.

## 6. Monitoring

Logs are one JSON object per line, without names, emails, tokens, search words or health data. Send them to your
host's log service, and set alerts for:

| `event` | Meaning |
| --- | --- |
| `request_failed` | An unexpected error. `requestId` matches the `X-Request-Id` response header |
| `database_disconnected` | MongoDB cannot be reached |
| `ai_key_refused` | Gemini refused the key named in `key`, such as `KEY_2`. `invalid_key` stays off until the key is replaced or the server restarts, `permission` is tried again after an hour or more |
| `ai_limit_reached` | A quota or billing limit of the Google project. AI is paused for that model |
| `ai_unavailable` | A patient got no AI answer. `reason` says why |
| `upload_not_stored`, `file_deletion_failed` | Cloudinary problems. Failed deletions are tried again every 10 minutes |
| `family_dispatcher_failed`, `push_dispatcher_failed` | Reminders are not going out |
| `rate_limited` in large numbers | Possible password guessing or abuse |
| `uncaughtException`, `unhandledRejection` | The server stopped. The host should restart it |

## 7. Before real patients use it

- Have a doctor review the emergency words, the health information in `server/knowledge/curated.ts` and the AI answers
  in all three languages.
- Check the hospital list. The entries that came with the project are marked "verified", but nobody has checked them
  as part of this work.
- Get legal advice on India's Digital Personal Data Protection Act, and on whether AI symptom guidance counts as a
  medical device.
- Check your Gemini plan's data terms, because symptoms, reports and photos are sent to Google.
