# Security architecture

Phase 2 design, 28 December 2026. Findings such as S1 are explained in
[PROJECT_UNDERSTANDING.md](PROJECT_UNDERSTANDING.md). "Exists" means the code is present. It has not been run or tested
in this project yet.

## 1. Do this first

**Replace the credentials in `.env.example` (S1).** The file holds values that look real for Gemini, MongoDB and
Cloudinary. Create new ones, cancel the old ones, then leave only placeholders. No other measure here helps while
someone may hold a working database password.

## 2. Authentication

| Person | Signs in with | Session | State |
| --- | --- | --- | --- |
| Patient, doctor | Email and password | 24 hours | Exists |
| Admin | One shared passcode | 24 hours | Exists. Own accounts proposed (Q5) |
| Family member, caregiver | Phone and a 6-digit SMS code | 7 days | Exists. Needs an SMS provider |

Passwords and codes are stored only as scrypt hashes, each with its own random salt. Tokens are signed with
HMAC-SHA256. The account is read again on every request, so a disabled account stops working at once.

**Proposed changes**

| Change | How | Finding |
| --- | --- | --- |
| End sessions early | `sessionVersion` in the account and token. They must match. A token without one counts as 0, so nobody is signed out by the update | S2 |
| End admin sessions when the passcode changes | The token carries a keyed fingerprint of the current passcode setting | S2 |
| Stronger passwords | At least 10 characters for new passwords, and refuse common ones. Old passwords still work | S6 |
| Password reset | One-use link by email, valid 30 minutes. The answer never says whether the account exists | S6 |
| Live stream ticket | One use, 60 seconds, instead of the session token in the address | S4 |
| Invite code | Check it when accepting, or stop showing it. I suggest removing it, since the SMS code already proves the phone | S8 |

## 3. Roles

| | Patient | Doctor | Admin | Family member | Caregiver |
| --- | --- | --- | --- | --- | --- |
| Own health records | Read, write | – | – | – | – |
| Patient record as a doctor | – | With grant and consent | – | – | – |
| Add a vital to a patient | Own | With grant and consent | – | – | – |
| Approve doctors and hospitals | – | – | Yes | – | – |
| Family group | Owns it | – | – | Own part | Shared parts |
| Any patient's health data | – | – | **Never** | – | – |

Access is refused by default. Every address needs a session unless it is on the short public list in
`middleware/auth.ts`. A new route is therefore protected even if someone forgets to think about it.

## 4. Patient data ownership

1. The patient's id comes from the session. It is never read from the address, body or query.
2. Repository searches add the owner last, so no filter can widen them.
3. Another person's record gives 404, not 403.
4. Services receive the owner's id as a required value. They cannot load "any" record by accident.

All four hold in today's code. The restructuring must keep them, and the existing `access-control` tests should run after
every step.

## 5. Doctor authorisation

A doctor sees a patient only when **all** of these are true, checked on every request:

1. The account is active and an admin has approved it.
2. The patient has added this doctor (`doctor_grants`).
3. The patient's `doctorAccessConsent` is on.
4. For reports, files and summaries, `shareReportsConsent` is on too.
5. For summaries, the patient has approved that one.

The doctor never receives the patient's phone number or emergency contact. Reading is recorded in the audit log before
anything is shown.

**Proposed:** both consents start switched off for new patients (S7, Q1). Existing patients keep their choice, because
switching them off without notice could cut off a doctor in the middle of treatment.

## 6. Family consent

| Switch | Default | Controls |
| --- | --- | --- |
| `shareScheduleWithOwner` | On | Whether others see the member's medicines and doses |
| `shareAdherenceReports` | On | Whether others see reports |
| `missedDoseAlertsToCaregivers` | Off | Whether caregivers are told about missed doses |

- Only the member can change these. The owner cannot.
- The member accepts the invitation before anything is shared, and may decline or leave at any time.
- Revoking switches everything off, and closes live connections at once.
- **Proposed:** the acceptance screen states clearly what is shared, and the choice goes into the audit log. This needs a
  frontend change.

## 7. Medical files in Cloudinary

### Kinds

| Kind | Path | Types | Who can open it | State |
| --- | --- | --- | --- | --- |
| Profile image | `svayu/profile/` | JPG, PNG, WebP | Owner | Exists |
| Medical report | `svayu/report/` | PDF, JPG, PNG, WebP | Owner, authorised doctor | Exists |
| Prescription | `svayu/prescription/` | Same | Owner | Exists |
| Other attachment | `svayu/attachment/` | Same | Owner | **New** |

All files are up to 10 MB and stored as `authenticated`, so their plain Cloudinary address does not open. The name is
random and says nothing about the patient. Use a separate Cloudinary account for testing.

### Upload

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Server
  participant C as Cloudinary
  participant D as MongoDB
  B->>S: File and session
  S->>S: Session, limit (60 an hour), size
  S->>S: Real type from the first bytes
  S->>C: Private upload with a random name
  C-->>S: Stored
  S->>D: Save the record in uploads
  alt Record cannot be saved
    S->>D: Queue the file for deletion
  end
  S-->>B: Id and file details, never the Cloudinary name
