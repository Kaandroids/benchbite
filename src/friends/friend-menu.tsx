import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { closeThen, Sheet, SheetTitle } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

type FriendMenuProps = {
  name: string;
  /** Opens what this friend sees. */
  onSharing: () => void;
  onRemove: () => void;
  onBlock: () => void;
  /** Opens the report sheet. */
  onReport: () => void;
  onClose: () => void;
};

/** What can be done with a friend: remove, block or report them (screen 12). */
export function FriendMenu({
  name,
  onSharing,
  onRemove,
  onBlock,
  onReport,
  onClose,
}: FriendMenuProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const then = (action: () => void) => () => {
    action();
    onClose();
  };
  return (
    <Sheet onClose={onClose}>
      <SheetTitle>{name}</SheetTitle>
      <View style={{ gap: spacing.md }}>
        <Button label={t('friends.menu.sharing')} onPress={closeThen(onClose, onSharing)} />
        <Button label={t('friends.menu.remove')} variant="secondary" onPress={then(onRemove)} />
        <Button label={t('friends.menu.block')} variant="danger" onPress={then(onBlock)} />
        <Button
          label={t('friends.menu.report')}
          variant="secondary"
          onPress={closeThen(onClose, onReport)}
        />
        <Text variant="caption" color="textMuted">
          {t('friends.menu.notTold')}
        </Text>
        <Button label={t('friends.menu.cancel')} variant="ghost" onPress={onClose} />
      </View>
    </Sheet>
  );
}
