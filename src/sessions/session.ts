// The workout in progress (ADR 0020). It lives on the device until it is finished, so that a lost
// connection or a closed app loses nothing; only one workout runs at a time.
import { randomUUID } from 'expo-crypto';
import { useSyncExternalStore } from 'react';

import { toIsoDate } from '@/i18n/dates';
import { readVersioned, writeVersioned } from '@/lib/device-storage';
import { createListeners } from '@/lib/listeners';
import { SET_LIMITS, setKindOf, type SetField, type SetKind } from '@/sets/fields';
import {
  MAX_SETS,
  missingFields,
  pickSetValues,
  recordedValues,
  type SetValues,
} from '@/sets/values';
import { joinedWithNext } from '@/workouts/supersets';
import { resizeTargets, type SetTarget } from '@/workouts/set-targets';
import type { Workout, WorkoutTarget } from '@/workouts/workouts';

import type { Bests, MetricsOf } from './records';

export type SessionSet = SetValues & {
  done: boolean;
  /** When it was done, as the end of a workout left open; missing in older workouts. */
  doneAt?: number;
  /** Whether the weight was filled in from an earlier set of the workout, not typed or from last time. */
  carried?: boolean;
  /**
   * When each of its values was last changed, and when it was last ticked or unticked, on the phone
   * or the watch: an older change that arrives late does not undo a newer one (ADR 0109). A value
   * with no time here was not typed, and shows as a suggestion.
   */
  valuesAt?: Partial<Record<keyof SetValues, number>>;
  doneChangedAt?: number;
  /** The time a timed set aims for (ADR 0138), shown in its time until the clock measures it. */
  targetSeconds?: number;
};

/** The longest a workout can be, as log_workout() accepts it. */
export const MAX_WORKOUT_MS = 12 * 3600 * 1000;

export type SessionExercise = {
  exerciseId: string;
  target: WorkoutTarget;
  restSeconds: number;
  /**
   * The superset it is in, done in rounds with its rest after each round (ADR 0137); none on its
   * own, and in a workout started before supersets.
   */
  superset?: number | null;
  sets: SessionSet[];
  /** The sets of the exercise's latest log, shown as "last time". */
  last: SetValues[];
  /**
   * The exercise's records before the workout, which sets are compared with; missing in a workout
   * started before they were kept, or without a connection.
   */
  bests?: Bests;
};

/** A clock that counts up for a timed set, until it is stopped. */
export type SetClock = {
  exercise: number;
  set: number;
  startedAt: number;
};

export type Session = {
  /**
   * Sent with the log, so that the workout is saved once however often it is sent (a lost
   * response, a retry). Missing in workouts started before it was kept.
   */
  id?: string;
  userId: string;
  workoutId: number;
  /** The workout's name and type when it started, for showing it while it runs. */
  name: string | null;
  type: Workout['type'];
  startedAt: number;
  exercises: SessionExercise[];
  /** The exercise that is open. */
  current: number;
  /** The rest after a set, until the time it ends. */
  rest: { endsAt: number; seconds: number } | null;
  clock: SetClock | null;
  /** What the workout had when it started; sets added on the way do not count. */
  planned: { exercises: number; sets: number };
  /**
   * The planned day the workout counts for instead of today, saved with the log (ADR 0028), as
   * YYYY-MM-DD: from that day to the day it started.
   */
  move?: { from: string; to: string };
  /** The ids of the latest commands from the watch it applied, so that each applies once (ADR 0109). */
  watchCommands?: string[];
  /** When the rest was last started, changed or ended by hand, which a late tick does not undo. */
  restChangedAt?: number;
  /**
   * When the open exercise was last picked, on the phone or the watch, or moved on by a tick, which
   * a late pick or tick does not undo (ADR 0117).
   */
  currentChangedAt?: number;
  /**
   * The watch follows the workout, started there too or joined from it: it signals the end of a
   * rest while it is heard (ADR 0112, ADR 0114).
   */
  watchFollows?: boolean;
  /**
   * The finish from the watch being saved, by its command's id and when it was done there: kept
   * until it is saved or given up, also when the app is ended meanwhile (ADR 0118).
   */
  watchFinish?: { id: string; at: number };
};