```

### Download

1. The browser asks for a file by its Svayu id.
2. The server checks ownership, or the five doctor rules above.
3. For a doctor, the server writes an audit entry.
4. The server returns a signed link that works for 5 minutes.

Anyone holding the link can open it during those minutes. That is why it is short and must not be logged. If this is
not acceptable, the server can pass the file through itself, at the cost of more traffic.

### Deletion

Deleting is recorded in `file_deletions` together with the change in the database, then repeated every 10 minutes until
Cloudinary confirms. A network fault cannot leave a forgotten medical file behind.

**Still open:** files are not scanned for viruses. The type check stops disguised programs, but not a harmful PDF. This
should be decided before doctors open files from patients they do not know.

## 8. Encryption

| Where | How | State |
| --- | --- | --- |
| Browser to server | HTTPS, enforced by HSTS in production | Exists. The host must provide HTTPS |
| Server to MongoDB, Cloudinary, Gemini | TLS | Provided by the services. Refuse a MongoDB address that switches TLS off |
| MongoDB disks | Atlas encryption | Provided by Atlas |
| Health details in the database | AES-256-GCM, tied to collection and record id | Exists |
| Email, phone and push address search | Keyed hash (HMAC) | Exists |
| Migration backups | AES-256-GCM | Exists |

Because each value is tied to its record, one patient's sealed data cannot be pasted into another's.

**What stays readable:** ids, dates, roles, reading types, dose status, and similar fields needed for searching. Someone
with database access could therefore see, for example, *that* a patient missed a dose on a day, but not of which
medicine by name. The schema document marks every such field.

### Changing the key (new)

Today a sealed value does not say which key made it, so the key can never be replaced.

1. New values are written as `v2:<key id>:<data>`. Old values contain no `:`, so the two cannot be confused.
2. The server accepts a current key and, for a limited time, a previous one.
3. A script opens each record with the old key and seals it with the new one, in small groups. It can be repeated.
4. The script also recalculates the email, phone and push hashes, because they use the same key. Until that is complete,
   people could not sign in, so **the app is stopped during a key change**.
5. The old key is kept for as long as backups made with it exist.

As with new fields, the release that can *read* `v2` goes live before the one that *writes* it.

**If the key is lost, the health data is lost.** Keep two copies in separate safe places, and neither beside the
backups.

## 9. Audit log

| Recorded today | Added |
| --- | --- |
| Registration, sign-in, admin sign-in | Failed sign-ins, as a count per account and hour |
| Doctor reads, file openings, summary reviews | Refused doctor access |
| Adding or removing a doctor, profile and consent changes | Which consent changed, from what to what |
| Family invitations, consent, revocation, medicines | The real role. Family members are recorded as `patient` today |
| Hospital and doctor reviews, imports | Which admin, once admins have accounts |
| File and vital deletion, erasure | Deletion of reports, prescriptions and medicines |

New fields: `actorId`, `patientId`, `outcome`, `requestId`. Entries hold no readings, medicine names or file names.
Today two do: doctor-entered vitals and family medicines. This will be removed.

An entry is saved in the same transaction as the change it describes. The app has no way to edit entries. Someone with
direct database access still could, so the database user for people should be read-only.

## 10. Rate limits

| Action | Limit | State |
| --- | --- | --- |
| All API calls | 600 a minute per address | Exists |
| Sign-in | 10 failures per account and 50 per address, each 15 minutes | Exists |
| Admin sign-in | 10 failures in 15 minutes per address | Exists |
| Registration | 30 an hour per address | Exists |
| SMS code check | 5 tries per code, 30 per address in 15 minutes | Exists |
| AI | 60 an hour per patient | Exists |
| Uploads | 60 an hour per patient | Exists |
| **SMS sent** | **5 an hour per phone number, invitations included** | **New** (S3) |
| **SMS sent** | **20 a day per family owner** | **New** (S3) |

The SMS limits are counted from the `otps` collection, so a restart does not reset them. When a limit is reached,
`/otp/send` still gives its usual answer, so it does not reveal who is a member. The daily limit needs codes to be
countable for a full day, which today's 1-day retention covers.

## 11. Other protections

These exist and must be kept: a strict content security policy, an origin check on changes, answers marked `no-store`,
request logs without addresses or health data, general error messages, push addresses limited to known providers, and
refusal to start with missing or weak settings.

## 12. Data sent to other companies

| Company | Receives |
| --- | --- |
| Google (Gemini) | Symptoms, reports, prescriptions, food photos, vitals, conditions, medicines. The doctor summary also sends the patient's **name** |
| Cloudinary | Original medical files |
| MongoDB Atlas | All records, details encrypted |
| SMS provider | Phone number, code, invite code |
| Browser push services | Encrypted reminder |

**Proposed:** leave the name out of the doctor summary request, since the AI does not need it. Patients should be told
about these transfers. Whether that satisfies Indian data protection law needs advice from a lawyer.

## 13. Remaining risks

- The server holds the key while running. Whoever takes over the server can read everything.
- The shared admin passcode does not show who acted, until Q5 is done.
- Session tokens are kept by the browser page. A successful script attack could use them, so the content security policy
  matters.
- The family page keeps its last data and unsent answers in the browser's local storage, unencrypted, for offline use.
  Anyone using the same browser profile could read them.
- Nothing here has been checked by an outside security tester. That should happen before real patients join.
