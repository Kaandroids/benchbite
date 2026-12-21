import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { allLoaded, LoadState } from '@/components/load-state';
import { ProgressChart } from '@/components/progress-chart';
import { RangeControl } from '@/components/range-control';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { MessageView } from '@/components/ui/message-view';
import { Note } from '@/components/ui/note';
import { Screen } from '@/components/ui/screen';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { Tag } from '@/components/ui/tag';
import { Text } from '@/components/ui/text';
import { TextLink } from '@/components/ui/text-link';
import { useSourceName } from '@/health/use-store-name';
import { fromIsoDate, toIsoDate, useDateFormat, useMonthDayFormat } from '@/i18n/dates';
import { useNumberFormat } from '@/i18n/units';
import { rangeStart, type ProgressRange } from '@/lib/ranges';
import { parseDecimal } from '@/lib/math';
import { EstimatesNote } from '@/sources/estimates-note';
import { SourcesLink } from '@/sources/sources-link';
import { fonts, typography, useTheme } from '@/theme';

import { keptValue } from './kept-value';
import { shownValue, unitOf, useMeasurementFormat } from './measurement-format';
import {
  seriesChange,
  seriesOf,
  useBodyFat,
  useCorrectMeasurement,
  useDeleteMeasurement,
  useMeasurements,
  type MeasurementKind,
  type Series,
} from './measurements';

/**
 * One measurement's history (#916): its latest value and change, a chart over a range and every
 * entry, newest first, each to correct or delete. Body fat shows the days it was estimated too,
 * as rings, with how it is estimated.
 */
export function MeasurementScreen({ kind }: { kind: MeasurementKind }) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const measurements = useMeasurements();
  const bodyFat = useBodyFat();
  const format = useMeasurementFormat();
  const { format: formatNumber } = useNumberFormat();
  const monthDay = useMonthDayFormat(new Date());
  const longDate = useDateFormat('medium');
  const sourceName = useSourceName();
  const [range, setRange] = useState<ProgressRange>('threeMonths');
  const [editing, setEditing] = useState<EditedEntry | null>(null);
  const title = t(`measurements.kinds.${kind}`);

  if (!allLoaded([measurements, bodyFat])) {
    return (
      <Screen onBack={() => router.back()} title={title}>
        <LoadState queries={[measurements, bodyFat]} />
      </Screen>
    );
  }
  const series = seriesOf(kind, measurements.data ?? [], bodyFat.data ?? null);
  const latest = series[series.length - 1];
  if (!latest) {
    return (
      <Screen onBack={() => router.back()} title={title}>
        <MessageView
          icon="person"
          title={t('measurements.noneYet')}
          message={t('measurements.noneYetMessage')}
        />
      </Screen>
    );
  }

  const unit = unitOf(kind, format.length);
  const change = seriesChange(series);
  const from = toIsoDate(rangeStart(range, new Date()));
  const inRange = series.filter((day) => day.measuredOn >= from);
  const number = (value: number) => formatNumber(value, { maximumFractionDigits: 1 });

  return (
    <Screen onBack={() => router.back()} title={title}>
      <Card>
        <View style={[styles.row, { gap: spacing.sm }]}>
          <Text style={styles.value}>
            {format.number(kind, latest.value)}{' '}
            <Text variant="headline" color="textMuted">
              {unit}
            </Text>
          </Text>
          {latest.estimated ? <Tag label={t('measurements.estimatedTag')} tone="info" /> : null}
        </View>
        {latest.fromHealth ? (
          // Taken from the health store (#918, ADR 0224): where it came from, as on the weight card.
          <View style={[styles.row, { gap: spacing.xs }]}>
            <Icon name="heart" size={14} color="snack" />
            <Text variant="caption" color="textMuted">
              {t(
                latest.measuredOn === toIsoDate(new Date()) ? 'health.fromToday' : 'health.fromOn',
                {
                  date: monthDay(fromIsoDate(latest.measuredOn)),
                  source: sourceName(latest.source),
                },
              )}
            </Text>
          </View>
        ) : null}
        {change !== null && change !== 0 ? (
          <View style={[styles.row, { gap: spacing.xs }]}>
            <Icon name={change < 0 ? 'arrowDown' : 'arrowUp'} size={14} color="textMuted" />
            <Text variant="captionStrong" color="textMuted">
              {t('measurements.changeSince', {
                value: format.withUnit(kind, Math.abs(change)),
                date: monthDay(fromIsoDate(series[0]?.measuredOn ?? latest.measuredOn)),
              })}
            </Text>
          </View>
        ) : null}
        {inRange.length === 0 ? (
          <Text variant="caption" color="textMuted">
            {t('measurements.noneInRange')}
          </Text>
        ) : (
          <ProgressChart
            points={inRange.map((day) => ({
              date: fromIsoDate(day.measuredOn),
              value: shownValue(kind, format.length, day.value),
              hollow: day.estimated,
            }))}
            formatValue={(value) => `${number(value)} ${unit}`}
            formatTick={number}
            scale="decimal"
            byDate
            labelLast={false}
            description={t('measurements.chart', { name: title, count: inRange.length })}
          />
        )}
        {kind === 'body_fat' ? <Legend /> : null}
        <RangeControl
          value={range}
          onChange={setRange}
          accessibilityLabel={t('measurements.rangeLabel', { name: title })}
        />
      </Card>

      {kind === 'body_fat' ? (
        <View style={{ gap: spacing.sm }}>
          <Note tone="info" title={t('measurements.howEstimated')}>
            {t(
              bodyFat.data?.estimates === false
                ? 'measurements.howEstimatedNoSex'
                : 'measurements.howEstimatedBody',
            )}
          </Note>
          {/* Only while the app's own estimates are shown, not values typed in or from the store. */}
          {series.some((day) => day.estimated) ? <EstimatesNote /> : null}
          <SourcesLink />
        </View>
      ) : null}

      <Entries
        series={series}
        source={(entry) => sourceName(entry.source)}
        format={(value) => format.withUnit(kind, value)}
        date={(iso) => longDate(fromIsoDate(iso))}
        onEdit={setEditing}
      />
      {editing ? (
        <EditMeasurementSheet kind={kind} entry={editing} onClose={() => setEditing(null)} />
      ) : null}
    </Screen>
  );
}

