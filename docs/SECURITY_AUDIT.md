# Security audit

Phase 9, 28 December 2026. Attacks were run against the real server on a private database with made-up people. Nothing was run against Atlas or Cloudinary.

## Open issues

### S1. Critical: live credentials in `.env.example`

`.env.example` contains the same working values as `.env` for `GEMINI_API_KEY`, `MONGO_URL` and `CLOUDINARY_URL`. This file is meant to be shared, and `.gitignore` explicitly lets it into git. Anyone who receives the project gets the database, the file storage and the paid AI key.

To do: blank the three values, then replace all three credentials at Google, MongoDB Atlas and Cloudinary if the folder was ever shared. The file was left as it is, because changing it needs the owner's approval.

### S2. High if the server is reached directly: address limits can be bypassed

The app trusts one proxy in front of it. If people can reach the port directly, they can invent an address in `X-Forwarded-For`. In the test, 55 wrong sign-ins with invented addresses were all let through. The limits per account (10 wrong passwords) and the new total for the admin passcode still hold.

To do: run it behind exactly one proxy (Render, Railway or Nginx) and never open the port itself.

### S3. High: `APP_URL` in `.env` is `https://www.google.com`

Password reset links are built from it, so they would send people to Google. The same setting also makes Google an accepted origin for requests. Emails are not set up yet, so no link has gone out this way.

To do: set it to the app's own https address.

### Medium

- **S4.** Without `NODE_ENV=production` the server runs in development mode, where the first visitor can claim the admin panel, and it listens on the whole network. `npm start` does not set it. Start with `NODE_ENV=production`, and set `ADMIN_PASSCODE`, which is not in `.env` today.
- **S5.** Limits, stream tickets and live streams are kept in memory. They reset at a restart and do not work across two servers.

### Low

- **S6.** Ten wrong passwords lock an account for up to 15 minutes, also for its owner. Someone who knows the email address can cause this.
- **S7.** Registering shows whether an email address already has an account.
- **S8.** Erasing an account does not ask for the password again.
- **S9.** Deleting someone else's report answers "ok" although nothing is deleted.
- **S10.** Uploaded files are not scanned for viruses. Their type and size are checked.
- **S11.** The build tools have 3 known weaknesses of medium severity (`glob` and `minimatch`, through `vite-plugin-pwa`). They run only while building. The suggested fix goes back to an older major version, so it was not applied.

## What was attacked

| Area | Attack | Result |
|---|---|---|
| Other patients' data | 20 calls by patient B with patient A's ids | Refused or without effect. A's records identical before and after |
| | `patientId` in the address or body | Ignored |
| Doctors | No permission, permission removed, sharing off, rejected by the admin | Refused at once, with the same session |
| | Names of the patient's other doctors | **Failed, fixed (F1)** |
| | Summary the patient has not approved | Not shown |
| Family | Another family's member, medicine, consent | Refused |
| | Owner changes a member's consent | Refused |
| | Consent withdrawn or member removed | Medicines hidden, stream closed, session ended at once |
| Roles | Patient, doctor, admin and family in each other's areas | Refused |
| | Patient names or readings in the admin overview | None |
| Sessions | Expired, unsigned, other key, changed role, old version, signed out | Refused |
| One-time codes | Five wrong codes, 40 at once, one code used 4 times at once | Refused. One sign-in only |
| | Finding out who is a member | Same answer for everyone |
| Uploads | SVG, HTML, EXE, ZIP, GIF, empty, disguised, 11 MB, a path in the name | Refused, or harmless |
| Files | Link to a file | Owner only, ends within 5 minutes |
| Injection | Database operators, `__proto__`, fields a caller must not set, HTML, deep nesting | Refused or without effect |
| | Spreadsheet formulas | **Partly failed, fixed (F6)** |
| Limits | One account, one address, AI (60 an hour), flood (600 a minute), SMS (5 an hour) | Hold |
| | Admin passcode from many addresses | **Failed, fixed (F2)** |
| | Invented addresses | **Fails, see S2** |
| Secrets | `.env`, data file, source code and backup through the web, built app and development server | Not reachable |
| | Values from `.env` in the built app or the source | None, apart from `.env.example` (S1). `APP_URL` also matches an ordinary Google Maps link |
| Database | Names, emails, medicines and reports in stored records | Encrypted, not readable |
| Logs | Names, emails, passwords, tokens | None |
| Browser | Health answers in the cache, session token in storage | None |

## Not covered

- The settings of the Atlas, Cloudinary and Google accounts: network access, user rights, backups.
- Whether Cloudinary and Gemini terms are suitable for real health records. This has to be settled before real patients use the app.
- HTTPS and the hosting itself.
- An outside penetration test.