/**
 * The workout's id, which the watch knows it by and a save is kept by; one started before ids were
 * kept is named by its start.
 */
export function workoutIdOf(session: Pick<Session, 'id' | 'startedAt'>): string {
  return session.id ?? `started-${session.startedAt}`;
}

/** Sets of an exercise's latest log, in order. */
export type LastSets = Record<string, SetValues[]>;

/**
 * Each set's target, by the place of its exercise in the workout, with the exercise they were
 * worked out for: the workout the app holds can be older than the database's (#617).
 */
export type SetTargets = Record<number, { exerciseId: string; sets: SetTarget[] }>;

/** Each exercise's records before the workout. */
export type ExerciseBests = Record<string, Bests>;

const KEY = 'session.current';
/** Raised when the session changes shape, so that an older one is dropped instead of misread. */
const VERSION = 2;

let loaded = false;
let session: Session | null = null;
const listeners = createListeners();

function load(): Session | null {
  return readVersioned<Session>(KEY, VERSION, 'session');
}

function store(value: Session | null) {
  writeVersioned(KEY, VERSION, 'session', value);
}

/** The workout in progress as it is now, for what reads it outside a screen. */
export function activeSession(): Session | null {
  if (!loaded) {
    session = load();
    loaded = true;
  }
  return session;
}

function set(value: Session | null) {
  session = value;
  loaded = true;
  store(value);
  listeners.notify();
}

/** The signed-in user's workout in progress, if there is one. */
export function useActiveSession(userId: string | undefined): Session | null {
  const value = useSyncExternalStore(listeners.subscribe, activeSession);
  return value && value.userId === userId ? value : null;
}

/** Changes the workout in progress, if there is one. */
export function updateSession(change: (current: Session) => Session) {
  const value = activeSession();
  if (value) {
    set(change(value));
  }
}

/**
 * How a workout ended: saved as a log, at the time it ended, or let go. A watch that followed it
 * saves its own workout to the health store, or leaves it out, by it (ADR 0113).
 */
export type HowEnded =
  | {
      saved: true;
      endedAt: number;
      /** The sets it saved, of all its sets, for the watch's summary (ADR 0119). */
      setsSaved?: number;
      setCount?: number;
      /** The records it set, for the watch's summary. */
      records?: number;
    }
  | { saved: false };

/** A workout that ended, and how. */
export type EndedSession = Pick<Session, 'id' | 'startedAt'> & HowEnded;

const ENDED_KEY = 'session.ended';
const ENDED_VERSION = 1;
/** How many ended workouts are kept, latest first: a watch that missed one still finds it. */
const ENDED_KEPT = 5;
let ended: EndedSession[] | undefined;

function endedSessions(): EndedSession[] {
  ended ??= readVersioned<EndedSession[]>(ENDED_KEY, ENDED_VERSION, 'ended') ?? [];
  return ended;
}

/** How the latest workouts ended, latest first. */
export function useEndedSessions(): EndedSession[] {
  return useSyncExternalStore(listeners.subscribe, endedSessions);
}

/** Ends the workout in progress: after it was saved, at the time it ended, or without saving it. */
export function endSession(how: HowEnded) {
  const value = activeSession();
  if (value) {
    ended = [{ id: value.id, startedAt: value.startedAt, ...how }, ...endedSessions()].slice(
      0,
      ENDED_KEPT,
    );
    writeVersioned(ENDED_KEY, ENDED_VERSION, 'ended', ended);
  }
  set(null);
}

/** Forgets how the latest workouts ended, as when another user signs in on the device. */
export function forgetEndedSessions() {
  ended = [];
  writeVersioned(ENDED_KEY, ENDED_VERSION, 'ended', null);
}

/** For tests: forgets the session in memory, so that the next read loads it again. */
export function resetSessionStore() {
  loaded = false;
  session = null;
  ended = undefined;
}

/**
 * The values a set starts with: its target's weight and reps (ADR 0138), or else last time's, the
 * set before it if there were fewer, or else the workout's target. They count only once the set is
 * done. The time is left out, the clock measures it; a target time is kept beside it.
 */
