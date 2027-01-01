# Google Gemini

```
routes -> server/ai.ts (prompts, answer shapes)
            -> gemini/service.ts    askGemini(): the only place that calls Google
                 -> gemini/config.ts      the key, the models, the timeout
                 -> gemini/failures.ts    sorts errors
                 -> gemini/usage.ts       counts each request in ai_usage, for 90 days
                 -> gemini/pricing.ts     prices for the cost estimate
```

All AI features use one key, `GEMINI_API_KEY`, which stays on the server. `GEMINI_API_KEY1` to `6`,
`GEMINI_TTS_API_KEY`, `GEMINI_FAILOVER_ENABLED` and `GEMINI_QUOTA_GROUPS` are no longer read. The server names any
that are still set when it starts.

| Used for | Model |
| --- | --- |
| Assistant, symptoms, reports, prescriptions, medicines, food, diet plans, vitals, doctor summary | `gemini-helium` |
| Reading answers aloud | `gemini-3.8-flash-lite-tts` |

Both were offered in the free and the paid tier on 2026-12-31. Turning speech into text happens in the browser, not in Gemini.

## Set up paid billing

1. Open <https://aistudio.google.com/projects>. Create a project, or import one from Google Cloud with **Import projects**.
2. Next to it choose **Set up billing**, link a billing account and add credit. New accounts pay in advance, usually from $5.
3. At <https://aistudio.google.com/spend> set a **monthly spend cap** for the project.
4. At <https://aistudio.google.com/billing> decide about **auto-reload**. Without it, all AI features stop when the
   credit reaches $0. Credit expires after 12 months.
5. At <https://aistudio.google.com/api-keys> choose **Create API key** in that project. Check that the project is shown
   as paid. A new key can need a minute before it works. Google refuses old keys without restrictions.
6. Put it into `.env` as `GEMINI_API_KEY`, and in Render under **Environment** of the web service. Never commit it.

The key takes its billing and limits from its project. Paying raises limits but does not remove them: requests and
tokens per minute, requests per day and spending are still limited for each project. Higher tiers come with more
paid in total. Your current limits are at <https://aistudio.google.com/rate-limit>. More keys of one project give no more quota.

In the free tier Google may use prompts to improve its products. In the paid tier it does not. Do not send real
patients' data through a project without billing.

## When a request fails

| Cause | `code` in the answer | Status |
| --- | --- | --- |
| Quota exceeded | `AI_LIMIT_REACHED` | 429 |
| Billing not enabled, no credit, spending cap | `AI_BILLING` | 503 |
| Invalid key, or a key without permission | `AI_KEY_INVALID` | 503 |
| No key set | `AI_NOT_CONFIGURED` | 503 |
| Model not available | `AI_MODEL_UNAVAILABLE` | 503 |
| Google not reachable | `AI_NETWORK` | 503 |
| No answer in time | `AI_TIMEOUT` | 503 |
| Outage at Google | `AI_UNAVAILABLE` | 503 |
| Refused or unreadable | `AI_FAILED` | 500 |

- The message is in the language of the request. `retryAfter` is there only when Google gave a waiting time.
- Each signed-in user can make at most five Gemini requests per India calendar day. Requests are serialized per user,
  and every provider attempt counts, including a failed one. The server never retries a Gemini request.
- Assistant speech only makes a separate Gemini request when a patient presses "Read aloud" on an answer.
- AI answers aim for 150–200 words when the explanation needs it, stay shorter when that is enough, and are capped at 200 words and 1,536 output tokens. Long plans may therefore contain fewer details.
- One try takes at most `GEMINI_REQUEST_TIMEOUT_MS`, and three times that for photos of symptoms, reports, prescriptions and diet plans.
- The chat keeps a message that failed, with buttons to send or edit it. It is gone when the page is closed.

## Watching usage and cost

**AI usage** in the admin console (`GET /api/admin/ai-usage?days=1|7|30|90`, Super Admin only) shows requests, failures
with their reasons, tokens, models, response time and an estimated cost. A repeated request counts twice.

A record holds the time, request id, model, tokens, duration, cost and error codes. It never holds a patient, a
question, an answer, a key or Google's error text.

The cost is an estimate from the prices in `server/gemini/pricing.ts`. When Google changes a price, add a line there
with its start date. A model without a price is shown as "Not known". The real bill is at
<https://aistudio.google.com/spend> and <https://console.cloud.google.com/billing>.
