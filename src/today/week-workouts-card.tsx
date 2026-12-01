import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card, type CardProps } from '@/components/ui/card';
import { IconTile } from '@/components/ui/icon-tile';
import { Text } from '@/components/ui/text';
import { isoWeekday, useDurationFormat, useWeekdayFormat } from '@/i18n/dates';
import { MuscleTile } from '@/exercises/muscle-tile';
import { useTrainedMuscles } from '@/exercises/trained-muscles';
import { durationMinutes, type LogSummary } from '@/history/history';
import { useNumberFormat, weightInUnit } from '@/i18n/units';
import { useTheme } from '@/theme';
import { useWorkoutName } from '@/workouts/format';
import type { WeekSchedule } from '@/workouts/week-schedule';
import { openLog } from '@/workouts/open';
import { useWorkoutUnit } from '@/sets/workout-unit';

type WeekWorkoutsCardProps = {
  entering?: CardProps['entering'];
  /** The workouts finished in the week, in the order they started. */
  logs: LogSummary[];
  schedule: WeekSchedule;
};

/** The side of a workout's tile of muscles. */
const TILE = 46;

/**
 * A past week's workouts (ADR 0046): each one finished, with the muscles it trained (#304), its
 * length, the weight lifted and its day, which opens it, and under them the ones missed. The
 * muscles are those of the exercises the workout had when it started.
 */
export function WeekWorkoutsCard({ entering, logs, schedule }: WeekWorkoutsCardProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const { format } = useNumberFormat();
  const unit = useWorkoutUnit();
  const workoutName = useWorkoutName();
  const duration = useDurationFormat();
  const weekdayName = useWeekdayFormat('short');
  const longWeekday = useWeekdayFormat();
  const musclesOf = useTrainedMuscles();
  const missed = schedule.days.flatMap((day) =>
    day.workouts
      .filter((workout) => workout.status === 'missed')
      .map((workout) => ({ weekday: day.weekday, session: workout.session })),
  );

  return (
    <Card entering={entering} style={{ gap: spacing.sm }}>
      <View style={styles.header}>
        <Text variant="headline" accessibilityRole="header" style={styles.flex}>
          {t('today.pastWeek.workouts.title')}
        </Text>
        {schedule.planned > 0 ? (
          <Text variant="captionStrong" color="textMuted">
            {t('today.pastWeek.workouts.count', { done: schedule.done, count: schedule.planned })}
          </Text>
        ) : null}
      </View>
      {logs.length === 0 && missed.length === 0 ? (
        <Text variant="caption" color="textMuted">
          {t('today.pastWeek.workouts.none')}
        </Text>
      ) : null}
      <View>
        {logs.map((log, index) => (
          <Pressable
            key={log.id}
            accessibilityRole="button"
            accessibilityHint={t('today.pastWeek.workouts.open')}
            onPress={() => openLog(log.id)}
            style={({ pressed }) => [
              styles.row,
              {
                gap: spacing.md,
                borderTopWidth: index > 0 ? 1 : 0,
                borderTopColor: colors.border,
                opacity: pressed ? 0.6 : 1,
              },
            ]}
          >
            <MuscleTile
              {...musclesOf(log.plannedExerciseIds ?? [])}
              size={TILE}
              fallback={<IconTile name="dumbbell" size={TILE} />}
            />
            <View style={styles.flex}>
              <Text variant="label" numberOfLines={1}>
                {workoutName(log)}
              </Text>
              <Text variant="caption" color="textMuted" numberOfLines={1}>
                {[
                  duration(durationMinutes(log)),
                  ...(log.kilograms > 0
                    ? [`${format(Math.round(weightInUnit(unit, log.kilograms)))} ${unit}`]
                    : []),
                ].join(' · ')}
              </Text>
            </View>
            <Text variant="captionStrong" color="textMuted">
              {weekdayName(isoWeekday(log.startedAt))}
            </Text>
          </Pressable>
        ))}
      </View>
      {missed.map(({ weekday, session }) => (
        <Text key={`${weekday}-${session.workoutId}`} variant="caption" color="textMuted">
          {t('today.pastWeek.workouts.missed', {
            day: longWeekday(weekday),
            workout: workoutName(session),
          })}
        </Text>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  flex: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
  },
});