function startingValues(
  target: WorkoutTarget,
  last: SetValues[],
  index: number,
  setTarget: SetTarget | undefined,
): SetValues & Pick<SessionSet, 'targetSeconds'> {
  if (setTarget && setTarget.seconds === null) {
    return { weightKg: setTarget.weightKg, reps: setTarget.reps, seconds: null, meters: null };
  }
  const values = lastValues(target, last, index);
  return setTarget?.seconds != null ? { ...values, targetSeconds: setTarget.seconds } : values;
}

/** Last time's values for the set, the set before it if there were fewer, or else the workout's target. */
function lastValues(target: WorkoutTarget, last: SetValues[], index: number): SetValues {
  const previous = last[index] ?? last[last.length - 1];
  if (previous) {
    return { ...previous, seconds: null };
  }
  if ('reps' in target) {
    return { weightKg: null, reps: target.reps.max, seconds: null, meters: null };
  }
  return { weightKg: null, reps: null, seconds: null, meters: target.meters };
}

/**
 * The user's own set targets of the workout as the app holds it (ADR 0138), by the place of each
 * exercise: what a workout starts from when set_targets() cannot be read.
 */
export function ownSetTargets(workout: Pick<Workout, 'exercises'>): SetTargets {
  const targets: SetTargets = {};
  workout.exercises.forEach(({ exerciseId, sets, setTargets }, place) => {
    const own = resizeTargets(setTargets, sets);
    if (own) {
      targets[place] = { exerciseId, sets: own };
    }
  });
  return targets;
}

/**
 * The targets of the exercise at `place`: none where they were worked out for another exercise, as
 * in a workout changed since the app read it, whose sets then start from last time.
 */
function targetsOf(targets: SetTargets, place: number, exerciseId: string): SetTarget[] {
  const atPlace = targets[place];
  return atPlace?.exerciseId === exerciseId ? atPlace.sets : [];
}

/**
 * Starts a workout, its sets filled in from their targets or last time, counting for a planned day
 * when it moves.
 */
export function startSession(
  userId: string,
  workout: Workout,
  last: LastSets,
  {
    bests = {},
    targets = {},
    now = Date.now(),
    move,
    watchFollows = false,
  }: {
    bests?: ExerciseBests;
    /** Each set's target, by the place of its exercise, taken only where that exercise is still. */
    targets?: SetTargets;
    now?: number;
    move?: Session['move'];
    /** Started on the watch too, which then follows it without joining (ADR 0115). */
    watchFollows?: boolean;
  } = {},
): Session {
  const { exercises } = workout;
  const value: Session = {
    id: randomUUID(),
    userId,
    workoutId: workout.id,
    name: workout.name,
    type: workout.type,
    startedAt: now,
    exercises: exercises.map(({ exerciseId, target, restSeconds, superset, sets }, place) => ({
      exerciseId,
      target,
      restSeconds,
      superset,
      last: last[exerciseId] ?? [],
      bests: bests[exerciseId],
      sets: Array.from({ length: sets }, (_set, index) => ({
        ...startingValues(
          target,
          last[exerciseId] ?? [],
          index,
          targetsOf(targets, place, exerciseId)[index],
        ),
        done: false,
      })),
    })),
    current: 0,
    rest: null,
    clock: null,
    planned: {
      exercises: exercises.length,
      sets: exercises.reduce((total, exercise) => total + exercise.sets, 0),
    },
    ...(move ? { move } : {}),
    ...(watchFollows ? { watchFollows } : {}),
  };
  set(value);
  return value;
}

function changeSet(
  value: Session,
  exercise: number,
  index: number,
  change: (set: SessionSet) => SessionSet,
): Session {
  return changeSets(value, exercise, (set, j) => (j === index ? change(set) : set));
}

/** Changes the sets of one exercise, each with its index. */
function changeSets(
  value: Session,
  exercise: number,
  change: (set: SessionSet, index: number) => SessionSet,
): Session {
  return {
    ...value,
    exercises: value.exercises.map((item, i) =>
      i === exercise ? { ...item, sets: item.sets.map(change) } : item,
    ),
  };
}

