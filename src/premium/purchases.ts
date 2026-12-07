import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Platform } from 'react-native';

import { reportError } from '@/lib/reporting';
import { useUserId } from '@/providers/session-provider';

import { STORE_OFFER_KEY } from './prices';
import { reloadAfterPlanChange } from './reload';
import { purchasesKey, restore } from './revenuecat';
import { STORE_NAME } from './store';

/** That nothing was found to restore, named as the store names its accounts. */
const NOTHING_FOUND =
  Platform.OS === 'ios' ? 'premium.restored.noneApple' : 'premium.restored.noneGoogle';

/**
 * Restores the store's purchases to the signed-in account and says how it went (#434): premium
 * back, nothing found, or that the store could not be asked. A subscription another account had
 * moves to this one (ADR 0203). `onRestored` runs once premium is back. Where the purchases are
 * off, as on Android for now, it says that they open soon.
 */
export function useRestore(onRestored?: () => void) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const userId = useUserId();
  const [restoring, setRestoring] = useState(false);

  const run = async () => {
    if (!purchasesKey() || !userId) {
      Alert.alert(t('premium.soon.title'), t('premium.soon.message'));
      return;
    }
    if (restoring) return;
    setRestoring(true);
    try {
      const bought = await restore(userId);
      void reloadAfterPlanChange(queryClient);
      void queryClient.invalidateQueries({ queryKey: STORE_OFFER_KEY });
      if (bought) {
        Alert.alert(
          t('premium.restored.title'),
          t('premium.restored.message', { store: STORE_NAME }),
        );
        onRestored?.();
      } else {
        Alert.alert(t('premium.restored.noneTitle'), t(NOTHING_FOUND));
      }
    } catch (error) {
      reportError('Restoring purchases failed', error);
      Alert.alert(t('premium.restored.failedTitle'), t('premium.restored.failedMessage'));
    } finally {
      setRestoring(false);
    }
  };
  return { restore: run, restoring };
}
