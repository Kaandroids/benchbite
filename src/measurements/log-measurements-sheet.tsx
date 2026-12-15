import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TextLink } from '@/components/ui/text-link';
import { addDays, fromIsoDate, toIsoDate, useMonthDayFormat } from '@/i18n/dates';
import { parseDecimal } from '@/lib/math';
import { typography, useTheme } from '@/theme';

import { keptValue } from './kept-value';
import { unitOf, useMeasurementFormat } from './measurement-format';
import {
  seriesOf,
  useBodyFatBasis,
  useLogMeasurements,
  useMeasurements,
  useShownKinds,
  type MeasurementKind,
} from './measurements';

/** How many days back a measurement can be logged, today included. */
const DAYS_BACK = 14;
/** The share of the screen the fields take at most, so that the sheet keeps its button in view. */
const SCROLL_SHARE = 0.55;

/**
 * Logs the shown measurements of a day, today unless another of the last two weeks is chosen. A
 * field left empty keeps the kind's last value; body fat left empty is estimated.
 */
export function LogMeasurementsSheet({
  onClose,
  onChoose,
}: {
  onClose: () => void;
  /** Opens the choice of measurements to show, in place of this sheet. */
  onChoose: () => void;
}) {
  const { t } = useTranslation();
  const { colors, radii, spacing } = useTheme();
  const { height } = useWindowDimensions();
  const shown = useShownKinds();
  const measurements = useMeasurements();
  const basis = useBodyFatBasis();
  const format = useMeasurementFormat();
  const monthDay = useMonthDayFormat();
  const log = useLogMeasurements();
  const today = new Date();
  const [day, setDay] = useState(toIsoDate(today));
  const [choosingDay, setChoosingDay] = useState(false);
  const [typed, setTyped] = useState<Partial<Record<MeasurementKind, string>>>({});
  const [invalid, setInvalid] = useState<MeasurementKind[]>([]);

  const dayLabel = (iso: string) =>
    iso === toIsoDate(today)
      ? t('measurements.today', { date: monthDay(fromIsoDate(iso)) })
      : monthDay(fromIsoDate(iso));

  const save = () => {
    const values: Partial<Record<MeasurementKind, number>> = {};
    const wrong: MeasurementKind[] = [];
    for (const kind of shown) {
      const text = typed[kind];
      if (!text?.trim()) {
        continue;
      }
      const number = parseDecimal(text);
      const value = number === null ? null : keptValue(kind, number, format.length);
      if (value === null) {
        wrong.push(kind);
      } else {
        values[kind] = value;
      }
    }
    setInvalid(wrong);
    if (wrong.length > 0) {
      return;
    }
    log
      .mutateAsync({ day, values })
      .then(onClose)
      .catch(() => {});
  };

  const all = measurements.data ?? [];
  return (
    <Sheet onClose={onClose}>
      <View style={[styles.row, { gap: spacing.md }]}>
        <View style={styles.flex}>
          <SheetTitle>{t('measurements.logTitle')}</SheetTitle>
        </View>
        <TextLink label={t('measurements.choose')} onPress={onChoose} />
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('measurements.dayLabel', { day: dayLabel(day) })}
        accessibilityState={{ expanded: choosingDay }}
        onPress={() => setChoosingDay(!choosingDay)}
        style={[
          styles.row,
          styles.day,
          {
            gap: spacing.xs,
            paddingHorizontal: spacing.md,
            borderRadius: radii.md,
            backgroundColor: colors.track,
          },
        ]}
      >
        <Text variant="captionStrong">{dayLabel(day)}</Text>
        <Icon name={choosingDay ? 'up' : 'down'} size={12} color="textMuted" />
      </Pressable>
      {choosingDay ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={[styles.row, { gap: spacing.sm }]}>
            {Array.from({ length: DAYS_BACK }, (_, back) => toIsoDate(addDays(today, -back))).map(
              (iso) => (
                <Chip
                  key={iso}
                  label={dayLabel(iso)}
                  selected={iso === day}
                  onPress={() => {
                    setDay(iso);
                    setChoosingDay(false);
                  }}
                />
              ),
            )}
          </View>
        </ScrollView>
      ) : null}

      {shown.length === 0 ? (
        <Text color="textMuted">{t('measurements.noneShown')}</Text>
      ) : (
        <ScrollView
          style={{ maxHeight: height * SCROLL_SHARE }}
          keyboardShouldPersistTaps="handled"
        >
          {shown.map((kind) => {
            const series = seriesOf(kind, all, basis.data ?? null);
            const latest = series[series.length - 1];
            const name = t(`measurements.kinds.${kind}`);
            const unit = unitOf(kind, format.length);
            let hint: string | null = null;
            if (latest && kind === 'body_fat' && latest.estimated) {
              hint = t('measurements.estimateNow', { value: format.withUnit(kind, latest.value) });
            } else if (latest) {
              hint = t('measurements.last', {
                value: format.withUnit(kind, latest.value),
                date: monthDay(fromIsoDate(latest.measuredOn)),
              });
            }
            const wrong = invalid.includes(kind);
            return (
              <View
                key={kind}
                style={[
                  styles.row,
                  styles.field,
                  { gap: spacing.md, borderTopColor: colors.track },
                ]}
              >
                <View style={styles.flex}>
                  <Text variant="bodyStrong">{name}</Text>
                  {wrong ? (
                    <Text variant="caption" color="danger">
                      {t(kind === 'body_fat' ? 'measurements.bodyFatRange' : 'measurements.range')}
                    </Text>
                  ) : hint ? (
                    <Text variant="caption" color="textMuted">
                      {hint}
                    </Text>
                  ) : null}
                </View>
                <View
                  style={[
                    styles.row,
                    styles.input,
                    {
                      gap: spacing.xs,
                      paddingHorizontal: spacing.md,
                      borderRadius: radii.md,
                      backgroundColor: colors.track,
                      borderColor: wrong ? colors.danger : colors.track,
                    },
                  ]}
                >
                  <TextInput
                    accessibilityLabel={t('measurements.fieldLabel', { name, unit })}
                    value={typed[kind] ?? ''}
                    onChangeText={(text) => setTyped((now) => ({ ...now, [kind]: text }))}
                    keyboardType="decimal-pad"
                    selectTextOnFocus
                    maxLength={5}
                    placeholder={latest ? format.number(kind, latest.value) : undefined}
                    placeholderTextColor={colors.placeholder}
                    style={[typography.label, styles.flex, styles.number, { color: colors.text }]}
                  />
                  <Text variant="captionStrong" color="textMuted">
                    {unit}
                  </Text>
                </View>
              </View>
            );
          })}
          {shown.includes('body_fat') ? (
            <Text variant="caption" color="textMuted" style={{ paddingTop: spacing.sm }}>
              {t(
                basis.data?.sex === 'unspecified'
                  ? 'measurements.bodyFatNoEstimate'
                  : 'measurements.bodyFatNote',
              )}
            </Text>
          ) : null}
        </ScrollView>
      )}

      {log.isError ? <Text color="danger">{t('measurements.saveError')}</Text> : null}
      <Button
        label={t('measurements.save')}
        loading={log.isPending}
        disabled={shown.every((kind) => !typed[kind]?.trim())}
        onPress={save}
      />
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
  day: {
    alignSelf: 'flex-start',
    minHeight: 36,
  },
  field: {
    minHeight: 56,
    borderTopWidth: 1,
  },
  input: {
    width: 120,
    height: 44,
    borderWidth: 1.5,
  },
  number: {
    textAlign: 'right',
    paddingVertical: 0,
  },
});
