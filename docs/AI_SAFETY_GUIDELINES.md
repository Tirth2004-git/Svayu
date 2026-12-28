# AI safety guidelines

Svayu gives information. It does not diagnose, prescribe or replace a doctor.

## Rules and how they are enforced

| Rule | In code | In the prompt only |
|---|---|---|
| Emergencies do not depend on the AI | Fixed phrases in three languages, checked before the AI is called | |
| Dangerous readings are flagged | Fixed limits, below | |
| No doses in AI answers | Dose text is removed; dose fields are emptied | also asked |
| No made-up probabilities | Likelihood percentages and score fields are removed | also asked |
| No medicine that conflicts with an allergy | Removed by name and by group: penicillins and cephalosporins, NSAIDs, sulfa, paracetamol | also asked |
| No ibuprofen or aspirin in dengue or pregnancy | Removed from suggestions | also asked |
| High / low follows the printed range | Decided by code when it can be compared | |
| Not a diagnosis | Fixed disclaimer, not written by the AI | avoiding definite wording |
| Uncertainty and missing facts are stated | Missing age, duration, history and medicines are listed by code | the rest |
| Sources are real | Links come from the knowledge base, never from the AI | |
| Text inside a report is not an instruction | | asked |

## Limits for readings

| Reading | Emergency | Contact a doctor |
|---|---|---|
| Blood pressure | 180 or more, or lower number 120 or more | |
| Oxygen (SpO2) | 88% or less | 89 to 92% |
| Blood sugar | below 54 mg/dL | 54 to 69 mg/dL |

There are no fixed limits for heart rate, temperature or high blood sugar, and none for critical laboratory values. A doctor should set them.

## Known gaps

- Fixed phrases cannot cover every way to describe an emergency. They are a safety net, not a guarantee.
- "I have no chest pain" also shows the emergency answer. This is deliberate: a false alarm is safer than a missed one.
- A plain "yes" to the AI's question about a warning sign is not recognised by the fixed rules.
- The AI can still write an overconfident sentence or a wrong fact. The filters catch doses, percentages and listed conflicts, not every medical mistake.
- The AI may name prescription medicines "to ask your doctor about", and traditional remedies. A real test answer named metformin for someone with no diagnosis. A doctor should decide whether this feature stays.
- Medicine interactions in AI answers are not checked against an interaction database.
- The rules for snake bite and bleeding in pregnancy, and the brand names in the allergy groups, have no source page behind them.
- Gujarati and Hindi text has not been checked by a medical translator.

## Human oversight

Before real patients use this:

1. A registered doctor reviews the library, the emergency phrases, the limits above and the allergy groups.
2. A medical translator reviews the Gujarati and Hindi.
3. Someone is named to receive reports of wrong answers and correct them.

## When you change the AI

- Never remove a filter because the prompt already asks for the same thing.
- Add a test for every new rule, including a sentence that must **not** trigger it.
- After changing the prompt or the model, try real questions in all three languages with made-up patients. The automated tests do not call Gemini.
