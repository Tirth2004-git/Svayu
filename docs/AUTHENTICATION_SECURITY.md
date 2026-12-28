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
| Patient, doctor | Email and password | 24 hours |
| Admin | Shared passcode | 24 hours |
| Family member, caregiver | Phone and 6-digit SMS code | 7 days |

- **Passwords** are stored as salted scrypt hashes, now with a higher cost. Old hashes still work and are replaced at the
  next sign-in.
- **Sessions** are signed and checked against the database on every request. The token holds an id and role, but no name
  or email.
- **Signing out** ends that session only, so other devices stay signed in. MongoDB keeps a hash of the ended session
  until it would have expired (`ended_sessions`).
- **Recovery:** the link works once, for 30 minutes, and ends every session of the account. The answer is the same
  whether or not the account exists.
- **Cookies are not used.** The browser keeps the token in memory only, so reloading the page signs the person out, and
  another website cannot misuse a cookie. "Secure cookies" therefore does not apply.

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
| `POST /api/admin/logout`, `POST /api/family/logout` | Sign out |
| `POST /api/family/stream-ticket` | Ticket for the live stream |

`GET /api/family/stream` accepts `?ticket=` and no longer `?token=`.

New settings: `EMAIL_PROVIDER_URL`, `EMAIL_API_KEY`, `EMAIL_FROM`. In production, the server refuses an `ADMIN_PASSCODE`
shorter than 12 characters.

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
- **Email is not set up,** so "Forgot your password?" says recovery is unavailable. The service must accept
  `{ from, to, subject, text }` with a bearer key, as Resend does. `APP_URL` must be the app's real address.
- **SMS is not set up,** so family members cannot join.
- **Email addresses are not confirmed** when an account is made.
- **One admin passcode is shared** (S9), so the log cannot show who acted.
- **Doctor access and report sharing start switched on** for new patients (S7). A doctor still sees nothing until the
  patient adds them.
- **Limits are kept in memory.** They restart with the server and assume one server. The design planned to count SMS in
  the database.
- **The invitation code is shown but never checked** (S8). The SMS code is what proves the phone.
- **The server expects one proxy in front of it.** Without one, a caller can fake their address and avoid the limits per
  address.

## Temporary test admin

For testing on one computer, an admin can sign in with an email and password, on the main sign-in form or the Admin screen. No code is asked.

- Set up: `npm run admin:test -- <email> <password>`, then restart the server.
- Remove: `npm run admin:test -- --remove`, then restart. **Do this before launch.**
- `.env` holds the email and a salted scrypt hash (`TEST_ADMIN_EMAIL`, `TEST_ADMIN_PASSWORD_HASH`), never the password. Nothing is stored in the database.
- It is off when `NODE_ENV=production`, and for any request that comes from another device or through a proxy. Turning it off ends its open sessions.
- Nobody can register with its email address or with the admin role.
- Family members still need their one-time code. Patient and doctor sign-in never asked for one and is unchanged.

The code is in `server/services/testAdmin.ts`, the tests in `tests/test-admin.test.ts`.
