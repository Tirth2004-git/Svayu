# Email through Brevo

Svayu sends five kinds of email. No SMS provider is used.

| Email | When |
| --- | --- |
| Registration code | Someone creates an account. The account is made only after the code is entered |
| Verification code | A patient with an older account verifies the address on the profile page |
| Password reset | "Forgot your password?" The link works once, for 30 minutes |
| Family invitation | The owner invites someone. It holds a link and no code, because a code would expire before most people read it |
| Family code | An invited person asks for a code to join or sign in |

## Set up

1. In Brevo, verify a sender. Your own domain with DKIM and DMARC arrives most reliably. Gmail or Yahoo addresses as sender often land in spam.
2. Create a key under **SMTP & API, API keys**. It starts with `xkeysib-`. The SMTP key (`xsmtpsib-`) does not work here.
3. If Brevo limits the key to known IP addresses, add the server's address.
4. Switch off click tracking for transactional emails if your account allows it. Otherwise the password reset link first goes through Brevo.
5. Fill in `.env` and restart:

```
EMAIL_PROVIDER=brevo
BREVO_API_KEY=
EMAIL_FROM=Svayu <hello@example.com>
APP_URL=https://your-app.example
```

With `EMAIL_PROVIDER=brevo`, nobody can register while the key is missing or refused. Verification is never skipped. In production the server does not start with an incomplete setup. With `EMAIL_PROVIDER` empty, accounts are made without a code and stay "not verified".

## Rules

| Rule | Value |
| --- | --- |
| A code works for | 5 minutes, once |
| Wrong tries for one code | 5, also when they arrive together |
| Wait before another email | 60 seconds, for each address |
| Registration emails for one address | 8 an hour |
| Reset emails for one address | 5 an hour |
| Family messages for one address | 5 an hour; 20 invitations a day for each owner |
| All emails | 300 a day (UTC), Brevo's free plan. Change with `EMAIL_DAILY_LIMIT` |

- Codes are stored as salted scrypt hashes. A waiting registration is encrypted and deleted after 30 minutes.
- When Brevo refuses the key or the credits are used up, Svayu does not ask it again for 5 minutes.
- An email is never repeated automatically, because that could send it twice.
- Reset and family code requests answer the same for known and unknown addresses. A failed delivery there appears only in the server log.
- Logs hold `email_failed` with Brevo's status and short code, or `email_daily_limit_reached`. Never an address, code or key.

## API

| Endpoint | Answer |
| --- | --- |
| `POST /api/auth/register` | 202 `{verificationRequired, registrationId, email, resendInSeconds}`. No account and no session yet |
| `POST /api/auth/register/verify` `{email, registrationId, code}` | 201 with the session |
| `POST /api/auth/register/resend` `{email, registrationId}` | A new code; the old one stops working |
| `POST /api/family/members/invite` | Takes `email`. `phone` still works for the older SMS way |
| `POST /api/family/members/:id/resend-invite` | Sends the invitation again |
| `POST /api/family/otp/send`, `/otp/verify` | Take `email` in place of `phone` |

A waiting time is answered with 429 and `retryAfter` in seconds.

## Known limits

- The emails are in English only.
- The family limits are kept in memory and start again with the server. The registration, verification and reset waiting times are kept in MongoDB.
- Family members who joined by phone before must be invited again by email.
- Two servers share the daily count, but not the family limits.
