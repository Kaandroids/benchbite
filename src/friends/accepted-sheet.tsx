import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { LoadState } from '@/components/load-state';
import { Button } from '@/components/ui/button';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

import { SCOPES, useMySharing } from './sharing';

type AcceptedSheetProps = {
  name: string;
  onChange: () => void;
  onClose: () => void;
};

/**
 * After accepting a request (screen 8): the new friend, and what they see from the user, their
 * default, with the way to change it for this friend.
 */
export function AcceptedSheet({ name, onChange, onClose }: AcceptedSheetProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const sharing = useMySharing();
  const defaults = sharing.data?.defaults;
  return (
    <Sheet onClose={onClose}>
      <View style={{ gap: spacing.xs }}>
        <SheetTitle>{name}</SheetTitle>
        <Text color="textMuted">{t('friends.accepted.title')}</Text>
      </View>
      <View style={{ gap: spacing.sm }}>
        <Text variant="label">{t('friends.accepted.sees')}</Text>
        <Text variant="caption" color="textMuted">
          {t('friends.accepted.yourDefault')}
        </Text>
        {defaults === undefined ? (
          <LoadState queries={[sharing]} />
        ) : (
          SCOPES.filter(({ under }) => under === undefined).map(({ scope }) => (
            <View key={scope} style={styles.row}>
              <Text style={styles.flex}>{t(`friends.scopes.${scope}.title`)}</Text>
              <Text variant="bodyStrong" color="textMuted">
                {t(defaults.includes(scope) ? 'friends.accepted.on' : 'friends.accepted.off')}
              </Text>
            </View>
          ))
        )}
      </View>
      <View style={{ gap: spacing.md }}>
        <Button label={t('friends.accepted.done')} onPress={onClose} />
        <Button label={t('friends.accepted.change')} variant="secondary" onPress={onChange} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  flex: {
    flex: 1,
  },
});