/**
 * Sets values of a set, for example what the user typed. A weight also fills the later sets of the
 * exercise that are not done and have none yet, since most sets use the same weight. The weight is
 * saved as it is typed, so the sets it filled follow every change, also when it is cleared: typing
 * 50 fills them with 50, not with the 5 typed first. A weight typed or from last time stays. A
 * done set corrected hands its values on again (carryForward()).
 */
export function setValues(
  value: Session,
  exercise: number,
  index: number,
  given: Partial<SetValues>,
  at?: number,
): Session {
  const set = value.exercises[exercise]?.sets[index];
  // A value changed after `at` stays (ADR 0109). A change made here is the latest, whatever the
  // clock says.
  const now = at ?? Math.max(Date.now(), ...Object.values(set?.valuesAt ?? {}));
  const values = Object.fromEntries(
    Object.entries(given).filter(([field]) => (set?.valuesAt?.[field as SetField] ?? 0) <= now),
  ) as Partial<SetValues>;
  if (Object.keys(values).length === 0) {
    return value;
  }
  const typedWeight = 'weightKg' in values;
  const weightKg = values.weightKg ?? null;
  const follow = (s: SessionSet): SessionSet => {
    if (s.done || (s.weightKg !== null && !s.carried)) {
      return s;
    }
    return weightKg === null
      ? { ...s, weightKg: null, carried: undefined }
      : { ...s, weightKg, carried: true };
  };
  // Only up to the next set done, which keeps what it handed on (carryForward()).
  const until = nextDoneSet(value, exercise, index);
  const changed = changeSets(value, exercise, (s, j) =>
    j === index
      ? {
          ...s,
          ...values,
          ...(typedWeight ? { carried: undefined } : {}),
          valuesAt: {
            ...s.valuesAt,
            ...Object.fromEntries(Object.keys(values).map((field) => [field, now])),
          },
        }
      : j > index && j < until && typedWeight
        ? follow(s)
        : s,
  );
  // A done set corrected hands its new values on, as it did when it was ticked.
  return set?.done ? carryForward(changed, exercise, index) : changed;
}

/**
 * Opens an exercise, picked at `at` on the phone or the watch. A pick older than the open
 * exercise's last change, or than the last set ticked, changes nothing, so that one that waited
 * does not undo what was done since (ADR 0117). One picked here is the latest, whatever the clock
 * says.
 */
export function openExercise(value: Session, index: number, at?: number): Session {
  const since = Math.max(lastActivity(value), value.currentChangedAt ?? 0);
  const time = at ?? Math.max(Date.now(), since);
  if (index < 0 || index >= value.exercises.length || since > time) {
    return value;
  }
  return { ...value, current: index, currentChangedAt: time };
}

/** Whether every set of the exercise is done. */
export function isExerciseDone(exercise: SessionExercise): boolean {
  return exercise.sets.length > 0 && exercise.sets.every((s) => s.done);
}

/**
 * The places of the workout's exercises in blocks as they are shown and done: each superset's
 * exercises next to each other together, and every other exercise on its own.
 */
export function blocksOf(value: { exercises: readonly SessionExercise[] }): number[][] {
  const blocks: number[][] = [];
  value.exercises.forEach((_exercise, index) => {
    const previous = blocks[blocks.length - 1];
    if (previous && joinedWithNext(value.exercises, index - 1)) {
      previous.push(index);
    } else {
      blocks.push([index]);
    }
  });
  return blocks;
}

/** The places of the exercises in the superset of the one at `index`, in order; none on its own. */
function supersetMembers(exercises: readonly SessionExercise[], index: number): number[] {
  const block = blocksOf({ exercises }).find((places) => places.includes(index)) ?? [];
  return block.length > 1 ? block : [];
}

function doneCount(exercise: SessionExercise): number {
  return exercise.sets.filter((s) => s.done).length;
}

/** The rest a set starts that rests `restSeconds` after it, from `now`; none without a rest. */
function restAfter(restSeconds: number, now: number): Session['rest'] {
  return restSeconds > 0 ? { endsAt: now + restSeconds * 1000, seconds: restSeconds } : null;
}

