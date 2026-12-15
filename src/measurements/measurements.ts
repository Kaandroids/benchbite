import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useSyncExternalStore } from 'react';

import { Constants } from '@/lib/database.types';
import { createDeviceChoice } from '@/lib/device-choice';
import { readItem, writeItem } from '@/lib/device-storage';
import { createListeners } from '@/lib/listeners';
import { supabase } from '@/lib/supabase';
import {
  BODY_FAT_RANGE,
  bodyFatDays,
  type BodyFatDay,
  type Measurement,
  type MeasurementKind,
  type Sex,
} from '@shared/body/body_fat';

export type { BodyFatDay, Measurement, MeasurementKind };

/** Every kind of measurement, in the order of the database's enum, which lists them (#916, ADR 0222). */
export const MEASUREMENT_KINDS: readonly MeasurementKind[] =
  Constants.public.Enums.body_measurement;

/** The lengths a measurement may have in centimetres, and body fat in percent, as the database. */
export const MEASUREMENT_RANGE = {
  length: { min: 10, max: 250 },
  bodyFat: BODY_FAT_RANGE,
} as const;

export const MEASUREMENTS_KEY = ['body-measurements'];

/** Every measurement of the signed-in user, oldest first: a few a week at most, so all at once. */
export function useMeasurements() {
  return useQuery({
    queryKey: [...MEASUREMENTS_KEY, 'all'],
    queryFn: async (): Promise<Measurement[]> => {
      const { data, error } = await supabase
        .from('body_measurements')
        .select('kind, measured_on, value')
        .order('measured_on');
      if (error) {
        throw error;
      }
      return data.map((row) => ({ kind: row.kind, measuredOn: row.measured_on, value: row.value }));
    },
  });
}

/**
 * The sex and height that body fat is estimated from, or null without a profile. Only the year of
 * birth and the like stay unread.
 */
export function useBodyFatBasis() {
  return useQuery({
    queryKey: [...MEASUREMENTS_KEY, 'basis'],
    queryFn: async (): Promise<{ sex: Sex; heightCm: number } | null> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('sex, height_cm')
        .maybeSingle();
      if (error) {
        throw error;
      }
      return data ? { sex: data.sex, heightCm: data.height_cm } : null;
    },
  });
}

/** One kind's measurements, oldest first, as a day's body fat for body fat, estimated or not. */
export type Series = { measuredOn: string; value: number; estimated: boolean }[];

/**
 * The measurements of one kind, oldest first. Body fat takes the days it was estimated too, from
 * the sex and height in `basis`; without them only the ones entered.
 */
export function seriesOf(
  kind: MeasurementKind,
  measurements: readonly Measurement[],
  basis: { sex: Sex; heightCm: number } | null,
): Series {
  if (kind === 'body_fat' && basis) {
    return bodyFatDays(measurements, basis);
  }
  return measurements
    .filter((measurement) => measurement.kind === kind)
    .map(({ measuredOn, value }) => ({ measuredOn, value, estimated: false }));
}

/** How much a series changed from its first value to its last, or null with fewer than two. */
export function seriesChange(series: Series): number | null {
  const first = series[0];
  const last = series[series.length - 1];
  if (!first || !last || series.length < 2) {
    return null;
  }
  return Math.round((last.value - first.value) * 10) / 10;
}

/** Loads the measurements again once one is logged, corrected or deleted. */
function useReload() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: [...MEASUREMENTS_KEY, 'all'] });
}

/**
 * Logs the values given for a day, in centimetres or percent; one already logged that day for the
 * same kind is replaced. Kinds not given keep what they had.
 */
export function useLogMeasurements() {
  const reload = useReload();
  return useMutation({
    meta: { where: 'Could not log the body measurements' },
    mutationFn: async ({
      day,
      values,
    }: {
      day: string;
      values: Partial<Record<MeasurementKind, number>>;
    }) => {
      const rows = Object.entries(values).map(([kind, value]) => ({
        kind: kind as MeasurementKind,
        measured_on: day,
        value,
      }));
      if (rows.length === 0) {
        return;
      }
      const { error } = await supabase
        .from('body_measurements')
        .upsert(rows, { onConflict: 'user_id,kind,measured_on' });
      if (error) {
        throw error;
      }
    },
    onSuccess: reload,
  });
}

/** Corrects the value of one measurement, in centimetres or percent. */
export function useCorrectMeasurement() {
  const reload = useReload();
  return useMutation({
    meta: { where: 'Could not correct the body measurement' },
    mutationFn: async ({
      kind,
      measuredOn,
      value,
    }: {
      kind: MeasurementKind;
      measuredOn: string;
      value: number;
    }) => {
      const { error } = await supabase
        .from('body_measurements')
        .update({ value })
        .eq('kind', kind)
        .eq('measured_on', measuredOn);
      if (error) {
        throw error;
      }
    },
    onSuccess: reload,
  });
}

/** Deletes one measurement. */
export function useDeleteMeasurement() {
  const reload = useReload();
  return useMutation({
    meta: { where: 'Could not delete the body measurement' },
    mutationFn: async ({ kind, measuredOn }: { kind: MeasurementKind; measuredOn: string }) => {
      const { error } = await supabase
        .from('body_measurements')
        .delete()
        .eq('kind', kind)
        .eq('measured_on', measuredOn);
      if (error) {
        throw error;
      }
    },
    onSuccess: reload,
  });
}

// What the phone remembers of the measurements: whether they are open on the weight card, and the
// kinds the user hid. They belong to the device, as the look of the app does.

const HIDDEN_KEY = 'progress.hiddenMeasurements';
/** Hidden until chosen: few people measure their calves. */
const HIDDEN_BY_DEFAULT: readonly MeasurementKind[] = ['calf'];

const open = createDeviceChoice('progress.measurementsOpen', ['closed', 'open'] as const, 'closed');
const hiddenListeners = createListeners();

/** Whether the measurements are open on the weight card; closed until opened. */
export function useMeasurementsOpen() {
  return open.useChoice() === 'open';
}

export function setMeasurementsOpen(isOpen: boolean) {
  open.set(isOpen ? 'open' : 'closed');
}

/** The kinds shown, in their order: all but those hidden. */
export function useShownKinds(): readonly MeasurementKind[] {
  const stored = useSyncExternalStore(hiddenListeners.subscribe, () => readItem(HIDDEN_KEY));
  return useMemo(() => {
    const hidden = stored === null ? HIDDEN_BY_DEFAULT : stored.split(',');
    return MEASUREMENT_KINDS.filter((kind) => !hidden.includes(kind));
  }, [stored]);
}

export function setShownKinds(shown: readonly MeasurementKind[]) {
  writeItem(HIDDEN_KEY, MEASUREMENT_KINDS.filter((kind) => !shown.includes(kind)).join(','));
  hiddenListeners.notify();
}
