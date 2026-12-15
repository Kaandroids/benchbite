import type {
  AdjustedExercise,
  CardNote,
  CardWorkout,
  DayTargets,
  ExerciseChanges,
  FoodLogChange,
  ProposalTarget,
} from '@shared/coach/chat';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card, listDivider } from '@/components/ui/card';
import { Icon, type IconName } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TextLink } from '@/components/ui/text-link';
import { Was } from '@/components/ui/was';
import { daysBetween, fromIsoDate, useShortDateFormat, useWeekdayFormat } from '@/i18n/dates';
import { useNumberFormat, useWeightLabel } from '@/i18n/units';
import { useMeasurementFormat } from '@/measurements/measurement-format';
import { useWeightUnit } from '@/profile/units';
import { useWorkoutUnit } from '@/sets/workout-unit';
import { useDayName } from '@/nutrition/day-name';
import { MacroTotals } from '@/nutrition/estimate-card';
import { Star } from '@/nutrition/favourite-star';
import { usePortionLabel } from '@/nutrition/portion-label';
import { spacing, useTheme, type ColorTokens } from '@/theme';
import { useAlternativeName } from '@/workouts/alternatives';
import { useRestFormat, useTargetFormat, useWorkoutName } from '@/workouts/format';
import type { Workout, WorkoutTarget } from '@/workouts/workouts';

import { canUndo, cardFailure, refusalOf } from './cards';
import { CardRefusal as Refusal, DecidedLine } from './decided-line';
import { NoteHeader } from './note-header';
import {
  foodLogDays,
  type ProposalDecision,
  type ProposalState,
  type ProposalStatus,
  type ShownProposal as Proposal,
  useDecideProposal,
} from './proposals';

type ProposalCardProps = {
  card: Proposal;
  /** Where it stands; unknown while it loads, or for one Bite just proposed. */
  state?: ProposalState;
  /** Waits for where it stands before it may be decided. */
  waiting?: boolean;
  /** Only to read, offering nothing to do. */
  readOnly?: boolean;
};

/**
 * A change Bite proposed, under its answer (boards 4, 11, 40, 42 and 43, ADR 0058, 0068, 0075,
 * 0133): what changes, from today, in the food log, in a workout's alternatives, or in a note, to
 * apply or keep as it is. Once decided it folds into a line that says so, and an applied one
 * offers Undo (boards 5 and 11b).
 */
export function ProposalCard({
  card,
  state,
  waiting = false,
  readOnly = false,
}: ProposalCardProps) {
  const { t } = useTranslation();
  const decide = useDecideProposal(card);
  const applied = useApplied();
  // What the user decided here wins over where it stood when loaded: states loading again, as for
  // a new proposal, may still hold it as it was before.
  const [decided, setDecided] = useState<ProposalStatus>();
  const status = decided ?? state?.status ?? 'pending';
  // A refusal says why on the card while the proposal stands where it was refused: an undo is
  // refused applied, the rest pending.
  const refused = refusalOf(decide, decide.variables === 'undo', status === 'applied');
  const choose = (decision: ProposalDecision) =>
    decide.mutate(decision, {
      onSuccess: setDecided,
      // Decided elsewhere: where it stands now, as loaded again, shows instead.
      onError: (error) => {
        if (cardFailure(error) === 'outOfDate') {
          setDecided(undefined);
        }
      },
    });

  if (status === 'applied') {
    return (
      <View>
        <DecidedLine
          icon="check"
          iconColor="success"
          {...applied(card)}
          action={
            // Undo stands as long as nothing changed what applying left, on a day still open.
            readOnly || !canUndo(refused) ? undefined : (
              <TextLink
                label={t('bite.proposal.undo')}
                size="regular"
                disabled={decide.isPending}
                onPress={() => choose('undo')}
              />
            )
          }
        />
        {refused ? <Refusal failure={refused} /> : null}
      </View>
    );
  }
  if (status !== 'pending') {
    return (
      <DecidedLine
        icon={DECIDED[status].icon}
        iconColor="textMuted"
        text={t(DECIDED[status].text)}
      />
    );
  }

  // A refusal says why on the card. What can no longer be applied may still be put away, as kept,
  // unless it is out of date; a request that failed may be tried again.
  const line = state?.expired ? 'outOfDate' : refused;
  const canApply = line === undefined || line === 'failed';
  const canKeep = line !== 'outOfDate';
  return (
    <Card>
      <ProposalBody card={card} />
      {line ? <Refusal failure={line} /> : null}
      {!readOnly && canKeep ? (
        <View style={styles.buttons}>
          {canApply ? (
            <Button
              label={t(applyLabel(card))}
              size="small"
              style={styles.flex}
              // One decision at a time: Keep as is, sent, leaves nothing to apply.
              disabled={waiting || (decide.isPending && decide.variables !== 'apply')}
              loading={decide.isPending && decide.variables === 'apply'}
              onPress={() => choose('apply')}
            />
          ) : null}
          <TextLink
            label={t('bite.proposal.keep')}
            tone="muted"
            size="regular"
            align={canApply ? 'center' : 'start'}
            disabled={waiting || decide.isPending}
            onPress={() => choose('keep')}
          />
        </View>
      ) : null}
    </Card>
  );
}

/** What the button that applies `card` says: Use it for an alternative, Switch for a switch. */
function applyLabel(card: Proposal) {
  switch (card.kind) {
    case 'alternative':
      return 'bite.proposal.useIt';
    case 'alternative_switch':
      return 'bite.proposal.switch';
    case 'note':
      return 'bite.proposal.changeNote';
    case 'note_archive':
      return 'bite.proposal.move';
    case 'recipe':
      return 'bite.recipe.save';
    case 'recipe_change':
      return 'bite.recipeChange.apply';
    case 'weight':
      return 'bite.proposal.logIt';
    case 'measurements':
      return 'bite.proposal.logThem';
    case 'new_workout':
      return 'bite.proposal.addToPlan';
    case 'workout_archive':
      return 'bite.proposal.archive';
    default:
      return 'bite.proposal.apply';
  }
}

