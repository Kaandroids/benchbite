import { Redirect } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { goalPace, weightGoal } from '@/body/body';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Note } from '@/components/ui/note';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { findExercise, useExerciseLibrary } from '@/exercises/library';
import { useDateFormat, useWeekdayFormat } from '@/i18n/dates';
import { paceIn, useNumberFormat, useWeightLabel } from '@/i18n/units';
import { reportError } from '@/lib/reporting';
import { MacroTargets } from '@/nutrition/macro-targets';
import { useTheme } from '@/theme';

import { returnTo } from '../navigation';
import { REFUSED_STEP, refusedAnswer, saveOnboarding, type RefusedAnswer } from '../plan';
import { planDays } from '../plan-days';
import { stepHref } from '../steps';
import { useStep } from '../use-step';
import { WeightChart } from './weight-chart';
import { SourcesLink } from '@/sources/sources-link';

/** Exercise names shown per session before "+n more". */
const NAMES_SHOWN = 4;

/**
 * The result of the onboarding: the projected weight, the daily targets and the week's workouts.
 * Continuing saves everything in one transaction.
 */
export function PlanStep() {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const weightLabel = useWeightLabel();
  const { format } = useNumberFormat();
  const formatDate = useDateFormat('medium');
  const weekday = useWeekdayFormat();
  const { answers, next, bar } = useStep('plan');
  const { targets, plan } = answers;
  const library = useExerciseLibrary();
  const [saving, setSaving] = useState(false);
  // Why saving failed: the connection, or an answer the server refused.
  const [failure, setFailure] = useState<RefusedAnswer | 'connection' | null>(null);

  if (!targets || !plan) {
    // Reached without a result, for example from an old draft: build it again.
    return <Redirect href={stepHref('building')} />;
  }

  const unit = answers.weightUnit ?? 'kg';
  const weightKg = answers.weightKg ?? 0;
  const aim = weightGoal(answers);
  // Dated by the pace the targets give, which the floor may hold below the chosen one, or to none.
  const way =
    aim && goalPace(weightKg, aim.targetKg, aim.paceKg, answers.achievablePaceKg, new Date());
  const showWeight = (kg: number) => weightLabel(kg, unit);

  const save = async () => {
    setSaving(true);
    setFailure(null);
    try {
      await saveOnboarding(answers, plan);
      next();
    } catch (error) {
      reportError('Could not save the onboarding', error);
      setFailure(refusedAnswer(error) ?? 'connection');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      {...bar}
      footer={
        <View style={{ gap: spacing.sm }}>
          {failure ? (
            <Text color="danger" align="center">
              {failure === 'connection'
                ? t('onboarding.plan.saveError')
                : t(`onboarding.plan.refused.${failure}`)}
            </Text>
          ) : null}
          {failure && failure !== 'connection' ? (
            // Trying again would be refused again, so the way on is back to the answer's step,
            // which may be far back in a draft saved before it was asked, as the terms.
            <Button label={t('common.back')} onPress={() => returnTo(REFUSED_STEP[failure])} />
          ) : (
            <Button
              label={failure ? t('common.tryAgain') : t('onboarding.plan.start')}
              loading={saving}
              onPress={() => void save()}
            />
          )}
        </View>
      }
    >
      <Text variant="title">{t('onboarding.steps.plan.title')}</Text>

      {aim ? (
        <Card entering={FadeInDown.duration(400)}>
          <Text variant="headline">{t('onboarding.plan.weight')}</Text>
          <WeightChart
            falling={aim.targetKg < weightKg}
            start={{ value: showWeight(weightKg), label: t('onboarding.plan.today') }}
            end={{
              value: showWeight(aim.targetKg),
              label: way?.date ? formatDate(way.date) : t('onboarding.plan.noDate'),
            }}
          />
          {way && way.kind !== 'chosen' ? (
            <Text variant="caption" color="textMuted">
              {way.kind === 'heldUp'
                ? t('onboarding.plan.heldUp', {
                    pace: format(paceIn(unit, way.paceKg)),
                    chosen: format(paceIn(unit, aim.paceKg)),
                    unit,
                    calories: format(targets.calories),
                  })
                : t('onboarding.plan.keeps', { calories: format(targets.calories) })}
            </Text>
          ) : null}
        </Card>
      ) : null}

      <Card entering={FadeInDown.delay(150).duration(400)}>
        <Text variant="headline">{t('onboarding.plan.nutrition')}</Text>
        <MacroTargets targets={targets} />
        <SourcesLink href="/onboarding/sources" />
      </Card>

      <Card entering={FadeInDown.delay(300).duration(400)}>
        <Text variant="headline">{t('onboarding.plan.week')}</Text>
        {planDays(plan).map((session) => {
          const exerciseNames = session.exercises.map(
            (exercise) => findExercise(library.data, exercise.exerciseId)?.name ?? '',
          );
          const shown = exerciseNames.slice(0, NAMES_SHOWN).filter(Boolean).join(' · ');
          const hidden = exerciseNames.length - NAMES_SHOWN;
          return (
            <View key={session.weekday} style={[styles.session, { gap: 2 }]}>
              <Text variant="caption" color="primaryText">
                {weekday(session.weekday)}
              </Text>
              <Text variant="bodyStrong">{t(`workout.sessionTypes.${session.type}`)}</Text>
              <Text variant="caption" color="textMuted">
                {t('workout.session', {
                  count: session.exercises.length,
                  minutes: session.estimatedMinutes,
                })}
              </Text>
              {shown ? (
                <Text variant="caption">
                  {shown}
                  {hidden > 0 ? ` ${t('workout.more', { count: hidden })}` : ''}
                </Text>
              ) : null}
            </View>
          );
        })}
      </Card>

      {/* After the plan's cards, as it is about them */}
      <Animated.View entering={FadeInDown.delay(450).duration(400)}>
        <Note tone="info" title={t('onboarding.plan.notMedical.title')}>
          {t('onboarding.plan.notMedical.body')}
        </Note>
      </Animated.View>

      <Text variant="caption" color="textMuted" align="center">
        {t('onboarding.plan.editLater')}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  session: {
    paddingVertical: 4,
  },
});
