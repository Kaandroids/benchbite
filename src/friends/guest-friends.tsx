import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { MessageView } from '@/components/ui/message-view';
import { useTheme } from '@/theme';

/** For a guest: friends need an account, and the way to make one (screen 4). */
export function GuestFriends({ onCreateAccount }: { onCreateAccount: () => void }) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.xl }}>
      <MessageView
        icon="account"
        title={t('friends.guest.title')}
        message={t('friends.guest.message')}
      />
      <Button label={t('friends.guest.create')} onPress={onCreateAccount} />
    </View>
  );
}
