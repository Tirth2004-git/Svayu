import { detectEmergencySymptom } from '../../../server/services/emergency';
import type { AssistantResponse, Language, MedicalReport } from '../../types';
import { detailFields, detailLabels, type HealthDetails } from './details';
import { TEXT } from './text';

export interface Attachment {
  name: string;
  base64: string;
  mimeType: string;
  /** A photo is shown to the AI with the message. A report is read and saved like any other lab report. */
  kind: 'photo' | 'report';
}

/** One request, as the patient confirmed it. It is kept with the message, so that it can be sent again. */
export interface Turn {
  mode: 'manual' | 'voice';
  /** The patient's own words. May be empty when there are details or a file. */
  words: string;
  /** Never set for spoken words. */
  details: HealthDetails | null;
  attachment: Attachment | null;
  forceAnalysis?: boolean;
}

export interface ChatItem {
  id: number;
  role: 'user' | 'assistant';
  /** Messages about one problem share a number, so that another problem never sees them. */
  topic: number;
  text: string;
  turn?: Turn;
  /** The request got no answer. It is left out of the conversation until it is sent again. */
  failed?: boolean;
  answer?: AssistantResponse;
  report?: MedicalReport;
}

/** What the AI is asked. Details chosen without any words are named, so that the saved consultation says what it was about. */
export function messageOf(turn: Turn, language: Language): string {
  if (turn.words) return turn.words;
  const labels = turn.details ? detailLabels(turn.details, language).join(', ') : '';
  if (turn.attachment?.kind === 'photo') return [labels, TEXT[language].aboutPhoto].filter(Boolean).join('. ');
  return labels;
}

function pastText(item: ChatItem, language: Language, mode: Turn['mode']): string {
  if (item.report) {
    const values = item.report.extractedFacts.map((f) => `${f.testName}: ${f.result} ${f.unit} (${f.status})`).join('; ');
    return `${item.report.title}. ${item.report.aiExplanation} ${values}`;
  }
  if (item.answer) return [item.text, ...item.answer.followUpQuestions].join('\n');
  // Choices from the panel are never carried over into something the patient says aloud
  if (mode === 'voice' && item.turn && !item.turn.words) return TEXT[language].addedDetails;
  return item.text;
}

export function historyOf(items: ChatItem[], topic: number, language: Language, mode: Turn['mode']) {
  return items
    .filter((m) => m.topic === topic && !m.failed)
    .map((m) => ({ role: m.role, text: pastText(m, language, mode).slice(0, 4000) }));
}

/** The body of `POST /api/ai/assistant`. */
export function requestBody(turn: Turn, history: ReturnType<typeof historyOf>, language: Language) {
  const photo = turn.attachment?.kind === 'photo' ? turn.attachment : null;
  return {
    language,
    inputMode: turn.mode,
    message: messageOf(turn, language).slice(0, 2000),
    history,
    forceAnalysis: Boolean(turn.forceAnalysis),
    ...(turn.mode === 'manual' && {
      ...(turn.details && detailFields(turn.details, language)),
      imageBase64: photo?.base64,
      mimeType: photo?.mimeType,
    }),
  };
}

/** The server decides this for every message. It is asked here only so that reading a report never delays a warning. */
export function soundsUrgent(turn: Turn, history: ReturnType<typeof historyOf>, language: Language): boolean {
  const fields = turn.details && detailFields(turn.details, language);
  if (fields?.severity === 'severe' && fields.bodyLocation === 'Chest') return true;
  return detectEmergencySymptom(
    [turn.words, fields?.associatedSymptoms, fields?.riskFactors].join(' '),
    history.filter((h) => h.role === 'user').map((h) => h.text).join(' '),
  ).isEmergency;
}
