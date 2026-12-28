import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CURATED, EMERGENCY_GUIDE } from '../server/knowledge/curated.ts';
import { findKnowledge } from '../server/knowledge/index.ts';
import { diseaseNamed, DISEASES, diseaseView, LAB_PANELS, MEDICINES, medicineNamed, panelsFor } from '../server/knowledge/library/index.ts';
import { DISEASE_SECTIONS, MEDICINE_SECTIONS, type Entry } from '../server/knowledge/library/types.ts';
import { withholdDoses } from '../server/services/aiSafety.ts';

const ALL: Array<Entry<string>> = [...DISEASES, ...MEDICINES, ...LAB_PANELS];
const statements = (e: Entry<string>) => Object.values(e.sections).flatMap((s) => s ?? []);
const OFFICIAL =
  /^https:\/\/(www\.who\.int|www\.nhlbi\.nih\.gov|www\.niddk\.nih\.gov|medlineplus\.gov|dailymed\.nlm\.nih\.gov|ncvbdc\.mohfw\.gov\.in)\//;

// Numbers must survive translation: a wrong one is the most dangerous mistake a translation can make
const digits = (text: string) =>
  text.replace(/[૦-૯]/g, (d) => String(d.charCodeAt(0) - 0x0ae6)).replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
const numbers = (text: string) => (digits(text).match(/\d+/g) ?? []).sort();

describe('health library', () => {
  it('has different ids, and names in three languages that find the entry', () => {
    for (const list of [DISEASES, MEDICINES, LAB_PANELS]) {
      assert.equal(new Set(list.map((e) => e.id)).size, list.length);
    }
    for (const d of DISEASES) {
      for (const name of Object.values(d.name)) assert.equal(diseaseNamed(name)?.id, d.id, name);
    }
    for (const m of MEDICINES) for (const name of Object.values(m.name)) assert.equal(medicineNamed(name)?.id, m.id, name);
  });

  it('gives an official source with dates for every statement, and uses every source', () => {
    for (const e of ALL) {
      const used = new Set(statements(e).map(([source]) => source));
      assert.deepEqual([...used].sort(), Object.keys(e.sources).sort(), e.id);
      for (const s of Object.values(e.sources)) {
        assert.match(s.url, OFFICIAL);
        assert.match(s.checkedOn, /^\d{4}-\d{2}-\d{2}$/);
        assert.match(s.publishedOn, /^(\d{4}-\d{2}-\d{2})?$/);
        assert.ok(s.publishedOn <= s.checkedOn, `${s.url} was checked before it was published`);
      }
    }
  });

  it('writes every statement in all three languages with the same numbers', () => {
    for (const e of ALL) {
      for (const [, en, gu, hi] of statements(e)) {
        assert.match(gu, /[\u0A80-\u0AFF]/, en);
        assert.match(hi, /[\u0900-\u097F]/, en);
        assert.doesNotMatch(gu, /[\u0900-\u0963\u0966-\u097F]/, `Hindi letters in Gujarati: ${gu}`);
        assert.doesNotMatch(hi, /[\u0A80-\u0AFF]/, `Gujarati letters in Hindi: ${hi}`);
        assert.deepEqual(numbers(gu), numbers(en), `${en}\n${gu}`);
        assert.deepEqual(numbers(hi), numbers(en), `${en}\n${hi}`);
      }
    }
  });

  it('never contains a medicine dose', () => {
    for (const e of ALL) {
      for (const s of statements(e)) for (const text of s.slice(1)) assert.equal(withholdDoses(text, 'en'), text);
    }
  });

  it('covers the essential sections, and does not claim a review that has not happened', () => {
    for (const d of DISEASES) {
      for (const key of ['overview', 'causes', 'symptoms', 'treatment', 'prevention', 'do', 'dont'] as const) {
        assert.ok(d.sections[key]?.length, `${d.id}: ${key}`);
      }
      assert.ok(d.sections.emergency || d.sections.seekHelp || d.sections.complications, d.id);
    }
    for (const m of MEDICINES) {
      for (const key of MEDICINE_SECTIONS) if (key !== 'howToTake') assert.ok(m.sections[key]?.length, `${m.id}: ${key}`);
    }
    for (const e of ALL) if (e.review) assert.ok(e.review.reviewer && e.review.registrationNumber && e.review.reviewedOn);
  });

  it('shows a section without a source as empty instead of leaving it out', () => {
    const { view } = diseaseView('tuberculosis', 'hi')!;
    assert.deepEqual(view.sections.map((s) => s.key), [...DISEASE_SECTIONS]);
    assert.deepEqual(view.sections.find((s) => s.key === 'diet')?.items, []);
  });
});

describe('finding knowledge', () => {
  it('does not confuse illnesses with similar names', () => {
    for (const name of ['Type 1 diabetes', 'Diabetes insipidus', 'Gestational diabetes', 'Pulmonary hypertension', 'Sickle cell anaemia', 'Migraine']) {
      assert.equal(diseaseNamed(name), null, name);
    }
    assert.equal(diseaseNamed('Possible dengue fever')?.id, 'dengue');
    assert.equal(diseaseNamed('मलेरिया (Malaria)')?.id, 'malaria');
  });
  it('does not use one medicine’s label for a combination', () => {
    assert.equal(medicineNamed('Combiflam', 'Ibuprofen + Paracetamol'), null);
    assert.equal(medicineNamed('Augmentin', 'Amoxicillin and clavulanate'), null);
    assert.equal(medicineNamed('Nexium', 'Esomeprazole'), null);
    assert.equal(medicineNamed('Crocin', 'Paracetamol')?.id, 'paracetamol');
  });
  it('recognises laboratory tests', () => {
    assert.deepEqual(panelsFor(['Hemoglobin', 'SGPT (ALT)', 'Serum Creatinine']).map((p) => p.id), ['cbc', 'kidney', 'liver']);
    assert.deepEqual(panelsFor(['Vitamin D']), []);
  });
  it('gives the dengue warning about painkillers to the AI in every language', async () => {
    for (const text of ['I may have dengue', 'મને ડેન્ગ્યુ છે', 'मुझे डेंगू है', 'high fever']) {
      const summary = (await findKnowledge(text, 'en')).map((k) => k.summary).join(' ');
      assert.match(summary, /Avoid ibuprofen, aspirin/, text);
    }
  });
  it('keeps the symptom pages official too', () => {
    for (const { url } of [...CURATED, EMERGENCY_GUIDE]) assert.match(url, OFFICIAL);
  });
});
