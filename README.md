# Svayu — Personal Healthcare Management System

A multilingual (**English**, **Gujarati**, **Hindi**), AI-powered personal healthcare Progressive Web App (PWA) built with React, Vite, Express, and Google Gemini. It connects symptom guidance, medical reports, medicine & diet reminders, Indian nutrition tracking, health vitals, family caregiving, and a verified Gujarat hospital directory in one app.

---

## Key Features

- **AI Symptom & Health Assistant** — Interactive body diagram, emergency symptom detection, conversational guidance, and Gemini Text-to-Speech (TTS) speaking mode.
- **Medical Reports** — Upload and analyze medical reports using AI, with history tracking and timeline integration.
- **Medicines & Prescriptions** — AI prescription scanning, medicine info lookup, dosage scheduling, adherence logging, and reference catalog.
- **Smart Reminders & Water Tracking** — Configurable medicine, diet, and water intake reminders with custom sounds, snooze, vibration, voice alerts, and a service worker (`public/reminder-sw.js`).
- **Nutrition & Diet Planning** — Local Indian food nutrition database (`public/assets/aistudio/`), custom recipes, AI food analysis, manual weekly meal builder, AI diet plan generation, and progress charts.
- **Health Vitals** — Log and visualize vitals (Recharts) with AI-powered trend analysis.
- **Family Caregiving Hub** — Invite family members with OTP verification (optional SMS webhook), consent controls, real-time SSE updates (`/api/family/stream`), dose acknowledgements, and test alerts.
- **Gujarat Hospital Directory** — Searchable directory across Gujarat districts with verification workflows and admin bulk CSV import.
- **Timeline & Doctor Summary** — Chronological health timeline and AI-generated, patient-approvable doctor visit summaries.
- **Role-Based Portals** — Patient dashboard, Doctor patient-view, and Admin verification console.
- **PWA & Offline Support** — Installable on desktop/mobile with Workbox caching and offline indicator.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, Lucide Icons, Recharts, `vite-plugin-pwa`
- **Backend:** Express 4, TypeScript (`tsx`), Zod validation, Server-Sent Events (SSE)
- **AI:** Google Gemini API (`@google/genai`) — symptom guidance, reports, prescriptions, food/diet, vitals, summaries, TTS
- **Storage:** MongoDB (Mongoose), with health fields encrypted (AES-256-GCM). Original reports and prescriptions are private files in Cloudinary
- **Runtime / Package Manager:** Bun (`bun.lock`), with Node.js 22.18 or later

---

## Quick Start

### 1. Install dependencies
```bash
bun install
# or: npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` and put your real values only in `.env`, which Git ignores:

```env
MONGO_URL=""                       # Required. MongoDB Atlas address, including a database name
SESSION_SECRET=""                  # Required. 16+ characters; changing it signs everyone out
HEALTH_DATA_ENCRYPTION_KEY=""      # Required. 16+ characters; keep a safe copy, data cannot be read without it
CLOUDINARY_URL=""                  # Needed to keep original report and prescription files
GEMINI_API_KEY1=""                 # Needed for AI features. Up to GEMINI_API_KEY6; see docs/GEMINI_KEYS.md
GEMINI_TTS_API_KEY=""              # Optional; falls back to the keys above
ADMIN_PASSCODE=""                  # Needed to open the admin panel
APP_URL="http://localhost:3000"    # The app's own address. Links in emails use it; https:// in production
EMAIL_PROVIDER="brevo"             # Registration codes, password resets and family invitations by email
BREVO_API_KEY=""                   # A Brevo API key (xkeysib-...), not the SMTP key
EMAIL_FROM=""                      # A sender verified in Brevo, such as Svayu <hello@example.com>
```

See [docs/EMAIL.md](docs/EMAIL.md) for email. Optional: `PORT` (default `3000`), `EMAIL_DAILY_LIMIT` (default `300`), and
the `VAPID_*` keys in [docs/closed-app-reminders.md](docs/closed-app-reminders.md).

If you have data in `data/clinexa-store.json`, move it before you start using the app. See
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

### 3. Run the app
```bash
bun run dev
# or: npm run dev
```
The Express + Vite dev server runs at **http://localhost:3000**.

---

## Scripts

| Command | Description |
| --- | --- |
| `bun run dev` | Start dev server (`tsx server.ts`) on port 3000 |
| `bun run build` | Build frontend for production into `dist/` |
| `bun run start` | Run server (`node server.ts`) |
| `bun run preview` | Preview built frontend with Vite |
| `bun run lint` | Type-check with `tsc --noEmit` |
| `bun run test` | Run every test against a private, temporary MongoDB |
| `bun run migrate:mongodb --dry-run` | Check the JSON data file without writing anything |
| `bun run migrate:mongodb` | Copy the JSON data file into MongoDB |
| `bun run clean` | Remove `dist/` and `server.js` |

