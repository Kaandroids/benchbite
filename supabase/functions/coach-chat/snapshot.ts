// The user's state as Bite sees it before each answer (#292): who they are, their goal, today's
// targets and food, their plan and streak, and the notes Bite keeps about them (ADR 0071). Read
// with the user's token, so row level security decides what Bite may see; what cannot be read is
// left out rather than failing the answer.
import type { NoteCategory } from '../_shared/coach/chat.ts';
import type { Database } from '../_shared/database.types.ts';
import { type Client, logError } from '../_shared/supabase.ts';
import { addDays } from '../_shared/coach/day.ts';
import type { HeightUnit, WeightUnit } from '../_shared/coach/units.ts';
import { alternativeName, workoutName } from '../_shared/coach/workout.ts';

type GoalKind = Database['public']['Enums']['goal_kind'];

export type Macros = { kcal: number; proteinG: number; carbsG: number; fatG: number };

export type Snapshot = {
  /** The user's day, as their device has it. */
  date: string;
  weekday: string;
  /** The device's local time, HH:MM, when the app sent it. */
  time?: string;
  profile?: {
    name?: string;
    age: number;
    sex: string;
    heightCm: number;
    weightUnit: WeightUnit;
    heightUnit: HeightUnit;
    /** The least the targets ever ask for, which Bite never goes below. */
    calorieFloor?: number;
  };
  goal?: {
    kind: GoalKind;
    targetWeightKg?: number;
    weeklyPaceKg?: number;
    /**
     * The pace of loss the targets really give (ADR 0054), which the calorie floor can hold below
     * the chosen one, 0 when they keep the weight; unknown without a goal to lose, or while the
     * user's own targets are in use.
     */
    achievablePaceKg?: number;
  };
  /** The latest weight, in kg. */
  weightKg?: number;
  /**
   * The steps the phone's health store counted (ADR 0103): today's so far, none before the store
   * counted any or while steps are not read, and the average a day of the STEP_DAYS days before
   * over the days counted; none when no step was read that week.
   */
  steps?: { today?: number; average?: number; days: number };
  targets?: Macros;
  eaten?: Macros;
  training?: string;
  /** Today's workouts, and whether they are done; one without exercises yet says so (ADR 0064). */
  workouts?: string;
  /**
   * Every active workout, with its days and its alternatives, the one in use marked (ADR 0061),
   * so that Bite knows the whole plan and which version of each is done (ADR 0075).
   */
  plan?: string;
  /**
   * This week's moves and skips of active workouts (ADR 0028), which today's workouts and the
   * plan do not show, as "Legs from Sat to Sun".
   */
  moves?: string;
  streak?: string;
  /** Whether Bite saves notes from chats by itself, or asks first. */
  savesNotes?: boolean;
  /**
   * The notes in use, which every answer reads, and those waiting for the user's yes, so that
   * Bite does not ask again; past notes are left out.
   */
  notes?: Note[];
};

export type Note = {
  id: number;
  category: NoteCategory;
  text: string;
  /** The day Bite asks again whether it still holds. */
  reviewOn?: string;
  /** Bite asked to save it, and the user has not said yes on its card. */
  asked?: true;
};

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** How many days before today the steps' average a day is of. */
export const STEP_DAYS = 7;

/** A weekday's short name, 0 Monday to 6 Sunday, as "Mon". */
function shortWeekday(index: number) {
  return WEEKDAYS[index].slice(0, 3);
}

/** Weekdays, 1 Monday to 7 Sunday, as "Mon, Thu". */
function dayNames(days: number[]) {
  return days.map((d) => shortWeekday(d - 1)).join(', ');
}

