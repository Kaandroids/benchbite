-- What a connected assistant may change of the user's eating and weight (#848, ADR 0210): add
-- meals, a food of the library, of the user's own or a recipe, or a meal it estimated itself, which
-- becomes an own food as Bite's estimates do; correct and delete them; and log the user's weight.
-- As the app does: the same functions, the same columns, and each table's policy for the change
-- naming the role beside `authenticated`, so it changes the user's own rows only.

-- Meals logged as an estimate's items are: by a food's id, or by a name and its values per 100 g.
grant execute on function public.log_meal_estimate(date, public.meal, jsonb) to assistant;
grant execute on function public.fitted_food_values(numeric, numeric, numeric, numeric) to assistant;
-- Which days a meal may be logged on, which the meals' trigger asks as the caller.
grant execute on function public.is_loggable_day(date) to assistant;
grant execute on function public.last_day_closed_to_logging() to assistant;

grant insert (day, meal, food_id, custom_food_id, recipe_id, grams, portion_unit, portion_count)
  on public.meal_entries to assistant;
grant update (day, meal, grams, portion_unit, portion_count) on public.meal_entries to assistant;
grant delete on public.meal_entries to assistant;
-- An estimated meal's food, kept as the user's own.
grant insert (name, kcal, protein_g, carbs_g, fat_g, portion_unit, portion_grams)
  on public.custom_foods to assistant;

alter policy "Users add their own meal entries" on public.meal_entries
  to authenticated, assistant;
alter policy "Users update their own meal entries" on public.meal_entries
  to authenticated, assistant;
alter policy "Users delete their own meal entries" on public.meal_entries
  to authenticated, assistant;
alter policy "Users add their own foods" on public.custom_foods to authenticated, assistant;

-- The user's weight, today's, as the app logs it.
grant execute on function public.log_weight(numeric, date, date) to assistant;
