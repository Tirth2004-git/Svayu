# Target architecture

Phase 2 design, 28 December 2026. This is a plan. No application code has been changed.

| Document | Covers |
| --- | --- |
| This one | Layers, folders, main decisions, order of work |
| [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) | Every collection, field, rule and index |
| [DATA_RELATIONSHIPS.md](DATA_RELATIONSHIPS.md) | How records connect, and what happens on deletion |
| [SECURITY_ARCHITECTURE.md](SECURITY_ARCHITECTURE.md) | Sign-in, access, encryption, private files |
| [MIGRATION_PLAN.md](MIGRATION_PLAN.md) | Moving the JSON data safely |
| [API_MIGRATION_MAP.md](API_MIGRATION_MAP.md) | Each of the 98 routes and its new place |

## 1. Starting point

The brief describes a JSON-based app that needs to move to MongoDB. The code is already past that point:

| Brief asks for | Today | Left to do |
| --- | --- | --- |
| MongoDB and Mongoose | 36 collections, used by every route | Prove it against a real database. Add 13 optional fields |
| Private files in Cloudinary | Reports, prescriptions, profile photos | Add other attachments |
| Gemini | Assistant, reports, food, plans, vitals, medicines, speech | Remove doses from every AI text. Split a 1,445-line file |
| Migration from JSON | Script with dry run, encrypted backup and checks | Rehearse it |
| Models, repositories, services | Present | Finish the service layer |
| Controllers, validators, `ai/` folder | Missing. Logic and rules sit inside route files | Create them |

**The target is therefore the present system, reorganised and corrected, not a second rewrite.** The database code has
not been run in this project yet, because packages and settings are missing. Running it comes first.

## 2. Layers

```mermaid
flowchart TD
  FE["Frontend application<br/>React 19, Vite"] -->|"HTTPS, JSON"| MW["Authentication layer<br/>middleware: session, role, limits"]
  MW --> API["API layer<br/>routes, validators, controllers"]
  API --> SV["Services<br/>the rules of the app"]
  SV --> RP["Database layer<br/>repositories, models"]
  SV --> FS["File storage layer<br/>cloudinary/"]
  SV --> AI["AI integration layer<br/>ai/"]
  SV --> NT["Notification layer<br/>services/notifications/"]
  SV --> MK["Medical knowledge layer<br/>knowledge/"]
  RP --> DB[("MongoDB Atlas")]
  FS --> CL[("Cloudinary")]
  AI --> GM["Google Gemini"]
  NT --> PU["Web Push, SMS, live stream"]
```

| Layer | Does | Must not |
| --- | --- | --- |
| Frontend | Shows data, collects input, keeps offline answers | Hold secrets, decide access |
| Authentication | Finds out who is calling, checks role and limits | Contain health rules |
| API | Checks input, calls one service, sends the answer | Touch Mongoose, Cloudinary or Gemini |
| Services | Rules, ownership, audit entries | Know about `req` or `res` |
| Database | Loads and saves, encrypts, prevents lost updates | Contain health rules |
| File storage | Uploads, makes short links, deletes | Decide who may open a file |
| AI integration | Builds prompts, checks answers, removes doses | Save anything |
| Notification | Decides what is due, sends it once | Use its own copy of the dose rules |
| Medical knowledge | Finds checked sources to support an answer | Guess when nothing matches |

Each layer calls only the layers below it. One example, saving a dose:

`routes/medicines` → session check → `validators/medicines` → `controllers/medicines.logDose` → `services/doses.record` →
`repositories/records` → MongoDB

## 3. Folder structure

```text
server/
  app.ts  config.ts  types.ts
  database/       connection, indexes, seed/
  models/         one file per collection
  repositories/   records.ts, settings.ts
  services/
    auth  adminAuth  patient  erase  doctorAccess  summaries  reports  uploads
    prescriptions  medicines  doses  adherence  vitals  assistant  audit  startup
    dietReminders  water  reminderSettings  foods  nutrition  recipes  dietPlans
    hospitals  admin  pushDevices
    family/         overview, members, otp, devices, medicines
    notifications/  schedule, push, sms, eventHub
  controllers/    one file per route file
  routes/         addresses and middleware only
  middleware/     auth, limits, security
  validators/     one file per area, plus common.ts for dates, times and time zones
  cloudinary/     config, upload, delete
  ai/             client, assistant, emergency, reports, food, dietPlan, vitals,
                  summaries, prescriptions, medicineInfo, speech, safety, errors
  knowledge/      curated, index, types
  utils/          encryption, http, ids, logger, time, fileType, csv
```

### Where today's files go

| Today | Lines | Target |
| --- | --- | --- |
| `database/models/*` | | `models/*` |
| `family.ts` | 1,672 | `routes/family`, `controllers/family`, `validators/family`, `services/family/*`, `services/doses`, `services/adherence`, `services/notifications/eventHub` |
| `ai.ts` | 1,445 | `ai/*`, one file per task |
| `push.ts` | 638 | `routes/push`, `controllers/push`, `services/pushDevices`, `services/notifications/*` |
| `routes/*.ts` | 2,900 or so | Split into `routes`, `controllers`, `validators` and `services` |
| `services/aiSafety`, `services/aiErrors` | 65 | `ai/safety`, `ai/errors` |
| `config.ts` | 174 | Settings stay. SMS sending moves to `services/notifications/sms` |
| `seedData.ts` | 730 | `database/seed/` |
| `nutritionDb.ts` | 349 | Data to `database/seed/`, functions to `services/foods` |
| `encryption.ts`, `csv.ts` | 358 | `utils/` |
| `store.ts` | 419 | Not used. Remove only with your approval |

