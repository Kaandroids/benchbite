import { Redirect, useLocalSearchParams } from 'expo-router';

import { oneOf } from '@/lib/one-of';
import { MeasurementScreen } from '@/measurements/measurement-screen';
import { MEASUREMENT_KINDS } from '@/measurements/measurements';

/** One body measurement's history, opened from the weight card (#916). */
export default function ProgressMeasurement() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  const known = oneOf(MEASUREMENT_KINDS, kind);
  return known ? <MeasurementScreen kind={known} /> : <Redirect href="/progress" />;
}
