import { useTranslation } from 'react-i18next';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { Card, CardDivider } from '@/components/ui/card';
import { RoundIconButton } from '@/components/ui/round-icon-button';
import { Text } from '@/components/ui/text';
import type { LoggedSet } from '@/history/history';
import { useNumberFormat } from '@/i18n/units';
import { useTheme, type ColorTokens } from '@/theme';
import { workoutLength } from '@/workouts/format';

import { FigureRow } from './figure-row';
import { HeartRateTimeline, type TimelineBand, type TimelineLane } from './heart-rate-timeline';
import { useMaxHeartRate } from './max-heart-rate';
import { SAMPLE_SECONDS } from './samples';
import { exerciseLanes, setBands } from './set-bands';
import { heartRateZones, type ZoneNumber } from './zones';

/** Each zone's colour: calm blue to red, apart in lightness too, as the app's other tokens are. */
const ZONE_COLORS: Record<ZoneNumber, keyof ColorTokens> = {
  1: 'info',
  2: 'protein',
  3: 'carbs',
  4: 'lunch',
  5: 'danger',
};

/** How long after an exercise's last set its heart rate still counts as the exercise's. */
const AFTER_EXERCISE_SECONDS = 60;

type HeartRateScreenProps = {
  onClose: () => void;
  /** The workout's name and day, under the title. */
  subtitle: string;
  samples: readonly (number | null)[];
  average: number;
  max: number;
  startedAt: Date;
  finishedAt: Date;
  sets: readonly LoggedSet[];
  /** An exercise's name, by its id. */
  nameOf: (exerciseId: string) => string;
  /** A set's values, short, as "80 × 7". */
  valuesOf: (set: LoggedSet) => string;
};

/**
 * A finished workout's heart rate large, as a modal over its screen (#835, ADR 0209): the chart
 * with its sets by name, the time in each heart rate zone, and each exercise's heart rate.
 */