/** A day's place in its week, 0 Monday to 6 Sunday. */
function weekdayIndex(day: string) {
  return (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/** A day's weekday, as "Sun". */
function shortDay(day: string) {
  return shortWeekday(weekdayIndex(day));
}

/**
 * This week's moves of the active workouts, as "Legs from Sat to Sun; Push skipped on Mon", or
 * "none". Moves of a workout that left the plan are left out, as the app ignores them, and the
 * database's settled ones are not read, as the app shows them nowhere.
 */
function movesText(
  moves: { workout_id: number; from_on: string; to_on: string | null }[],
  workouts: { id: number; name: string | null; type: string | null }[],
) {
  const named = moves.flatMap((move) => {
    const workout = workouts.find(({ id }) => id === move.workout_id);
    if (!workout) return [];
    const name = workoutName(workout);
    return move.to_on === null
      ? [`${name} skipped on ${shortDay(move.from_on)}`]
      : [`${name} from ${shortDay(move.from_on)} to ${shortDay(move.to_on)}`];
  });
  return named.length ? named.join('; ') : 'none';
}

/** Reads the user's snapshot on `today`, a date of their device, at `time` there. */
export async function loadSnapshot(
  supabase: Client,
  today: string,
  time?: string,
): Promise<Snapshot> {
  const day = { from_day: today, to_day: today, today };
  // Weeks run Monday to Sunday, and moves never cross them (ADR 0028).
  const monday = addDays(today, -weekdayIndex(today));
  const [
    profile,
    goal,
    pace,
    weight,
    nutrition,
    planned,
    trained,
    streak,
    notes,
    plan,
    steps,
    moves,
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select(
        'display_name, birth_year, sex, height_cm, height_unit, weight_unit, experience, training_setup, training_days, session_minutes, calorie_floor, coach_saves_notes',
      )
      .maybeSingle(),
    supabase.from('goals').select('kind, target_weight_kg, weekly_pace_kg').maybeSingle(),
    supabase.rpc('my_achievable_weekly_pace_kg'),
    supabase
      .from('weight_entries')
      .select('weight_kg')
      .order('measured_on', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.rpc('day_nutrition', day),
    supabase.rpc('planned_workouts', day),
    supabase.rpc('day_training', day),
    supabase.rpc('streak', { today }),
    supabase
      .from('coach_notes')
      .select('id, category, text, review_on, asked')
      .is('archived_at', null)
      .order('category')
      .order('id'),
    supabase
      .from('workouts')
      .select('id, name, type, weekdays, workout_alternatives (name, position, in_use)')
      .eq('active', true)
      .order('id')
      .order('position', { referencedTable: 'workout_alternatives' }),
    supabase
      .from('step_days')
      .select('day, steps')
      .gte('day', addDays(today, -STEP_DAYS))
      .lte('day', today),
    supabase
      .from('workout_moves')
      .select('workout_id, from_on, to_on')
      .eq('settled', false)
      .gte('from_on', monday)
      .lte('from_on', addDays(monday, 6))
      .order('from_on'),
  ]);
  const results = {
    profile,
    goal,
    pace,
    weight,
    nutrition,
    planned,
    trained,
    streak,
    notes,
    plan,
    steps,
    moves,
  };
  for (const [name, result] of Object.entries(results)) {
    if (result.error) logError(`Could not read the ${name} for the snapshot`, result.error);
  }

  const snapshot: Snapshot = {
    date: today,
    weekday: WEEKDAYS[weekdayIndex(today)],
    ...(time && { time }),
  };
  const p = profile.data;
  if (p) {
    snapshot.profile = {
      name: p.display_name ?? undefined,
      age: Number(today.slice(0, 4)) - p.birth_year,
      sex: p.sex,
      heightCm: p.height_cm,
      weightUnit: p.weight_unit,
      heightUnit: p.height_unit,
      // The floor the targets keep to (calorie_floor()), which Bite never goes below.
      calorieFloor: p.calorie_floor ?? undefined,
    };
    snapshot.savesNotes = p.coach_saves_notes;
    snapshot.training = [
      p.experience,
      p.training_setup,
      dayNames(p.training_days),
      `${p.session_minutes} min sessions`,
    ].join(' · ');
  }
  const g = goal.data;
  if (g) {
    snapshot.goal = {
      kind: g.kind,
      targetWeightKg: g.target_weight_kg ?? undefined,
      weeklyPaceKg: g.weekly_pace_kg ?? undefined,
      achievablePaceKg: typeof pace.data === 'number' ? pace.data : undefined,
    };
  }
  if (weight.data) snapshot.weightKg = weight.data.weight_kg;
  if (steps.data?.length) {
    const before = steps.data.filter(({ day }) => day !== today);
    const total = before.reduce((sum, row) => sum + row.steps, 0);
    snapshot.steps = {
      today: steps.data.find(({ day }) => day === today)?.steps,
      average: before.length ? Math.round(total / before.length) : undefined,
      days: before.length,
    };
  }
  const n = nutrition.data?.[0];
  if (n) {
    snapshot.targets = {
      kcal: n.target_calories,
      proteinG: n.target_protein_g,
      carbsG: n.target_carbs_g,
      fatG: n.target_fat_g,
    };
    snapshot.eaten = { kcal: n.kcal, proteinG: n.protein_g, carbsG: n.carbs_g, fatG: n.fat_g };
  }
  if (planned.data) {
    const done = trained.data?.[0]?.done ?? 0;
    // One whose empty alternative is in use (ADR 0064).
    const named = planned.data.map((workout) =>
      workout.exercise_count === 0
        ? `${workoutName(workout)} (no exercises yet)`
        : workoutName(workout),
    );
    snapshot.workouts = planned.data.length
      ? `${named.join(', ')} planned, ${done} done`
      : done
        ? `none planned, ${done} done`
        : 'rest day';
  }
  if (plan.data) {
    snapshot.plan = plan.data.length
      ? plan.data
          .map((workout) => {
            const days = dayNames(workout.weekdays);
            const versions = workout.workout_alternatives.map(
              (a) => `${alternativeName(a)}${a.in_use ? ' (in use)' : ''}`,
            );
            const about = [
              days || 'no days',
              ...(versions.length ? [`alternatives: ${versions.join(', ')}`] : []),
            ];
            return `${workoutName(workout)} (${about.join('; ')})`;
          })
          .join(' · ')
      : 'no workouts';
  }
  if (moves.data && plan.data) snapshot.moves = movesText(moves.data, plan.data);
  const s = streak.data?.[0];
  if (s) snapshot.streak = `${s.count} days, ${s.freezes} freezes left`;
  if (notes.data) {
    snapshot.notes = notes.data.map((note) => ({
      id: note.id,
      category: note.category,
      text: note.text,
      ...(note.review_on && { reviewOn: note.review_on }),
      ...(note.asked && { asked: true as const }),
    }));
  }
  return snapshot;
}