---

## Project Structure

```text
Svayu-main/
├── server.ts                  # Checks settings, connects to MongoDB and starts the app
├── server/
│   ├── ai.ts                  # Gemini AI & TTS integrations
│   ├── config.ts              # Security & SMS webhook helpers
│   ├── csv.ts                 # Hospital CSV import/export
│   ├── family.ts              # Family caregiving router (/api/family/*) & dispatcher
│   ├── nutritionDb.ts         # Indian food nutrition dataset loader
│   ├── seedData.ts            # Gujarat districts & seed data
│   ├── app.ts                 # Puts middleware and routes together
│   ├── routes/                # REST API, one file per area
│   ├── middleware/            # Sign-in guard, rate limits, security headers
│   ├── services/              # Auth, audit, uploads, erase, AI safety
│   ├── repositories/          # Reads and writes records
│   ├── database/              # MongoDB connection, models and indexes
│   ├── cloudinary/            # Private file storage
│   ├── knowledge/             # Checked health information with sources
│   ├── push.ts                # Reminders while the app is closed
│   └── types.ts               # Backend TypeScript types
├── src/
│   ├── App.tsx                # Root layout, navigation & reminder engine hookup
│   ├── components/            # Views (Home, Assistant, Vitals, Reports, Medicines,
│   │                          # Reminders, Family, Nutrition, Hospitals, Timeline,
│   │                          # Summary, Profile, DoctorAdminViews, etc.)
│   ├── hooks/                 # useReminderEngine, usePWAInstall
│   ├── lib/                   # api.ts, i18n.ts, familyI18n.ts, notifications.ts, speech.ts
│   └── types.ts               # Frontend TypeScript types
├── public/
│   ├── reminder-sw.js         # Reminder notification service worker
│   └── assets/aistudio/       # Indian food nutrition JSON/CSV datasets
├── data/
│   └── clinexa-store.json     # Old data file, read only by the migration
├── scripts/                   # JSON to MongoDB migration
├── tests/
├── docs/                      # Architecture, API, deployment
├── vite.config.ts             # Vite + Tailwind + PWA configuration
├── tsconfig.json
└── .env.example
```

---

## API Overview

Full list: [docs/API.md](docs/API.md). Main routes:

- **Health & Meta:** `GET /api/health`, `GET /api/meta/districts`
- **Auth & Admin:** `/api/auth/register`, `/api/auth/login`, `/api/admin/status`, `/api/admin/claim`, `/api/admin/login`, `/api/admin/overview`, `/api/admin/hospitals/*`
- **Patient:** `GET /api/patient/dashboard`, `PUT /api/patient/profile`, `DELETE /api/patient/data`
- **AI Endpoints:** `/api/ai/assistant`, `/api/ai/tts`, `/api/ai/report-analyze`, `/api/ai/prescription-scan`, `/api/ai/medicine-info`, `/api/ai/food-analyze`, `/api/ai/diet-plan`, `/api/ai/vitals-analysis`, `/api/ai/doctor-summary`
- **Medicines & Reports:** `/api/medicines*`, `/api/reports/:id`
- **Reminders:** `/api/reminders/diet/*`, `/api/reminders/water*`, `/api/reminders/prefs`, `/api/reminders/reports`, `/api/reminders/security-status`
- **Nutrition:** `/api/nutrition/foods`, `/api/nutrition/stats`, `/api/nutrition/preferences`, `/api/nutrition/recipes`, `/api/nutrition/custom-recipe`, `/api/nutrition/log`, `/api/nutrition/progress`, `/api/nutrition/diet-plan/*`
- **Hospitals, Vitals & Doctor:** `/api/hospitals`, `/api/vitals`, `/api/doctor/patients*`, `/api/uploads*`, `/api/prescriptions*`, `/api/doctor-summary/:id/approve`
- **Family (`/api/family/*`):** `stream` (SSE), `overview`, `members/invite`, `otp/send`, `otp/verify`, `members/:id/respond`, `members/:id/consent`, `members/:id/revoke`, `devices/register`, `medicines`, `doses/ack`, `members/:id/test-alert`, `reports`

---

## Notes

- The old data file is named `data/clinexa-store.json` and `metadata.json` still references the earlier name `Clinexa`.
- `vite.config.ts` uses `__dirname`, which triggers a non-blocking Vite deprecation warning about `configLoader: 'native'`.
