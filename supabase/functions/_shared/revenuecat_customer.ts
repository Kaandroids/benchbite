// RevenueCat's API about one customer: read by the webhook (ADR 0200), and removed with the user
// (ADR 0204), as the privacy policy says, since RevenueCat knows every user who opened the plans,
// guests too (ADR 0201).

/**
 * A request to RevenueCat's API (v1) about the customer `appUserId`, with the project's secret key,
 * as the webhook reads customers (ADR 0200) and deletion removes them (ADR 0204).
 */
export function subscriberRequest(
  secretKey: string,
  appUserId: string,
  method: 'GET' | 'DELETE' = 'GET',
): Promise<Response> {
  return fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(appUserId)}`, {
    method,
    headers: { Authorization: `Bearer ${secretKey}` },
    signal: AbortSignal.timeout(15_000),
  });
}

/** Removes the customer whose app user id is `userId`; throws when RevenueCat did not. */
export type RemoveCustomer = (userId: string) => Promise<void>;

/**
 * Removes customers through RevenueCat's API with the project's secret key, `REVENUECAT_SECRET_KEY`;
 * none without it, as locally, where there is no customer to remove. A customer RevenueCat does
 * not know counts as removed.
 */
export function customerRemover(secretKey: string | undefined): RemoveCustomer | undefined {
  if (!secretKey) return undefined;
  return async (userId) => {
    const response = await subscriberRequest(secretKey, userId, 'DELETE');
    await response.body?.cancel();
    if (!response.ok && response.status !== 404) {
      throw new Error(`RevenueCat answered ${response.status}`);
    }
  };
}
