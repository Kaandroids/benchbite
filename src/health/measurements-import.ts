// Body fat and waist taken from the phone's health store, as from a smart scale (#918, ADR 0224),
// as the weight is (weight-import.ts): while the store is connected and they are read, the last 30
// days' measurements go to import_body_measurements() as the latest of each kind and day; it keeps
// them unless the user logged that kind that day, and writes only what changed.
import type { QueryClient } from '@tanstack/react-query';

import { lastDays, toIsoDate } from '@/i18n/dates';
import { supabase } from '@/lib/supabase';
import { reloadMeasurements } from '@/measurements/measurements';

import { mayImport, oneAtATime, signedInUser, stillImporting } from './import-guard';
import { measurementsSince } from './platform';
import type { MeasurementReading, StoreMeasurementKind } from './types';

/** How many days, today among them, each read goes back. */
const READ_DAYS = 30;

/** The latest measurement of each kind and day, by the phone's day, oldest first. */
export function latestPerKindAndDay(
  readings: readonly MeasurementReading[],
): { day: string; kind: StoreMeasurementKind; value: number; source: string | null }[] {
  const latest = new Map<string, MeasurementReading>();
  for (const reading of readings) {
    const key = `${toIsoDate(reading.at)} ${reading.kind}`;
    const kept = latest.get(key);
    if (!kept || reading.at >= kept.at) latest.set(key, reading);
  }
  return [...latest.values()]
    .map(({ at, kind, value, source }) => ({ day: toIsoDate(at), kind, value, source }))
    .sort((a, b) => a.day.localeCompare(b.day) || a.kind.localeCompare(b.kind));
}

async function importNow(queryClient: QueryClient): Promise<boolean> {
  if (!mayImport('measurements')) return false;
  const userId = await signedInUser();
  const now = new Date();
  const measurements = latestPerKindAndDay(await measurementsSince(lastDays(READ_DAYS, now)));
  // Another user may have signed in while the store was read, which lets go of the connection.
  if (!measurements.length || !(await stillImporting('measurements', userId))) return false;
  const { data, error } = await supabase.rpc('import_body_measurements', {
    measurements,
    today: toIsoDate(now),
  });
  if (error) throw error;
  const changed = (data ?? 0) > 0;
  if (changed) await reloadMeasurements(queryClient);
  return changed;
}

/** Reads the store's last 30 days of body fat and waist and keeps them; whether any changed. */
export const importHealthMeasurements = oneAtATime(importNow);