/** The first exercise after the one at `index` that is not done, if there is one. */
function nextOpen(exercises: readonly SessionExercise[], index: number): number | undefined {
  const following = exercises.findIndex((e, i) => i > index && !isExerciseDone(e));
  return following >= 0 ? following : undefined;
}

/**
 * Of a superset's exercises at `members`, the one furthest behind: the one not done with the
 * fewest sets done, the first of them on a tie; none once all are done. The round a superset shows
 * and the exercise it opens next both follow it. The watch keeps the same rule in
 * targets/watch/Protocol.swift.
 */
function furthestBehind(
  exercises: readonly SessionExercise[],
  members: readonly number[],
): number | undefined {
  let behind: number | undefined;
  for (const i of members) {
    const member = exercises[i];
    if (!member || isExerciseDone(member)) {
      continue;
    }
    if (behind === undefined || doneCount(member) < doneCount(exercises[behind]!)) {
      behind = i;
    }
  }
  return behind;
}

/**
 * The round the superset of the exercises at `block` is in, from 1, of as many as its exercise
 * with the most sets has: the round of its exercise furthest behind. None for a block of one, an
 * exercise on its own. The watch works it out the same way (targets/watch/Protocol.swift).
 */
export function supersetRound(
  exercises: readonly SessionExercise[],
  block: readonly number[],
): { round: number; rounds: number } | null {
  if (block.length < 2) {
    return null;
  }
  const rounds = Math.max(...block.map((i) => exercises[i]?.sets.length ?? 0));
  const behind = furthestBehind(exercises, block);
  return { round: behind === undefined ? rounds : doneCount(exercises[behind]!) + 1, rounds };
}

/**
 * Where a set ticked in a superset leads (ADR 0137): to the next of its exercises that has not yet
 * had its set in this round, with no rest; or, the round done, to the superset's rest, and then to
 * the exercise furthest behind, the first of them on a tie, so that the round shown is the one it
 * opens; or past the superset once it is done. The watch leads its own ticks the same way
 * (afterTick in targets/watch/Protocol.swift).
 */
function afterSupersetTick(
  value: Session,
  members: number[],
  exercise: number,
  now: number,
): Pick<Session, 'rest' | 'current'> {
  const { exercises } = value;
  const round = doneCount(exercises[exercise]!);
  const from = members.indexOf(exercise);
  const rotated = [...members.slice(from + 1), ...members.slice(0, from)];
  const inRound = rotated.find((i) => {
    const member = exercises[i]!;
    return doneCount(member) < round && !isExerciseDone(member);
  });
  if (inRound !== undefined) {
    return { rest: null, current: inRound };
  }
  const rest = restAfter(exercises[exercise]!.restSeconds, now);
  const current =
    furthestBehind(exercises, members) ??
    nextOpen(exercises, members[members.length - 1]!) ??
    value.current;
  return { rest, current };
}

/**
 * Marks a set done, or not done again, without the checks of markDone(), which the screens and the
 * watch use: for markDone(), stopClock() and tests. Done starts the exercise's rest, and when it
 * was the last set, opens the next exercise that is not done; in a superset it leads on as its
 * rounds go instead.
 */
export function toggleDoneUnchecked(
  value: Session,
  exercise: number,
  index: number,
  now = Date.now(),
): Session {
  const wasDone = value.exercises[exercise]?.sets[index]?.done ?? false;
  let next = changeSet(value, exercise, index, (s) => ({
    ...s,
    done: !wasDone,
    doneAt: wasDone ? undefined : now,
    doneChangedAt: now,
  }));
  // A set ticked or unticked ends the rest that was running: after a set there is only its own
  // rest, if its exercise has one, and a set unticked was most likely ticked by mistake.
  if (wasDone) {
    return { ...next, rest: null, restChangedAt: now };
  }
  const item = next.exercises[exercise];
  const members = supersetMembers(next.exercises, exercise);
  if (members.length > 1) {
    return { ...next, restChangedAt: now, ...afterSupersetTick(next, members, exercise, now) };
  }
  // The watch reckons what its tick leads to the same way (afterTick in targets/watch/Protocol.swift).
  next = { ...next, restChangedAt: now, rest: item ? restAfter(item.restSeconds, now) : null };
  const following = item && isExerciseDone(item) ? nextOpen(next.exercises, exercise) : undefined;
  return following === undefined ? next : { ...next, current: following };
}

