# Authentication and security (Phase 6)

28 December 2026. Design: [SECURITY_ARCHITECTURE.md](SECURITY_ARCHITECTURE.md). Finding numbers such as S2 come from
[PROJECT_UNDERSTANDING.md](PROJECT_UNDERSTANDING.md).

## 1. Summary

The existing sign-in system was kept. Its base was sound: hashed passwords, signed sessions, and every route closed
unless listed as public. This phase closed the gaps below.

| Problem found | Now |
| --- | --- |
| Signing out only cleared the browser. The session still worked for up to 24 hours (S2) | It ends on the server at once |
| Admin sessions survived a passcode change (S2) | They end |
| No way to recover an account (S6) | Reset link by email. **Needs an email service, see section 7** |
| Passwords of 6 characters (S6) | 10 for new passwords, and common ones are refused |
| Patient sign-out left family, doctor and admin sessions open in the tab (S5) | All end together |
| The session token was in the live stream's address (S4) | A ticket that works once, within 60 seconds |
| Repeated invitations could flood a phone with texts (S3) | 5 an hour per number, 20 invitations a day per owner |
| A family member who signed in again had schedule and report sharing switched back on | Signing in changes no sharing choice |
| Members joined without seeing what they would share | All three choices are shown when joining |
| Caregivers saw the name, masked phone and devices of people who share nothing with them | They see only active members who share with caregivers |
| A caregiver who declined kept an open alert stream | It closes at once |
| An owner without report access saw unanswered doses as "missed" | Shown as "pending" |

## 2. Signing in

| Person | Signs in with | Session |
| --- | --- | --- |
| Patient, doctor | Email and password | Up to 30 days, ends after 7 days without use |
| Super Admin | Email and password, on the same form | Up to 12 hours, ends after 30 minutes without use |
| Family member, caregiver | Email or phone and 6-digit code | Up to 30 days, ends after 7 days without use |

- **Passwords** are stored as salted scrypt hashes, now with a higher cost. Old hashes still work and are replaced at the
  next sign-in.
- **Sessions** are signed and checked against the database on every request. The token holds an id and role, but no name
  or email.
- **Signing out** ends that session only, so other devices stay signed in. MongoDB keeps a hash of the ended session
  until it would have expired (`ended_sessions`).
- **Recovery:** the link works once, for 30 minutes, and ends every session of the account. The answer is the same
  whether or not the account exists.
- **Two tokens.** Requests carry an access token that works for 15 minutes and is kept in memory only. When the page
  opens, or that token has expired, `POST /api/auth/refresh` gives a new one in exchange for a refresh token.
