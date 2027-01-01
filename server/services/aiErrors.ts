import type { Response } from 'express';
import { describeDatabaseError } from '../database/errors.ts';
import { AiUnavailableError } from '../gemini/service.ts';
import { AccountGoneError, ConflictError } from '../repositories/records.ts';
import type { Language } from '../types.ts';
import { errorFields, logger } from '../utils/logger.ts';

type Texts = Record<Language, string>;
interface Problem {
  status: number;
  code: string;
  text: Texts;
}

const SETUP: Texts = {
  en: 'Svayu AI is switched off because of a problem with its setup. Our team has to fix it, so trying again now will not help.',
  gu: 'Svayu AI ના સેટઅપમાં સમસ્યા હોવાથી તે હાલ બંધ છે. અમારી ટીમે તે ઠીક કરવું પડશે, તેથી હમણાં ફરી પ્રયાસ કરવાથી ફાયદો નહીં થાય.',
  hi: 'Svayu AI के सेटअप में समस्या होने से वह अभी बंद है। इसे हमारी टीम को ठीक करना होगा, इसलिए अभी फिर कोशिश करने से फ़ायदा नहीं होगा।',
};
const setup = (code: string): Problem => ({ status: 503, code, text: SETUP });

const FAILED: Problem = {
  status: 500,
  code: 'AI_FAILED',
  text: {
    en: 'Svayu AI could not answer this time. Please try again, or change your question or file.',
    gu: 'Svayu AI આ વખતે જવાબ આપી શક્યું નહીં. ફરી પ્રયાસ કરો, અથવા તમારો પ્રશ્ન કે ફાઇલ બદલો.',
    hi: 'Svayu AI इस बार जवाब नहीं दे सका। फिर कोशिश करें, या अपना सवाल या फ़ाइल बदलें।',
  },
};

/** The code tells the cause; patients are not told details they can do nothing about. Admins see them in AI usage. */
const PROBLEMS: Record<AiUnavailableError['reason'], Problem> = {
  not_configured: setup('AI_NOT_CONFIGURED'),
  invalid_key: setup('AI_KEY_INVALID'),
  permission: setup('AI_KEY_INVALID'),
  model_unavailable: setup('AI_MODEL_UNAVAILABLE'),
  billing: {
    status: 503,
    code: 'AI_BILLING',
    text: {
      en: 'Svayu AI is paused because its paid service with Google is not active. Our team has to fix it, so please try again later.',
      gu: 'Google સાથેની પેઇડ સેવા ચાલુ ન હોવાથી Svayu AI હાલ બંધ છે. અમારી ટીમે તે ઠીક કરવું પડશે, તેથી પછીથી ફરી પ્રયાસ કરો.',
      hi: 'Google के साथ पेड सेवा चालू न होने से Svayu AI अभी रुका हुआ है। इसे हमारी टीम को ठीक करना होगा, इसलिए बाद में फिर कोशिश करें।',
    },
  },
  quota: {
    status: 429,
    code: 'AI_LIMIT_REACHED',
    text: {
      en: 'Svayu AI has reached its usage limit for now. Please try again later.',
      gu: 'Svayu AI ની વપરાશ મર્યાદા હાલ પૂરી થઈ ગઈ છે. કૃપા કરીને પછીથી ફરી પ્રયાસ કરો.',
      hi: 'Svayu AI की उपयोग सीमा अभी पूरी हो गई है। कृपया बाद में फिर कोशिश करें।',
    },
  },
  daily_limit: {
    status: 429,
    code: 'AI_DAILY_LIMIT',
    text: {
      en: 'You have used all 5 AI requests for today. Your limit resets at midnight India time.',
      gu: 'આજની તમારી 5 AI વિનંતીઓ પૂરી થઈ ગઈ છે. મર્યાદા ભારતીય સમય મુજબ મધ્યરાત્રિએ ફરી શરૂ થશે.',
      hi: 'आज की आपकी 5 AI रिक्वेस्ट पूरी हो गई हैं। सीमा भारतीय समय के अनुसार आधी रात को फिर शुरू होगी।',
    },
  },
  busy: {
    status: 429,
    code: 'AI_REQUEST_IN_PROGRESS',
    text: {
      en: 'An AI request is already running. Please wait for it to finish.',
      gu: 'AI વિનંતી ચાલુ છે. પૂરી થાય ત્યાં સુધી રાહ જુઓ.',
      hi: 'एक AI अनुरोध चल रहा है। उसके पूरा होने तक प्रतीक्षा करें।',
    },
  },
  network: {
    status: 503,
    code: 'AI_NETWORK',
    text: {
      en: 'Svayu could not reach the AI service. Please try again in a moment.',
      gu: 'Svayu AI સેવા સાથે જોડાઈ શક્યું નહીં. થોડી વારમાં ફરી પ્રયાસ કરો.',
      hi: 'Svayu AI सेवा से जुड़ नहीं सका। थोड़ी देर में फिर कोशिश करें।',
    },
  },
  timeout: {
    status: 503,
    code: 'AI_TIMEOUT',
    text: {
      en: 'Svayu AI took too long to answer. Please try again.',
      gu: 'Svayu AI ને જવાબ આપવામાં ઘણો સમય લાગ્યો. કૃપા કરીને ફરી પ્રયાસ કરો.',
      hi: 'Svayu AI को जवाब देने में बहुत समय लगा। कृपया फिर कोशिश करें।',
    },
  },
  server_error: {
    status: 503,
    code: 'AI_UNAVAILABLE',
    text: {
      en: "Google's AI service has a temporary problem. Please try again in a few minutes.",
      gu: 'Google ની AI સેવામાં હંગામી સમસ્યા છે. થોડી મિનિટોમાં ફરી પ્રયાસ કરો.',
      hi: 'Google की AI सेवा में अस्थायी समस्या है। कुछ मिनटों में फिर कोशिश करें।',
    },
  },
  request_refused: FAILED,
  unknown: FAILED,
};

const MESSAGE_KEPT: Texts = {
  en: 'Your message is still here.',
  gu: 'તમારો સંદેશ અહીં સચવાયેલો છે.',
  hi: 'आपका संदेश यहीं सुरक्षित है।',
};

/** The AI service's own message can quote what the patient wrote, so it is neither logged nor returned. */
export function handleAiError(res: Response, err: unknown) {
  // Not the AI's fault, so handleErrors answers these
  if (err instanceof ConflictError || err instanceof AccountGoneError || describeDatabaseError(err)) throw err;
  const { requestId, body, path } = res.req;
  const language: Language = body?.language === 'gu' || body?.language === 'hi' ? body.language : 'en';

  let problem = FAILED;
  let retryAfter: number | undefined;
  if (err instanceof AiUnavailableError) {
    problem = PROBLEMS[err.reason];
    if (err.retryAfterMs !== undefined) retryAfter = Math.max(1, Math.ceil(err.retryAfterMs / 1000));
    logger.error('ai_unavailable', { requestId, reason: err.reason, retryAfterMs: err.retryAfterMs });
  } else {
    logger.error('ai_request_failed', { requestId, ...errorFields(err) });
  }
  if (retryAfter) res.setHeader('Retry-After', String(retryAfter));
  // The chat keeps the message, with a button to send it again
  const kept = path.endsWith('/assistant') ? ` ${MESSAGE_KEPT[language]}` : '';
  return res.status(problem.status).json({ error: problem.text[language] + kept, code: problem.code, retryAfter, requestId });
}
