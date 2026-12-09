// The work of send-auth-email (#740, ADR 0179): Supabase Auth's Send Email Hook. Auth hands it each
// email with a code, signed, instead of sending it by SMTP; the hook counts it against five a day per
// account and per recipient, and sends it in the user's language, or refuses it.
import { Webhook } from 'standardwebhooks';

import { TOO_MANY_EMAILS } from '../_shared/account_refusals.ts';
import { type AuthCodeKind, authCodeEmail } from '../_shared/auth_templates.ts';
import type { Email, Send } from '../_shared/email.ts';
import { isObject } from '../_shared/json.ts';
import { readBody } from '../_shared/request.ts';
import { siteLocale } from '../_shared/site.ts';
import { type Client, logError } from '../_shared/supabase.ts';
import { reportProblem } from '../_shared/reporting.ts';

export type AuthEmailContext = {
  /** A client with the service role, which counts the emails. */
  admin: Client;
  send: Send;
  /** The hook's secret, as Auth gives it: "v1,whsec_" and the key in base64. */
  secret: string | undefined;
};

/** Auth sends at most 20 KB; the rest is refused unread. */
const MAX_BODY = 32 * 1024;

/**
 * An answer Auth takes as a refusal, which it hands the app with this status and message. The
 * answer's own status stays 200: Auth takes a 429 or 5xx of the hook as its own failure and tells
 * the app only "unexpected_failure".
 */
function refuse(status: number, message: string): Response {
  return Response.json({ error: { http_code: status, message } }, { status: 200 });
}

/** What Auth asks to send: the user and the codes, as its Send Email Hook gives them. */
type Payload = {
  user: { id: string; email: string; newEmail: string; locale: unknown };
  action: string;
  token: string;
  tokenNew: string;
};

function payloadOf(body: unknown): Payload | undefined {
  if (!isObject(body) || !isObject(body.user) || !isObject(body.email_data)) return undefined;
  const { user, email_data: data } = body;
  if (typeof user.id !== 'string' || typeof data.email_action_type !== 'string') return undefined;
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  return {
    user: {
      id: user.id,
      email: text(user.email),
      newEmail: text(user.new_email),
      locale: isObject(user.user_metadata) ? user.user_metadata.locale : undefined,
    },
    action: data.email_action_type,
    token: text(data.token),
    tokenNew: text(data.token_new),
  };
}

/** The emails with one code, to the account's own address, and what each code is for. */
const TO_ACCOUNT = new Map<string, AuthCodeKind>([
  ['signup', 'account'],
  ['recovery', 'password'],
  // The code a password is saved with when the session is older than a day (ADR 0186).
  ['reauthentication', 'reauthentication'],
]);

/**
 * The emails a request of Auth sends: a sign-up's code, a reset's, or the code a password is saved
 * with, to the account's address; a new address's code to it, and with secure email changes
 * (`double_confirm_changes`) the current address's own code to that. Undefined for what the app
 * never asks for, which is refused.
 */
export function emailsOf(
  payload: Payload,
): { to: string; kind: AuthCodeKind; token: string }[] | undefined {
  const { user, action, token, tokenNew } = payload;
  const kind = TO_ACCOUNT.get(action);
  if (kind) {
    return user.email && token ? [{ to: user.email, kind, token }] : undefined;
  }
  switch (action) {
    case 'email_change': {
      // Both codes: `token` for the current address, `token_new` for the new one. A guest, who has
      // no address yet, gets one code, for the new address.
      if (user.email && token && user.newEmail && tokenNew) {
        return [
          { to: user.email, kind: 'account', token },
          { to: user.newEmail, kind: 'account', token: tokenNew },
        ];
      }
      const only = tokenNew || token;
      const to = user.newEmail || user.email;
      return to && only ? [{ to, kind: 'account', token: only }] : undefined;
    }
    default:
      return undefined;
  }
}

export async function handleAuthEmail(
  req: Request,
  { admin, send, secret }: AuthEmailContext,
): Promise<Response> {
  if (req.method !== 'POST') return refuse(405, 'method_not_allowed');
  if (!secret) {
    console.error('SEND_EMAIL_HOOK_SECRET is not set');
    reportProblem('SEND_EMAIL_HOOK_SECRET is not set');
    return refuse(500, 'unavailable');
  }
  const body = await readBody(req, MAX_BODY);
  if (body === undefined) return refuse(413, 'too_large');
  let parsed: unknown;
  try {
    parsed = new Webhook(secret.replace(/^v1,whsec_/, '')).verify(
      body,
      Object.fromEntries(req.headers),
    );
  } catch {
    return refuse(401, 'invalid_signature');
  }
  const payload = payloadOf(parsed);
  const emails = payload && emailsOf(payload);
  if (!payload || !emails) {
    console.error('An auth email of a kind the hook does not send', { action: payload?.action });
    reportProblem('An auth email of a kind the hook does not send');
    return refuse(400, 'unsupported_email');
  }
  const { data: counted, error } = await admin.rpc('count_auth_emails', {
    p_user_id: payload.user.id,
    p_addresses: emails.map((email) => email.to),
  });
  if (error) {
    logError('Counting the auth emails failed', error);
    return refuse(500, 'unavailable');
  }
  if (!counted) return refuse(429, TOO_MANY_EMAILS);
  const locale = siteLocale(payload.user.locale);
  const sent: Email[] = emails.map((email) =>
    authCodeEmail(email.kind, locale, email.to, email.token),
  );
  const results = await Promise.allSettled(sent.map(send));
  const failed = results.filter((result) => result.status === 'rejected');
  if (failed.length > 0) {
    logError('Sending an auth email failed', (failed[0] as PromiseRejectedResult).reason);
    // Not sent, so not counted: a mail service that is down should not use up the day's five. One
    // of two that did go out stays counted, as the counts cannot tell which address it was.
    if (failed.length === results.length) {
      const { error: takeBack } = await admin.rpc('take_back_auth_emails', { p_ids: counted });
      if (takeBack) logError('Taking back the count of unsent auth emails failed', takeBack);
    }
    return refuse(500, 'unavailable');
  }
  return Response.json({});
}