### Avoiding duplication

- **One generic repository, not 14.** `repositories/records.ts` handles encryption, conflicts and transactions for all
  collections. A class per collection would repeat the same code.
- **One set of dose rules.** Today they are written three times: in the app, in push and in family. That is where B1 to
  B4 come from. `services/doses` and `notifications/schedule` will be the only server copy.
- **Shared validators.** Dates, times and time zones are defined once in `validators/common.ts`. This closes V2 and V5.
- **No empty layers.** A plain read may go from controller to repository when a service would only pass it on.

## 4. Main decisions

| # | Decision | Why | Cost, or option not taken |
| --- | --- | --- | --- |
| D1 | Keep the present MongoDB design and improve it | It is written and covers every feature. A rewrite would add risk to health data for no gain | Some older choices stay |
| D2 | One application with clear modules, not microservices | One team and one deployment. Saving a report touches several areas in one transaction | Modules cannot be scaled separately |
| D3 | Keep text ids | Existing records, links and API answers stay valid | Slightly larger than ObjectId |
| D4 | Keep health details encrypted by the app before they reach MongoDB | Someone who can read the database still cannot read the records | Sealed fields cannot be searched, and the key must never be lost |
| D5 | Separate collections instead of one large patient document | Readings and logs grow without limit, and doctors may see only parts | A dashboard needs several reads |
| D6 | Embed small parts that are only used with their parent, such as lab rows and recipe ingredients | One read, always consistent | They cannot be linked to on their own |
| D7 | Keep the app's own session tokens and add a version number | Lets sessions be ended early without breaking current ones | JWT would add a package without solving this |
| D8 | Files pass through the server | The server can check the real file type first | Uses server memory. The limit is 10 MB per file |
| D9 | Run one server copy for now | Live alerts, limits and the reminder timer live in its memory | See section 6 before adding another |
| D10 | Keep the dashboard answer unchanged | The frontend and installed copies depend on it | It grows with history. Paged reads already exist for later |
| D11 | Emergency check stays a fixed rule, before any AI call | It is instant and predictable, and works when AI is down | Its word list needs medical review |
| D12 | AI output is information only. Doses are removed by code, not only by instructions | A model can ignore instructions | Applies to all AI text, but never to lab values or to doses the patient's doctor prescribed |

## 5. AI, notifications and medical knowledge

**AI.** Every call takes the same path: check input, look up trusted sources, call Gemini, check the shape of the
answer, remove doses, then return it. Today that last safety step is missing for report explanations, doctor summaries,
diet plans and nutrition advice (A1). Prescription scans are a special case. They copy what is printed on the patient's
own prescription, stay marked `unverified`, and keep unreadable doses empty.

**Notifications.** One scheduler decides which doses are due, using the person's time zone, and handles doses near
midnight. Senders for Web Push, SMS and the live stream only deliver. A unique key per dose prevents duplicates.

**Medical knowledge.** The current interface, `KnowledgeProvider`, stays. It searches a small list of checked sources
and shows when each was last checked. ICMR or WHO sources can be added as further providers. None is assumed here.

## 6. Growing beyond one server

A second copy of the server is safe only after these move out of memory:

| In memory today | Move to |
| --- | --- |
| Rate limit counters | A shared store, such as Redis or a MongoDB collection |
| Live family connections | A shared message channel, or MongoDB change streams |
| Reminder timer | One lease in the database, so only one copy sends |
| Public food list, kept for 10 minutes | Nothing to do. Each copy can have its own |

The SMS limit is an exception. It moves to the database now, because a restart must not reset it.

## 7. Order of work

Each step ends with the type-check, tests and build passing.

| Step | Work | Changes behaviour? |
| --- | --- | --- |
| 1 | New credentials, `.env`, install packages, run everything against an empty test database | No |
| 2 | Fix the serious findings: B1, B3, B4, A1, S3. Prepare B2 | Yes, fixes |
| 3 | Move code into the target folders, one route group at a time | No |
| 4 | Stricter checks, new fields and indexes, better audit entries | Yes |
| 5 | Session version, encryption key ids, attachments | Yes |
| 6 | Rehearse the migration, then run it if real data exists | No |
| 7 | Practise a restore, then invite real users | No |

Dose and safety fixes come before the restructuring because they affect patients.

### Needs a frontend change later

This phase leaves the frontend alone, and some findings cannot be closed without it: rejected dose answers treated as
offline (B2), sending the answer time (B3), late-evening doses in the in-app timer (B4), sign-out of all sessions (S5),
calories by local day (B11), saved language (B15), admin sign-out on network errors (B16) and the live stream ticket
(S4).

## 8. Decisions needed from you

| # | Question | My recommendation |
| --- | --- | --- |
| Q1 | Should consent to doctor access and report sharing be off for new patients? | Yes. Leave existing choices alone |
| Q2 | Is there another copy of the JSON file with real accounts? | If yes, keep it safe and do not open it in the app |
| Q3 | Bun or npm? | Bun, because `bun.lock` is the only lock file |
| Q4 | Which SMS provider, and which email provider for password reset? | Family sign-in needs SMS. Email can wait |
| Q5 | Should admins have their own accounts instead of one shared passcode? | Yes, after step 5. Until then the audit log cannot tell admins apart |
| Q6 | How long should audit entries be kept, and may they survive an erasure? | Keep today's rule until you have legal advice |
| Q7 | Who will review the emergency words, vital limits and AI texts? | A doctor, before real use |
| Q8 | May the unused `server/store.ts` be removed? | Yes, after the tests pass |
| Q9 | May the frontend fixes in section 7 be made? | Yes. B2 affects whether a dose is recorded |
