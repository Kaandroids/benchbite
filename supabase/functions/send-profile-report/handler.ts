// The work of send-profile-report (#970, ADR 0240): emails support a report of a profile, with the
// profile as it was reported and its photo attached, and how to remove what breaks the rules.
import { toBase64 } from '../_shared/base64_bytes.ts';
import { SUPPORT_ADDRESS } from '../_shared/contact.ts';
import type { Attachment, Email, Send } from '../_shared/email.ts';
import { escape } from '../_shared/account_email.ts';
import { isObject } from '../_shared/json.ts';
import { readJson } from '../_shared/request.ts';
import { type Client, logError } from '../_shared/supabase.ts';

export type ProfileReportContext = {
  /** A client with the service role, which reads the report and the photo. */
  admin: Client;
  send: Send;
};

export type ProfileReport = {
  id: number;
  user_id: string | null;
  reported_id: string;
  reason: 'photo' | 'text' | 'impersonation' | 'spam' | 'other';
  name: string | null;
  username: string | null;
  about: string | null;
  photo_path: string | null;
  created_at: string;
};

const REASONS: Record<ProfileReport['reason'], string> = {
  photo: 'Offensive photo',
  text: 'Offensive name or about text',
  impersonation: 'Pretends to be someone else',
  spam: 'Spam or advertising',
  other: 'Something else',
};

export async function handleProfileReport(
  req: Request,
  { admin, send }: ProfileReportContext,
): Promise<Response> {
  if (req.method !== 'POST') {
    return Response.json({ error: 'method_not_allowed' }, { status: 405 });
  }
  const body = await readJson(req, 1024);
  const reportId = isObject(body) ? body.reportId : undefined;
  if (typeof reportId !== 'number' || !Number.isInteger(reportId)) {
    return Response.json({ error: 'invalid_request' }, { status: 400 });
  }
  const { data: report, error } = await admin
    .from('profile_reports')
    .select('*')
    .eq('id', reportId)
    .maybeSingle();
  if (error) {
    logError('Reading the profile report failed', error);
    return Response.json({ error: 'unavailable' }, { status: 503 });
  }
  // Gone with the reported account meanwhile: nothing to review.
  if (!report) return Response.json({ sent: false });
  const photo = report.photo_path ? await photoOf(admin, report.photo_path) : undefined;
  try {
    await send(reportEmail(report, photo));
  } catch (cause) {
    logError('Sending the profile report failed', cause);
    return Response.json({ error: 'unavailable' }, { status: 503 });
  }
  return Response.json({ sent: true });
}

/** The reported photo, if Storage still has it; the email goes without it otherwise. */
async function photoOf(admin: Client, path: string): Promise<Attachment | undefined> {
  const { data, error } = await admin.storage.from('profile-photos').download(path);
  if (error || !data) {
    logError('Reading the reported photo failed', error);
    return undefined;
  }
  return {
    filename: 'photo.jpg',
    contentType: 'image/jpeg',
    content: toBase64(new Uint8Array(await data.arrayBuffer())),
  };
}

/** The email support gets: what was reported, the profile as it was, and how to remove it. */
export function reportEmail(report: ProfileReport, photo?: Attachment): Email {
  const facts = [
    `Reason: ${REASONS[report.reason]}`,
    `Name: ${report.name ?? '—'}`,
    `Username: ${report.username ? `@${report.username}` : '—'}`,
    `About: ${report.about ?? '—'}`,
    `Photo: ${report.photo_path ? (photo ? 'attached' : 'no longer in Storage') : 'none'}`,
    `Reported account: ${report.reported_id}`,
    `Reported by: ${report.user_id ?? 'a deleted account'}`,
    `Report: ${report.id}, ${report.created_at}`,
  ];
  const remove = [
    'To remove what breaks the rules, run in the SQL editor, with the parts to remove (photo, about, name, username), the reason, and a note to the owner if you like:',
    `select public.remove_profile_content('${report.reported_id}', array['${report.reason === 'photo' ? 'photo' : 'about'}'], '${report.reason}', null);`,
    'The owner is emailed what was removed and why. To suspend the account, ban it in Authentication (docs/deployment.md, Moderating profiles).',
  ];
  return {
    to: SUPPORT_ADDRESS,
    subject: `[Profile report] ${REASONS[report.reason]}${report.username ? ` · @${report.username}` : ''}`,
    text: [...facts, '—', ...remove].join('\n\n'),
    ...(photo ? { attachments: [photo] } : {}),
    html: `<div style="font-family: sans-serif; font-size: 15px; line-height: 1.5">
  <p style="white-space: pre-wrap">${facts.map(escape).join('<br>')}</p>
  <hr>
  <p style="color: #676a72">${escape(remove[0]!)}</p>
  <pre>${escape(remove[1]!)}</pre>
  <p style="color: #676a72">${escape(remove[2]!)}</p>
</div>`,
  };
}
