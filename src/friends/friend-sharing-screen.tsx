import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { allLoaded, LoadState } from '@/components/load-state';
import { Card } from '@/components/ui/card';
import { Note } from '@/components/ui/note';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextLink } from '@/components/ui/text-link';
import { Toast } from '@/components/ui/toast';
import { useTheme } from '@/theme';

import { friendName, useFriendsOverview } from './friends';
import { SCOPES, sharedWith, useMySharing } from './sharing';
import { ScopeRow, useSharingChanger } from './sharing-controls';

type FriendSharingScreenProps = {
  friendId: string;
  onBack: () => void;
};

/**
 * What one friend sees (#966, screen 14): each scope as the default has it, until the user changes
 * it here for this friend alone, and the way back to the default.
 */
export function FriendSharingScreen({ friendId, onBack }: FriendSharingScreenProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const sharing = useMySharing();
  const overview = useFriendsOverview();
  const [toast, setToast] = useState<string | null>(null);
  const changer = useSharingChanger(() => setToast(t('common.saveFailed')));

  if (!allLoaded([sharing, overview]) || !sharing.data || !overview.data) {
    return (
      <Screen onBack={onBack} title={t('friends.sharing.title')}>
        <LoadState queries={[sharing, overview]} />
      </Screen>
    );
  }
  const card = overview.data.friends.find((friend) => friend.userId === friendId);
  if (!card) {
    // No longer a friend, as removed meanwhile.
    return (
      <Screen onBack={onBack} title={t('friends.sharing.title')}>
        <Text color="textMuted">{t('friends.sharing.gone')}</Text>
      </Screen>
    );
  }
  const data = sharing.data;
  const exceptions = data.friends.find((friend) => friend.userId === friendId)?.exceptions ?? {};
  const hasExceptions = Object.keys(exceptions).length > 0;

  return (
    <>
      <Screen onBack={onBack} title={friendName(card)} subtitle={t('friends.sharing.title')}>
        <View style={{ gap: spacing.lg }}>
          <Text color="textMuted">{t('friends.sharing.intro')}</Text>
          <Card list>
            <View style={{ paddingHorizontal: spacing.md }}>
              {SCOPES.map(({ scope, under }, index) => {
                const own = exceptions[scope];
                const shared = sharedWith(data, friendId, scope);
                return (
                  <ScopeRow
                    key={scope}
                    scope={scope}
                    first={index === 0}
                    value={shared}
                    disabled={under !== undefined && !sharedWith(data, friendId, under)}
                    line={
                      own === undefined
                        ? t(
                            data.defaults.includes(scope)
                              ? 'friends.sharing.defaultOn'
                              : 'friends.sharing.defaultOff',
                          )
                        : t('friends.sharing.justThisFriend')
                    }
                    onChange={(next) =>
                      changer.run({ kind: 'exception', friendId, scope, shared: next })
                    }
                  />
                );
              })}
            </View>
          </Card>
          {hasExceptions ? (
            <TextLink
              label={t('friends.sharing.reset')}
              tone="muted"
              onPress={() => changer.run({ kind: 'reset', friendId })}
            />
          ) : null}
          <Note tone="info">{t('friends.sharing.healthNote')}</Note>
        </View>
      </Screen>
      {changer.sheet}
      {toast ? <Toast message={toast} onHide={() => setToast(null)} /> : null}
    </>
  );
}
