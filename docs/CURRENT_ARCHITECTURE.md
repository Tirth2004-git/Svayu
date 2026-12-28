# Current architecture

Phase 1 audit, 28 December 2026. This describes the code as it is. The older `ARCHITECTURE.md` is a shorter overview;
one of its AI safety statements goes further than the code (see section 6).

## 1. Overview

```
Browser (React app, service worker)
   │  JSON over HTTPS, live family stream
   ▼
One Node.js process (Express)
   ├── API routes
   ├── Family reminder check, every 30 s
   ├── Medicine push check, every 15 s
   └── File deletion queue, every 10 min
   │
   ├──> MongoDB            all records
   ├──> Cloudinary         original files (optional)
   ├──> Google Gemini      AI and speech (optional)
   ├──> SMS provider       family codes (optional)
   └──> Browser push       closed-app reminders (optional)
```

The same process serves the API and the website. In development it runs Vite; in production it serves `dist/`.

## 2. Technology

| Part | Used |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, Tailwind 4, Recharts, Lucide icons |
| Installable app | vite-plugin-pwa with Workbox, plus `public/reminder-sw.js` |
| Server | Node.js running TypeScript directly, Express 4, Zod |
| Database | MongoDB through Mongoose 9 |
| Files | Cloudinary, private assets |
| AI | Google Gemini through `@google/genai` |
| Tests | Node's test runner with a temporary MongoDB |

## 3. Frontend

### Structure

- `src/App.tsx` holds the layout, the signed-in patient and all dashboard data. There is no router or state library:
  the current page is a variable, so pages have no address and the Back button does not move between them.
- `src/components/` has one file per page.
- `src/lib/api.ts` sends every request and keeps the tokens.
- `src/hooks/useReminderEngine.ts` checks reminders every 15 seconds and at each full minute.
- `src/lib/i18n.ts` and `familyI18n.ts` hold the translations. The doctor and admin pages, sign-in form and many
  messages are in English only.

| Page | File | Needs patient sign-in |
| --- | --- | --- |
| Home | `HomeView` | Yes |
| Symptom check | `AssistantView`, `BodyDiagram`, `EmergencyBanner` | Yes |
| Vitals | `VitalsView` | Yes |
| Reports | `ReportsView`, `OriginalFileButton` | Yes |
| Medicines | `MedicinesView`, `SavedPrescriptions` | Yes |
| Reminders | `RemindersView`, `ClosedAppReminders` | Yes |
| Nutrition | `NutritionView`, `ManualWeeklyBuilder`, `NutritionProgressPanel` | Yes |
| Timeline, Summary, Profile | `TimelineView`, `SummaryView`, `ProfileView`, `DoctorAccessPanel` | Yes |
| Hospitals | `HospitalsView` | No |
| Family | `FamilyView` | No, has its own SMS sign-in |
| Doctor, Admin | `DoctorAdminViews`, `AdminDoctorsPanel` | No, each has its own sign-in |

### Data flow

1. After sign-in the app loads `/api/patient/dashboard` once and passes the data down to each page.
2. A page sends its change, then calls `onRefresh`, which loads the **whole dashboard** again.
3. Hospitals, foods, prescriptions, reports and family data are loaded by their own pages.

### Sessions

Four tokens can exist side by side: patient, doctor, admin and family. All live in memory and disappear on reload.
Family requests use the family token if there is one, and otherwise the patient token.

## 4. Server

### Start-up order

1. Check settings, and stop if a required one is missing or wrong.
2. Connect to MongoDB and create the indexes.
3. Check that the encryption key is the one used before.
4. Add hospitals, foods and reference medicines if those collections are empty.
5. Start listening, then start the background checks.

### What happens to a request

```
log and security headers → no-store → same-site check → rate limit → sign-in and role
→ body parsing → route (Zod checks input) → repository → MongoDB
```

Role checks sit in one place, `server/middleware/auth.ts`, using the address: `/admin/*` is admin, `/doctor/*` is an
approved doctor, a short list is public, and everything else is patient. Family routes check access in their own router.

### Files

