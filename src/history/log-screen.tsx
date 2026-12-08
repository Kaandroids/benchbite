import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { allLoaded, LoadState } from '@/components/load-state';
import { Card } from '@/components/ui/card';
import { MessageView } from '@/components/ui/message-view';
import { PillButton } from '@/components/ui/pill-button';
import { Screen } from '@/components/ui/screen';
import { StatColumns } from '@/components/ui/stat-columns';
import { Text } from '@/components/ui/text';
import { ExerciseThumbnail } from '@/exercises/exercise-thumbnail';
import { HistoryButton } from '@/exercises/history-button';
import { InfoButton } from '@/exercises/info-button';
import { useExerciseLibrary, findExercise } from '@/exercises/library';
import { HeartRateScreen } from '@/health/heart-rate-screen';
import { SavedToHealthLine } from '@/health/saved-to-health';
import { WaitingCard, WatchCard } from '@/health/watch-card';
import { useAwaitingWatch } from '@/health/workout-health';
import { removeSavedWorkout, useSavedToHealth } from '@/health/workout-write';
import { useClockFormat } from '@/i18n/dates';
import { useNumberFormat } from '@/i18n/units';
import { shortSet, summarizeSets } from '@/sets/exercise-summary';
import { describeSet, setKindOf } from '@/sets/fields';
import { useSetWords } from '@/sets/set-words';
import { SetChips } from '@/sets/set-chips';
import type { SetValues } from '@/sets/values';
import { fonts, useTheme } from '@/theme';
import { useAlternativeName } from '@/workouts/alternatives';
import { useWorkoutName, workoutLength } from '@/workouts/format';
import { useWholeWeight } from '@/sets/workout-unit';

import { useTotalFormat } from './format';
import {
  byExercise,
  doneOf,
  kcalOf,
  useDeleteLog,
  useHeartRateSamples,
  useLoggedSets,
  useLogSummary,
} from './history';

// The width the buttons beside an exercise take, with the space before them.
const BUTTON_ROOM = 40;

