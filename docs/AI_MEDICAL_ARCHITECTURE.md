# AI medical architecture

Phase 8. The existing Gemini assistant was extended, not replaced. No new database fields were added.

## How an answer is made

```
patient's message
  1. fixed emergency rules  -> match: emergency answer at once, the AI is not called
  2. facts from the record  -> only what the patient really entered
  3. knowledge retrieval    -> up to 7 checked source summaries
  4. Gemini                 -> answer in a fixed JSON shape
  5. safety filters         -> remove doses, percentages, unsafe medicines
  6. fixed additions        -> missing facts, earliest doctor visit, disclaimer, sources
```

Steps 1, 5 and 6 are ordinary code. They work the same whatever the AI writes.

## Where things are

| Part | File |
|---|---|
| Prompts, answer shapes, Gemini calls | `server/ai.ts` |
| Emergency phrases and dangerous readings | `server/services/emergency.ts` |
| Dose, percentage, allergy and painkiller filters | `server/services/aiSafety.ts` |
| Missing facts, visit timing, disclaimer | `server/services/assessment.ts` |
| High / low from the printed range | `server/services/labStatus.ts` |
| Health library | `server/knowledge/library/` |
| Retrieval | `server/knowledge/index.ts` |
| Library API | `server/routes/knowledge.ts` |
| Library screen, translated labels | `src/components/LibraryView.tsx`, `src/lib/aiText.ts` |

## The workflows

**Symptom assessment** (`POST /api/ai/assistant`). Takes symptoms, body area, duration, severity, age and risk factors; adds history, allergies and current medicines from the profile. Returns possible conditions with the symptoms that fit, missing information, risk indicators, next steps, when to see a doctor (`now`, `today`, `this_week`, `routine`), uncertainty and sources. The age and sex that every new profile starts with are not sent as facts. If any condition is urgent, the visit is never later than today.

**Report analysis** (`POST /api/ai/report-analyze`). The AI reads the values. Where the result and the range printed on the report can be compared safely, the code decides high, low or normal, not the AI. Without a printed range the status is `unknown`. `GET /api/reports/:id/knowledge` explains the tests, for the patient's own report only.

**Medicine information** (`POST /api/ai/medicine-info`). Adds brand names, storage and how to take it, a warning when the profile lists that allergy or a related one, and the checked label text when the library has the medicine. Never a dose.

**Vitals** (`POST /api/vitals`, `POST /api/ai/vitals-analysis`). A dangerous reading returns an `alert` as soon as it is saved. The analysis cannot switch the urgent flag off, and the alert is still shown when the AI fails.

**Health library** (`GET /api/knowledge`, `/api/knowledge/diseases/:id`, `/api/knowledge/medicines/:id`). No AI is involved.

## Retrieval

Two providers sit behind one interface: the health library and a small set of symptom pages (`curated.ts`). Matching is by names and keywords in English, Gujarati, Hindi and some romanised words. It is not a semantic search, so an unusual wording can find nothing; the answer then says that no source was found.

A new verified source is added as another provider with a title, publisher, address, publication date and check date.

| Source named in the brief | State |
|---|---|
| Indian government health resources | In use for dengue (NCVBDC) |
| WHO ICD-11 | Not connected. Needs a WHO API key; the licence (CC BY-ND 3.0 IGO) requires a separate agreement for translations |
| ICMR | Not connected. Its treatment workflows are written for clinicians and need a clinician to adapt them |
| Licensed clinical datasets | None obtained |
| Clinician-reviewed guidelines | None yet. The library has a field for the reviewer, empty everywhere |

## Tests

`tests/knowledge.test.ts`, `tests/medical-safety.test.ts`, `tests/emergency-detection.test.ts`, `tests/ai-safety.test.ts`, `tests/assistant-route.test.ts`. They use a stand-in AI, so they prove the code around the AI, not the medical quality of Gemini's answers.

## Typed and spoken requests

`POST /api/ai/assistant` takes `inputMode`: `manual` (the default) or `voice`.

- `manual` uses the form (body part, duration, severity, other symptoms, age, risk factors, photo) and the description.
- `voice` uses only what was said. The server drops every form field, even when a client sends it, and the prompt tells
  the AI to ask about what is missing. No body part or severity is saved.
- The conversation sent along holds only turns of the same complaint. Typed and spoken messages share one conversation.
  Choices from the health details panel are never repeated in a spoken request.
- After an assessment, spoken words count as a different complaint unless the patient chooses "About this conversation".
- The page sends panel choices only after "Update & Ask AI" or "Use these". Recordings wait in a box of their own for the
  patient to check, and are never sent by themselves. See `src/components/AssistantView.tsx` and `src/components/assistant/`.
- A report is read through `/ai/report-analyze` and its values join the conversation. If the message sounds like an
  emergency, the message goes first and the report waits.
- Saved allergies, conditions and medicines, and the age from the profile, are sent in both modes for safety.
