// Sending an email from an Edge Function (ADR 0094). Edge Functions cannot use the usual SMTP
// ports, so the hosted project sends through Lettermint's HTTP API; locally, Mailpit takes it.

export type Email = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Where a reply goes, as a message from someone to support; none for the app's own emails. */
  replyTo?: string;
  /** Files sent with it, as a bug report's screenshot. */
  attachments?: Attachment[];
};

/** A file sent with an email: its name, its media type and its content as base64. */
export type Attachment = { filename: string; contentType: string; content: string };

export type Send = (email: Email) => Promise<void>;

const FROM = { name: 'Benchbite', address: 'no-reply@benchbite.com' };

/**
 * Sends through Lettermint with `LETTERMINT_API_TOKEN`, or through Mailpit at `MAILPIT_URL` when
 * only that is set, as locally. Fails when it has neither, or when the email is not accepted.
 */
export function emailSender(env: (name: string) => string | undefined = Deno.env.get): Send {
  const token = env('LETTERMINT_API_TOKEN');
  const mailpit = env('MAILPIT_URL');
  return ({ to, subject, html, text, replyTo, attachments = [] }) => {
    if (token) {
      return post(
        'https://api.lettermint.co/v1/send',
        { 'x-lettermint-token': token },
        {
          from: `${FROM.name} <${FROM.address}>`,
          to: [to],
          subject,
          html,
          text,
          ...(replyTo ? { reply_to: [replyTo] } : {}),
          ...(attachments.length
            ? {
                attachments: attachments.map(({ filename, contentType, content }) => ({
                  filename,
                  content_type: contentType,
                  content,
                })),
              }
            : {}),
        },
      );
    }
    if (mailpit) {
      return post(
        `${mailpit}/api/v1/send`,
        {},
        {
          From: { Email: FROM.address, Name: FROM.name },
          To: [{ Email: to }],
          Subject: subject,
          HTML: html,
          Text: text,
          ...(replyTo ? { ReplyTo: [{ Email: replyTo }] } : {}),
          ...(attachments.length
            ? {
                Attachments: attachments.map(({ filename, contentType, content }) => ({
                  Filename: filename,
                  ContentType: contentType,
                  Content: content,
                })),
              }
            : {}),
        },
      );
    }
    return Promise.reject(
      new Error('No way to send email: neither LETTERMINT_API_TOKEN nor MAILPIT_URL is set'),
    );
  };
}

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<void> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`Sending an email failed with ${response.status}`);
  }
  await response.body?.cancel();
}
