import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { LoadState } from '@/components/load-state';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { RoundIconButton } from '@/components/ui/round-icon-button';
import { Section } from '@/components/ui/section';
import { TextLink } from '@/components/ui/text-link';
import { useTheme } from '@/theme';

import { FriendRow } from './friend-row';
import { useFriendAction, useFriendsOverview, type FriendCard } from './friends';

/** The requests sent to the user, to accept or decline, and the way to those the user sent; on Add friends and the Friends screen. */
export function Requests({
  onDone,
  onAccepted,
  onOpenFriends,
}: {
  onDone: (message: string) => void;
  /** Called with the friend just added. */
  onAccepted: (card: FriendCard) => void;
  onOpenFriends: () => void;
}) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const overview = useFriendsOverview();
  const accept = useFriendAction('accept');
  const decline = useFriendAction('decline');
  const busy = accept.isPending || decline.isPending;
  const failed = () => onDone(t('common.saveFailed'));

  if (overview.data === undefined) {
    return <LoadState queries={[overview]} />;
  }
  const { received, sent } = overview.data;
  return (
    <View style={{ gap: spacing.sm }}>
      {received.length > 0 ? (
        <Section title={t('friends.requests.title', { count: received.length })}>
          <Card list>
            <View style={{ paddingHorizontal: spacing.md }}>
              {received.map((card) => (
                <FriendRow
                  key={card.userId}
                  name={card.name}
                  username={card.username}
                  photoPath={card.photoPath}
                  detail={t('friends.requests.detail')}
                  end={
                    <View style={[styles.row, { gap: spacing.sm }]}>
                      <RoundIconButton
                        icon="close"
                        color="text"
                        background="surface"
                        bordered
                        label={t('friends.requests.decline')}
                        disabled={busy}
                        onPress={() => decline.mutate(card.userId, { onError: failed })}
                      />
                      <Button
                        label={t('friends.requests.accept')}
                        size="small"
                        loading={accept.isPending && accept.variables === card.userId}
                        disabled={busy}
                        onPress={() =>
                          accept.mutate(card.userId, {
                            // A request gone meanwhile adds no one; the list drops it.
                            onSuccess: (added) => {
                              if (added) onAccepted(card);
                            },
                            onError: failed,
                          })
                        }
                      />
                    </View>
                  }
                />
              ))}
            </View>
          </Card>
        </Section>
      ) : null}
      {sent.length > 0 ? (
        <TextLink
          label={t('friends.requests.sent', { count: sent.length })}
          tone="muted"
          align="start"
          onPress={onOpenFriends}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
