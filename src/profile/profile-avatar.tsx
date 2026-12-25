import { Image, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { fonts, useTheme } from '@/theme';

type ProfileAvatarProps = {
  /** The photo to show, as a URL or a local URI; none while there is none or it loads. */
  uri: string | null;
  /** The name whose initials stand in for a missing photo. */
  name: string | null;
  size: number;
};

/** The first letters of up to two words of a name, upper case. */
export function initialsOf(name: string | null): string {
  return (name ?? '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...word][0] ?? '')
    .join('')
    .toLocaleUpperCase();
}

/** A user's photo in a circle, or their initials, or a figure when they gave no name either. */
export function ProfileAvatar({ uri, name, size }: ProfileAvatarProps) {
  const { colors } = useTheme();
  const initials = initialsOf(name);
  const circle = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.avatar, circle, { backgroundColor: colors.track }]}
    >
      {uri ? (
        <Image source={{ uri }} style={circle} />
      ) : initials ? (
        <Text
          color="textMuted"
          style={{ fontFamily: fonts.extraBold, fontSize: size * 0.36, lineHeight: size * 0.44 }}
        >
          {initials}
        </Text>
      ) : (
        <Icon name="account" color="textMuted" size={size * 0.5} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
