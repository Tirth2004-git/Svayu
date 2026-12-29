/** The emails Svayu sends. No pictures or outside fonts, so opening one contacts nobody. No health details. */
export interface EmailContent {
  subject: string;
  html: string;
  text: string;
  /** Groups emails in Brevo's statistics. */
  tag: string;
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** A name typed by a user goes to someone else's inbox, so it must not be able to carry a link or a message. */
export const safeName = (name: string) =>
  name
    .replace(/[^\p{L}\p{M}\p{N} .'-]/gu, ' ')
    .replace(/\.(?=\S)/g, '. ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);

interface Parts {
  subject: string;
  tag: string;
  title: string;
  paragraphs: string[];
  code?: string;
  button?: { label: string; url: string };
  after: string[];
}

function build({ subject, tag, title, paragraphs, code, button, after }: Parts): EmailContent {
  const p = (text: string, style = 'font-size:16px;color:#112217') =>
    `<p style="margin:0 0 16px;line-height:1.5;${style}">${escapeHtml(text)}</p>`;
  const middle = [
    code &&
      `<p style="margin:0 0 20px;padding:16px;background:#f0fdf4;border:1px solid #bbe5c8;border-radius:12px;text-align:center;font-size:32px;font-weight:700;letter-spacing:8px;color:#0e3a20">${escapeHtml(code)}</p>`,
    button &&
      `<p style="margin:0 0 20px"><a href="${escapeHtml(button.url)}" style="display:inline-block;padding:14px 28px;background:#15803d;border-radius:12px;color:#ffffff;font-size:16px;font-weight:700;text-decoration:none">${escapeHtml(button.label)}</a></p>` +
        `<p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:#4b6353;word-break:break-all">If the button does not work, copy this address into your browser:<br>${escapeHtml(button.url)}</p>`,
  ];
  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f6faf7">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6faf7"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #dce6df;border-radius:16px;font-family:Arial,Helvetica,sans-serif">
<tr><td style="padding:20px 28px;background:#15803d;border-radius:16px 16px 0 0;font-size:22px;font-weight:700;color:#ffffff">Svayu</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#0e3a20">${escapeHtml(title)}</h1>
${paragraphs.map((text) => p(text)).join('\n')}
${middle.filter(Boolean).join('\n')}
${after.map((text) => p(text, 'font-size:14px;color:#4b6353')).join('\n')}
</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #dce6df;font-size:12px;line-height:1.5;color:#4b6353">Svayu sent this automatic email about your account or invitation. In a medical emergency in India, call 108.</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
  const text = [title, ...paragraphs, code, button && `${button.label}:\n${button.url}`, ...after, 'Svayu']
    .filter(Boolean)
    .join('\n\n');
  return { subject, html, text, tag };
}

const minutes = (ms: number) => Math.max(1, Math.round(ms / 60_000));
const KEEP_SECRET = 'Never give this code to anyone. Svayu will never ask you for it.';

export const registrationEmail = (code: string, validMs: number) =>
  build({
    subject: 'Your Svayu registration code',
    tag: 'registration-code',
    title: 'Finish creating your account',
    paragraphs: ['Enter this code in Svayu to confirm your email address:'],
    code,
    after: [`The code works for ${minutes(validMs)} minutes. ${KEEP_SECRET}`, 'If you did not try to create a Svayu account, ignore this email. No account is made without the code.'],
  });

export const verificationEmail = (code: string, validMs: number) =>
  build({
    subject: 'Verify your email address for Svayu',
    tag: 'account-verification',
    title: 'Verify your email address',
    paragraphs: ['Enter this code in your Svayu profile:'],
    code,
    after: [`The code works for ${minutes(validMs)} minutes. ${KEEP_SECRET}`, 'If you did not ask for this, ignore this email.'],
  });

export const resetEmail = (url: string, validMs: number) =>
  build({
    subject: 'Reset your Svayu password',
    tag: 'password-reset',
    title: 'Choose a new password',
    paragraphs: [`Open this link within ${minutes(validMs)} minutes to choose a new password. It works once.`],
    button: { label: 'Choose a new password', url },
    after: ['If you did not ask for this, ignore this email. Your password stays the same.'],
  });

export const invitationEmail = (inviter: string, url: string) =>
  build({
    subject: 'You are invited to a family on Svayu',
    tag: 'family-invitation',
    title: 'You have a family invitation',
    paragraphs: [
      `${safeName(inviter) || 'A Svayu user'} invited you to join their family on Svayu, an app for medicine reminders and family care.`,
      'Open Svayu, enter this email address and ask for a code. You then choose what you want to share.',
    ],
    button: { label: 'Open the invitation', url },
    after: ['Accept only if you know this person. If you do not, ignore this email and nothing is shared.'],
  });

export const familyCodeEmail = (code: string, validMs: number) =>
  build({
    subject: 'Your Svayu family code',
    tag: 'family-code',
    title: 'Your family sign-in code',
    paragraphs: ['Enter this code in Svayu to open your family page:'],
    code,
    after: [`The code works for ${minutes(validMs)} minutes. ${KEEP_SECRET}`, 'If you did not ask for this, ignore this email.'],
  });