/** One finished workout: when, how long and how hard, and every set that was done. */
export function LogScreen({ id }: { id: number }) {
  const { t, i18n } = useTranslation();
  const time = useClockFormat();
  const { colors, spacing } = useTheme();
  const words = useSetWords();
  const summary = useLogSummary(id);
  const sets = useLoggedSets(id);
  // Only a workout with a heart rate has samples to chart.
  const heartRate = useHeartRateSamples(id, summary.data?.heartRateMax != null);
  const library = useExerciseLibrary();
  const remove = useDeleteLog();
  const workoutName = useWorkoutName();
  const alternativeName = useAlternativeName();
  const { format } = useNumberFormat();
  const { unit, whole } = useWholeWeight();
  const formatTotal = useTotalFormat();
  const log = summary.data;
  const waitingForWatch = useAwaitingWatch(log);
  const saved = useSavedToHealth(log);
  const [heartRateOpen, setHeartRateOpen] = useState(false);

  if (!allLoaded([summary, sets, library])) {
    return (
      <Screen onBack={() => router.back()}>
        <LoadState queries={[summary, sets, library]} />
      </Screen>
    );
  }
  if (!log) {
    return (
      <Screen onBack={() => router.back()}>
        <MessageView
          icon="dumbbell"
          title={t('history.notFound.title')}
          message={t('history.notFound.message')}
        />
      </Screen>
    );
  }

  // "Friday, October 23" under the name in the top bar, with the year only when it is not this
  // one, after the alternative the workout was done with; when it started and ended is in the
  // figures below.
  const day = new Intl.DateTimeFormat(i18n.language, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: log.startedAt.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  }).format(log.startedAt);
  const subtitle = log.alternative ? `${alternativeName(log.alternative)} · ${day}` : day;
  const totalTime = workoutLength(
    Math.round((log.finishedAt.getTime() - log.startedAt.getTime()) / 1000),
  );
  const burned = kcalOf(log);
  // The workout at a glance, quietly: the figures stand out by weight, not colour.
  const stats = [
    { value: totalTime, label: t('history.stats.time') },
    { value: doneOf(log.sets, log.plannedSets), label: t('history.stats.sets') },
    { value: whole(log.kilograms), label: unit },
    // The summary's calories: only the watch's are measured, the others are marked as estimates.
    ...(burned
      ? [{ value: `${burned.measured ? '' : '~'}${format(burned.kcal)}`, label: 'kcal' }]
      : []),
  ];

  const exercises = byExercise(sets.data ?? []);
  // How an exercise's sets are written, the same on its card and in the heart rate chart.
  const kindOf = (exerciseId: string) =>
    setKindOf(findExercise(library.data, exerciseId)?.metrics, { reps: { min: 1, max: 1 } });

  const onDelete = () =>
    Alert.alert(t('history.deleteTitle'), t('history.deleteMessage'), [
      { text: t('editor.cancel'), style: 'cancel' },
      {
        text: t('history.delete'),
        style: 'destructive',
        onPress: () =>
          void remove.mutateAsync(id).then(
            () => {
              void removeSavedWorkout(id);
              router.back();
            },
            (error: unknown) => {
              Alert.alert(t('history.deleteErrorTitle'), t('history.deleteError'));
            },
          ),
      },
    ]);

  return (
    <Screen
      onBack={() => router.back()}
      action={
        <PillButton
          label={t('workout.edit')}
          onPress={() =>
            router.push({ pathname: '/workout/log/edit', params: { id: String(log.id) } })
          }
        />
      }
      title={workoutName(log)}
      subtitle={subtitle}
    >
      {/* Four even columns, like the figures on a workout's screen, over when it started and ended. */}
      <StatColumns
        stats={stats}
        footer={
          <View style={styles.row}>
            {[
              [t('history.started'), log.startedAt],
              [t('history.ended'), log.finishedAt],
            ].map(([label, at], index) => (
              <View
                key={String(label)}
                style={[
                  styles.stat,
                  styles.when,
                  {
                    gap: spacing.xs,
                    borderLeftWidth: index > 0 ? 1 : 0,
                    borderLeftColor: colors.border,
                  },
                ]}
              >
                <Text variant="caption" color="textMuted">
                  {String(label)}
                </Text>
                <Text variant="label" style={styles.tabular}>
                  {time(at as Date)}
                </Text>
              </View>
            ))}
          </View>
        }
      />
      {log.heartRateAvg !== null && log.heartRateMax !== null ? (
        <WatchCard
          averageBpm={log.heartRateAvg}
          maxBpm={log.heartRateMax}
          source={log.healthSource}
          chart={
            heartRate.data
              ? {
                  samples: heartRate.data,
                  startedAt: log.startedAt,
                  finishedAt: log.finishedAt,
                  setTimes: (sets.data ?? []).flatMap((set) => (set.doneAt ? [set.doneAt] : [])),
                }
              : null
          }
          kcalEstimated={burned?.source === 'heart_rate'}
          saved={saved}
          onExpand={() => setHeartRateOpen(true)}
        />
      ) : (
        <>
          {waitingForWatch ? <WaitingCard /> : null}
          {saved ? (
            <Card>
              <SavedToHealthLine saved={saved} />
            </Card>
          ) : null}
        </>
      )}

      {exercises.map((exercise, index) => {
        const info = findExercise(library.data, exercise.exerciseId);
        const kind = kindOf(exercise.exerciseId);
        const { best, total } = summarizeSets(exercise.sets, kind);
        const describe = (set: SetValues) => describeSet(set, kind, words);
        return (
          <Card key={index}>
            {/* Beside the name and over the sets' edge, so that the card keeps its height. */}
            <View style={[styles.buttons, { top: spacing.lg, right: spacing.lg, gap: spacing.sm }]}>
              <InfoButton exerciseId={exercise.exerciseId} exerciseName={info?.name ?? ''} />
              <HistoryButton exerciseId={exercise.exerciseId} exerciseName={info?.name ?? ''} />
            </View>
            <View style={[styles.row, { gap: spacing.md, paddingRight: BUTTON_ROOM }]}>
              <ExerciseThumbnail exercise={info} size={44} name={info?.name} />
              <View style={styles.flex}>
                <Text variant="label">{info?.name ?? ''}</Text>
                <Text variant="caption" color="textMuted" style={styles.semibold}>
                  {[t('common.sets', { count: exercise.sets.length }), formatTotal(total)].join(
                    ' · ',
                  )}
                </Text>
              </View>
            </View>
            {/* Every set, the best one picked out. */}
            <SetChips
              sets={exercise.sets.map((set) => ({
                text: shortSet(set, kind, words),
                spoken: describe(set),
              }))}
              marked={(index) => exercise.sets[index] === best}
              markLabel={t('history.exercise.best')}
              style={{ paddingRight: BUTTON_ROOM }}
            />
          </Card>
        );
      })}

      {heartRateOpen && heartRate.data && log.heartRateAvg !== null && log.heartRateMax !== null ? (
        <HeartRateScreen
          onClose={() => setHeartRateOpen(false)}
          subtitle={`${workoutName(log)} · ${day}`}
          samples={heartRate.data}
          average={log.heartRateAvg}
          max={log.heartRateMax}
          startedAt={log.startedAt}
          finishedAt={log.finishedAt}
          sets={sets.data ?? []}
          nameOf={(exerciseId) => findExercise(library.data, exerciseId)?.name ?? ''}
          valuesOf={(set) => shortSet(set, kindOf(set.exerciseId), words)}
        />
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: remove.isPending }}
        disabled={remove.isPending}
        onPress={onDelete}
        style={styles.delete}
      >
        <Text variant="label" color="danger">
          {t('history.delete')}
        </Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  semibold: {
    fontFamily: fonts.bold,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  when: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  stat: {
    flex: 1,
    alignItems: 'center',
  },
  buttons: {
    position: 'absolute',
  },
  delete: {
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