/** The one workout a change to workouts names, when it names one only. */
function onlyWorkout(card: WorkoutsProposal) {
  return card.workouts.length === 1 ? card.workouts[0] : undefined;
}

/** What a proposal changes, as its kind shows it. */
function ProposalBody({ card }: { card: Proposal }) {
  switch (card.kind) {
    case 'workout':
      return <WorkoutChange card={card} />;
    case 'workouts':
      return <WorkoutsChange card={card} />;
    case 'alternative':
      return <AlternativeChange card={card} />;
    case 'alternative_switch':
      return <AlternativeSwitch card={card} />;
    case 'targets':
      return <TargetsChange card={card} />;
    case 'food_log':
      return <FoodLogChanges card={card} />;
    case 'note':
      return <NoteChange card={card} />;
    case 'note_archive':
      return <NoteArchive card={card} />;
    case 'recipe':
      return <NewRecipe card={card} />;
    case 'recipe_change':
      return <RecipeChange card={card} />;
    case 'favourites':
      return <FavouritesChange card={card} />;
    case 'weight':
      return <WeightLog card={card} />;
    case 'measurements':
      return <MeasurementsLog card={card} />;
    case 'new_workout':
      return <NewWorkout card={card} />;
    case 'workout_archive':
      return <WorkoutArchive card={card} />;
  }
}

/**
 * The line a proposal folds into once kept as things are, undone, or replaced by a newer one for
 * the same workout (ADR 0077).
 */
const DECIDED = {
  kept: { icon: 'close', text: 'bite.proposal.kept' },
  undone: { icon: 'undo', text: 'bite.proposal.undone' },
  replaced: { icon: 'redo', text: 'bite.proposal.replaced' },
} as const satisfies Partial<Record<ProposalStatus, { icon: IconName; text: string }>>;

/** The card's title, and when the change counts from, or the day it changes. */
function Header({ title, tag }: { title: string; tag?: string | null }) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const label = tag === undefined ? t('bite.proposal.fromToday') : tag;
  return (
    <View style={[styles.header, { gap: spacing.sm }]}>
      <Text variant="label" accessibilityRole="header" style={styles.flex}>
        {title}
      </Text>
      {label ? (
        <Text variant="captionStrong" color="textMuted">
          {label}
        </Text>
      ) : null}
    </View>
  );
}

type WorkoutProposal = Extract<Proposal, { kind: 'workout' }>;

/**
 * A workout a proposal changes, as the app names it. The shared card keeps its type a plain
 * string, as the chat function's types import nothing; it is one of the database's.
 */
function proposedWorkout(workout: CardWorkout): Pick<Workout, 'name' | 'type'> {
  return { name: workout.name, type: workout.type as Workout['type'] };
}

/** A target as the workouts format it. */
function workoutTarget(target: ProposalTarget) {
  return target.reps
    ? ({ reps: target.reps } satisfies WorkoutTarget)
    : ({ seconds: target.seconds ?? null, meters: target.meters ?? null } satisfies WorkoutTarget);
}

/** The exercises swapped in one workout, as Bite proposed before ADR 0075. */
function WorkoutChange({ card }: { card: WorkoutProposal }) {
  const workoutName = useWorkoutName();
  return (
    <>
      <Header title={workoutName(proposedWorkout(card.workout))} />
      <ExerciseRows changes={{ swaps: card.swaps, removed: [], added: [] }} />
    </>
  );
}

/**
 * What a proposal changes in a workout's exercises: each one swapped, the old one struck through,
 * each one left out, struck through, and each one added, with their sets and why.
 */
