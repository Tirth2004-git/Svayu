# QA test report

Phase 9, 28 December 2026. **Verdict: not ready for production.** One critical issue is open (S1 in `SECURITY_AUDIT.md`), and the other items under "Before launch" below need a decision or action from the owner.

The auditor also wrote most of this code in earlier phases. The attack, speed and screen checks were newly written for this audit, but a review by someone else is still advisable.

## Results

| Check | Result |
|---|---|
| `npm run lint` (type check) | Pass, 0 errors |
| `npm run build` | Pass, with a warning: one 1,107 KB script |
| Automated tests, 17 files | 298 of 298 pass, 0 skipped |
| Attack scripts | 61 of 62 checks pass. The failure is S2, still open |
| Speed and memory | 8 of 8 pass, see `PERFORMANCE_REPORT.md` |
| Browser checks (Edge, 3 languages) | 78 of 78 pass |
| Migration rehearsal on a private copy | 669 of 669 records, second run added none |
| Same requests to the code before and after the fixes | 146 requests, 1 intended difference |
| Five real Gemini requests with made-up patients | 5 of 5 answered |

One browser line that prints on every run is the read-aloud call failing: the stand-in AI has no speech, so this is expected.

Fix F5 was made last. After it, all automated tests, the patient and doctor attacks, 32 of the browser checks and the Gemini requests were run again. The other attack, speed and browser checks ran just before it.

## Modules

"Pass" means tested against the real server and a real MongoDB with made-up people. Outside services were stand-ins, except where noted.

| Module | Result | Limits of the test |
|---|---|---|
| Authentication | Pass | Reset emails not sent for real: no provider is set up |
| Patient profile | Pass | |
| Medical reports | Pass after fixes F4, F5 | Cloudinary was a stand-in |
| Prescription uploads | Pass after fixes F4, F5 | Cloudinary was a stand-in |
| Medicines | Pass | |
| Reminders | Pass | Push to a real phone with the app closed not tested |
| Nutrition | Pass | |
| Vitals | Pass | Bluetooth devices are only announced in the app, not built |
| Family care | Pass | |
| One-time codes (OTP) | Pass | No SMS provider is set up, so in production no code can be sent |
| Live updates (SSE) | Pass after fix F3 | |
| Hospitals | Pass after fix F6 | Correctness of the hospital data not checked |
| Doctor summaries | Pass after fix F1 | |
| Admin portal | Pass after fix F2 | |
| PWA | Pass: opens offline, no health answers in the browser cache | Not installed on a real phone |
| AI assistant | Pass | Medical quality needs a doctor, see `AI_SAFETY_GUIDELINES.md` |

## Database

| Check | Result |
|---|---|
| Create, read, update, delete | Pass |
| Links between records | Pass, 9 of 9 in the rehearsal |
| Indexes | Pass after fix F7 |
| Paging | Pass: 6,000 readings, each returned exactly once |
| Invalid records | Pass: 2,040 malformed requests to 105 routes, no server error |
| Migration | Rehearsed. **The real move to Atlas has not been run** |
| Erasing a patient | Pass: the patient's id is nowhere in the database afterwards |

## Frontend

| Check | Result |
|---|---|
| All 15 screens open, 3 languages | Pass |
| Layout at 360, 768 and 1280 px | Pass, no sideways scrolling |
| Charts | Pass |
| Impossible reading in the form | Pass, refused with a message |
| Loading, AI failure, offline | Pass |
| **Translations** | **Incomplete.** In Gujarati and Hindi about 90 app texts are still English, most on Reminders (31), Nutrition (24) and Profile (12). Hospital names and addresses are English too |
| Accessibility | 8 fields or buttons have no name for screen readers: Profile 5, Hospitals 2, Reports 1 |

Only Edge was used. Safari, Firefox and a real phone were not tested.

## Defects fixed in this phase

| | Defect | Severity |
|---|---|---|
| F1 | A doctor could see the names of the patient's other doctors | High |
| F2 | Admin passcode guesses from many addresses were not counted together. Now 100 per 15 minutes in total | Medium |
| F3 | One person could open unlimited live streams (60 of 60 stayed open), and two opened together could clash. Now 10, the oldest makes room | Medium |
| F4 | A file between 7.5 and 9 MB sent for AI analysis was answered with "please upload a file" | Medium |
| F5 | **Caused by the move to MongoDB:** an AI answer with one extra field lost the whole scan. Unknown fields are now dropped | Medium |
| F6 | A hospital export could still carry a spreadsheet formula such as `+1+cmd` | Low |
| F7 | Erasing an account read the whole audit log. An index was added; it is created at the next start | Low |

F1 to F6 have tests in `tests/audit.test.ts`. After F1, doctors no longer see their older visits in the list, because those entries did not record who made them. The entries are still stored.

## Before launch

1. Close S1 and settle S2 and S3 in `SECURITY_AUDIT.md`.
2. Run the Atlas migration (needs the owner's approval).
3. Set up SMS and email, then test both for real.
4. Have a doctor review the medical content, and a translator the Gujarati and Hindi.
5. Finish the translations.
6. Test on real phones, with the real Cloudinary account and Atlas.
