-- What an assistant the user connected may read (#847, ADR 0208): the role `assistant` started
-- with no rights (ADR 0207), and gets here exactly what the connector's read tools use, as Bite's
-- do: the user's training, plan and records, meals and targets, weight, and the food and exercise
-- libraries. It reads as the user, so each table's policy for reading takes the role too and keeps
-- it to the user's own rows. It is given nothing to write, change or delete.

-- What anyone may read without signing in, the food and exercise libraries, and the use of the
-- `auth` and `extensions` schemas that auth.uid() and the food search need, which only their owner
-- could grant on their own. It adds nothing the open internet does not have; the policy for
-- reading `exercises`, which filters by auth.uid(), also gives the user's own exercises.
grant anon to assistant with inherit true;

-- Whether the user has premium, which the connector checks on every call (ADR 0205).
grant execute on function public.has_premium() to assistant;

-- The days of the plan, of training and of eating, with each day's targets, and the records.
grant execute on function public.planned_workouts(date, date, date) to assistant;
grant execute on function public.day_training(date, date, date) to assistant;
grant execute on function public.day_nutrition(date, date, date) to assistant;
grant execute on function public.record_history() to assistant;
grant execute on function public.record_candidates(text) to assistant;
grant execute on function public.one_rep_max(numeric, integer) to assistant;

-- Foods by name, the library's and the user's own, and the user's favourites.
grant execute on function public.search_foods(text, text, boolean) to assistant;
grant execute on function public.list_favourite_foods(text) to assistant;
grant execute on function public.loggable_foods(text) to assistant;
grant execute on function public.food_search_term(text) to assistant;
grant execute on function public.food_name_pattern(text) to assistant;
grant execute on function public.food_name_key(text) to assistant;

-- The user's own rows the tools read, and those the functions above read as the caller.
grant select on public.meal_entries, public.custom_foods, public.recipes, public.recipe_ingredients,
  public.recipe_values, public.favourite_foods, public.workouts, public.workout_exercises,
  public.workout_alternatives, public.weight_entries, public.workout_logs,
  public.logged_sets
  to assistant;

-- Of the profile, only the units the user shows weights and heights in: the rest, such as the
-- year of birth or a pregnancy, is not the connector's to read.
grant select (user_id, weight_unit, height_unit) on public.profiles to assistant;

-- The same rows as the user reads in the app.
alter policy "Users read their own meal entries" on public.meal_entries
  to authenticated, assistant;
alter policy "Users read their own foods" on public.custom_foods to authenticated, assistant;
alter policy "Users read their own recipes" on public.recipes to authenticated, assistant;
alter policy "Users read the ingredients of their recipes" on public.recipe_ingredients
  to authenticated, assistant;
alter policy "Users read their own favourite foods" on public.favourite_foods
  to authenticated, assistant;
alter policy "Users read their own workouts" on public.workouts to authenticated, assistant;
alter policy "Users read their own workout exercises" on public.workout_exercises
  to authenticated, assistant;
alter policy "Users read their own workout alternatives" on public.workout_alternatives
  to authenticated, assistant;
alter policy "Users read their own weight entries" on public.weight_entries
  to authenticated, assistant;
alter policy "Users read their own workout logs" on public.workout_logs
  to authenticated, assistant;
alter policy "Users read their own logged sets" on public.logged_sets to authenticated, assistant;
alter policy "Users read their own profile" on public.profiles to authenticated, assistant;