function ExerciseRows({ changes }: { changes: ExerciseChanges }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const targetFormat = useTargetFormat();
  const detail = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ');
  const rows = [
    ...changes.swaps.map((swap) => {
      const about = detail(targetFormat(swap.sets, workoutTarget(swap.target)), swap.why);
      return {
        label: t('bite.proposal.swapLabel', { from: swap.from, to: swap.to, detail: about }),
        main: (
          <Text variant="bodyStrong">
            <Was value={swap.from} variant="body" />
            {swap.to}
          </Text>
        ),
        about,
      };
    }),
    ...changes.removed.map((exercise) => {
      const about = detail(t('bite.proposal.removed'), exercise.why);
      return {
        label: `${exercise.name}, ${about}`,
        main: <MarkedName icon="minus" color="danger" name={exercise.name} struck />,
        about,
      };
    }),
    ...changes.added.map((exercise) => {
      const about = detail(
        t('bite.proposal.added'),
        targetFormat(exercise.sets, workoutTarget(exercise.target)),
        exercise.why,
      );
      return {
        label: `${exercise.name}, ${about}`,
        main: <MarkedName icon="plus" color="success" name={exercise.name} />,
        about,
      };
    }),
  ];
  return (
    <View>
      {rows.map((row, index) => (
        <View
          key={index}
          accessible
          accessibilityLabel={row.label}
          style={[styles.row, listDivider(index === 0, colors.border)]}
        >
          {row.main}
          <Text variant="caption" color="textMuted">
            {row.about}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** An exercise left out, struck through, or added, after its mark. */
function MarkedName({
  icon,
  color,
  name,
  struck = false,
}: {
  icon: 'minus' | 'plus';
  color: keyof ColorTokens;
  name: string;
  struck?: boolean;
}) {
  const { spacing } = useTheme();
  return (
    <View style={[styles.marked, { gap: spacing.sm }]}>
      <Icon name={icon} size={14} color={color} />
      <Text
        variant="bodyStrong"
        color={struck ? 'textMuted' : 'text'}
        style={[styles.flex, struck && styles.struck]}
      >
        {name}
      </Text>
    </View>
  );
}

type WorkoutsProposal = Extract<Proposal, { kind: 'workouts' }>;

/**
 * Lasting changes to one or more workouts, applied together (board 43): one workout under its
 * name, several each under its name and days.
 */
function WorkoutsChange({ card }: { card: WorkoutsProposal }) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const workoutName = useWorkoutName();
  const weekday = useWeekdayFormat('short');
  const only = onlyWorkout(card);
  if (only) {
    return (
      <>
        <Header title={workoutName(proposedWorkout(only.workout))} />
        <SettingRows changed={only} />
        <ExerciseRows changes={only} />
      </>
    );
  }
  return (
    <>
      <Header title={t('bite.proposal.workoutsTitle', { count: card.workouts.length })} />
      {card.workouts.map((changed, index) => (
        <View
          key={index}
          style={[listDivider(index === 0, colors.border), index > 0 && { paddingTop: spacing.sm }]}
        >
          <View style={[styles.header, { gap: spacing.sm }]}>
            <Text variant="bodyStrong" accessibilityRole="header" style={styles.flex}>
              {workoutName(proposedWorkout(changed.workout))}
            </Text>
            <Text variant="captionStrong" color="textMuted">
              {changed.weekdays.map(weekday).join(', ')}
            </Text>
          </View>
          <SettingRows changed={changed} />
          <ExerciseRows changes={changed} />
        </View>
      ))}
    </>
  );
}

/**
 * What a proposal changes of a workout beyond its exercises (ADR 0211): its name and days, and
 * the sets, range, rest and own set targets of exercises it keeps, each as it was and will be.
 */
function SettingRows({ changed }: { changed: WorkoutsProposal['workouts'][number] }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const workoutName = useWorkoutName();
  const weekday = useWeekdayFormat('short');
  const days = (list: number[]) => list.map(weekday).join(', ') || t('bite.proposal.noDays');
  const rows: {
    label: string;
    title: string;
    lines: { was?: string; now: string }[];
    note?: string;
  }[] = [];
  if (changed.rename) {
    const was = workoutName(proposedWorkout(changed.workout));
    rows.push({
      label: t('bite.proposal.changed', { from: was, to: changed.rename }),
      title: t('bite.proposal.name'),
      lines: [{ was, now: changed.rename }],
    });
  }
  if (changed.toWeekdays) {
    const was = days(changed.weekdays);
    const now = days(changed.toWeekdays);
    rows.push({
      label: `${t('bite.proposal.days')}: ${t('bite.proposal.changed', { from: was, to: now })}`,
      title: t('bite.proposal.days'),
      lines: [{ was, now }],
    });
  }
  const adjusted = useAdjustedLines();
  for (const exercise of changed.adjusted ?? []) {
    const { lines, note } = adjusted(exercise);
    rows.push({
      label: [
        exercise.name,
        ...lines.map((line) =>
          line.was ? t('bite.proposal.changed', { from: line.was, to: line.now }) : line.now,
        ),
        note,
      ]
        .filter(Boolean)
        .join(', '),
      title: exercise.name,
      lines,
      note,
    });
  }
  return (
    <View>
      {rows.map((row, index) => (
        <View
          key={index}
          accessible
          accessibilityLabel={row.label}
          style={[styles.row, listDivider(index === 0, colors.border)]}
        >
          <Text variant="captionStrong" color="textMuted">
            {row.title}
          </Text>
          {row.lines.map((line, place) => (
            <Text key={place} variant="bodyStrong">
              {line.was ? <Was value={line.was} variant="body" /> : null}
              {line.now}
            </Text>
          ))}
          {row.note ? (
            <Text variant="caption" color="textMuted">
              {row.note}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** The lines of an exercise a workout keeps, changed: its sets and range, its rest, and its own sets. */
function useAdjustedLines() {
  const { t } = useTranslation();
  const targetFormat = useTargetFormat();
  const restFormat = useRestFormat();
  const unit = useWorkoutUnit();
  const weightLabel = useWeightLabel();
  return ({ sets, target, restSeconds, setTargets }: AdjustedExercise) => {
    const lines: { was?: string; now: string }[] = [];
    if (target) {
      const from = sets?.from ?? 0;
      lines.push({
        was: targetFormat(from, workoutTarget(target.from)),
        now: targetFormat(sets?.to ?? from, workoutTarget(target.to)),
      });
    } else if (sets && sets.from !== sets.to) {
      lines.push({
        was: t('bite.proposal.sets', { count: sets.from }),
        now: t('bite.proposal.sets', { count: sets.to }),
      });
    }
    if (restSeconds) {
      lines.push({ was: restFormat(restSeconds.from), now: restFormat(restSeconds.to) });
    }
    const note = setTargets
      ? t('bite.proposal.ownSets', {
          sets: setTargets
            .map((set) =>
              [
                set.weightKg !== null ? weightLabel(set.weightKg, unit) : null,
                set.reps !== null ? `× ${set.reps}` : null,
                set.seconds !== null ? t('workout.target.seconds', { seconds: set.seconds }) : null,
              ]
                .filter(Boolean)
                .join(' '),
            )
            .join(', '),
        })
      : undefined;
    return { lines, note };
  };
}

type WeightProposal = Extract<Proposal, { kind: 'weight' }>;

/** The user's weight of today, with the last one before it (ADR 0211). */
function WeightLog({ card }: { card: WeightProposal }) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const unit = useWeightUnit().data ?? 'kg';
  const weightLabel = useWeightLabel();
  const date = useShortDateFormat(new Date());
  return (
    <>
      <Header title={t('bite.proposal.weightTitle')} tag={t('bite.proposal.today')} />
      <View style={[styles.header, { gap: spacing.sm }]}>
        <Text variant="title">{weightLabel(card.weightKg, unit)}</Text>
        {card.last ? (
          <Text variant="caption" color="textMuted" style={styles.flex}>
            {t('bite.proposal.lastWeight', {
              weight: weightLabel(card.last.weightKg, unit),
              day: date(fromIsoDate(card.last.day)),
            })}
          </Text>
        ) : null}
      </View>
    </>
  );
}

type MeasurementsProposal = Extract<Proposal, { kind: 'measurements' }>;

/**
 * The user's body measurements of today (ADR 0223), each with the last one before it, struck
 * through, and body fat as they make it, when it is estimated.
 */
function MeasurementsLog({ card }: { card: MeasurementsProposal }) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const format = useMeasurementFormat();
  const rows = [
    ...card.values.map(({ kind, value, last }) => ({
      kind,
      estimated: false,
      now: format.withUnit(kind, value),
      was: last ? format.withUnit(kind, last.value) : null,
    })),
    ...(card.bodyFat
      ? [
          {
            kind: 'body_fat' as const,
            estimated: true,
            now: format.withUnit('body_fat', card.bodyFat.value),
            was: card.bodyFat.last === null ? null : format.withUnit('body_fat', card.bodyFat.last),
          },
        ]
      : []),
  ];
  return (
    <>
      <Header title={t('measurements.title')} tag={t('bite.proposal.today')} />
      <View>
        {rows.map((row) => (
          <View
            key={row.kind}
            style={[
              styles.row,
              styles.measurement,
              { gap: spacing.sm, borderTopColor: colors.border },
            ]}
          >
            <Text variant="bodyStrong" style={styles.flex}>
              {t(`measurements.kinds.${row.kind}`)}
              {row.estimated ? (
                <Text variant="captionStrong" color="textMuted">
                  {` ${t('measurements.estimated')}`}
                </Text>
              ) : null}
            </Text>
            <Text variant="label">{row.now}</Text>
            {row.was ? (
              <Text
                variant="caption"
                color="textMuted"
                style={[styles.was, styles.struck]}
                accessibilityLabel={t('bite.proposal.measurementWas', { value: row.was })}
              >
                {row.was}
              </Text>
            ) : (
              <View style={styles.was} />
            )}
          </View>
        ))}
      </View>
      <Text variant="caption" color="textMuted">
        {t(
          card.bodyFat
            ? 'bite.proposal.measurementsNoteEstimate'
            : 'bite.proposal.measurementsNote',
        )}
      </Text>
    </>
  );
}

type NewWorkoutProposal = Extract<Proposal, { kind: 'new_workout' }>;

/** A new workout for the plan, with its days and exercises (ADR 0211). */
function NewWorkout({ card }: { card: NewWorkoutProposal }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const weekday = useWeekdayFormat('short');
  const targetFormat = useTargetFormat();
  const restFormat = useRestFormat();
  return (
    <>
      <Header title={t('bite.proposal.newWorkout')} />
      <View>
        <Text variant="headline">{card.name}</Text>
        <Text variant="caption" color="textMuted">
          {card.weekdays.map(weekday).join(', ') || t('bite.proposal.noDays')}
        </Text>
      </View>
      <View>
        {card.exercises.map((exercise, index) => {
          const about = [
            targetFormat(exercise.sets, workoutTarget(exercise.target)),
            restFormat(exercise.restSeconds),
          ].join(' · ');
          return (
            <View
              key={index}
              accessible
              accessibilityLabel={`${exercise.name}, ${about}`}
              style={[styles.row, listDivider(index === 0, colors.border)]}
            >
              <Text variant="bodyStrong">{exercise.name}</Text>
              <Text variant="caption" color="textMuted">
                {about}
              </Text>
            </View>
          );
        })}
      </View>
    </>
  );
}

type ArchiveProposal = Extract<Proposal, { kind: 'workout_archive' }>;

/** A workout taken out of the plan to the archive, its history kept (ADR 0211). */
function WorkoutArchive({ card }: { card: ArchiveProposal }) {
  const { t } = useTranslation();
  const workoutName = useWorkoutName();
  const name = workoutName(proposedWorkout(card.workout));
  return (
    <>
      <Header title={t('bite.proposal.workoutArchiveTitle', { workout: name })} />
      <Text variant="body" color="textMuted">
        {t('bite.proposal.workoutArchiveText', { workout: name })}
      </Text>
    </>
  );
}

/** The alternative in use and the one a proposal puts in use, as chips (boards 40 and 42). */
function Alternatives({ from, to }: { from: string; to: string }) {
  const { t } = useTranslation();
  const { colors, radii, spacing } = useTheme();
  const chip = {
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  };
  return (
    <View
      accessible
      accessibilityLabel={t('bite.proposal.alternativesLabel', { from, to })}
      style={[styles.chips, { gap: spacing.xs }]}
    >
      <View style={[chip, { backgroundColor: colors.track }]}>
        <Text variant="captionStrong" color="textMuted">
          {from}
        </Text>
      </View>
      <Icon name="arrow" size={14} color="textMuted" />
      <View style={[chip, { backgroundColor: colors.inverseSurface }]}>
        <Text variant="captionStrong" color="onInverse">
          {to}
        </Text>
      </View>
    </View>
  );
}

/**
 * A new alternative of a workout for a while (board 40): made from the one in use, which stays,
 * with what it changes.
 */
function AlternativeChange({ card }: { card: Extract<Proposal, { kind: 'alternative' }> }) {
  const { t } = useTranslation();
  const workoutName = useWorkoutName();
  const alternativeName = useAlternativeName();
  const workout = workoutName(proposedWorkout(card.workout));
  return (
    <>
      <Header title={workout} tag={t('bite.proposal.newAlternative')} />
      <Alternatives from={alternativeName(card.from)} to={card.to} />
      <ExerciseRows changes={card} />
      <Text variant="caption" color="textMuted">
        {t('bite.proposal.alternativeNote', { workout })}
      </Text>
    </>
  );
}

/**
 * Another alternative of a workout put in use (board 42), as when the user is better again: what
 * comes back, that one without exercises leaves the workout without any, and that the one in use
 * stays.
 */
function AlternativeSwitch({ card }: { card: Extract<Proposal, { kind: 'alternative_switch' }> }) {
  const { t } = useTranslation();
  const workoutName = useWorkoutName();
  const alternativeName = useAlternativeName();
  const from = alternativeName(card.from);
  const to = alternativeName(card.to);
  const workout = workoutName(proposedWorkout(card.workout));
  return (
    <>
      <Header title={workout} tag={t('bite.proposal.switchTag')} />
      <Alternatives from={from} to={to} />
      {card.empty ? (
        <Text variant="caption" color="warning">
          {t('bite.proposal.switchEmpty', { to, workout })}
        </Text>
      ) : null}
      <Text variant="caption" color="textMuted">
        {card.back.length > 0
          ? t('bite.proposal.switchBack', {
              count: card.back.length,
              exercises: card.back.join(', '),
              from,
            })
          : t('bite.proposal.switchKept', { from })}
      </Text>
    </>
  );
}

const MACROS = [
  { key: 'calories', name: 'nutrition.calorieLabel', color: 'text', unit: 'kcal' },
  { key: 'proteinG', name: 'nutrition.macros.protein', color: 'protein', unit: 'grams' },
  { key: 'carbsG', name: 'nutrition.macros.carbs', color: 'carbs', unit: 'grams' },
  { key: 'fatG', name: 'nutrition.macros.fat', color: 'fat', unit: 'grams' },
] as const satisfies {
  key: keyof DayTargets;
  name: string;
  color: keyof ColorTokens;
  unit: 'kcal' | 'grams';
}[];

/** The targets that change: each one in use struck through, and the new one. */
function TargetsChange({ card }: { card: Extract<Proposal, { kind: 'targets' }> }) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const { format } = useNumberFormat();
  const changed = MACROS.filter(({ key }) => card.from?.[key] !== card.to[key]);
  const value = (unit: 'kcal' | 'grams', amount: number) =>
    unit === 'kcal'
      ? t('nutrition.kcal', { calories: format(amount) })
      : t('nutrition.grams', { count: amount });
  return (
    <>
      <Header title={t('bite.proposal.targetsTitle')} />
      <View>
        {changed.map(({ key, name: nameKey, color, unit }, index) => {
          const from = card.from?.[key];
          const name = t(nameKey);
          const to = value(unit, card.to[key]);
          const was = from === null || from === undefined ? undefined : value(unit, from);
          return (
            <View
              key={key}
              accessible
              accessibilityLabel={
                was
                  ? t('bite.proposal.targetLabel', { name, from: was, to })
                  : t('bite.proposal.newTargetLabel', { name, to })
              }
              style={[
                styles.row,
                styles.target,
                listDivider(index === 0, colors.border),
                { gap: spacing.sm },
              ]}
            >
              <Text variant="bodyStrong" style={styles.flex}>
                {name}
              </Text>
              <Text variant="label">
                {was !== undefined ? <Was value={was} variant="body" /> : null}
                <Text variant="label" color={color}>
                  {to}
                </Text>
              </Text>
            </View>
          );
        })}
      </View>
    </>
  );
}

/**
 * A change to a note (ADR 0133): its text as it was, struck through, over the new, and the day
 * Bite asks again, as it was and will be, each only when it changes.
 */
function NoteChange({ card }: { card: Extract<Proposal, { kind: 'note' }> }) {
  const { t } = useTranslation();
  const { colors, radii, spacing } = useTheme();
  const date = useShortDateFormat(new Date());
  const { from, to } = card;
  const category = (note: CardNote) => t(`bite.notebook.categories.${note.category}`);
  const day = (note: CardNote) =>
    note.reviewOn ? date(fromIsoDate(note.reviewOn)) : t('bite.proposal.never');
  const chip = { borderRadius: radii.full, paddingHorizontal: spacing.sm };
  return (
    <>
      <NoteHeader
        title={t('bite.proposal.noteTitle')}
        caption={
          from.category === to.category
            ? category(to)
            : t('bite.proposal.changed', { from: category(from), to: category(to) })
        }
      />
      <View style={styles.row}>
        {from.text === to.text ? null : (
          <Text variant="bodyStrong" color="textMuted" style={styles.struck}>
            {from.text}
          </Text>
        )}
        <Text variant="bodyStrong">{to.text}</Text>
      </View>
      {from.reviewOn === to.reviewOn ? null : (
        <View
          accessible
          accessibilityLabel={t('bite.proposal.askAgainLabel', { from: day(from), to: day(to) })}
          style={[styles.chips, { gap: spacing.xs + 2 }]}
        >
          <Text variant="captionStrong" color="textMuted">
            {t('bite.proposal.askAgain')}
          </Text>
          <Text variant="caption" color="textMuted" style={styles.struck}>
            {day(from)}
          </Text>
          <Icon name="arrow" size={14} color="textMuted" />
          <View style={[chip, { backgroundColor: colors.inverseSurface }]}>
            <Text variant="captionStrong" color="onInverse">
              {day(to)}
            </Text>
          </View>
        </View>
      )}
    </>
  );
}

/** A note moved to past notes (ADR 0133): which, why, and that it can be restored. */
function NoteArchive({ card }: { card: Extract<Proposal, { kind: 'note_archive' }> }) {
  const { t } = useTranslation();
  return (
    <>
      <NoteHeader
        icon="archive"
        title={t('bite.proposal.archiveTitle')}
        caption={t(`bite.notebook.categories.${card.category}`)}
      />
      <Text variant="bodyStrong">{card.text}</Text>
      <View style={styles.row}>
        <Text variant="captionStrong" color="textMuted">
          {t('bite.proposal.why')}
        </Text>
        <Text variant="caption">{card.reason}</Text>
      </View>
      <Text variant="caption" color="textMuted">
        {t('bite.proposal.archiveNote')}
      </Text>
    </>
  );
}

/**
 * What the line an applied proposal folds into says: what it changed in short, or for a note that
 * it changed in the notebook or moved to past notes, with the note under it.
 */
function useApplied() {
  const { t } = useTranslation();
  const summary = useSummary();
  const foodLogDetail = useFoodLogDetail();
  const date = useShortDateFormat(new Date());
  const portionLabel = usePortionLabel();
  const { format } = useNumberFormat();
  return (card: Proposal): { text: string; detail?: string } => {
    switch (card.kind) {
      case 'note': {
        const { from, to } = card;
        return {
          text: t('bite.proposal.noteChanged'),
          detail:
            to.reviewOn && to.reviewOn !== from.reviewOn
              ? t('bite.proposal.noteDetail', {
                  text: to.text,
                  day: date(fromIsoDate(to.reviewOn)),
                })
              : to.text,
        };
      }
      case 'note_archive':
        return { text: t('bite.proposal.noteArchived'), detail: card.text };
      case 'recipe':
        return {
          text: t('bite.recipe.saved'),
          detail: t('bite.recipe.detail', {
            name: card.name,
            servings: portionLabel(card.servingUnit, card.servings),
            calories: format(Math.round(card.serving.kcal)),
          }),
        };
      case 'recipe_change':
        return {
          text: t('bite.recipeChange.changed'),
          detail: t('bite.recipe.detail', {
            name: card.name,
            servings: portionLabel(card.servingUnit, card.servings),
            calories: format(Math.round(card.serving.kcal)),
          }),
        };
      case 'favourites': {
        const added = card.foods.filter((food) => food.add).length;
        const removed = card.foods.length - added;
        return {
          text: t('bite.favourites.changed'),
          detail: [
            added ? t('bite.favourites.added', { count: added }) : null,
            removed ? t('bite.favourites.removed', { count: removed }) : null,
          ]
            .filter(Boolean)
            .join(', '),
        };
      }
      case 'food_log':
        return {
          text: t('bite.proposal.applied', { summary: summary(card) }),
          detail: foodLogDetail(card),
        };
      default:
        return { text: t('bite.proposal.applied', { summary: summary(card) }) };
    }
  };
}

/** A short summary of what a proposal changes, for the line it folds into once applied. */
function useSummary() {
  const { t } = useTranslation();
  const { format } = useNumberFormat();
  const workoutName = useWorkoutName();
  const alternativeName = useAlternativeName();
  const weightLabel = useWeightLabel();
  const unit = useWeightUnit().data ?? 'kg';
  return (card: Exclude<Proposal, { kind: 'note' | 'note_archive' | 'recipe' | 'favourites' }>) => {
    switch (card.kind) {
      case 'weight':
        return t('bite.proposal.summary.weight', { weight: weightLabel(card.weightKg, unit) });
      case 'measurements':
        return t('bite.proposal.summary.measurements', { count: card.values.length });
      case 'new_workout':
        return t('bite.proposal.summary.newWorkout', { workout: card.name });
      case 'workout_archive':
        return t('bite.proposal.summary.archive', {
          workout: workoutName(proposedWorkout(card.workout)),
        });
      case 'workouts': {
        const only = onlyWorkout(card);
        return only
          ? t('bite.proposal.summary.workout', {
              workout: workoutName(proposedWorkout(only.workout)),
            })
          : t('bite.proposal.summary.workouts', { count: card.workouts.length });
      }
      case 'alternative':
        return t('bite.proposal.summary.alternative', {
          workout: workoutName(proposedWorkout(card.workout)),
          name: card.to,
        });
      case 'alternative_switch':
        return t('bite.proposal.summary.alternative', {
          workout: workoutName(proposedWorkout(card.workout)),
          name: alternativeName(card.to),
        });
      case 'food_log':
        return t('bite.proposal.summary.foodLog', { count: card.changes.length });
      case 'targets':
        return t('bite.proposal.summary.targets', {
          calories: format(card.to.calories),
          protein: format(card.to.proteinG),
        });
      case 'workout': {
        const [first, second] = card.swaps;
        if (card.swaps.length === 1 && first) {
          return t('bite.proposal.summary.swap', { from: first.from, to: first.to });
        }
        if (card.swaps.length === 2 && first && second) {
          return t('bite.proposal.summary.twoSwaps', { first: first.to, second: second.to });
        }
        return t('bite.proposal.summary.swaps', {
          number: card.swaps.length,
          workout: workoutName(proposedWorkout(card.workout)),
        });
      }
    }
  };
}

type FoodLogProposal = Extract<Proposal, { kind: 'food_log' }>;

/** Names a day of the food log by how far back it is: Today, Yesterday, or its weekday. */
function useLogDayName() {
  const dayName = useDayName();
  return (day: string) => {
    const date = fromIsoDate(day);
    return dayName(date, daysBetween(date, new Date()));
  };
}

/** The one day all of a proposal's changes are on, from and to; null when they span more. */
function dayOf(card: FoodLogProposal): string | null {
  const days = foodLogDays(card);
  return days.length === 1 ? days[0]! : null;
}

/**
 * The entries a food log proposal changes (board 11), on the day it names or each on its own:
 * where each moves, struck through where it was, its grams and calories, and those removed struck
 * through.
 */
function FoodLogChanges({ card }: { card: FoodLogProposal }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { format } = useNumberFormat();
  const dayName = useLogDayName();
  const day = dayOf(card);
  /** Where an entry is: its meal, and its day when the card names none. */
  const place = (entry: FoodLogChange['from']) => {
    const meal = t(`nutrition.meals.${entry.meal}`);
    return day ? meal : t('bite.foodLog.place', { meal, day: dayName(entry.day) });
  };
  const grams = (value: number) => t('nutrition.grams', { count: format(value) });
  const kcal = (value: number) => t('nutrition.kcal', { calories: format(Math.round(value)) });
  return (
    <>
      <Header title={t('bite.foodLog.title')} tag={day ? dayName(day) : null} />
      <View>
        {card.changes.map((change, index) => {
          const { food, from, to } = change;
          const style = [styles.row, listDivider(index === 0, colors.border)];
          if (!to) {
            const where = t(`bite.foodLog.remove.${from.meal}`);
            const detail = [
              day ? where : t('bite.foodLog.place', { meal: where, day: dayName(from.day) }),
              grams(from.grams),
              kcal(from.kcal),
            ].join(' · ');
            return (
              <View
                key={index}
                accessible
                accessibilityLabel={t('bite.foodLog.removeLabel', { food, detail })}
                style={style}
              >
                <Text variant="bodyStrong" color="textMuted" style={styles.struck}>
                  {food}
                </Text>
                <Text variant="caption" color="textMuted">
                  {detail}
                </Text>
              </View>
            );
          }
          const moved = to.meal !== from.meal || to.day !== from.day;
          const was = place(from);
          const now = place(to);
          const resized = to.grams !== from.grams;
          const label = [
            moved ? t('bite.foodLog.moveLabel', { from: was, to: now }) : was,
            resized
              ? t('bite.foodLog.moveLabel', { from: grams(from.grams), to: grams(to.grams) })
              : grams(to.grams),
            kcal(to.kcal),
          ].join(', ');
          return (
            <View key={index} accessible accessibilityLabel={`${food}, ${label}`} style={style}>
              <Text variant="bodyStrong">{food}</Text>
              <Text variant="caption" color="textMuted">
                {moved ? <Was value={was} variant="caption" /> : null}
                <Text
                  variant={moved ? 'captionStrong' : 'caption'}
                  color={moved ? 'text' : 'textMuted'}
                >
                  {now}
                </Text>
                {' · '}
                {resized ? <Was value={grams(from.grams)} variant="caption" /> : null}
                <Text
                  variant={resized ? 'captionStrong' : 'caption'}
                  color={resized ? 'text' : 'textMuted'}
                >
                  {grams(to.grams)}
                </Text>
                {` · ${kcal(to.kcal)}`}
              </Text>
            </View>
          );
        })}
      </View>
    </>
  );
}

/**
 * A new recipe (ADR 0172): its name, each ingredient with the portion picked, its grams and
 * calories, and what one serving weighs and adds.
 */
function NewRecipe({ card }: { card: Extract<Proposal, { kind: 'recipe' }> }) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const { format } = useNumberFormat();
  const portionLabel = usePortionLabel();
  const { serving } = card;
  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ gap: spacing.sm }}>
        <Header
          title={t('bite.recipe.title')}
          tag={portionLabel(card.servingUnit, card.servings)}
        />
        <Text variant="headline">{card.name}</Text>
      </View>
      <View>
        {card.ingredients.map((ingredient, index) => {
          const amount = [
            ingredient.portion
              ? portionLabel(ingredient.portion.unit, ingredient.portion.count)
              : null,
            t('nutrition.grams', { count: format(ingredient.grams) }),
            t('nutrition.kcal', { calories: format(Math.round(ingredient.kcal)) }),
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <View
              key={index}
              accessible
              accessibilityLabel={`${ingredient.name}, ${amount}`}
              style={[styles.ingredient, listDivider(index === 0, colors.border)]}
            >
              <Text variant="bodyStrong" style={styles.flex}>
                {ingredient.name}
              </Text>
              <Text variant="caption" color="textMuted">
                {amount}
              </Text>
            </View>
          );
        })}
      </View>
      <MacroTotals
        title={t('bite.recipe.serving', {
          serving: portionLabel(card.servingUnit, 1),
          grams: format(Math.round(serving.grams)),
        })}
        totals={{
          calories: serving.kcal,
          proteinG: serving.proteinG,
          carbsG: serving.carbsG,
          fatG: serving.fatG,
        }}
      />
    </View>
  );
}

/**
 * A change to one of the user's recipes (ADR 0212): its name and servings, struck through as they
 * were where they change; each ingredient with its grams, the grams before struck through, those
 * added marked and those left out struck through; one serving as it will be; and that meals logged
 * with it before keep their values.
 */
function RecipeChange({ card }: { card: Extract<Proposal, { kind: 'recipe_change' }> }) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const { format } = useNumberFormat();
  const portionLabel = usePortionLabel();
  const { was, serving } = card;
  const servings = portionLabel(card.servingUnit, card.servings);
  const wasServings =
    was.servings !== undefined || was.servingUnit !== undefined
      ? portionLabel(was.servingUnit ?? card.servingUnit, was.servings ?? card.servings)
      : undefined;
  const grams = (value: number) => t('nutrition.grams', { count: format(value) });
  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ gap: spacing.sm }}>
        <Header title={t('bite.recipeChange.title')} tag={servings} />
        <Text
          variant="headline"
          accessibilityLabel={
            was.name ? t('bite.proposal.changed', { from: was.name, to: card.name }) : card.name
          }
        >
          {was.name ? <Was value={was.name} variant="body" /> : null}
          {card.name}
        </Text>
      </View>
      <View>
        {card.ingredients.map((ingredient, index) => {
          const parts = [
            ingredient.added ? t('bite.proposal.added') : null,
            ingredient.portion
              ? portionLabel(ingredient.portion.unit, ingredient.portion.count)
              : null,
          ].filter(Boolean);
          const calories = t('nutrition.kcal', { calories: format(Math.round(ingredient.kcal)) });
          const amount = [
            ...parts,
            ingredient.wasGrams !== undefined
              ? t('bite.proposal.changed', {
                  from: grams(ingredient.wasGrams),
                  to: grams(ingredient.grams),
                })
              : grams(ingredient.grams),
            calories,
          ].join(' · ');
          return (
            <View
              key={index}
              accessible
              accessibilityLabel={`${ingredient.name}, ${amount}`}
              style={[styles.row, listDivider(index === 0, colors.border)]}
            >
              {ingredient.added ? (
                <MarkedName icon="plus" color="success" name={ingredient.name} />
              ) : (
                <Text variant="bodyStrong">{ingredient.name}</Text>
              )}
              <Text variant="caption" color="textMuted">
                {parts.length ? `${parts.join(' · ')} · ` : ''}
                {ingredient.wasGrams !== undefined ? (
                  <Was value={grams(ingredient.wasGrams)} variant="caption" />
                ) : null}
                {grams(ingredient.grams)} · {calories}
              </Text>
            </View>
          );
        })}
        {card.removed.map((name, index) => (
          <View
            key={`removed-${index}`}
            accessible
            accessibilityLabel={`${name}, ${t('bite.proposal.removed')}`}
            style={[styles.row, listDivider(false, colors.border)]}
          >
            <MarkedName icon="minus" color="danger" name={name} struck />
            <Text variant="caption" color="textMuted">
              {t('bite.proposal.removed')}
            </Text>
          </View>
        ))}
        {wasServings ? (
          <View
            accessible
            accessibilityLabel={`${t('bite.recipeChange.servings')}, ${t('bite.proposal.changed', {
              from: wasServings,
              to: servings,
            })}`}
            style={[styles.row, listDivider(false, colors.border)]}
          >
            <Text variant="captionStrong" color="textMuted">
              {t('bite.recipeChange.servings')}
            </Text>
            <Text variant="bodyStrong">
              <Was value={wasServings} variant="body" />
              {servings}
            </Text>
          </View>
        ) : null}
      </View>
      <MacroTotals
        title={t('bite.recipe.serving', {
          serving: portionLabel(card.servingUnit, 1),
          grams: format(Math.round(serving.grams)),
        })}
        totals={{
          calories: serving.kcal,
          proteinG: serving.proteinG,
          carbsG: serving.carbsG,
          fatG: serving.fatG,
        }}
      />
      <Text variant="caption" color="textMuted">
        {t('bite.recipeChange.kept')}
      </Text>
    </View>
  );
}