/** Adds a set to an exercise, with the values of its last set but its time. */
export function addSet(value: Session, exercise: number): Session {
  return {
    ...value,
    exercises: value.exercises.map((item, i) => {
      if (i !== exercise || item.sets.length >= MAX_SETS) {
        return item;
      }
      const last = item.sets[item.sets.length - 1];
      // It aims for the last set's time, as a set after the last target takes its target.
      const values = last
        ? {
            weightKg: last.weightKg,
            reps: last.reps,
            seconds: null,
            meters: last.meters,
            ...(last.targetSeconds !== undefined ? { targetSeconds: last.targetSeconds } : {}),
          }
        : lastValues(item.target, [], 0);
      return { ...item, sets: [...item.sets, { ...values, done: false }] };
    }),
  };
}

/** Starts the clock of a timed set; it counts up, so a set can run past its target time. */
export function startClock(
  value: Session,
  exercise: number,
  index: number,
  now = Date.now(),
): Session {
  return {
    ...value,
    clock: { exercise, set: index, startedAt: now },
    rest: null,
    restChangedAt: now,
  };
}

/**
 * Whether a set is done with its clock, Start and Stop in place of its tick: a timed set not done,
 * while its clock runs or it has no time yet; one whose time was typed by hand is ticked as it is.
 * The phone's set row and the watch both go by it (ADR 0124).
 */
export function timedByClock(set: SessionSet, kind: SetKind, running: boolean): boolean {
  return kind.timed && !set.done && (running || set.seconds === null);
}

/** The seconds a clock has run; never below zero, as `now` may lag just behind its start. */
export function clockSeconds(clock: SetClock, now = Date.now()): number {
  return Math.max(0, Math.floor((now - clock.startedAt) / 1000));
}

/** Stops the clock and marks its set done with the time it ran. */
export function stopClock(value: Session, now = Date.now()): Session {
  const { clock } = value;
  if (!clock) {
    return value;
  }
  // Rounded down, as the clock shows it, and at most what a set can hold.
  const seconds = Math.min(
    SET_LIMITS.seconds,
    Math.max(1, Math.floor((now - clock.startedAt) / 1000)),
  );
  const next = setValues({ ...value, clock: null }, clock.exercise, clock.set, { seconds }, now);
  // Its time becomes the later sets' target time, stopped on the phone or the watch.
  return carryForward(
    toggleDoneUnchecked(next, clock.exercise, clock.set, now),
    clock.exercise,
    clock.set,
  );
}

/**
 * When the workout was last worked on: the latest done set, at most as long after the start as a
 * workout can be. A workout without done sets has its start.
 */
export function lastActivity(value: Session): number {
  const latest = Math.max(
    value.startedAt,
    ...value.exercises.flatMap((exercise) =>
      exercise.sets.flatMap((set) => (set.done && set.doneAt !== undefined ? [set.doneAt] : [])),
    ),
  );
  return Math.min(latest, value.startedAt + MAX_WORKOUT_MS);
}

/**
 * When a workout finished on the watch at `at` ends: then, though no earlier than its last set, as
 * one ticked on the phone after the finish is still in it, and within the longest a workout can be.
 * A clock started after `at` shows a watch whose clock runs behind: the workout ends now, so that
 * its set keeps the time it ran.
 */
export function endOfWatchFinish(value: Session, at: number, now = Date.now()): number {
  const end = value.clock && value.clock.startedAt > at ? now : Math.min(at, now);
  return Math.min(Math.max(end, lastActivity(value)), value.startedAt + MAX_WORKOUT_MS);
}

/** Whether a workout has been open longer than a workout can be, so it was left open. */
export function isLeftOpen(value: Session, now = Date.now()): boolean {
  return now - value.startedAt > MAX_WORKOUT_MS;
}

/** A rest made to end at another time, or none: a rest that is over is no rest. */
export function restUntil(
  rest: Session['rest'],
  endsAt: number | null,
  now = Date.now(),
): Session['rest'] {
  return rest && endsAt !== null && endsAt > now ? { ...rest, endsAt } : null;
}

