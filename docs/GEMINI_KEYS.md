# Gemini keys and failover

```
routes -> server/ai.ts (prompts, answer shapes)
            -> gemini/service.ts    askGemini(): one key after another
                 -> gemini/config.ts      reads the keys and settings
                 -> gemini/keyHealth.ts   state of each key, in MongoDB (ai_key_states)
                 -> gemini/failures.ts    sorts errors, sets cooldowns
                 -> ai_failures           each failed try, for 30 days
```

Nothing else may call the Gemini SDK.

## One request

One key at a time, each key at most once, and nothing in parallel. The first answer is returned at once and no other key
is asked. After a failure that another key can solve, the **same** request goes to the next key without a wait. Keys in
a cooldown are skipped. The next request starts at the key after the last one used, on all servers together.

Answers arrive whole, not as a stream, so a change of key can never repeat half an answer.

## What happens after a failure

| Failure | Key | Same request |
| --- | --- | --- |
| 429 without a named quota | `RATE_LIMITED`, 15 s to 10 min | Tries the next key |
| 429 for a project, daily or paid quota | Unchanged. The model is paused for the quota group, 30 s to 1 h | Stops |
| 500, 502, 503, 504, lost connection, timeout | `TEMPORARILY_UNAVAILABLE`, 1 s to 1 min | Tries the next key |
| 401, or an invalid key | `INVALID` until the key is replaced. A restart lets one request check it | Tries the next key |
| 403 | `DISABLED`, tried again after 1 to 6 h | Stops |
| Billing or a suspended project | Unchanged. The model is paused, 15 min to 1 h | Stops |
| Any other 4xx | Unchanged | Stops |

- Cooldowns double with each failure in a row, with some chance added. A longer `Retry-After` from Google wins.
- After a rate limit, a refused key or three failures in a row, the end of a cooldown lets **one** request try. The
  others follow only when it worked.
- One request ends after twice `GEMINI_REQUEST_TIMEOUT_MS`, even when keys are left. This matters only when Google does
  not answer at all. Photos, reports and weekly plans get three times the timeout in total.
- State is kept for each key and model, so a limit on speech does not stop the symptom assistant.
- Servers share the state through MongoDB. A key is chosen and marked in one atomic step.

## Quotas belong to a project

Google counts Gemini quotas per project, not per key. Keys of one project help when a key is deleted, restricted or
invalid, but not when the quota is used up. The app does not change keys to get around such a limit. For more quota,
raise the project's tier.

Most of Google's 429 answers name a project quota, so they stop the request. Google does not say which project a key
belongs to. If the keys belong to different projects, name them in `GEMINI_QUOTA_GROUPS`, such as `1,2,3;4,5,6`. Then a
limit pauses only the keys of its own project. Without it, all keys count as one group.

## Watching it

`GET /api/admin/ai-health` (admin only) gives the number of configured, eligible and unavailable keys for each model and
the recent reasons for failures. The log has one `ai_attempt` line for each try, with an alias such as `KEY_2`.
`ai_failures` keeps the failed ones: request id, time, key alias, HTTP status, Google's code, category, a message in our
own words and whether the next key was tried. Google's own text is left out because it can quote a patient. Keys,
questions and answers are never logged. The database holds a hash of each key.
