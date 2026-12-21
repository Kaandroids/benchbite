import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { closeThen } from '@/components/ui/sheet';
import { PillButton } from '@/components/ui/pill-button';
import { Text } from '@/components/ui/text';
import { TextLink } from '@/components/ui/text-link';
import { useSourceName } from '@/health/use-store-name';
import { fromIsoDate, useMonthDayFormat } from '@/i18n/dates';
import { EstimatesNote } from '@/sources/estimates-note';
import { SourcesLink } from '@/sources/sources-link';
import { useTheme } from '@/theme';

import { ChooseMeasurementsSheet } from './choose-measurements-sheet';
import { LogMeasurementsSheet } from './log-measurements-sheet';
import { useMeasurementFormat } from './measurement-format';
import {
  seriesChange,
  seriesOf,
  setMeasurementsOpen,
  useBodyFat,
  useMeasurements,
  useMeasurementsOpen,
  useShownKinds,
  type MeasurementKind,
} from './measurements';

/**
 * The small button at the top of the weight card that opens and closes the body measurements in
 * it (#916). The phone remembers which.
 */
export function MeasurementsToggle() {
  const { t } = useTranslation();
  const { colors, radii, spacing } = useTheme();
  const open = useMeasurementsOpen();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityHint={t(open ? 'measurements.closeHint' : 'measurements.openHint')}
      onPress={() => setMeasurementsOpen(!open)}
      hitSlop={6}
      style={[
        styles.toggle,
        {
          gap: spacing.xs,
          paddingHorizontal: spacing.sm,
          borderRadius: radii.md,
          borderColor: colors.primary,
          backgroundColor: open ? colors.selected : colors.surface,
        },
      ]}
    >
      <Icon name="person" size={14} color="primary" />
      <Text variant="captionStrong">{t('measurements.title')}</Text>
      <Icon name={open ? 'up' : 'down'} size={12} color="textMuted" />
    </Pressable>
  );
}

/**
 * The body measurements in the weight card, while open: each kind shown with its latest value and
 * its change since the first, which opens its history, and a button to log new ones.
 */
export function MeasurementsSection() {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const measurements = useMeasurements();
  const bodyFat = useBodyFat();
  const shown = useShownKinds();
  const format = useMeasurementFormat();
  const monthDay = useMonthDayFormat();
  const sourceName = useSourceName();
  // What the heart beside a value from the health store means (#918, ADR 0224).
  const fromHealthLabel = t('measurements.fromHealth', { store: sourceName(null) });
  const [sheet, setSheet] = useState<'log' | 'choose' | null>(null);
  const close = () => setSheet(null);

  let content;
  // Either failing leaves nothing to show: both are loaded again.
  if (
    (measurements.isError && measurements.data === undefined) ||
    (bodyFat.isError && bodyFat.data === undefined)
  ) {
    content = (
      <View style={{ gap: spacing.xs }}>
        <Text variant="caption" color="textMuted">
          {t('measurements.loadError')}
        </Text>
        <TextLink
          label={t('common.tryAgain')}
          align="start"
          onPress={() => void Promise.all([measurements.refetch(), bodyFat.refetch()])}
        />
      </View>
    );
  } else if (measurements.data === undefined || bodyFat.data === undefined) {
    content = <ActivityIndicator color={colors.primary} accessibilityLabel={t('common.loading')} />;
  } else if (measurements.data.length === 0) {
    content = (
      <View style={{ gap: spacing.md }}>
        <View style={{ gap: spacing.xs }}>
          <Text variant="label" accessibilityRole="header">
            {t('measurements.title')}
          </Text>
          <Text color="textMuted">{t('measurements.empty')}</Text>
        </View>
        <Button label={t('measurements.logTitle')} onPress={() => setSheet('log')} />
      </View>
    );
  } else {
    const all = measurements.data;
    const last = all[all.length - 1];
    const rows = shown.map((kind) => {
      const series = seriesOf(kind, all, bodyFat.data ?? null);
      return { kind, latest: series[series.length - 1], change: seriesChange(series) };
    });
    // Only the app's own estimate is called one, not a value typed in or from the health store.
    const bodyFatEstimated = rows.some(
      ({ kind, latest }) => kind === 'body_fat' && latest?.estimated === true,
    );
    content = (
      <>
        <View style={[styles.row, { gap: spacing.md }]}>
          <View style={styles.flex}>
            <Text variant="label" accessibilityRole="header">
              {t('measurements.title')}
            </Text>
            {last ? (
              <Text variant="caption" color="textMuted">
                {t('measurements.lastLogged', { date: monthDay(fromIsoDate(last.measuredOn)) })}
              </Text>
            ) : null}
          </View>
          <PillButton
            label={t('measurements.log')}
            accessibilityLabel={t('measurements.logTitle')}
            onPress={() => setSheet('log')}
          />
        </View>
        <View>
          {rows.map(({ kind, latest, change }) => (
            <MeasurementRow
              key={kind}
              kind={kind}
              value={latest ? format.withUnit(kind, latest.value) : null}
              estimated={latest?.estimated ?? false}
              fromHealthLabel={latest?.fromHealth ? fromHealthLabel : null}
              change={change}
              formatChange={(value) => format.number(kind, Math.abs(value))}
            />
          ))}
        </View>
        {rows.some(({ latest }) => latest?.fromHealth) ? (
          <View style={[styles.row, { gap: spacing.xs }]}>
            <Icon name="heart" size={12} color="snack" />
            <Text variant="caption" color="textMuted">
              {fromHealthLabel}
            </Text>
          </View>
        ) : null}
        {shown.includes('body_fat') ? (
          <>
            {bodyFatEstimated ? <EstimatesNote /> : null}
            <SourcesLink />
          </>
        ) : null}
      </>
    );
  }

  return (
    <View
      style={[
        styles.section,
        { gap: spacing.sm, paddingTop: spacing.md, borderTopColor: colors.border },
      ]}
    >
      {content}
      {sheet === 'log' ? (
        <LogMeasurementsSheet
          onClose={close}
          onChoose={closeThen(close, () => setSheet('choose'))}
        />
      ) : null}
      {/* The choice goes back to logging, which it was opened from. */}
      {sheet === 'choose' ? (
        <ChooseMeasurementsSheet onClose={closeThen(close, () => setSheet('log'))} />
      ) : null}
    </View>
  );
}

