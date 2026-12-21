import type { ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { useTheme } from '@/theme';

import { Radio } from './radio';

type RadioRowProps = {
  checked: boolean;
  onPress: () => void;
  /** What the row offers, before its mark. */
  children: ReactNode;
};

/**
 * A choice among several in a `radiogroup`: a bordered row, outlined and filled once checked, with
 * its mark at the end. For screen readers it is the radio, with its checked state.
 */
export function RadioRow({ checked, onPress, children }: RadioRowProps) {
  const { colors, radii, spacing } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked }}
      onPress={onPress}
      style={[
        styles.row,
        {
          gap: spacing.md,
          padding: spacing.md,
          borderRadius: radii.lg,
          borderWidth: 2,
          borderColor: checked ? colors.primary : colors.border,
          backgroundColor: checked ? colors.selected : colors.surface,
        },
      ]}
    >
      {children}
      <Radio checked={checked} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
