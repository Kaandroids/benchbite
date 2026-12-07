import { useEffect } from 'react';
import { AppState } from 'react-native';

import { reportError } from '@/lib/reporting';
import { useUserId } from '@/providers/session-provider';

import { identifyCustomer } from './revenuecat';

/**
 * Keeps RevenueCat's customer the signed-in user, guest or account, so that what they buy is
 * theirs (ADR 0200, ADR 0201). A guest's id stays theirs when they create an account. Made again
 * whenever the app comes to the foreground, in case it failed before, as offline.
 */
export function PurchasesSync() {
  const userId = useUserId();
  useEffect(() => {
    if (!userId) return;
    const identify = () =>
      identifyCustomer(userId).catch((error: unknown) =>
        reportError('Could not identify the RevenueCat customer', error),
      );
    void identify();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void identify();
    });
    return () => subscription.remove();
  }, [userId]);
  return null;
}
