// Keeping what a watch measured on the logs it belongs to (ADR 0099). Watch apps write to the
// phone's health store late or in parts, so for a day after a workout its log is read again each
// time the app comes to the front, and each read is sent; set_workout_health() keeps what changed.
// Older logs that keep nothing yet, as while the store was not connected, are read once a day for
// a month (ADR 0192).
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { LOGS_KEY, logsWithoutHealth, recentLogs } from '@/history/history';
import { toIsoDate } from '@/i18n/dates';
import { reportError } from '@/lib/reporting';
import { useUserId } from '@/providers/session-provider';

import {
  HEALTH_READS,
  isHealthConnected,
  olderLogsReadOn,
  setOlderLogsReadOn,
  setHealthConnected,
  useHealthConnected,
} from './connection';
import { hasHealthAppConsent } from './health-app-consent';
import { OUTSIDE_WORKOUTS_KEY } from './outside-workouts-key';
import type { WorkoutStats } from './types';
import { READ_KINDS } from './read-kinds';
import { hasHeartRate, keepWorkoutHealth, READ_FOR_MS, readWorkoutHealth } from './workout-health';
import { saveRecentWorkouts } from './workout-write';

/**
 * What follows a workout just logged: what the watch measured is kept with it, and then it is saved
 * to the store with the calories that gives it. Logging it and this are separate calls: what fails
 * here is done again by the catch-up (ADR 0099, ADR 0105).
 */
export async function afterWorkoutLogged(
  queryClient: QueryClient,
  logId: number,
  stats: WorkoutStats | null | undefined,
  { followedOnWatch = false }: { followedOnWatch?: boolean } = {},
): Promise<void> {
  // The log may hide a watch's copy of it among other apps' workouts (ADR 0106).
  void queryClient.invalidateQueries({ queryKey: OUTSIDE_WORKOUTS_KEY });
  if (hasHeartRate(stats)) {
    try {
      if (await keepWorkoutHealth(logId, stats)) {
        await queryClient.invalidateQueries({ queryKey: LOGS_KEY });
      }
    } catch (error) {
      reportError('Could not keep the watch’s data', error);
    }
  }
  // A workout the watch followed it saves itself, which reaches this store only after the watch
  // hears of the finish: saved now, the phone's copy would count its calories twice until the
  // catch-up, which keeps the store right from then (ADR 0105, ADR 0113).
  if (followedOnWatch) return;
  try {
    await saveRecentWorkouts(queryClient);
  } catch (error) {
    reportError('Could not save the workout to the store', error);
  }
}

/** How far back logs that keep nothing a watch measured are read again (ADR 0192). */
export const OLDER_LOGS_FOR_MS = 30 * 24 * 3600 * 1000;

/**
 * Reads the logs of the last day again, and once a day the older ones of the last month that keep
 * nothing a watch measured, and sends each read; whether any log changed.
 */
export async function catchUpWorkoutHealth(queryClient: QueryClient): Promise<boolean> {
  if (!isHealthConnected()) return false;
  const now = Date.now();
  const dayAgo = new Date(now - READ_FOR_MS);
  const today = toIsoDate(new Date(now));
  const logs: { id: number; startedAt: Date; finishedAt: Date }[] = await recentLogs(dayAgo);
  const older = olderLogsReadOn() !== today;
  if (older) logs.push(...(await logsWithoutHealth(new Date(now - OLDER_LOGS_FOR_MS), dayAgo)));
  let changed = false;
  for (const log of logs) {
    try {
      const stats = await readWorkoutHealth(log.startedAt, log.finishedAt);
      if (stats) changed = (await keepWorkoutHealth(log.id, stats)) || changed;
    } catch (error) {
      // A log deleted meanwhile, or a failed call: the others go on.
      reportError('Could not keep the watch’s data of a workout', error);
    }
  }
  if (older) setOlderLogsReadOn(today);
  if (changed) await queryClient.invalidateQueries({ queryKey: LOGS_KEY });
  return changed;
}

/**
 * Whether reading may go on. The consent is the account's: disconnecting on one phone ends it on
 * the others too, which let go of their connection here, at each start and return to the front
 * (ADR 0166). Without an answer, as offline, reading goes on.
 */
async function checkConsent(): Promise<boolean> {
  try {
    if (await hasHealthAppConsent()) return true;
  } catch (error) {
    reportError('Could not check the health app consent', error);
    return true;
  }
  setHealthConnected(false);
  return false;
}

/** The catch-up running now and whose it is, so that coming to the front again starts no other. */
let running: { userId: string; done: Promise<unknown> } | null = null;

/**
 * Catches up on the last day's logs and saves them to the store, and takes the store's new weights
 * and steps, as the app starts and each time it comes to the front.
 */
export function HealthCatchUp() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  const connected = useHealthConnected();
  useEffect(() => {
    if (!userId || !connected) return;
    const run = () => {
      if (running?.userId === userId) return;
      const current = {
        userId,
        done: checkConsent()
          .then((holds) =>
            holds
              ? Promise.all([
                  catchUpWorkoutHealth(queryClient)
                    .catch((error: unknown) =>
                      reportError('Could not catch up on the workouts’ health data', error),
                    )
                    .then(() => saveRecentWorkouts(queryClient))
                    .catch((error: unknown) =>
                      reportError('Could not save the workouts to the health store', error),
                    ),
                  ...HEALTH_READS.map((kind) =>
                    READ_KINDS[kind]
                      .bringIn(queryClient)
                      .catch((error: unknown) =>
                        reportError(`Could not take the ${kind} from the health store`, error),
                      ),
                  ),
                ])
              : null,
          )
          .finally(() => {
            if (running === current) running = null;
          }),
      };
      running = current;
    };
    run();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') run();
    });
    return () => subscription.remove();
  }, [userId, connected, queryClient]);
  return null;
}
