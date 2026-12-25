import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Caption } from './caption';

/** A group of a screen, under a small upper-case heading, such as a section of Settings. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <Caption accessibilityRole="header">{title}</Caption>
      {children}
    </View>
  );
}
