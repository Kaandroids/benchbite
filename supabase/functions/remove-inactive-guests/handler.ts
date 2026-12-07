// The work of remove-inactive-guests (#535, ADR 0131), apart from signing in, so that it can be
// tested with a stand-in for the database, storage and auth. It deletes the guests inactive for 90
// days as deleting an account does, a batch at a time, until none are left or its time is up. A
// guest that fails is left for a later run, and a guest who came back since they were found is
// left alone.
import { deleteUser } from '../_shared/delete_user.ts';
import type { RemoveCustomer } from '../_shared/revenuecat_customer.ts';

import { type Client, logError } from '../_shared/supabase.ts';

/** Guests asked for at a time. */
export const BATCH_SIZE = 20;

/** No batch starts after this: a run has to end well within the scheduled call's 60 s timeout. */
export const TIME_BUDGET_MS = 40_000;

export type RemovalContext = {
  /** A client with the service role, which alone finds the guests and deletes them. */
  admin: Client;
  /** Removes the user's customer from RevenueCat (ADR 0204); none where no key is set. */
  removeCustomer?: RemoveCustomer;
  /** Milliseconds now, for the time budget. */
  now?: () => number;
};

export type RemovalResult = { removed: number; failed: number };

export async function handleRemovalRequest(
  req: Request,
  context: RemovalContext,
): Promise<Response> {
  if (req.method !== 'POST') {
    return Response.json({ error: 'method_not_allowed' }, { status: 405 });
  }
  const { admin, removeCustomer, now = Date.now } = context;
  const deadline = now() + TIME_BUDGET_MS;

  const result: RemovalResult = { removed: 0, failed: 0 };
  // Each batch is a new random pick, so it may hold guests this run already tried.
  const tried = new Set<string>();
  while (now() < deadline) {
    const { data: guests, error } = await admin.rpc('inactive_guests', { p_limit: BATCH_SIZE });
    if (error) {
      logError('Finding inactive guests failed', error);
      // What this run removed stays removed; the next run goes on.
      if (result.removed + result.failed > 0) break;
      return Response.json({ error: 'unavailable' }, { status: 503 });
    }

    let removed = 0;
    for (const guest of guests) {
      // Each guest may wait on RevenueCat (ADR 0204), so the budget holds within a batch too.
      if (now() >= deadline) break;
      if (tried.has(guest)) continue;
      tried.add(guest);
      const outcome = await removeGuest(admin, guest, removeCustomer);
      if (outcome === 'removed') removed++;
      else if (outcome === 'failed') result.failed++;
    }
    result.removed += removed;
    // A short batch was the last, and one with none removed holds only guests that failed or came
    // back, which the next run finds again if they are still inactive.
    if (guests.length < BATCH_SIZE || removed === 0) break;
  }
  return Response.json(result);
}

/** Deletes the guest unless they came back since they were found. */
async function removeGuest(
  admin: Client,
  guest: string,
  removeCustomer: RemoveCustomer | undefined,
): Promise<'removed' | 'failed' | 'returned'> {
  const { data: inactive, error } = await admin.rpc('guest_still_inactive', { p_user: guest });
  if (error) {
    logError('Checking an inactive guest failed', error);
    return 'failed';
  }
  if (!inactive) return 'returned';
  // deleteUser logs why it failed.
  return (await deleteUser(admin, guest, removeCustomer)) ? 'removed' : 'failed';
}
