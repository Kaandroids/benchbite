import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TextLink } from '@/components/ui/text-link';
import { useTheme } from '@/theme';

type DisconnectSheetProps = {
  /** The assistant's name, as its client gave it. */
  name: string;
  /** Disconnects it; the sheet waits while it does. */
  onDisconnect: () => void;
  disconnecting: boolean;
  failed: boolean;
  onClose: () => void;
};

/**
 * Asks once more before an assistant is disconnected (#849): it reads and changes nothing more,
 * what it logged stays in Benchbite, and the chats stay in the assistant.
 */
export function DisconnectSheet({
  name,
  onDisconnect,
  disconnecting,
  failed,
  onClose,
}: DisconnectSheetProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  return (
    <Sheet onClose={disconnecting ? () => {} : onClose}>
      <View style={{ gap: spacing.sm }}>
        <SheetTitle>{t('settings.assistants.disconnectTitle', { name })}</SheetTitle>
        <Text color="textMuted">{t('settings.assistants.disconnectBody', { name })}</Text>
      </View>
      <View style={{ gap: spacing.sm }}>
        <View style={[styles.line, { gap: spacing.sm }]}>
          <Icon name="check" size={18} color="success" />
          <Text style={styles.flex}>{t('settings.assistants.stays')}</Text>
        </View>
        <View style={[styles.line, { gap: spacing.sm }]}>
          <Icon name="info" size={18} color="textMuted" />
          <Text style={styles.flex}>{t('settings.assistants.chats', { name })}</Text>
        </View>
      </View>
      {failed ? (
        <Text variant="caption" color="danger" align="center" accessibilityLiveRegion="polite">
          {t('settings.assistants.failed')}
        </Text>
      ) : null}
      <Button
        label={t('settings.assistants.disconnect')}
        variant="danger"
        loading={disconnecting}
        onPress={onDisconnect}
      />
      <TextLink
        label={t('editor.cancel')}
        tone="muted"
        size="regular"
        disabled={disconnecting}
        onPress={onClose}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  flex: {
    flex: 1,
  },
});
