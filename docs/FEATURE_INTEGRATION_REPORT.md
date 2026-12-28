# Feature integration report (Phase 7)

Date: 2026-12-28. All ten modules store their data in MongoDB. Uploaded report and prescription files go to Cloudinary.
Tests used a private MongoDB and local stand-ins for Gemini and Cloudinary. No real patient data was used.

## Results

| Check | Result |
| --- | --- |
| Automated tests | 211 of 211 passed |
| Type check and build | Passed |
| Browser check (patient, doctor and admin; all 14 screens opened in English, Gujarati and Hindi) | 24 of 24 passed |
| Old and new server, 146 identical requests | 26 responses differ, no server errors. Differences come from the changes below |

One earlier browser run stalled while taking a screenshot, after its last app check had passed. The next run completed.

## Modules

| Module | Tested | Changed in this phase |
| --- | --- | --- |
| 1. Patient profile | Create, read, update, validation, delete all data | Chosen language is remembered |
| 2. Medical reports | Upload, analysis, history, timeline, delete | Medicine amounts written by the AI are removed; printed results stay. Delete errors are shown |
| 3. Medicines and prescriptions | Add, change, delete, adherence, scan, confirm, reference search | Late answers cannot replace newer ones |
| 4. Reminders | Medicine, diet, water, snooze, offline answers, history | Offline answers keep their real time; refused ones are reported. Water is counted once. Late-evening doses continue past midnight |
| 5. Nutrition | Food search, meals, recipes, manual and AI plans, progress | Mid-morning and evening snacks are no longer mixed up. An unknown food gives an error |
| 6. Vitals | Record, BMI, history, AI trends | Limits catch typing mistakes |
| 7. Family | Invitation, OTP, consent, withdrawal, live updates, dose answers | Reminder is sent again after a snooze. Days follow each member's time zone. One phone can belong to two families |
| 8. Hospitals | List, add, verify, CSV import and export | New CSV export. No invented map position. A file cannot verify its own hospitals |
| 9. Summary and timeline | AI summary, patient approval, doctor review | Doctor can read approved summaries and mark summaries and reports as reviewed |
| 10. Portals | Patient, doctor and admin sign-in and main actions | Admin errors are shown |

New API routes:

- `GET /api/admin/hospitals/export-csv`
- `PATCH /api/doctor/patients/:patientId/reports/:reportId/review`

Response changes: reminder logs have an extra `answeredAt`, family schedule items have `date`, and hospital `lat` and `lng` can be absent.

## Vital limits: a doctor should confirm these

These only catch typing mistakes. They are not normal ranges.

| Vital | Accepted |
| --- | --- |
| Heart rate | 20-300 |
| Blood pressure | Upper 40-300, lower 20-200, lower below upper |
| Temperature | 25-45 °C or 77-113 °F |
| Blood glucose | 10-1500 mg/dL or 0.5-85 mmol/L |
| Weight, height, BMI | 1-350 kg, 30-250 cm, 5-200 |
| SpO2 | 30-100 % |

## Not done or not tested

- Existing data has not been moved to Atlas. The migration needs the owner's approval.
- Real Gemini answers were not tested in this phase, nor was real Cloudinary (it was checked in Phase 5).
- SMS and email are not set up, so real invitation codes and reset emails cannot be sent.
- Notifications were not checked on a real phone.
- Many texts were already English only, mostly in Reminders, Nutrition, the weekly plan builder, Doctor and Admin. They were not translated.
- If one phone is invited by several families, "send code again" sends it for the newest invitation only.
- Cloudinary's terms must be confirmed as suitable for medical data before real records are used.
- `.env.example` still contains live credentials.