type MeasurementRowProps = {
  kind: MeasurementKind;
  /** The latest value with its unit, or null before the first. */
  value: string | null;
  estimated: boolean;
  /** Where the latest value came from, when the health store gave it, which a heart marks. */
  fromHealthLabel: string | null;
  /** The change since the first, in centimetres or percent; null before a second. */
  change: number | null;
  formatChange: (value: number) => string;
};

function MeasurementRow({
  kind,
  value,
  estimated,
  fromHealthLabel,
  change,
  formatChange,
}: MeasurementRowProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const name = t(`measurements.kinds.${kind}`);
  // No change says nothing, so it is left out with the arrow it would need.
  const changed = change !== null && change !== 0 ? change : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        name,
        value ?? t('measurements.notLogged'),
        estimated ? t('measurements.estimated') : null,
        fromHealthLabel,
        changed !== null
          ? t(changed < 0 ? 'measurements.down' : 'measurements.up', {
              value: formatChange(changed),
            })
          : null,
      ]
        .filter(Boolean)
        .join(', ')}
      onPress={() => router.push({ pathname: '/progress/measurement', params: { kind } })}
      style={({ pressed }) => [
        styles.row,
        styles.measurement,
        { gap: spacing.sm, borderTopColor: colors.track, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <View style={[styles.row, styles.flex, { gap: spacing.xs }]}>
        <Text variant="bodyStrong">
          {name}
          {estimated ? (
            <Text variant="captionStrong" color="textMuted">
              {` ${t('measurements.estimated')}`}
            </Text>
          ) : null}
        </Text>
        {fromHealthLabel ? <Icon name="heart" size={13} color="snack" /> : null}
      </View>
      {changed !== null ? (
        <View style={[styles.row, { gap: 2 }]}>
          <Icon name={changed < 0 ? 'arrowDown' : 'arrowUp'} size={12} color="textMuted" />
          <Text variant="captionStrong" color="textMuted">
            {formatChange(changed)}
          </Text>
        </View>
      ) : null}
      <Text variant="label" color={value ? 'text' : 'textMuted'} style={styles.value}>
        {value ?? '–'}
      </Text>
      <Icon name="forward" size={14} color="placeholder" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 32,
    borderWidth: 2,
  },
  section: {
    borderTopWidth: StyleSheet.hairlineWidth * 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  flex: {
    flex: 1,
  },
  measurement: {
    minHeight: 44,
    borderTopWidth: 1,
  },
  value: {
    minWidth: 76,
    textAlign: 'right',
  },
});
