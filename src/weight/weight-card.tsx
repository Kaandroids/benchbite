import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { goalPace, isTargetReached, type weightGoal } from '@/body/body';
import { Card, type CardProps } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { StepButtons } from '@/components/ui/step-buttons';
import { Text } from '@/components/ui/text';
import { useStoreName } from '@/health/use-store-name';
import { fromIsoDate, toIsoDate, useDateFormat, useMonthDayFormat } from '@/i18n/dates';
import { useWeightFormat, weightIn, type WeightUnit } from '@/i18n/units';
import { clamp } from '@/lib/math';
import { MeasurementsSection, MeasurementsToggle } from '@/measurements/measurements-section';
import { useMeasurementsOpen } from '@/measurements/measurements';
import { rangeStart, type ProgressRange } from '@/lib/ranges';
import { fonts, useTheme } from '@/theme';
import { WEIGHT_RANGE_KG } from '@/weight/range';
import {
  changeSince,
  useLogWeight,
  useWeightHistory,
  weightChange,
  type WeightEntry,
} from '@/weight/weights';

import { WeightChart } from './weight-chart';

/**
 * How much one press changes the weight. It is a tenth of a kilogram in either unit, because the
 * database stores a tenth of a kilogram, so a tenth of a pound would often not change it.
 */
const STEP_KG = 0.1;
/** How long after the last press the weight is saved, so quick presses are saved once. */
export const SAVE_DELAY_MS = 800;

type WeightCardProps = {
  /** How the card comes in, from the screen that places it. */
  entering?: CardProps['entering'];
  latest: WeightEntry | null;
  unit: WeightUnit;
  today: Date;
  /** The weight the user aims for and the weekly pace, drawn on the chart; none to keep it. */
  goal?: ReturnType<typeof weightGoal>;
};

/**
 * The latest weight, with buttons to change today's weight a tenth of a kilogram at a time, how
 * much it changed and a chart of it over a range, with the target weight. The change is saved
 * shortly after the last press. A button above them opens the body measurements below (#916).
 */
