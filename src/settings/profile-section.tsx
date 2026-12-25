import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useDisplayName } from '@/profile/display-name';
import { ProfileAvatar } from '@/profile/profile-avatar';
import { useProfilePhotoUrl, useSocialProfile } from '@/profile/social-profile';
import { useTheme } from '@/theme';

const AVATAR_SIZE = 52;

/** The user's photo, name and username in a row, which opens Edit profile (#973). */
export function ProfileSection() {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const name = useDisplayName().data ?? null;
  const social = useSocialProfile().data;
  const photoUrl = useProfilePhotoUrl(social?.photoPath ?? null);
  const username = social?.username ?? null;
  const line = username ? t('profile.row.withUsername', { username }) : t('profile.row.edit');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name ?? t('profile.row.noName'), line].join(', ')}
      accessibilityHint={t('profile.row.hint')}
      onPress={() => router.push('/profile')}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      <Card style={[styles.row, { gap: spacing.md }]}>
        <ProfileAvatar uri={photoUrl} name={name} size={AVATAR_SIZE} />
        <View style={styles.text}>
          <Text variant="label" numberOfLines={1}>
            {name ?? t('profile.row.noName')}
          </Text>
          <Text variant="caption" color="textMuted" numberOfLines={1}>
            {line}
          </Text>
        </View>
        <Icon name="forward" size={18} color="textMuted" />
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  text: {
    flex: 1,
  },
});