| File or folder | Job |
| --- | --- |
| `app.ts` | Joins middleware and routes |
| `routes/` | One file for each area |
| `repositories/` | The only general code for reading and writing records |
| `services/` | Sign-in, audit, vitals, uploads, erase, AI safety, start-up |
| `middleware/` | Access, limits, headers |
| `database/` | Connection, models, indexes |
| `cloudinary/` | Private files and short-lived links |
| `knowledge/` | Checked health facts from MedlinePlus and WHO |
| `ai.ts` | All Gemini requests |
| `family.ts` | Family routes, SMS codes, live stream and reminder check in one file of over 1,600 lines |
| `push.ts` | Closed-app reminders |
| `store.ts` | **Unused.** The old JSON store |

The server also imports reminder texts and helpers from `src/lib/notifications.ts`, so the backend depends on a
frontend file.

## 5. Settings

| Setting | Needed | Without it |
| --- | --- | --- |
| `MONGO_URL` | Always | Server does not start |
| `SESSION_SECRET` (16+ characters) | Always | Server does not start |
| `HEALTH_DATA_ENCRYPTION_KEY` (16+ characters) | Always | Server does not start |
| `APP_URL` | Optional, must be a full address | An invalid value stops the server |
| `GEMINI_API_KEY` | For AI | AI is off |
| `CLOUDINARY_URL` | For original files | Files are not kept |
| `ADMIN_PASSCODE` | In production | Admin area cannot be opened |
| VAPID keys | For closed-app reminders | Those reminders are off |
| SMS provider address, key and sender | For family sign-in | Codes cannot be sent |

`.env.example` does not mention `SESSION_SECRET`, the VAPID keys or the SMS settings, and it wrongly calls the
encryption key optional.

## 6. AI

| Feature | Sent to Gemini | Saved |
| --- | --- | --- |
| Symptom assistant | Message, photo, profile, active medicines, reference facts | Symptom record and timeline entry |
| Report | File or text, last five reports | Report |
| Prescription | Photo | Prescription, unverified |
| Medicine information | Name or photo, profile details | Nothing |
| Food estimate | Photo or name | Nothing until the patient logs it |
| Diet plan | Body details, conditions, reports, medicines, food list | Diet plan |
| Vitals | Recent readings, profile details | Nothing |
| Doctor summary | Most of the health record | Summary, hidden until approved |
| Speech | Text of the answer | Nothing |

Answers must follow a fixed JSON format, and missing parts are filled with safe blanks. Requests ask Google not to
store the conversation.

Safety steps in code: emergency words are checked first, allergy matches are removed, and medicine doses are blanked in
the assistant's medicines, vitals and medicine information. They are **not** removed from report explanations, doctor
summaries, diet plans or the assistant's nutrition advice, although `ARCHITECTURE.md` says all AI answers are covered.

## 7. Reminder paths

```
Patient's medicine
   ├── app open   → useReminderEngine → sound, voice, pop-up → /api/medicines/log
   └── app closed → push.ts → browser push → reminder-sw.js → /api/push/action

Meals and water
   └── app open only → useReminderEngine → /api/reminders/…/log

Family medicine
   └── family panel open only → family.ts → live stream → /api/family/doses/ack
```

The dose rules are written separately in `useReminderEngine.ts`, `push.ts` and `family.ts`, and they behave differently
around midnight.

## 8. PWA and offline

| Situation | What happens |
| --- | --- |
| Connection drops, app stays open | Data stays on screen. Dose answers are queued and sent later |
| App opened without a connection | The app loads, but shows the sign-in form. No health data can be seen |
| New version released | The service worker updates itself |

Workbox caches the app's own files and Google Fonts, never `/api` answers. The offline message says "viewing cached
pages", which may suggest more than the app can do.

## 9. Limits of this design

- **One process only.** Rate limits, SMS limits and live streams are held in memory, and the background checks run in
  the same process. A second copy would miss live events and allow double the requests.
- **It must stay awake.** Hosting that sleeps sends no reminders.
- **Encrypted fields cannot be searched,** so new search or report features need new readable fields or in-memory work.
- **The encryption key cannot be lost or simply changed.** No tool to change it was found.

## 10. Tests

`tests/` covers access control, privacy, uploads, migration, push reminders, emergency words, AI safety and general
server behaviour. No tests for the React pages were found. The suite was not run in this audit because packages are
missing.