/**
 * Foods added to the favourites, with a filled star, and taken out, struck through with an empty
 * one (ADR 0172), each with its calories per 100 g, or a recipe's per serving.
 */
function FavouritesChange({ card }: { card: Extract<Proposal, { kind: 'favourites' }> }) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const { format } = useNumberFormat();
  const portionLabel = usePortionLabel();
  return (
    <>
      <Header title={t('bite.favourites.title')} tag={null} />
      <View>
        {card.foods.map((food, index) => {
          const calories = format(food.kcal);
          const values = food.serving
            ? t('bite.favourites.forServing', {
                calories,
                serving: portionLabel(food.serving, 1),
              })
            : t('nutrition.amount.per100g', { calories });
          const detail = t(food.add ? 'bite.favourites.add' : 'bite.favourites.remove', {
            values,
          });
          return (
            <View
              key={index}
              accessible
              accessibilityLabel={`${food.name}, ${detail}`}
              style={[
                styles.favourite,
                { gap: spacing.sm + 2 },
                listDivider(index === 0, colors.border),
              ]}
            >
              <Star filled={food.add} size={18} />
              <View style={[styles.flex, { gap: 2 }]}>
                <Text
                  variant="bodyStrong"
                  color={food.add ? 'text' : 'textMuted'}
                  style={food.add ? undefined : styles.struck}
                >
                  {food.name}
                </Text>
                <Text variant="caption" color="textMuted">
                  {detail}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </>
  );
}

/** What each change of an applied food log proposal did, in short, for the line under it. */
function useFoodLogDetail() {
  const { t } = useTranslation();
  const { format } = useNumberFormat();
  const dayName = useLogDayName();
  return (card: FoodLogProposal) =>
    card.changes
      .map(({ food, from, to }) => {
        if (!to) return t('bite.foodLog.summary.removed', { food });
        const day = dayName(to.day);
        // Where it went, naming the day too when that changed.
        const moved =
          to.meal !== from.meal
            ? to.day !== from.day
              ? t(`bite.foodLog.summary.movedOn.${to.meal}`, { food, day })
              : t(`bite.foodLog.summary.moved.${to.meal}`, { food })
            : to.day !== from.day
              ? t('bite.foodLog.summary.movedDay', { food, day })
              : undefined;
        const grams = t('nutrition.grams', { count: format(to.grams) });
        if (!moved) return t('bite.foodLog.summary.resized', { food, grams });
        return to.grams !== from.grams
          ? t('bite.foodLog.summary.withGrams', { change: moved, grams })
          : moved;
      })
      .join(' · ');
}

const styles = StyleSheet.create({
  struck: {
    textDecorationLine: 'line-through',
  },
  measurement: {
    minHeight: 40,
    borderTopWidth: 1,
  },
  was: {
    width: 72,
    textAlign: 'right',
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  row: {
    paddingVertical: spacing.sm,
    gap: 2,
  },
  ingredient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  favourite: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  target: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  marked: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  chips: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  buttons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
});
