// Deleting a user and all that is theirs (#134, ADR 0087), from the app or from the website's link
// (ADR 0094). The user's rows go with the user through their foreign keys, and the photos of their
// chats through the queue of ADR 0063. Their exercise and profile photos (ADR 0236), their export (ADR 0169) and their
// customer at RevenueCat (ADR 0204) go first: if that fails nothing else has changed and the
// deletion is tried again. Once the user is gone nothing could name those files, and a call to
// RevenueCat that failed would leave the customer for good.
import { EXPORTS_BUCKET } from './data_export_zip.ts';
import { EXERCISE_PHOTOS_BUCKET } from './exercise_photos.ts';
import { PROFILE_PHOTOS_BUCKET } from './profile_photos.ts';
import type { RemoveCustomer } from './revenuecat_customer.ts';
import { emptyFolder } from './storage.ts';
import { type Client, logError } from './supabase.ts';

/**
 * Deletes the user, with a client of the service role; false when it could not, and nothing went.
 * `removeCustomer` removes them from RevenueCat; none where no key is set.
 */
export async function deleteUser(
  admin: Client,
  userId: string,
  removeCustomer: RemoveCustomer | undefined,
): Promise<boolean> {
  try {
    await emptyFolder(admin, EXERCISE_PHOTOS_BUCKET, userId);
    await emptyFolder(admin, PROFILE_PHOTOS_BUCKET, userId);
    // The export of the user's data, which holds it all (ADR 0169).
    await emptyFolder(admin, EXPORTS_BUCKET, userId);
  } catch (cause) {
    logError('Removing the files of a user being deleted failed', cause);
    return false;
  }
  try {
    await removeCustomer?.(userId);
  } catch (cause) {
    logError('Removing the RevenueCat customer of a user being deleted failed', cause);
    return false;
  }

  const { error } = await admin.auth.admin.deleteUser(userId);
  // Already gone, as when an earlier try's answer was lost: what was asked for is done.
  if (error && error.status !== 404) {
    logError('Deleting a user failed', error);
    return false;
  }
  // Once more, for a photo another device uploaded in between. The user is gone, so this can only
  // be logged.
  try {
    await emptyFolder(admin, EXERCISE_PHOTOS_BUCKET, userId);
    await emptyFolder(admin, PROFILE_PHOTOS_BUCKET, userId);
    await emptyFolder(admin, EXPORTS_BUCKET, userId);
  } catch (cause) {
    logError('Removing the files of a deleted user failed', cause);
  }
  return true;
}
