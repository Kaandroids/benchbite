-- A friend's profile (#966, screen 11): their profile and what they share with the caller, each
-- part only when shares() allows it (ADR 0238). `today` is the caller's day, which the week and
-- today's meals are read by.

-- The streak a user's own app works out, kept with the day it was worked out for, so that friends
-- can be shown it (#966): days are kept for good only about nine days after they end, so the kept
-- days alone cannot say today's streak. streak()'s work moves unchanged to streak_counts(), and
-- streak() calls it and keeps the count, as every build of the app calls streak().
alter table public.user_streaks add column count integer, add column count_on date;

-- As streak() was (20261029130000_streak_break_days.sql), under a name of its own.
create function public.streak_counts(today date)
returns table (
  count integer,
  counted_today boolean,
  freezes integer,
  missed date[],
  saved_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  mine public.user_streaks;
  first_open date;
  days date[];
  states public.streak_state[];
  old_missed date;
  run_end date;
begin
  if (select auth.uid()) is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  perform public.assert_device_today(streak_counts.today);
  mine := public.lock_user_streak(streak_counts.today);
  -- Today is always worked out, also when the device's day went back past a kept one.
  first_open := least(
    public.keep_streak_days(
      least(streak_counts.today - 1, public.last_day_closed_to_logging()), streak_counts.today
    ),
    streak_counts.today
  );
  select array_agg(s.day order by s.day), array_agg(s.state order by s.day)
  into days, states
  from public.my_streak_states(first_open, streak_counts.today) s;

  -- The last missed day not answered yet before the break's first day, and the end of its run.
  select max(d.day) into old_missed
  from unnest(days, states) d (day, state)
  where d.state = 'missed'
    and d.day > coalesce(mine.answered_through, '-infinity')
    and d.day < public.first_day_of_break(streak_counts.today);
  if old_missed is not null then
    select coalesce(min(d.day) - 1, streak_counts.today - 1) into run_end
    from unnest(days, states) d (day, state)
    where d.day > old_missed and d.state <> 'missed';
    perform public.answer_breaks_through(run_end, streak_counts.today);
    select * into mine from public.user_streaks u where u.user_id = (select auth.uid());
  end if;

  return query
  with states as (
    select d.day, d.state from unnest(days, states) d (day, state)
  ),
  -- The last missed day before today, and the last one whose break was answered.
  breaks as (
    select
      max(s.day) filter (where s.state = 'missed') as last_missed,
      max(s.day) filter (
        where s.state = 'missed' and s.day <= coalesce(mine.answered_through, '-infinity')
      ) as last_answered
    from states s
    where s.day < streak_counts.today
  ),
  today_state as (
    select coalesce(bool_or(s.state = 'done'), false) as counted
    from states s
    where s.day = streak_counts.today
  )
  select
    (
      select count(*)::integer from states s
      where s.day > coalesce(b.last_missed, '-infinity') and s.day < streak_counts.today
    ) + t.counted::integer,
    t.counted,
    mine.freezes,
    coalesce(
      (
        select array_agg(s.day order by s.day) from states s
        where s.state = 'missed'
          and s.day > coalesce(mine.answered_through, '-infinity') and s.day < streak_counts.today
      ),
      '{}'
    ),
    (
      select count(*)::integer from states s
      where s.day > coalesce(b.last_answered, '-infinity') and s.day < streak_counts.today
    ) + t.counted::integer
  from breaks b, today_state t;
end;
$$;

revoke execute on function public.streak_counts(date) from public, anon, authenticated;

-- As before, and the count is kept for friends.
create or replace function public.streak(today date)
returns table (
  count integer,
  counted_today boolean,
  freezes integer,
  missed date[],
  saved_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  worked record;
begin
  select * into worked from public.streak_counts(streak.today) s;
  update public.user_streaks u set count = worked.count, count_on = streak.today
  where u.user_id = (select auth.uid());
  return query select worked.count, worked.counted_today, worked.freezes, worked.missed,
    worked.saved_count;
end;
$$;

revoke execute on function public.streak(date) from public, anon;
grant execute on function public.streak(date) to authenticated;

-- A user's targets as their own app reads them (my_nutrition_targets()): their own targets in
-- use, or else those calculated from their profile, goal and latest weight. Taking the user, so
-- that a friend's profile reads the same targets (#966); closed to clients, which would read
-- anyone's.
create function public.calculated_nutrition_targets_of(owner uuid)
returns public.nutrition_targets
language sql
stable
security definer
set search_path = ''
as $$
  select public.calculate_nutrition_targets(
    sex => p.sex,
    age => public.age_in_years(p.birth_year),
    height_cm => p.height_cm,
    weight_kg => w.weight_kg,
    activity_level => p.activity_level,
    training_days_per_week => cardinality(p.training_days),
    goal => g.kind,
    target_weight_kg => round(g.target_weight_kg, 1),
    weekly_pace_kg => round(g.weekly_pace_kg, 2),
    pregnant_or_breastfeeding => p.pregnant_or_breastfeeding
  )
  from public.profiles p
  join public.goals g on g.user_id = p.user_id
  cross join lateral (
    select e.weight_kg from public.weight_entries e
    where e.user_id = owner
    order by e.measured_on desc, e.id desc
    limit 1
  ) w
  where p.user_id = owner;
$$;

create function public.nutrition_targets_of(owner uuid)
returns public.nutrition_targets
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select row(o.calories, o.protein_g, o.carbs_g, o.fat_g)::public.nutrition_targets
      from public.own_nutrition_targets o
      where o.user_id = owner and o.in_use
    ),
    public.calculated_nutrition_targets_of(owner)
  );
$$;

revoke execute on function public.calculated_nutrition_targets_of(uuid), public.nutrition_targets_of(uuid)
  from public, anon, authenticated;

-- As before (20261028180000_own_nutrition_targets.sql), now through the functions above, so that
-- the user's own app and their friends read the same targets. They run as their owner to call
-- those, which are closed to clients, and pass only the caller.
create or replace function public.calculated_nutrition_targets()
returns public.nutrition_targets
language sql
stable
security definer
set search_path = ''
as $$
  select public.calculated_nutrition_targets_of((select auth.uid()));
$$;

create or replace function public.my_nutrition_targets()
returns public.nutrition_targets
language sql
stable
security definer
set search_path = ''
as $$
  select public.nutrition_targets_of((select auth.uid()));
$$;

create function public.friend_profile(friend uuid, today date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_id uuid := public.friends_caller();
  scopes public.share_scope[];
  week_start date := today - (extract(isodow from today)::int - 1);
begin
  if not public.are_friends(caller_id, friend) then
    return null;
  end if;
  scopes := public.shared_scopes(friend, caller_id);

  return jsonb_build_object(
    'profile', jsonb_build_object(
      'userId', friend,
      'name', (select p.display_name from public.profiles p where p.user_id = friend),
      'username', (select s.username from public.social_profiles s where s.user_id = friend),
      'about', (select s.about from public.social_profiles s where s.user_id = friend),
      'photoPath', (select s.photo_path from public.social_profiles s where s.user_id = friend)
    ),
    'sharesWithMe', to_jsonb(scopes),
    -- The streak the friend's own app worked out, while it is recent: one worked out days ago says
    -- nothing of today.
    'streak', case when 'records' = any (scopes) then (
      select u.count from public.user_streaks u
      where u.user_id = friend and u.count_on >= today - 1
    ) end,
    'week', case when 'workouts' = any (scopes) then coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'day', l.started_on,
          'name', l.name,
          'minutes', round(extract(epoch from l.finished_at - l.started_at) / 60)
        )
        order by l.started_at
      )
      from public.workout_logs l
      where l.user_id = friend and l.started_on between week_start and week_start + 6
    ), '[]') end,
    'today', case when 'meals' = any (scopes) then jsonb_build_object(
      'meals', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'meal', m.meal,
            'entries', m.entries,
            'kcal', case when 'meal_nutrition' = any (scopes) then m.kcal end
          )
          order by m.meal
        )
        from (
          select e.meal, count(*)::int as entries, round(sum(e.kcal))::int as kcal
          from public.meal_entries e
          where e.user_id = friend and e.day = today
          group by e.meal
        ) m
      ), '[]'),
      'waterMl', coalesce((
        select w.ml from public.water_days w where w.user_id = friend and w.day = today
      ), 0)
    ) end,
    'weight', case when 'body' = any (scopes) then (
      select jsonb_build_object('kg', w.weight_kg, 'on', w.measured_on)
      from public.weight_entries w
      where w.user_id = friend
      order by w.measured_on desc, w.created_at desc
      limit 1
    ) end,
    -- The day's targets once kept, else the targets as the friend's own app reads them.
    'targets', case when 'targets' = any (scopes) then (
      select jsonb_build_object(
        'calories', t.calories, 'proteinG', t.protein_g, 'carbsG', t.carbs_g, 'fatG', t.fat_g
      )
      from (
        select coalesce(
          (
            select row(d.calories, d.protein_g, d.carbs_g, d.fat_g)::public.nutrition_targets
            from public.day_nutrition_targets d
            where d.user_id = friend and d.day = today
          ),
          public.nutrition_targets_of(friend)
        ) as n
      ) x
      cross join lateral (select (x.n).*) t
      where x.n is not null
    ) end
  );
end;
$$;

revoke execute on function public.friend_profile(uuid, date) from public, anon;
grant execute on function public.friend_profile(uuid, date) to authenticated;
