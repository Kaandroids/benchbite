import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { ProfileAvatar } from '@/profile/profile-avatar';
import { useProfilePhotoUrl } from '@/profile/social-profile';
import { useTheme } from '@/theme';

import { friendName } from './friends';

type FriendRowProps = {
  name: string | null;
  username?: string | null;
  photoPath?: string | null;
  /** The line under the name after the username, such as what the user may do. */
  detail?: string;
  /** Buttons at the end of the row. */
  end?: ReactNode;
  /** Opens what can be done with the user; none for a row of buttons alone. */
  onPress?: () => void;
  /** Read for the row as a whole when it can be pressed. */
  hint?: string;
};

/** A user in a list: photo or initials, name, and "@username · detail". */
export function FriendRow({
  name,
  username,
  photoPath,
  detail,
  end,
  onPress,
  hint,
}: FriendRowProps) {
  const { spacing } = useTheme();
  const photoUrl = useProfilePhotoUrl(photoPath ?? null);
  const title = friendName({ name, username });
  const line = [username && name ? `@${username}` : null, detail].filter(Boolean).join(' · ');
  const body = (
    <>
      <ProfileAvatar uri={photoUrl} name={name ?? username ?? null} size={44} />
      <View style={styles.text}>
        <Text variant="label" numberOfLines={1}>
          {title}
        </Text>
        {line ? (
          <Text variant="caption" color="textMuted" numberOfLines={1}>
            {line}
          </Text>
        ) : null}
      </View>
    </>
  );
  return (
    <View style={[styles.row, { gap: spacing.md, paddingVertical: spacing.sm }]}>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={[title, line].filter(Boolean).join(', ')}
          accessibilityHint={hint}
          onPress={onPress}
          style={({ pressed }) => [
            styles.row,
            styles.text,
            { gap: spacing.md, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          {body}
        </Pressable>
      ) : (
        <View style={[styles.row, styles.text, { gap: spacing.md }]}>{body}</View>
      )}
      {end}
    </View>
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
