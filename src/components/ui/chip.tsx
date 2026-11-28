import { Pressable, StyleSheet } from 'react-native';

import { useTheme } from '@/theme';

import { Icon } from './icon';
import { Text } from './text';

type ChipProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  /** What screen readers say instead of the label, when the label alone is too short. */
  accessibilityLabel?: string;
  /**
   * How a selected chip looks: tinted orange, or for a plain choice in a form, outlined in the
   * text's colour with a check, so that orange stays for what the brand marks.
   */
  tone?: 'primary' | 'neutral';
};

/**
 * A rounded choice among several, such as a filter. A selected chip is tinted with an orange
 * border, like a selected card, or in the neutral tone outlined with a check.
 */
export function Chip({
  label,
  selected,
  onPress,
  disabled = false,
  accessibilityLabel,
  tone = 'primary',
}: ChipProps) {
  const { colors, radii, spacing } = useTheme();
  const neutral = tone === 'neutral';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.chip,
        {
          borderRadius: radii.full,
          borderColor: selected ? (neutral ? colors.text : colors.primaryButton) : colors.border,
          backgroundColor: selected && !neutral ? colors.selected : colors.surface,
          gap: spacing.xs,
          opacity: disabled ? 0.4 : 1,
        },
      ]}
    >
      {selected && neutral ? <Icon name="check" size={14} color="text" /> : null}
      <Text variant="captionStrong" color={selected && !neutral ? 'primaryText' : 'text'}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    height: 40,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
});
