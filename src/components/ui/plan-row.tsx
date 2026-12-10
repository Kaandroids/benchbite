import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { IconName } from '@/components/ui/icon';
import { IconTile } from '@/components/ui/icon-tile';
import { RoundIconButton } from '@/components/ui/round-icon-button';
import { Text } from '@/components/ui/text';
import { fonts, useTheme, type ColorTokens } from '@/theme';

export type PlanRowProps = {
  icon: IconName;
  /** Shown in place of the icon, such as the muscles of today's workout. */
  figure?: ReactNode;
  /** The colour of the icons and the caption; the icon and the round button sit on `background`. */
  color: keyof ColorTokens;
  background: keyof ColorTokens;
  /** The line above the title, such as the day a workout was missed on. */
  caption: string;
  title: string;
  /** Under the title, such as the workout's size. */
  children: ReactNode;
  /** The icon of the round button at the end of the row. */
  actionIcon: IconName;
  /** What screen readers call the button. */
  actionLabel: string;
  onAction: () => void;
  /** Dims the round button and stops it, as while its action runs. */
  disabled?: boolean;
};

/**
 * A compact card row: an icon, the caption, the title and what goes under it, and a round button
 * at the end (#333). The cards of the plan on Today share it, such as a missed workout and
 * today's, and so does the ask to read a kind from the health store.
 */
export function PlanRow({
  icon,
  figure,
  color,
  background,
  caption,
  title,
  children,
  actionIcon,
  actionLabel,
  onAction,
  disabled = false,
}: PlanRowProps) {
  const { spacing } = useTheme();
  return (
    <View style={[styles.row, { gap: spacing.md }]}>
      {figure ?? <IconTile name={icon} color={color} background={background} />}
      <View style={styles.text}>
        <Text variant="caption" color={color} style={styles.caption}>
          {caption}
        </Text>
        <Text variant="headline" numberOfLines={1}>
          {title}
        </Text>
        {children}
      </View>
      <RoundIconButton
        icon={actionIcon}
        color={color}
        background={background}
        size={44}
        label={actionLabel}
        onPress={onAction}
        disabled={disabled}
      />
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
    gap: 2,
  },
  caption: {
    fontFamily: fonts.bold,
  },
});
