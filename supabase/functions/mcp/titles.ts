// What Claude and ChatGPT show for each of the connector's tools: a short title in plain words,
// which their directories ask of every tool (#851). The model reads the tool's description; the
// user sees the title when the assistant uses the tool or asks before it changes anything.

/** Every tool's title, by its name; a test checks that each tool has one. */
export const TOOL_TITLES: Record<string, string> = {
  get_workout_history: 'Read workout history',
  get_workout_heart_rate: "Read workouts' heart rate",
  get_meal_log: 'Read meals of a day',
  get_week_summary: 'Read a week in summary',
  get_records: 'Read personal records',
  search_foods: 'Search foods and recipes',
  search_exercises: 'Search exercises',
  get_workouts: 'Read the workout plan',
  get_weight: 'Read weight',
  get_body_measurements: 'Read body measurements',
  get_targets: 'Read daily targets',
  get_recipe: 'Read a recipe',
  log_meal: 'Log a meal',
  update_meal_entry: 'Correct a meal entry',
  delete_meal_entry: 'Delete a meal entry',
  create_workout: 'Create a workout',
  change_workout: 'Change a workout',
  archive_workout: 'Archive a workout',
  set_targets: 'Set daily targets',
  add_alternative: 'Add a version of a workout',
  switch_alternative: 'Switch to another version of a workout',
  save_recipe: 'Save a recipe',
  change_recipe: 'Change a recipe',
  change_favourites: 'Change favourite foods and recipes',
  log_weight: 'Log weight',
  log_body_measurements: 'Log body measurements',
};