- **The refresh token is in a cookie** that scripts cannot read: `HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, and
  `Secure` in production. A browser holds one account at a time, and a family sign-in beside it. The cookie opens no health
  data by itself, and `/api` also refuses requests from other websites, so no extra CSRF token is needed.
- **A refresh token works once.** Each use replaces it. MongoDB (`sessions`) keeps only a counter, never the token. An
  older one that comes back more than a minute later was copied, and ends the session. Within that minute it is accepted,
  because two tabs can ask at the same moment.
- **Every refresh reads the account again:** role, disabled account, new password, removed family member.
- **"Remember me on this device"** keeps the cookie when the browser closes. Without it, the cookie goes when the
  browser closes and the session ends after a day at most. Admin limits apply either way.

| Setting | Usual | Meaning |
| --- | --- | --- |
| `ACCESS_TOKEN_EXPIRES_IN` | `15m` | Life of an access token |
| `USER_SESSION_EXPIRES_IN` | `30d` | Absolute limit, counted from signing in and never extended |
| `USER_SESSION_IDLE_TIMEOUT` | `7d` | Longest time without use |
| `ADMIN_SESSION_EXPIRES_IN` | `12h` | Absolute limit for admins |
| `ADMIN_SESSION_IDLE_TIMEOUT` | `30m` | Longest time without use for admins |

Lengths are written as `30s`, `15m`, `12h` or `30d`. The server does not start with one it cannot read. Shorter settings
also apply to sessions that are already open.

## 3. Who can see what

| Role | Access |
| --- | --- |
| Patient | Own records only. Another person's record gives 404 |
| Doctor | Admin approval, the patient's grant **and** the patient's consent, checked every time. Refused attempts are logged |
| Admin | Counts, hospitals, doctor accounts and admin log entries. No patient records |
| Family member | Own medicines and doses |
| Caregiver | Active members who share reports or missed-dose alerts. View only |
| Family owner | What each member shares |

Withdrawing consent works from the next request. Removing a member also closes their live connection.

## 4. Other protection

| Requirement | State |
| --- | --- |
| Rate limits | 600 requests a minute per address. Tighter for sign-in, registration, recovery, SMS, AI and uploads |
| Login protection | 10 wrong passwords per account and 50 per address in 15 minutes |
| Zod validation | All sign-in, recovery and family input |
| CORS | Other websites get 403 |
| Security headers | Content security policy, HSTS, no framing, no referrer. Health answers are never cached |
| Audit log | New: failed sign-ins, password resets, consent choices, refused doctors, the real family role |
| Sensitive data | Medicine names and readings were removed from the audit entries that held them |

## 5. New routes and settings

| Route | Purpose |
| --- | --- |
| `POST /api/auth/logout` | Patient or doctor signs out |
| `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` | Recovery |
| `POST /api/family/logout` | Sign out |
| `POST /api/family/stream-ticket` | Ticket for the live stream |

`GET /api/family/stream` accepts `?ticket=` and no longer `?token=`.

Email settings have changed since: see [EMAIL.md](EMAIL.md).

## 6. Test results

| Check | Result |
| --- | --- |
| All tests | **194 passed, 0 failed** |
| `npm run lint`, `npm run build` | Pass |
| Browser check | 10 of 10: reset, sign-in, live stream, sign-out |

| Critical test | Result |
| --- | --- |
| Every non-public route without a session, or with a forged one | Refused |
| Reading or deleting another patient's records and files | Refused |
| Doctor without approval, grant or consent | Refused |
| Admin opening patient data | Refused |
| Caregiver seeing a member who shares nothing | Refused |
| Consent withdrawn, member removed | Works at once |
| Expired, signed-out or altered session | Refused |
| Reset link used twice, also at the same moment | Works once |

The new tests are in `tests/authentication.test.ts`. The others are in `tests/access-control.test.ts`,
`tests/privacy.test.ts` and `tests/uploads.test.ts`.

**Not tested:** real email and SMS delivery, because no provider is set up.

## 7. Still open

- **Real-looking credentials are still in `.env.example` (S1).** Replace them before anything else.
- **SMS is not set up.** Families use email instead, see [EMAIL.md](EMAIL.md).
- **Doctor access and report sharing start switched on** for new patients (S7). A doctor still sees nothing until the
  patient adds them.
- **Limits are kept in memory.** They restart with the server and assume one server. The design planned to count SMS in
  the database.
- **The invitation code is shown but never checked** (S8). The SMS code is what proves the phone.
- **The server expects one proxy in front of it.** Without one, a caller can fake their address and avoid the limits per
  address.

## 8. Super Admin

There is one administrator account, `svayuadmin2026@gmail.com`, with the role `super_admin` in MongoDB. It replaced the
shared passcode, the first-run claim and the test admin. Everyone uses the same sign-in form, and the saved role decides
which dashboard opens.

| Saved role | Who | Opens |
| --- | --- | --- |
| `super_admin` | The one administrator | `#/admin` |
| `user` | Every normal account. Called `patient` before | `#/dashboard` |
| `doctor` | Doctors. Kept, because patients share records with them. No administrator rights | `#/doctor` |

**Set it up once**

1. Set `SVAYU_BOOTSTRAP_ADMIN_ENABLED=true`, `SVAYU_BOOTSTRAP_ADMIN_EMAIL` and `SVAYU_BOOTSTRAP_ADMIN_PASSWORD` in the
   host's settings, and start the server. The log says `super_admin_bootstrap`, or `super_admin_bootstrap_refused` and why.
2. Sign in, then set `SVAYU_BOOTSTRAP_ADMIN_ENABLED=false` and delete `SVAYU_BOOTSTRAP_ADMIN_PASSWORD`.

- An existing account with that address is promoted only when the password is its current one. It is never overwritten.
- Once it has worked, the settings do nothing, also after a restart. To change the password, use "Forgot your password?".
  This needs email to be set up.
- If the account was ever deleted from the database, delete `super-admin-bootstrap` from `settings` to set it up again.

**What keeps it to one:** nobody can register with the address or choose the role, no route changes a role, and a unique
index in MongoDB refuses a second `super_admin`. Every admin route needs the session **and** the saved role, which is read
again for each request. Others get 403.

**Move the saved roles**

```
npm run migrate:roles                        Only reads, and reports
npm run migrate:roles -- --apply             Backs up the accounts, then changes the roles
npm run migrate:roles -- --rollback <file>   Puts back the roles from a backup
```

Deploy the new version first. It reads `patient` as `user`, so nobody is locked out before the migration, but the older
version does not know `user`. For the same reason, run the rollback before going back to an older version. Backups and
reports are in `data/backups/`, which Git ignores.

The code is in `server/services/superAdmin.ts` and `server/services/roles.ts`, the tests in `tests/super-admin.test.ts`.