/** Whether the set was ticked or unticked after `at`, which a change made then cannot undo. */
export function tickedSince(set: SessionSet, at: number): boolean {
  return (set.doneChangedAt ?? 0) > at;
}

/**
 * Marks a set done or not done at `at`, as far as it may be, on the phone or from the watch (ADR
 * 0109). A set is not done without what it needs. A set whose clock runs is done with the clock's
 * time, or, done before the clock started, with its own, the clock stopping. A change older than
 * the set's last tick or untick changes nothing, and one older than the latest set keeps the open
 * exercise and the rest that set started. A rest that is over by `now` is none. A set done with a
 * value typed hands its values on to the later sets of its exercise (carryForward()).
 */
export function markDone(
  value: Session,
  exercise: number,
  index: number,
  done: boolean,
  kind: SetKind,
  options: { at?: number; now?: number } = {},
): Session {
  const set = value.exercises[exercise]?.sets[index];
  if (!set) {
    return value;
  }
  // A tick made here is the latest, whatever the clock says.
  const at =
    options.at ??
    Math.max(
      Date.now(),
      set.doneChangedAt ?? 0,
      lastActivity(value),
      value.restChangedAt ?? 0,
      value.currentChangedAt ?? 0,
    );
  const now = options.now ?? at;
  if (set.done === done || tickedSince(set, at)) {
    return value;
  }
  const { clock } = value;
  const clocked = done && clock?.exercise === exercise && clock.set === index;
  let next: Session;
  if (clocked && at >= clock.startedAt) {
    next = stopClock(value, at);
  } else if (done && missingFields(set, kind).length > 0) {
    return value;
  } else {
    next = toggleDoneUnchecked(clocked ? { ...value, clock: null } : value, exercise, index, at);
  }
  // stopClock() has handed on already, which a second time changes nothing.
  if (done) {
    next = carryForward(next, exercise, index);
  }
  const older = lastActivity(value) > at;
  // A rest started, changed or ended after the tick stays as it is, as does an exercise opened.
  const restOlder = older || (value.restChangedAt ?? 0) > at;
  const rest = restOlder ? value.rest : next.rest;
  const currentOlder = older || (value.currentChangedAt ?? 0) > at;
  const movedOn = !currentOlder && next.current !== value.current;
  return {
    ...next,
    current: currentOlder ? value.current : next.current,
    currentChangedAt: movedOn ? at : value.currentChangedAt,
    rest: restUntil(rest, rest?.endsAt ?? null, now),
    restChangedAt: restOlder ? value.restChangedAt : next.restChangedAt,
  };
}

/** The index of the first set after `index` of the exercise that is done, or its number of sets. */
function nextDoneSet(value: Session, exercise: number, index: number): number {
  const sets = value.exercises[exercise]?.sets ?? [];
  const next = sets.findIndex((set, j) => j > index && set.done);
  return next === -1 ? sets.length : next;
}

/** The values a done set hands on to the later sets of its exercise. */
const CARRIED_FIELDS = ['weightKg', 'reps', 'meters'] as const;

/**
 * After a set is done with a value typed, on the phone or the watch, the later sets of its exercise
 * that are not done start with what it logged (#744): its weight, reps and distance, and its time
 * as their target time. The next set is usually the same as the one just done, so the user, and
 * the watch's Crown, need not change every set again. A set done as it started, on its target,
 * hands nothing on, and a value typed into a later set stays. They stay suggestions, shown faintly.
 */
