// What an assistant is told of Benchbite once it connects (#847), before any tool: how the plan,
// its days and the records work, which the tools' answers follow. Each rule is the database's
// (ADR 0028, ADR 0041, ADR 0061); change them together. Some lines also repeat, for the assistant,
// what one tool's description says (_shared/coach/read_tools.ts, and CONNECTOR_ARGS and NO_PREMIUM
// in handler.ts): change those with them.
import { LATEST_RECORDS } from '../_shared/coach/read_tools.ts';

export const INSTRUCTIONS = `Benchbite tracks a user's training and eating. These tools read the user's own data, which they allowed you to read; none of them changes it.

Dates and days
- Dates are YYYY-MM-DD. Give each tool the user's own date as \`today\`, in their time zone: it tells a missed workout from one still to come.
- Weeks run Monday to Sunday.

The plan
- The plan is a set of workouts, each on weekdays (1 Monday to 7 Sunday). A day can hold several.
- A past day keeps the plan it had: when the user changes a workout's weekdays, only today and later days follow. So past days can show other weekdays than the plan has now.
- Days before the user's plan started have no workouts planned.

Moving, doing and missing a workout
- The user can move a workout to another day of the same week, not to a day already past, or skip it.
- In get_workout_history, \`planned\` lists the plan on each day, before any move.
- A moved workout counts on the day it moved to: as done there once it is done, and on its planned day as neither done nor missed. So a day can show a workout planned and nothing done or missed, and the workout done on another day of that week with nothing planned there.
- \`missed\` counts the workouts that were due on a day already past and not done that day, a workout the user skipped included.
- A move from a day already past to a later day is settled when the workout is archived or deleted, waits for Premium, or its weekdays come to include the day it moved to. Its past day then shows the workout planned but neither done nor missed, and the later day counts it only if the plan itself puts it there. A move from today or a later day is dropped instead, and that day follows the plan as it is now.
- \`done\` counts the workouts done on the day they were due. A workout done on a day it was not due is extra: it adds to the minutes and the weight lifted, not to \`done\`.

Workouts and their alternatives
- A workout can have alternatives, other versions of it, such as one for the gym and one for home; exactly one is in use. A workout's id is the workout as a whole, whichever version is in use; an alternative's id is one version.
- get_workouts gives the exercises of the version in use with the workout, and those of the others with each alternative.

Names and units
- Foods and exercises are named in the language you give, where the library has that translation, else in English: most exercises have only an English name. Give \`language\` as the one you speak with the user, so that searching finds names in it.
- Weights of workouts are in the user's unit, which each field's name says (liftedKg or liftedLb). Calories are kcal, the rest grams.

Records
- get_records gives the latest ${LATEST_RECORDS} records, the newest first, not all of them. A record's \`previous\` is the value it beat.

Premium
- Connecting comes with Benchbite Premium. When it has ended, every tool answers an error saying so; tell the user they can start it again in the Benchbite app.`;