export function HeartRateScreen({
  onClose,
  subtitle,
  samples,
  average,
  max,
  startedAt,
  finishedAt,
  sets,
  nameOf,
  valuesOf,
}: HeartRateScreenProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const { format } = useNumberFormat();
  const maxHeartRate = useMaxHeartRate();

  const placed = setBands(sets, startedAt);
  const lanes = exerciseLanes(placed);
  const bands: TimelineBand[] = placed.map(({ set, number, start, end }) => ({
    start,
    end,
    label: t('health.heartRate.set', { number }),
    title: t('health.heartRate.setTitle', { exercise: nameOf(set.exerciseId), number }),
    detail: valuesOf(set),
  }));
  const timelineLanes: TimelineLane[] = lanes.map(({ exerciseId, start, end }) => ({
    start,
    end,
    name: nameOf(exerciseId),
  }));
  const seconds = Math.round((finishedAt.getTime() - startedAt.getTime()) / 1000);

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {/* Gestures in a modal need a root of their own on Android, and a safe area on iOS. */}
      <GestureHandlerRootView style={styles.flex}>
        <SafeAreaProvider>
          <SafeAreaView
            edges={['bottom']}
            style={[styles.flex, { backgroundColor: colors.background }]}
          >
            <View
              style={[
                styles.header,
                { gap: spacing.md, padding: spacing.lg, paddingTop: spacing.xl },
              ]}
            >
              <View style={styles.flex}>
                <Text variant="title" accessibilityRole="header">
                  {t('health.heartRate.title')}
                </Text>
                <Text variant="caption" color="textMuted">
                  {subtitle}
                </Text>
              </View>
              <RoundIconButton
                icon="close"
                color="text"
                background="track"
                size={36}
                label={t('common.close')}
                onPress={onClose}
              />
            </View>
            <ScrollView
              contentContainerStyle={{
                gap: spacing.md,
                paddingHorizontal: spacing.lg,
                paddingBottom: spacing.xxl,
              }}
            >
              <Card>
                <FigureRow
                  figures={[
                    { value: format(Math.round(average)), label: t('health.heartRate.average') },
                    { value: format(Math.round(max)), label: t('health.heartRate.highest') },
                    { value: workoutLength(seconds), label: t('health.heartRate.duration') },
                  ]}
                />
              </Card>

              <Card style={{ paddingHorizontal: 0, gap: spacing.sm }}>
                <Legend sets={bands.length > 0} />
                <HeartRateTimeline
                  samples={samples}
                  average={average}
                  max={max}
                  startedAt={startedAt}
                  finishedAt={finishedAt}
                  bands={bands}
                  lanes={timelineLanes}
                />
                <Text variant="caption" color="textMuted" style={{ paddingHorizontal: spacing.lg }}>
                  {bands.length > 0 ? t('health.heartRate.hintSets') : t('health.heartRate.hint')}
                </Text>
              </Card>

              {maxHeartRate.data ? (
                <Zones
                  samples={samples}
                  max={maxHeartRate.data.bpm}
                  measured={maxHeartRate.data.measured}
                />
              ) : null}

              {lanes.length > 0 ? (
                <Card list>
                  <Text
                    variant="label"
                    accessibilityRole="header"
                    style={{ paddingTop: spacing.md, paddingBottom: spacing.xs }}
                  >
                    {t('health.heartRate.exercisesTitle')}
                  </Text>
                  {lanes.map((lane, index) => {
                    const inLane = samples.filter(
                      (sample, at): sample is number =>
                        sample !== null &&
                        at * SAMPLE_SECONDS >= lane.start &&
                        at * SAMPLE_SECONDS <= lane.end + AFTER_EXERCISE_SECONDS,
                    );
                    const count = placed.filter(
                      ({ set }) => set.exercisePosition === lane.exercisePosition,
                    ).length;
                    return (
                      <ExerciseRow
                        key={lane.exercisePosition}
                        first={index === 0}
                        name={nameOf(lane.exerciseId)}
                        sets={t('common.sets', { count })}
                        average={
                          inLane.length
                            ? Math.round(inLane.reduce((sum, bpm) => sum + bpm, 0) / inLane.length)
                            : null
                        }
                        highest={inLane.length ? Math.round(Math.max(...inLane)) : null}
                      />
                    );
                  })}
                </Card>
              ) : null}
            </ScrollView>
          </SafeAreaView>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** What the chart's marks stand for. */
function Legend({ sets }: { sets: boolean }) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  return (
    <View
      style={[styles.row, { gap: spacing.lg, paddingHorizontal: spacing.lg }]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <View style={[styles.row, { gap: spacing.xs + 2 }]}>
        <View style={[styles.dash, { borderColor: colors.textMuted }]} />
        <Text variant="captionStrong" color="textMuted">
          {t('health.heartRate.legendAverage')}
        </Text>
      </View>
      <View style={[styles.row, { gap: spacing.xs + 2 }]}>
        <View style={[styles.dot, { backgroundColor: colors.snack }]} />
        <Text variant="captionStrong" color="textMuted">
          {t('health.heartRate.legendHighest')}
        </Text>
      </View>
      {sets ? (
        <View style={[styles.row, { gap: spacing.xs + 2 }]}>
          <View style={[styles.swatch, { backgroundColor: colors.track }]} />
          <Text variant="captionStrong" color="textMuted">
            {t('health.heartRate.legendSet')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** The time spent in each heart rate zone, from zone 5 down, each bar against the longest. */
function Zones({
  samples,
  max,
  measured,
}: {
  samples: readonly (number | null)[];
  max: number;
  measured: boolean;
}) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const { format } = useNumberFormat();
  const zones = heartRateZones(samples, max);
  const longest = Math.max(1, ...zones.map((zone) => zone.seconds));
  return (
    <Card>
      <View style={{ gap: spacing.xs / 2 }}>
        <Text variant="label" accessibilityRole="header">
          {t('health.heartRate.zonesTitle')}
        </Text>
        <Text variant="caption" color="textMuted">
          {measured
            ? t('health.heartRate.zonesMeasured', { max: format(max) })
            : t('health.heartRate.zonesEstimated', { max: format(max) })}
        </Text>
      </View>
      {zones.map((zone) => {
        const range =
          zone.to === null ? `${format(zone.from)}+` : `${format(zone.from)}–${format(zone.to)}`;
        const count = Math.round(zone.seconds / 60);
        const minutes = format(count);
        return (
          <View
            key={zone.zone}
            accessible
            accessibilityLabel={t('health.heartRate.zoneLabel', { zone: zone.zone, range, count })}
            style={[styles.row, { gap: spacing.md }]}
          >
            <View style={styles.zoneName}>
              <Text variant="captionStrong">{t('health.heartRate.zone', { zone: zone.zone })}</Text>
              <Text variant="caption" color="textMuted">
                {range}
              </Text>
            </View>
            <View style={[styles.flex, styles.bar, { backgroundColor: colors.track }]}>
              <View
                style={[
                  styles.bar,
                  {
                    width: `${(zone.seconds / longest) * 100}%`,
                    backgroundColor: colors[ZONE_COLORS[zone.zone]],
                  },
                ]}
              />
            </View>
            <Text variant="captionStrong" align="right" style={styles.zoneTime}>
              {t('health.heartRate.zoneMinutes', { minutes })}
            </Text>
          </View>
        );
      })}
    </Card>
  );
}

/** An exercise's average and highest heart rate, over its sets and the minute after its last. */
function ExerciseRow({
  first,
  name,
  sets,
  average,
  highest,
}: {
  first: boolean;
  name: string;
  sets: string;
  average: number | null;
  highest: number | null;
}) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const { format } = useNumberFormat();
  const shown = (bpm: number | null) => (bpm === null ? '–' : format(bpm));
  return (
    <>
      {first ? null : <CardDivider />}
      <View
        accessible
        accessibilityLabel={t('health.heartRate.exerciseLabel', {
          exercise: name,
          sets,
          average: shown(average),
          highest: shown(highest),
        })}
        style={[styles.row, { gap: spacing.md, paddingVertical: spacing.md }]}
      >
        <View style={styles.flex}>
          <Text variant="label" numberOfLines={1}>
            {name}
          </Text>
          <Text variant="caption" color="textMuted">
            {sets}
          </Text>
        </View>
        <View style={styles.figure}>
          <Text variant="label">{shown(average)}</Text>
          <Text variant="caption" color="textMuted">
            {t('health.heartRate.exerciseAverage')}
          </Text>
        </View>
        <View style={styles.figure}>
          <Text variant="label" color="snack">
            {shown(highest)}
          </Text>
          <Text variant="caption" color="textMuted">
            {t('health.heartRate.exerciseHighest')}
          </Text>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dash: {
    width: 16,
    borderTopWidth: 2,
    borderStyle: 'dashed',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  swatch: {
    width: 10,
    height: 10,
    borderRadius: 3,
  },
  zoneName: {
    width: 64,
  },
  bar: {
    height: 10,
    borderRadius: 5,
  },
  zoneTime: {
    width: 52,
  },
  figure: {
    width: 56,
    alignItems: 'flex-end',
  },
});