export function WeightCard({ latest, unit, today, goal = null, entering }: WeightCardProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const formatWeight = useWeightFormat();
  const formatDate = useDateFormat('medium');
  const monthDay = useMonthDayFormat();
  // A day of an earlier year, as the first weight of the Year range may be, says its year.
  const sinceDay = useMonthDayFormat(today);
  const storeName = useStoreName();
  const logWeight = useLogWeight();
  const measurementsOpen = useMeasurementsOpen();
  const [range, setRange] = useState<ProgressRange>('threeMonths');
  const history = useWeightHistory(range, today);
  const [draftKg, setDraftKg] = useState<number | null>(null);
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; save: () => void } | null>(null);

  // Leaving the screen saves a change that is still waiting.
  useEffect(
    () => () => {
      if (pending.current) {
        clearTimeout(pending.current.timer);
        pending.current.save();
      }
    },
    [],
  );

  const shownKg = draftKg ?? latest?.weightKg;
  const loggedToday = draftKg !== null || latest?.measuredOn === toIsoDate(today);

  const change = (deltaKg: number) => {
    if (shownKg === undefined) {
      return;
    }
    const nextKg = clamp(
      Math.round((shownKg + deltaKg) * 10) / 10,
      WEIGHT_RANGE_KG.min,
      WEIGHT_RANGE_KG.max,
    );
    setDraftKg(nextKg);
    logWeight.reset();
    void Haptics.selectionAsync();
    if (pending.current) {
      clearTimeout(pending.current.timer);
    }
    const save = () => {
      pending.current = null;
      // The draft stays until the saved weight has been loaded again, so the value doesn't jump;
      // a later press, still to be saved, keeps its own (#153).
      logWeight.mutate(nextKg, {
        onSettled: () => setDraftKg((draft) => (draft === nextKg ? null : draft)),
      });
    };
    pending.current = { timer: setTimeout(save, SAVE_DELAY_MS), save };
  };

  // No change says nothing, so it is left out with the arrow it would need.
  const trend = weightChange(history.data ?? []) || null;
  // Weights that start well into the range changed over less than it: since when, not the range.
  const since = changeSince(history.data ?? [], rangeStart(range, today));
  const changeLabel = (kg: number) => {
    const change = { weight: formatWeight(Math.abs(kg), unit), unit };
    return since
      ? t('weight.change.since', { ...change, date: sinceDay(since) })
      : t(`weight.change.${range}`, change);
  };
  // Toward the target is good news and away from it bad; without one, a change is only a change.
  const trendColor =
    trend === null || goal === null
      ? 'textMuted'
      : (goal.goal === 'lose_fat' ? trend < 0 : trend > 0)
        ? 'success'
        : 'danger';
  const reached =
    goal !== null && shownKg !== undefined && isTargetReached(goal.goal, shownKg, goal.targetKg);
  // Dated by the pace the targets give; none when they keep the weight.
  const date =
    goal !== null && !reached && shownKg !== undefined
      ? goalPace(shownKg, goal.targetKg, goal.paceKg, goal.achievablePaceKg, today).date
      : null;
  const target =
    goal === null
      ? undefined
      : {
          value: weightIn(unit, goal.targetKg),
          label: date
            ? t('weight.targetBy', {
                weight: formatWeight(goal.targetKg, unit),
                unit,
                date: monthDay(date),
              })
            : t('weight.target', { weight: formatWeight(goal.targetKg, unit), unit }),
        };

  return (
    <Card entering={entering}>
      {shownKg === undefined ? (
        <>
          <View style={[styles.row, { gap: spacing.md }]}>
            <Text variant="headline" style={styles.latest}>
              {t('weight.title')}
            </Text>
            <MeasurementsToggle />
          </View>
          <Text color="textMuted">{t('weight.none')}</Text>
        </>
      ) : (
        <View style={[styles.row, { gap: spacing.md }]}>
          <View style={styles.latest}>
            <Text style={styles.value}>
              {formatWeight(shownKg, unit)}{' '}
              <Text variant="headline" color="textMuted">
                {unit}
              </Text>
            </Text>
            {trend !== null ? (
              <View style={[styles.row, { gap: spacing.xs }]}>
                <Icon name={trend < 0 ? 'arrowDown' : 'arrowUp'} size={14} color={trendColor} />
                <Text variant="captionStrong" color={trendColor}>
                  {changeLabel(trend)}
                </Text>
              </View>
            ) : null}
            {draftKg === null && latest?.fromHealth ? (
              // Taken from the health store (ADR 0100): where it came from, as a scale or an app.
              <View style={[styles.row, { gap: spacing.xs }]}>
                <Icon name="heart" size={14} color="snack" />
                <Text variant="caption" color="textMuted">
                  {t(loggedToday ? 'weight.fromToday' : 'weight.fromOn', {
                    date: formatDate(fromIsoDate(latest.measuredOn)),
                    source: latest.source ?? storeName ?? t('weight.healthApp'),
                  })}
                </Text>
              </View>
            ) : (
              <Text variant="caption" color="textMuted">
                {loggedToday
                  ? t('weight.loggedToday')
                  : t('weight.loggedOn', {
                      date: latest ? formatDate(fromIsoDate(latest.measuredOn)) : '',
                    })}
              </Text>
            )}
          </View>
          <View style={[styles.actions, { gap: spacing.sm }]}>
            <MeasurementsToggle />
            <StepButtons
              variant="joined"
              onDecrease={() => change(-STEP_KG)}
              onIncrease={() => change(STEP_KG)}
              decreaseLabel={t('weight.decrease')}
              increaseLabel={t('weight.increase')}
            />
          </View>
        </View>
      )}
      {logWeight.isError ? <Text color="danger">{t('weight.saveError')}</Text> : null}
      {shownKg !== undefined ? (
        <WeightChart
          entries={history.data}
          failed={history.isError && history.data === undefined}
          onRetry={() => void history.refetch()}
          unit={unit}
          target={target}
          range={range}
          onRangeChange={setRange}
        />
      ) : null}
      {measurementsOpen ? <MeasurementsSection /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  latest: {
    flex: 1,
    gap: 2,
  },
  actions: {
    alignItems: 'flex-end',
  },
  value: {
    fontFamily: fonts.black,
    fontSize: 32,
    lineHeight: 38,
  },
});