function carryForward(value: Session, exercise: number, index: number): Session {
  const sets = value.exercises[exercise]?.sets ?? [];
  const done = sets[index];
  if (!done) {
    return value;
  }
  const changed = CARRIED_FIELDS.some((field) => done.valuesAt?.[field] !== undefined);
  // The time the clock measured, or one typed: the later sets' target time.
  const seconds = done.valuesAt?.seconds !== undefined ? done.seconds : null;
  if (!changed && seconds === null) {
    return value;
  }
  // Up to the next set done, which hands on its own values: a tick that arrives late, or a done
  // set corrected, does not undo what a newer set handed on (ADR 0109).
  const until = nextDoneSet(value, exercise, index);
  const carry = (set: SessionSet): SessionSet => {
    const next: SessionSet = { ...set };
    if (changed) {
      for (const field of CARRIED_FIELDS) {
        if (set.valuesAt?.[field] === undefined) {
          next[field] = done[field];
        }
      }
      // A weight handed on follows an earlier set's weight typed later, as one filled in does.
      if (set.valuesAt?.weightKg === undefined) {
        next.carried = done.weightKg !== null ? true : undefined;
      }
    }
    if (seconds !== null && set.valuesAt?.seconds === undefined) {
      next.targetSeconds = seconds;
    }
    return next;
  };
  return changeSets(value, exercise, (set, j) => (j > index && j < until ? carry(set) : set));
}

/**
 * Makes the rest end at another time, or ends it with null, as changed at `at` on the phone or
 * the watch, so that a tick made before then starts no rest again. A rest that is over by `now`
 * ends.
 */
export function setRestEnd(value: Session, endsAt: number | null, at: number, now = at): Session {
  return {
    ...value,
    rest: restUntil(value.rest, endsAt, now),
    // Never back in time, as a watch's clock can run behind the phone's.
    restChangedAt: Math.max(value.restChangedAt ?? 0, at),
  };
}

/** Lengthens or shortens the rest; a rest that is over ends. */
export function changeRest(value: Session, seconds: number, now = Date.now()): Session {
  return value.rest ? setRestEnd(value, value.rest.endsAt + seconds * 1000, now) : value;
}

/** Ends the rest before its time. */
export function skipRest(value: Session, now = Date.now()): Session {
  return setRestEnd(value, null, now);
}

/**
 * The sets that were done, the way log_workout() takes them. Exercises without any are left out.
 * With an exercise's metrics, a set sends only the values the exercise records, which the database
 * refuses others of: a carry's time from before it had none (#625).
 */
export function toLog(value: Session, finishedAt: number, metricsOf: MetricsOf) {
  return {
    clientId: value.id,
    workoutId: value.workoutId,
    // What the workout had, so the history can say how much of it was done.
    plannedExercises: value.planned.exercises,
    plannedSets: value.planned.sets,
    startedAt: new Date(value.startedAt).toISOString(),
    // The device's day it started on, which the streak counts it for (ADR 0044).
    startedOn: toIsoDate(new Date(value.startedAt)),
    finishedAt: new Date(Math.max(finishedAt, value.startedAt + 1000)).toISOString(),
    exercises: value.exercises.map((exercise) => {
      const metrics = metricsOf(exercise.exerciseId);
      const kind = metrics ? setKindOf(metrics, exercise.target) : null;
      // Without its metrics, as while the library loads, every value goes.
      const recorded = (set: SetValues) => (kind ? recordedValues(set, kind) : pickSetValues(set));
      return {
        exerciseId: exercise.exerciseId,
        // Sent for every exercise, none as null, which an edit of the log keeps to (ADR 0137).
        superset: exercise.superset ?? null,
        sets: exercise.sets
          .filter((s) => s.done)
          .map(({ doneAt, ...set }) => ({
            ...recorded(set),
            // When the set was done, which the heart rate chart marks (ADR 0104).
            ...(doneAt !== undefined ? { doneAt: new Date(doneAt).toISOString() } : {}),
          })),
      };
    }),
    ...(value.move ? { move: value.move } : {}),
  };
}

/** How many sets saving the workout now logs: those done, and the one a running clock times. */
export function setsToSave(value: Session, now = Date.now()): number {
  return sessionTotals(stopClock(value, now)).done;
}

/** Sets done and planned, and the weight lifted, for the progress bar and the summary. */
export function sessionTotals(value: Session) {
  const sets = value.exercises.flatMap((exercise) => exercise.sets);
  const done = sets.filter((s) => s.done);
  return {
    done: done.length,
    planned: sets.length,
    kilograms: done.reduce((total, s) => total + (s.weightKg ?? 0) * (s.reps ?? 0), 0),
  };
}
