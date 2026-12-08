-- The user's daily targets as they stand today, and what they rest on (#887): the four numbers,
-- whether the user set them or the app calculates them, the floor no target goes under, and the
-- goal, pace and activity the app calculates from. Not the year of birth, height or sex, which the
-- calculation takes too: a connected assistant explains the targets by the goal, and the app keeps
-- the arithmetic (ADR 0212). Security definer, as the profile's columns are not the assistant's to
-- read (ADR 0208); it reads the caller's own rows by auth.uid().
create function public.nutrition_targets_basis()
returns table (
  calories integer,
  protein_g integer,
  carbs_g integer,
  fat_g integer,
  own boolean,
  calorie_floor integer,
  goal public.goal_kind,
  weekly_pace_kg numeric,
  achievable_weekly_pace_kg numeric,
  target_weight_kg numeric,
  activity_level public.activity_level
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.calories, t.protein_g, t.carbs_g, t.fat_g,
    coalesce(o.in_use, false),
    public.calorie_floor(p.sex),
    g.kind, g.weekly_pace_kg, public.my_achievable_weekly_pace_kg(), g.target_weight_kg,
    p.activity_level
  from public.my_nutrition_targets() t
  left join public.profiles p on p.user_id = (select auth.uid())
  left join public.goals g on g.user_id = (select auth.uid())
  left join public.own_nutrition_targets o on o.user_id = (select auth.uid())
  where (select auth.uid()) is not null;
$$;

revoke execute on function public.nutrition_targets_basis() from public, anon;
grant execute on function public.nutrition_targets_basis() to authenticated, assistant;