/** What the dots and rings of body fat's chart are. */
function Legend() {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  return (
    <View style={[styles.row, { gap: spacing.lg }]}>
      <View style={[styles.row, { gap: spacing.xs }]}>
        <View style={[styles.dot, { backgroundColor: colors.primary }]} />
        <Text variant="caption" color="textMuted">
          {t('measurements.entered')}
        </Text>
      </View>
      <View style={[styles.row, { gap: spacing.xs }]}>
        <View style={[styles.dot, styles.ring, { borderColor: colors.primary }]} />
        <Text variant="caption" color="textMuted">
          {t('measurements.estimatedTag')}
        </Text>
      </View>
    </View>
  );
}

/**
 * Every entry, newest first, with where one from the health store came from; one kept opens to be
 * corrected or deleted, an estimate does not.
 */
function Entries({
  series,
  source,
  format,
  date,
  onEdit,
}: {
  series: Series;
  /** The app or scale an entry from the health store came from, in words. */
  source: (entry: Series[number]) => string;
  format: (value: number) => string;
  date: (iso: string) => string;
  onEdit: (entry: EditedEntry) => void;
}) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  return (
    <Card>
      <Text variant="label" accessibilityRole="header">
        {t('measurements.entries')}
      </Text>
      <View>
        {[...series].reverse().map((entry) => {
          const content = (
            <>
              <View style={styles.flex}>
                <Text variant="bodyStrong">
                  {date(entry.measuredOn)}
                  {entry.estimated ? (
                    <Text variant="captionStrong" color="textMuted">
                      {` ${t('measurements.estimated')}`}
                    </Text>
                  ) : null}
                </Text>
                {entry.fromHealth ? (
                  <View style={[styles.row, { gap: spacing.xs }]}>
                    <Icon name="heart" size={11} color="snack" />
                    <Text variant="caption" color="textMuted">
                      {source(entry)}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text variant="label">{format(entry.value)}</Text>
              {entry.estimated ? null : <Icon name="forward" size={14} color="placeholder" />}
            </>
          );
          const style = [
            styles.row,
            styles.entry,
            { gap: spacing.sm, borderTopColor: colors.track },
          ];
          return entry.estimated ? (
            <View key={entry.measuredOn} style={style}>
              {content}
            </View>
          ) : (
            <Pressable
              key={entry.measuredOn}
              accessibilityRole="button"
              accessibilityHint={t('measurements.editHint')}
              onPress={() => onEdit(entry)}
              style={({ pressed }) => [style, { opacity: pressed ? 0.6 : 1 }]}
            >
              {content}
            </Pressable>
          );
        })}
      </View>
      <Text variant="caption" color="textMuted">
        {t(
          series.some((entry) => entry.fromHealth)
            ? 'measurements.entriesNoteFromHealth'
            : 'measurements.entriesNote',
        )}
      </Text>
    </Card>
  );
}

/** An entry opened to be corrected, and whether the health store gave it. */
type EditedEntry = { measuredOn: string; value: number; fromHealth: boolean };

/**
 * Corrects one kept measurement, or deletes one the user logged. One from the health store is only
 * corrected: deleted, the next read would bring it back (ADR 0224), while a correction stays.
 */
function EditMeasurementSheet({
  kind,
  entry,
  onClose,
}: {
  kind: MeasurementKind;
  entry: EditedEntry;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors, radii, spacing } = useTheme();
  const format = useMeasurementFormat();
  const longDate = useDateFormat('medium');
  const correct = useCorrectMeasurement();
  const remove = useDeleteMeasurement();
  const shown = format.number(kind, entry.value);
  const [typed, setTyped] = useState(shown);
  const [invalid, setInvalid] = useState(false);
  const name = t(`measurements.kinds.${kind}`);
  const unit = unitOf(kind, format.length);

  const save = () => {
    // Unchanged, it stays as kept: inches rounded to a tenth would not give the same centimetres.
    if (typed === shown) {
      onClose();
      return;
    }
    const number = parseDecimal(typed);
    const value = number === null ? null : keptValue(kind, number, format.length);
    setInvalid(value === null);
    if (value === null) {
      return;
    }
    correct
      .mutateAsync({ kind, measuredOn: entry.measuredOn, value })
      .then(onClose)
      .catch(() => {});
  };

  return (
    <Sheet onClose={onClose}>
      <View style={{ gap: spacing.xs }}>
        <SheetTitle>{name}</SheetTitle>
        <Text color="textMuted">{longDate(fromIsoDate(entry.measuredOn))}</Text>
      </View>
      <View
        style={[
          styles.row,
          styles.field,
          {
            gap: spacing.sm,
            paddingHorizontal: spacing.md,
            borderRadius: radii.md,
            backgroundColor: colors.surface,
            borderColor: invalid ? colors.danger : colors.border,
          },
        ]}
      >
        <TextInput
          accessibilityLabel={t('measurements.fieldLabel', { name, unit })}
          value={typed}
          onChangeText={setTyped}
          keyboardType="decimal-pad"
          selectTextOnFocus
          autoFocus
          maxLength={5}
          style={[typography.headline, styles.flex, { color: colors.text }]}
        />
        <Text variant="bodyStrong" color="textMuted">
          {unit}
        </Text>
      </View>
      {invalid ? (
        <Text variant="caption" color="danger">
          {t(kind === 'body_fat' ? 'measurements.bodyFatRange' : 'measurements.range')}
        </Text>
      ) : null}
      {correct.isError || remove.isError ? (
        <Text color="danger">{t('measurements.saveError')}</Text>
      ) : null}
      <Button label={t('measurements.save')} loading={correct.isPending} onPress={save} />
      {entry.fromHealth ? null : (
        <TextLink
          label={t('measurements.delete')}
          tone="danger"
          disabled={remove.isPending}
          onPress={() => {
            remove
              .mutateAsync({ kind, measuredOn: entry.measuredOn })
              .then(onClose)
              .catch(() => {});
          }}
        />
      )}
    </Sheet>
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
  value: {
    fontFamily: fonts.black,
    fontSize: 32,
    lineHeight: 38,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  ring: {
    borderWidth: 2,
  },
  entry: {
    minHeight: 48,
    borderTopWidth: 1,
  },
  field: {
    minHeight: 52,
    borderWidth: 1.5,
  },
});
