// The work of send-profile-removal (#970, ADR 0240): deletes a removed photo from Storage, and
// emails the owner what was removed from their profile, why, and how to object, in the language
// the account was made in (Digital Services Act, Art. 17).
import { isObject } from '../_shared/json.ts';
import type { Send } from '../_shared/email.ts';
import { PROFILE_PHOTOS_BUCKET } from '../_shared/profile_photos.ts';
import { readJson } from '../_shared/request.ts';
import { siteLocale } from '../_shared/site.ts';
import { storedUser } from '../_shared/stored_user.ts';
import { type Client, logError } from '../_shared/supabase.ts';
import { removalEmail } from './email.ts';

export type ProfileRemovalContext = {
  /** A client with the service role, which reads the removal and the owner, and deletes the photo. */
  admin: Client;
  send: Send;
};

export async function handleProfileRemoval(
  req: Request,
  { admin, send }: ProfileRemovalContext,
): Promise<Response> {
  if (req.method !== 'POST') {
    return Response.json({ error: 'method_not_allowed' }, { status: 405 });
  }
  const body = await readJson(req, 1024);
  const removalId = isObject(body) ? body.removalId : undefined;
  if (typeof removalId !== 'number' || !Number.isInteger(removalId)) {
    return Response.json({ error: 'invalid_request' }, { status: 400 });
  }
  const { data: removal, error } = await admin
    .from('profile_removals')
    .select('*')
    .eq('id', removalId)
    .maybeSingle();
  if (error) {
    logError('Reading the profile removal failed', error);
    return Response.json({ error: 'unavailable' }, { status: 503 });
  }
  // Gone with the account meanwhile: nothing to delete, nobody to tell.
  if (!removal) return Response.json({ sent: false });
  if (removal.photo_path) {
    const { error: removeError } = await admin.storage
      .from(PROFILE_PHOTOS_BUCKET)
      .remove([removal.photo_path]);
    // The profile shows it no more; support deletes it by hand from the logged path. The owner
    // is told anyway, as nothing calls again.
    if (removeError) {
      logError('Deleting the removed photo failed', removeError, { path: removal.photo_path });
    }
  }
  const user = await storedUser(admin, removal.user_id);
  if (!user) return Response.json({ error: 'unavailable' }, { status: 503 });
  if (user.gone || !user.email) return Response.json({ sent: false });
  try {
    await send(
      removalEmail(
        { parts: removal.parts, reason: removal.reason, note: removal.note },
        siteLocale(user.locale),
        user.email,
      ),
    );
  } catch (cause) {
    logError('Sending the profile removal email failed', cause);
    return Response.json({ error: 'unavailable' }, { status: 503 });
  }
  return Response.json({ sent: true });
}
