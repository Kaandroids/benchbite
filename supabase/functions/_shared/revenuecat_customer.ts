// Removing a user's customer from RevenueCat when the user is deleted (ADR 0204), as the privacy
// policy says: RevenueCat knows every user who opened the plans, guests too (ADR 0201).

/** An environment variable; none where reading them is not allowed, as in the tests. */
function readEnv(name: string): string | undefined {
  try {
    return Deno.env.get(name);
  } catch {
    return undefined;
  }
}

/** Removes the customer whose app user id is `userId`; throws when RevenueCat did not. */
export type RemoveCustomer = (userId: string) => Promise<void>;

/**
 * Removes customers through RevenueCat's API with `REVENUECAT_SECRET_KEY`; none without the key,
 * as locally and in the tests, where there is no customer to remove. A customer RevenueCat does not
 * know counts as removed.
 */
export function customerRemover(
  env: (name: string) => string | undefined = readEnv,
): RemoveCustomer | undefined {
  const secretKey = env('REVENUECAT_SECRET_KEY');
  if (!secretKey) return undefined;
  return async (userId) => {
    const response = await fetch(
      `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${secretKey}` },
        signal: AbortSignal.timeout(15_000),
      },
    );
    await response.body?.cancel();
    if (!response.ok && response.status !== 404) {
      throw new Error(`RevenueCat answered ${response.status}`);
    }
  };
}
