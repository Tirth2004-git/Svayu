# Medical knowledge base

Every statement in the health library belongs to one named source. Nothing is filled in from memory: a section the sources do not cover is shown as "not covered".

**No doctor has reviewed the content or the translations yet.** The app says so on every page.

## Contents

| Kind | Entries |
|---|---|
| Illnesses (9) | dengue, malaria, tuberculosis, typhoid, diarrhoea, type 2 diabetes, high blood pressure, asthma, iron-deficiency anaemia |
| Medicines (8) | paracetamol, ibuprofen, amoxicillin, metformin, amlodipine, omeprazole, salbutamol, atorvastatin |
| Laboratory tests (5) | CBC, blood glucose, lipid profile, kidney function, liver function |

Other illnesses, medicines and tests are still answered by the AI, without a library page.

Illness sections: overview, causes, symptoms, risk factors, complications, diagnosis, treatment, prevention, home management, recovery, emergency signs, do, don't, diet, rest, hygiene, monitoring, when to seek help.
Medicine sections: uses, how to take it, side effects, interactions, contraindications, storage, when to seek help. Doses are left out on purpose.

## Sources and dates

Each source has a title, publisher, address, `publishedOn` (the date on the page; empty when the page gives none) and `checkedOn` (when the text was compared with the page). A clinical review is separate: reviewer, registration number and date.

| Source | Used for | Terms to respect |
|---|---|---|
| WHO fact sheets | most illnesses | CC BY-NC-SA 3.0 IGO: non-commercial only, with a note that WHO did not make the adaptation. The note is shown in the app |
| NIH (NHLBI, NIDDK) | asthma, blood pressure, anaemia, diabetes | Understood to be public domain; the licence page could not be opened to confirm |
| MedlinePlus laboratory tests | tests | Public domain |
| FDA labels on DailyMed | medicines | Public US labels. Brand names are American; Indian brands differ |
| NCVBDC, India | dengue | The page shows no fixed publication date |

**Settle before a commercial launch:**

- WHO text may not be used commercially without WHO's permission.
- Some symptom pages in `curated.ts`, the emergency guide and the source links for low sugar and poisoning point to the MedlinePlus encyclopedia, which is licensed from A.D.A.M. and restricts use in patient portals. The app has its own short summaries of them, not copies. Get legal advice or replace them.

## Add or change an entry

1. Read the official page. Do not write from memory.
2. Add the entry in `server/knowledge/library/` with its source and both dates.
3. Write each statement in English, Gujarati and Hindi, with identical numbers.
4. Leave out sections the source does not cover. Never add a dose.
5. Run `npx tsx --test tests/knowledge.test.ts`. It checks the languages, numbers, addresses, dates and doses. It cannot check that a sentence is true or well translated.
6. Have a registered doctor review it, then fill in `review`.

Compare every entry with its source again at least once a year, and at once when the source changes. Nothing reminds you of this automatically.
