import { Pressable, StyleSheet } from 'react-native';

import { useTheme } from '@/theme';

import { listDivider } from './card';
import { Icon, type IconName } from './icon';
import { Text } from './text';

type LinkRowProps = {
  label: string;
  /** Whether it is the first row of its list card, which has no line above it. */
  first?: boolean;
  /** `link` for a page outside the app, `forward` for a screen in it. */
  icon: Extract<IconName, 'link' | 'forward'>;
  /** What pressing the row does, for screen readers. */
  hint?: string;
  onPress: () => void;
};

/** A row of a list card that only leads somewhere: a page on the web, or a screen of the app. */
export function LinkRow({ label, first = false, icon, hint, onPress }: LinkRowProps) {
  const { colors, spacing } = useTheme();
  return (
    <Pressable
      accessibilityRole={icon === 'link' ? 'link' : 'button'}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { gap: spacing.md, paddingVertical: spacing.md, opacity: pressed ? 0.6 : 1 },
        listDivider(first, colors.border),
      ]}
    >
      <Text variant="label" style={styles.label}>
        {label}
      </Text>
      <Icon name={icon} size={18} color="textMuted" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  label: {
    flex: 1,
  },
});
