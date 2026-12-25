-- A friend's profile (#966, screen 11): their profile and what they share with the caller, each
-- part only when shares() allows it (ADR 0238). `today` is the caller's day, which the week and
-- today's meals are read by.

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
  streak_end date;
begin
  if not public.are_friends(caller_id, friend) then
    return null;
  end if;
  scopes := public.shared_scopes(friend, caller_id);

  -- The run of kept days the streak counts, done or frozen, up to the last day kept, while that is
  -- recent: days are kept as the friend opens the app, so a run that ended long ago is no streak.
  if 'records' = any (scopes) then
    select max(s.day) into streak_end
    from public.streak_days s
    where s.user_id = friend and s.result in ('done', 'frozen');
    if streak_end < today - 2 then
      streak_end := null;
    end if;
  end if;

  return jsonb_build_object(
    'profile', jsonb_build_object(
      'userId', friend,
      'name', (select p.display_name from public.profiles p where p.user_id = friend),
      'username', (select s.username from public.social_profiles s where s.user_id = friend),
      'about', (select s.about from public.social_profiles s where s.user_id = friend),
      'photoPath', (select s.photo_path from public.social_profiles s where s.user_id = friend)
    ),
    'sharesWithMe', to_jsonb(scopes),
    'streak', case when 'records' = any (scopes) then coalesce((
      select count(*)::int
      from public.streak_days s
      where s.user_id = friend and s.day <= streak_end
        and s.day > coalesce((
          select max(m.day) from public.streak_days m
          where m.user_id = friend and m.day <= streak_end and m.result = 'missed'
        ), '-infinity')
    ), 0) end,
    'week', case when 'workouts' = any (scopes) then coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'day', l.started_on,
          'name', l.name,
          'type', l.type,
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
    'targets', case when 'targets' = any (scopes) then coalesce(
      (
        select jsonb_build_object(
          'calories', d.calories, 'proteinG', d.protein_g, 'carbsG', d.carbs_g, 'fatG', d.fat_g
        )
        from public.day_nutrition_targets d
        where d.user_id = friend and d.day = today
      ),
      (
        select jsonb_build_object(
          'calories', o.calories, 'proteinG', o.protein_g, 'carbsG', o.carbs_g, 'fatG', o.fat_g
        )
        from public.own_nutrition_targets o
        where o.user_id = friend and o.in_use
      )
    ) end
  );
end;
$$;

revoke execute on function public.friend_profile(uuid, date) from public, anon;
grant execute on function public.friend_profile(uuid, date) to authenticated;
