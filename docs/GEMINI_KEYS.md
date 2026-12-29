# Gemini keys and failover

```
routes -> server/ai.ts (prompts, answer shapes)
            -> gemini/service.ts    askGemini(): deadline, retries, choice of key
                 -> gemini/config.ts      reads the keys and settings
                 -> gemini/keyHealth.ts   state of each key, in MongoDB (ai_key_states)
                 -> gemini/failures.ts    sorts errors, sets cooldowns
```

Nothing else may call the Gemini SDK.

## What happens after a failure

| Failure | Key | Same request |
| --- | --- | --- |
| 429 without a named quota | `RATE_LIMITED`, 15 s to 10 min | Tries one other key. A second 429 counts as a shared limit |
| 429 for a project, daily or paid quota | Unchanged. The model is paused for all keys, 30 s to 1 h | Stops |
| 500, 502, 503, 504, lost connection, timeout | `TEMPORARILY_UNAVAILABLE`, 1 s to 1 min | Tries another key |
| 401, or an invalid key | `INVALID`, tried again after 1 to 6 h | Tries another key |
| 403 | `DISABLED`, tried again after 1 to 6 h | Tries another key |
| Billing or a suspended project | Unchanged. The model is paused, 15 min to 1 h | Stops |
| Any other 4xx | Unchanged | Stops |

- Cooldowns double with each failure in a row, with some chance added. A longer `Retry-After` from Google wins.
- After a rate limit, a refused key or three failures in a row, the end of a cooldown lets **one** request try. The
  others follow only when it worked.
- One request makes at most `GEMINI_MAX_RETRIES` + 1 tries and ends after twice `GEMINI_REQUEST_TIMEOUT_MS`. Photos,
  reports and weekly plans get three times the timeout in total.
- State is kept for each key and model, so a limit on speech does not stop the symptom assistant.
- Servers share the state through MongoDB. A key is chosen and marked in one atomic step.

## Quotas belong to a project

Google counts Gemini quotas per project, not per key. Keys of one project help when a key is deleted, restricted or
invalid, but not when the quota is used up. The app does not change keys to get around such a limit. For more quota,
raise the project's tier.

## Watching it

`GET /api/admin/ai-health` (admin only) gives the number of configured, eligible and unavailable keys for each model and
the recent reasons for failures. The log has one `ai_attempt` line for each try, with an alias such as `KEY_2`. Keys,
questions and answers are never logged. The database holds a hash of each key.
