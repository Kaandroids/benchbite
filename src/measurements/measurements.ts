import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useMemo, useSyncExternalStore } from 'react';

import { addDays, toIsoDate } from '@/i18n/dates';
import { Constants, type Database } from '@/lib/database.types';
import { createDeviceChoice } from '@/lib/device-choice';
import { readItem, writeItem } from '@/lib/device-storage';
import { createListeners } from '@/lib/listeners';
import { supabase } from '@/lib/supabase';

export type MeasurementKind = Database['public']['Enums']['body_measurement'];

/**
 * A measurement as kept: its kind, its day (YYYY-MM-DD), its value in cm or percent, and whether the
 * health store gave it, with the app or scale that measured it (#918, ADR 0224).
 */
export type Measurement = {
  kind: MeasurementKind;
  measuredOn: string;
  value: number;
  fromHealth: boolean;
  source: string | null;
};

/** Every kind of measurement, in the order of the database's enum, which lists them (#916, ADR 0222). */
export const MEASUREMENT_KINDS: readonly MeasurementKind[] =
  Constants.public.Enums.body_measurement;

/** The lengths a measurement may have in centimetres, and body fat in percent, as the database. */
export const MEASUREMENT_RANGE = {
  length: { min: 10, max: 250 },
  bodyFat: { min: 2, max: 75 },
} as const;

export const MEASUREMENTS_KEY = ['body-measurements'];

/** Every measurement of the signed-in user, oldest first: a few a week at most, so all at once. */
export function useMeasurements() {
  return useQuery({
    queryKey: [...MEASUREMENTS_KEY, 'all'],
    queryFn: async (): Promise<Measurement[]> => {
      const { data, error } = await supabase
        .from('body_measurements')
        .select('kind, measured_on, value, from_health, source')
        .order('measured_on');
      if (error) {
        throw error;
      }
      return data.map((row) => ({
        kind: row.kind,
        measuredOn: row.measured_on,
        value: row.value,
        fromHealth: row.from_health,
        source: row.source,
      }));
    },
  });
}

/**
 * One kind's measurements, oldest first, as a day's body fat for body fat, estimated or not; each
 * with whether the health store gave it, and from which app or scale.
 */
export type Series = {
  measuredOn: string;
  value: number;
  estimated: boolean;
  fromHealth: boolean;
  source: string | null;
}[];

/**
 * The user's body fat on each day, entered or else estimated, as the database works it out for the
 * app, Bite and the connector alike (body_fat_days(), ADR 0223); and whether it estimates any,
 * which it does not without the sex.
 */
export type BodyFat = {
  days: { measuredOn: string; value: number; estimated: boolean }[];
  estimates: boolean;
};

/** Every day's body fat of the signed-in user, oldest first, and whether any is estimated. */
export function useBodyFat() {
  return useQuery({
    queryKey: [...MEASUREMENTS_KEY, 'body-fat'],
    queryFn: async (): Promise<BodyFat> => {
      const [days, profile] = await Promise.all([
        // Every day up to today's, which may be a day ahead of the server's.
        supabase.rpc('body_fat_days', {
          from_day: '1900-01-01',
          to_day: toIsoDate(addDays(new Date(), 1)),
        }),
        supabase.from('profiles').select('sex').maybeSingle(),
      ]);
      if (days.error) {
        throw days.error;
      }
      if (profile.error) {
        throw profile.error;
      }
      return {
        days: days.data.map((day) => ({
          measuredOn: day.day,
          value: day.value,
          estimated: day.estimated,
        })),
        estimates: profile.data !== null && profile.data.sex !== 'unspecified',
      };
    },
  });
}

/**
 * The measurements of one kind, oldest first. Body fat takes its days from `bodyFat`, estimated
 * ones too, and where an entered one came from from the measurements; until they load, only the
 * ones kept.
 */
export function seriesOf(
  kind: MeasurementKind,
  measurements: readonly Measurement[],
  bodyFat: BodyFat | null,
): Series {
  const kept = measurements.filter((measurement) => measurement.kind === kind);
  if (kind === 'body_fat' && bodyFat) {
    const byDay = new Map(kept.map((measurement) => [measurement.measuredOn, measurement]));
    return bodyFat.days.map((day) => {
      const row = day.estimated ? undefined : byDay.get(day.measuredOn);
      return { ...day, fromHealth: row?.fromHealth ?? false, source: row?.source ?? null };
    });
  }
  return kept.map(({ measuredOn, value, fromHealth, source }) => ({
    measuredOn,
    value,
    estimated: false,
    fromHealth,
    source,
  }));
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

/**
 * Loads the measurements again once one is logged, corrected or deleted, here or by Bite's card;
 * body fat with them, as it is worked out from them.
 */
export function reloadMeasurements(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: MEASUREMENTS_KEY });
}

function useReload() {
  const queryClient = useQueryClient();
  return () => reloadMeasurements(queryClient);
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
