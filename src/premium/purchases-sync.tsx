import { useEffect } from 'react';

import { reportError } from '@/lib/reporting';
import { useUserId } from '@/providers/session-provider';

import { identifyCustomer } from './revenuecat';

/**
 * Keeps RevenueCat's customer the signed-in user, guest or account, so that what they buy is
 * theirs (ADR 0200, ADR 0201). A guest's id stays theirs when they create an account.
 */
export function PurchasesSync() {
  const userId = useUserId();
  useEffect(() => {
    if (!userId) return;
    identifyCustomer(userId).catch((error: unknown) =>
      reportError('Could not identify the RevenueCat customer', error),
    );
  }, [userId]);
  return null;
}
