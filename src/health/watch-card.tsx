import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { IconTile } from '@/components/ui/icon-tile';
import { RoundIconButton } from '@/components/ui/round-icon-button';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

import { FigureRow, useFigureFormat, type Figure } from './figure-row';
import { HeartRateChart } from './heart-rate-chart';
import { SavedToHealthLine } from './saved-to-health';
import { useSourceThrough, useStoreName } from './use-store-name';
import type { SavedToHealth } from './workout-write';

type WatchCardProps = {
  averageBpm: number | null;
  maxBpm: number | null;
  /** The calories, when no other figure on the screen shows them. */
  activeKcal?: number | null;
  source: string | null;
  /** The heart rate over the workout's time, drawn under the figures when it was kept. */
  chart?: Omit<ComponentProps<typeof HeartRateChart>, 'average' | 'max'> | null;
  /** The calories shown were estimated from the heart rate, as the watch measured none. */
  kcalEstimated?: boolean;
  /** Where the workout is in the store, while workouts are saved to it (ADR 0105). */
  saved?: SavedToHealth | null;
  /** Opens the chart large (#835), from a button beside the title or a tap on the chart. */
  onExpand?: () => void;
};

/** What the watch measured during a workout (#85): its heart rate, and its calories where asked. */
export function WatchCard({
  averageBpm,
  maxBpm,
  activeKcal,
  source,
  chart,
  kcalEstimated = false,
  saved = null,
  onExpand,
}: WatchCardProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const figure = useFigureFormat();
  const figures: Figure[] = [
    ...(averageBpm !== null && maxBpm !== null
      ? [
          { value: figure.bpm(averageBpm), label: t('health.watch.averageBpm') },
          { value: figure.bpm(maxBpm), label: t('health.watch.maxBpm') },
        ]
      : []),
    ...(activeKcal != null
      ? [{ value: figure.kcal(activeKcal), label: t('health.watch.kcal') }]
      : []),
  ];
  const through = useSourceThrough()(source);
  return (
    <Card style={{ gap: spacing.md }}>
      <View style={[styles.row, { gap: spacing.md }]}>
        <IconTile name="heart" size={36} color="snack" background="snackBackground" />
        <Text variant="headline" style={styles.flex}>
          {t('health.watch.title')}
        </Text>
        {chart && onExpand ? (
          <RoundIconButton
            icon="expand"
            color="text"
            background="track"
            size={36}
            label={t('health.heartRate.open')}
            onPress={onExpand}
          />
        ) : null}
      </View>
      <FigureRow figures={figures} />
      {chart && averageBpm !== null && maxBpm !== null ? (
        onExpand ? (
          // The whole chart opens it too: the button alone is a small target.
          <Pressable onPress={onExpand} accessible={false}>
            <HeartRateChart {...chart} average={averageBpm} max={maxBpm} />
          </Pressable>
        ) : (
          <HeartRateChart {...chart} average={averageBpm} max={maxBpm} />
        )
      ) : null}
      {through || kcalEstimated ? (
        <View style={{ gap: spacing.xs }}>
          {through ? (
            <Text variant="caption" color="textMuted">
              {through}
            </Text>
          ) : null}
          {kcalEstimated ? (
            <Text variant="caption" color="textMuted">
              {t('health.watch.kcalEstimated')}
            </Text>
          ) : null}
        </View>
      ) : null}
      {saved ? (
        <View style={{ paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border }}>
          <SavedToHealthLine saved={saved} />
        </View>
      ) : null}
    </Card>
  );
}

/** A finished workout whose watch data has not reached the health store yet. */
export function WaitingCard() {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const store = useStoreName();
  if (!store) return null;
  return (
    <Card style={[styles.row, { gap: spacing.md }]}>
      <IconTile name="heart" size={36} color="snack" background="snackBackground" />
      <View style={[styles.flex, { gap: spacing.xs }]}>
        <Text variant="label">{t('health.watch.waitingTitle')}</Text>
        <Text variant="caption" color="textMuted">
          {t('health.watch.waitingBody', { store })}
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  flex: {
    flex: 1,
  },
});
