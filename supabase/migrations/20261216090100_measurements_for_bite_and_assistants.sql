-- Body measurements beside Bite and a connected assistant (#917, ADR 0223), as the app has them
-- (#916, ADR 0222). Bite proposes today's on a card the user applies, and undoes; an assistant
-- reads them and logs them at once, after asking, as it does the weight. Both read body fat on
-- each day, entered or estimated, worked out here so that neither is given the sex and height it
-- comes from: an assistant reads neither (ADR 0208).

-- Which assistant last logged or changed a measurement (ADR 0210).
alter table public.body_measurements add column assistant_client_id uuid;

comment on column public.body_measurements.assistant_client_id is
  'The assistant that last added or changed the row, by its OAuth client; null for the app.';

create trigger mark_assistant_change
  before insert or update of kind, measured_on, value, assistant_client_id
  on public.body_measurements
  for each row execute function public.mark_assistant_change();

-- The assistant reads and logs them as the app does, its own rows only. Deleting stays the app's.
grant select on public.body_measurements to assistant;
grant insert (kind, measured_on, value) on public.body_measurements to assistant;
grant update (kind, measured_on, value) on public.body_measurements to assistant;
alter policy "Users read their own body measurements" on public.body_measurements
  to authenticated, assistant;
alter policy "Users log their own body measurements" on public.body_measurements
  to authenticated, assistant;
alter policy "Users correct their own body measurements" on public.body_measurements
  to authenticated, assistant;

-- Body fat in percent by the U.S. Navy circumference method (Hodgdon and Beckett, 1984), in its
-- metric form, from centimetres: waist and neck for men, with the hips for women. Null without the
-- sex or what it needs, or outside the 2 to 75 % the table keeps. The app's estimate is the same.
create function public.navy_body_fat(
  sex public.sex,
  height_cm numeric,
  waist_cm numeric,
  neck_cm numeric,
  hips_cm numeric
)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when estimate between 2 and 75 then estimate end
  from (
    select round((case
      when sex = 'male' and waist_cm - neck_cm > 0 then
        495 / (1.0324 - 0.19077 * log(waist_cm - neck_cm) + 0.15456 * log(height_cm)) - 450
      when sex = 'female' and waist_cm + hips_cm - neck_cm > 0 then
        495 / (1.29579 - 0.35004 * log(waist_cm + hips_cm - neck_cm) + 0.221 * log(height_cm)) - 450
    end)::numeric, 1) as estimate
  ) e;
$$;

revoke execute on function public.navy_body_fat(public.sex, numeric, numeric, numeric, numeric)
  from public, anon, authenticated;

-- The caller's body fat on each day from one day to another, oldest first: the value entered that
-- day, else, on a day the waist, neck or hips were measured, the estimate from the latest of each
-- up to that day. With `lengths`, in centimetres or percent by kind, `to_day` reads as if they
-- were logged that day, as a card shows them before they are. A day without either is left out.
-- No client calls it: made-up lengths would tell the sex and height it reads, unseen, so an
-- assistant gets only the days as logged, through body_fat_days(), and the card's lengths go
-- through body_fat_preview(), which only the user's own sign-in may call. What an assistant logs
-- shows, as its own (ADR 0223).
create function public.body_fat_on_days(from_day date, to_day date, lengths jsonb)
returns table (day date, value numeric, estimated boolean)
language sql
stable
-- Reads the caller's sex and height, which an assistant may not read itself, and gives only the
-- body fat worked out from them.
security definer
set search_path = ''
as $$
  with mine as (
    select m.kind::text as kind, m.measured_on, m.value
    from public.body_measurements m
    where m.user_id = (select auth.uid())
      and m.kind in ('waist', 'neck', 'hips', 'body_fat')
      and not (m.measured_on = to_day and lengths ? m.kind::text)
    union all
    select l.key, to_day, (l.value #>> '{}')::numeric
    from jsonb_each(lengths) l
    where l.key in ('waist', 'neck', 'hips', 'body_fat')
  ),
  days as (
    select distinct m.measured_on as day from mine m
    where m.measured_on between from_day and to_day
  )
  select d.day, coalesce(entered.value, estimate.value), entered.value is null
  from days d
  left join lateral (
    select m.value from mine m where m.kind = 'body_fat' and m.measured_on = d.day
  ) entered on true
  left join lateral (
    select public.navy_body_fat(
      p.sex,
      p.height_cm,
      (select m.value from mine m where m.kind = 'waist' and m.measured_on <= d.day
        order by m.measured_on desc limit 1),
      (select m.value from mine m where m.kind = 'neck' and m.measured_on <= d.day
        order by m.measured_on desc limit 1),
      (select m.value from mine m where m.kind = 'hips' and m.measured_on <= d.day
        order by m.measured_on desc limit 1)
    ) as value
    from public.profiles p
    where p.user_id = (select auth.uid())
  ) estimate on true
  where coalesce(entered.value, estimate.value) is not null
  order by d.day;
$$;

revoke execute on function public.body_fat_on_days(date, date, jsonb)
  from public, anon, authenticated;

-- The caller's body fat on each day from one day to another, as logged.
create function public.body_fat_days(from_day date, to_day date)
returns table (day date, value numeric, estimated boolean)
language sql
stable
-- As body_fat_on_days(), which no client calls.
security definer
set search_path = ''
as $$
  select * from public.body_fat_on_days(from_day, to_day, '{}');
$$;

revoke execute on function public.body_fat_days(date, date) from public, anon;
grant execute on function public.body_fat_days(date, date) to authenticated, assistant;

-- The caller's body fat on `day` as if `lengths` were logged that day, as Bite's card shows it
-- before the user applies it: null when it would not be estimated. Not for an assistant, which
-- could ask it of made-up lengths.
create function public.body_fat_preview(day date, lengths jsonb)
returns table (value numeric, estimated boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select b.value, b.estimated
  from public.body_fat_on_days(body_fat_preview.day, body_fat_preview.day, lengths) b;
$$;

revoke execute on function public.body_fat_preview(date, jsonb) from public, anon;
grant execute on function public.body_fat_preview(date, jsonb) to authenticated;

-- As before (20261209180200_recipe_change_proposals.sql), and the measurements of today, as the
-- day has them.
create or replace function public.coach_proposal_state(
  kind public.coach_proposal_kind,
  change jsonb
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case
    when kind = 'workout' then public.saved_workout((change ->> 'id')::bigint)
    when kind = 'targets' then (
      select jsonb_build_object(
        'calories', o.calories,
        'proteinG', o.protein_g,
        'carbsG', o.carbs_g,
        'fatG', o.fat_g,
        'inUse', o.in_use
      )
      from public.own_nutrition_targets o
      where o.user_id = (select auth.uid())
    )
    when kind = 'food_log' then public.food_log_entries(public.food_log_entry_ids(change))
    when kind = 'workouts' then (
      select case when bool_and(saved is not null)
        then jsonb_build_object('workouts', jsonb_agg(saved order by n)) end
      from (
        select public.saved_workout((w ->> 'id')::bigint) as saved, n
        from jsonb_array_elements(change -> 'workouts') with ordinality as x(w, n)
      ) s
    )
    when kind in ('alternative', 'alternative_switch') then
      public.coach_alternatives_state((change ->> 'workoutId')::bigint)
    -- Named as a `note` change names it, the day to ask again even when there is none, so that
    -- undoing a change applies it as it was.
    when kind in ('note', 'note_archive') then (
      select jsonb_build_object(
        'id', n.id,
        'category', n.category,
        'text', n.text,
        'reviewOn', n.review_on,
        'archived', n.archived_at is not null
      )
      from public.coach_notes n
      where n.id = (change ->> 'id')::bigint and n.user_id = (select auth.uid()) and not n.asked
    )
    when kind = 'recipe' then public.coach_recipe_state(change)
    when kind = 'recipe_change' then public.coach_recipe_of((change ->> 'id')::bigint)
    when kind = 'favourites' then public.coach_favourites_state(change)
    -- The day's weight as the user has it, from the health store or not; null without one.
    when kind = 'weight' then (
      select jsonb_build_object('weightKg', e.weight_kg, 'fromHealth', e.from_health, 'source', e.source)
      from public.weight_entries e
      where e.user_id = (select auth.uid()) and e.measured_on = (change ->> 'day')::date
    )
    -- The user's active workouts of its name, each as saved, so that one saved since tells the new
    -- one apart, and a change to it since refuses undoing, as for the other kinds.
    when kind = 'new_workout' then (
      select coalesce(jsonb_object_agg(w.id, public.saved_workout(w.id)), '{}')
      from public.workouts w
      where w.user_id = (select auth.uid()) and w.active and w.name = change ->> 'name'
    )
    -- The kinds it logs as the day has them, those without one left out.
    when kind = 'measurements' then (
      select coalesce(jsonb_object_agg(m.kind, m.value), '{}')
      from public.body_measurements m
      where m.user_id = (select auth.uid())
        and m.measured_on = (change ->> 'day')::date
        and change -> 'values' ? m.kind::text
    )
    when kind = 'workout_archive' then (
      select jsonb_build_object('active', w.active)
      from public.workouts w
      where w.id = (change ->> 'workoutId')::bigint and w.user_id = (select auth.uid())
    )
  end;
$$;

-- As before, and the measurements logged.
create or replace function public.apply_coach_change(
  kind public.coach_proposal_kind,
  change jsonb,
  today date
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  workout jsonb;
  added_id bigint;
begin
  case kind
    when 'workout' then perform public.save_workout(change, today);
    when 'targets' then
      if change is null then
        perform public.clear_own_nutrition_targets(today);
      else
        perform public.save_own_nutrition_targets(change, today);
      end if;
    when 'food_log' then perform public.apply_food_log_change(change);
    when 'workouts' then
      for workout in select w from jsonb_array_elements(change -> 'workouts') w loop
        perform public.save_workout(workout, today);
      end loop;
    when 'alternative' then
      added_id := public.add_workout_alternative(
        (change ->> 'workoutId')::bigint, today, change ->> 'name', change -> 'exercises'
      );
      if change ? 'currentName' then
        perform public.rename_workout_alternative(
          public.alternative_in_use(
            public.coach_alternatives_state((change ->> 'workoutId')::bigint)
          ),
          change ->> 'currentName'
        );
      end if;
      perform public.use_workout_alternative(added_id, today);
    when 'alternative_switch' then
      perform public.use_workout_alternative((change ->> 'alternativeId')::bigint, today);
    -- Only what the change names: a day to ask again given as null clears it.
    when 'note' then
      update public.coach_notes n
      set category = coalesce((change ->> 'category')::public.coach_note_category, n.category),
        text = coalesce(change ->> 'text', n.text),
        review_on = case when change ? 'reviewOn' then (change ->> 'reviewOn')::date else n.review_on end
      where n.id = (change ->> 'id')::bigint and n.user_id = (select auth.uid());
    when 'note_archive' then
      update public.coach_notes n
      set archived_at = now(), archive_reason = change ->> 'reason'
      where n.id = (change ->> 'id')::bigint and n.user_id = (select auth.uid());
    -- Through save_recipe(), as the app saves one, with its checks and limits.
    when 'recipe' then perform public.save_coach_recipe(null, change, null);
    when 'recipe_change' then
      perform public.save_coach_recipe(
        (change ->> 'id')::bigint,
        change,
        public.coach_recipe_of((change ->> 'id')::bigint) -> 'ingredients'
      );
    when 'favourites' then
      perform public.check_coach_foods(change -> 'add');
      perform public.star_coach_foods(change -> 'add', true);
      perform public.star_coach_foods(change -> 'remove', false);
    -- As the app logs the weight, with its checks: today, or a recent day the health store filled.
    when 'weight' then
      perform public.log_weight((change ->> 'weightKg')::numeric, today, (change ->> 'day')::date);
    -- As the app logs them: a later one that day replaces it.
    when 'measurements' then
      insert into public.body_measurements as m (user_id, kind, measured_on, value)
      select (select auth.uid()), v.key::public.body_measurement, (change ->> 'day')::date,
        (v.value #>> '{}')::numeric
      from jsonb_each(change -> 'values') v
      on conflict on constraint body_measurements_pkey do update set value = excluded.value;
    when 'new_workout' then perform public.save_workout(change, today);
    when 'workout_archive' then
      perform public.set_workout_active((change ->> 'workoutId')::bigint, false, today);
  end case;
end;
$$;

-- As before, and the measurements as the day had them.
create or replace function public.undo_coach_change(
  kind public.coach_proposal_kind,
  change jsonb,
  before jsonb,
  after jsonb,
  today date
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  previous_id bigint;
begin
  case kind
    when 'food_log' then perform public.undo_food_log_change(change, before);
    when 'alternative' then
      previous_id := coalesce(
        public.alternative_in_use(before),
        (select (a ->> 'id')::bigint from jsonb_array_elements(after -> 'alternatives') a
          where not (a ->> 'inUse')::boolean)
      );
      perform public.use_workout_alternative(previous_id, today);
      if exists (
        select 1 from jsonb_array_elements(before -> 'alternatives') a
        where (a ->> 'id')::bigint = previous_id and a ->> 'name' is null
      ) then
        perform public.rename_workout_alternative(previous_id, '');
      end if;
      perform public.delete_workout_alternative(public.alternative_in_use(after));
    when 'alternative_switch' then
      perform public.use_workout_alternative(public.alternative_in_use(before), today);
    -- Back in use, as the user restores a past note in the notebook.
    when 'note_archive' then
      update public.coach_notes n
      set archived_at = null, archive_reason = null
      where n.id = (change ->> 'id')::bigint and n.user_id = (select auth.uid());
    when 'recipe' then
      update public.recipes r
      set archived_at = now()
      where r.id = (after ->> 'id')::bigint and r.user_id = (select auth.uid());
    when 'favourites' then
      perform public.star_coach_foods(change -> 'add', false);
      perform public.star_coach_foods(change -> 'remove', true);
    -- The day's weight as it was, or none: the user deletes no weight in the app, so the entry goes
    -- as the proposal put it there.
    when 'weight' then
      if before is null then
        delete from public.weight_entries e
        where e.user_id = (select auth.uid()) and e.measured_on = (change ->> 'day')::date;
      else
        update public.weight_entries e
        set weight_kg = (before ->> 'weightKg')::numeric,
          from_health = (before ->> 'fromHealth')::boolean,
          source = before ->> 'source'
        where e.user_id = (select auth.uid()) and e.measured_on = (change ->> 'day')::date;
      end if;
      perform public.refresh_day_nutrition_targets(today);
    -- Each value as the day had it, or none.
    when 'measurements' then
      delete from public.body_measurements m
      where m.user_id = (select auth.uid())
        and m.measured_on = (change ->> 'day')::date
        and change -> 'values' ? m.kind::text
        and not before ? m.kind::text;
      update public.body_measurements m
      set value = (before ->> m.kind::text)::numeric
      where m.user_id = (select auth.uid())
        and m.measured_on = (change ->> 'day')::date
        and before ? m.kind::text;
    -- The workout it saved, deleted as the app deletes one: the ids its name has now and had not.
    when 'new_workout' then
      perform public.delete_workout(w::bigint, today)
      from jsonb_object_keys(after) w
      where not before ? w;
    when 'workout_archive' then
      perform public.set_workout_active((change ->> 'workoutId')::bigint, true, today);
    -- The recipe as it was, its ingredients as they were even if a food was deleted since.
    when 'recipe_change' then
      perform public.save_coach_recipe((before ->> 'id')::bigint, before, before -> 'ingredients');
    -- A note's change too: what it replaces names every field it may change.
    else perform public.apply_coach_change(kind, before, today);
  end case;
end;
$$;

-- As before, and today's measurements: known kinds, each a number.
create or replace function public.checked_coach_change(
  kind public.coach_proposal_kind,
  change jsonb,
  thread_id bigint,
  today date
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  before jsonb;
  names text[];
  named jsonb;
begin
  case kind
    when 'workout' then
      -- A change names every field, so that one left out never empties it.
      if not public.is_whole_workout(change) then
        raise exception 'A workout change needs its id, name, weekdays and exercises'
          using errcode = '22023';
      end if;
    when 'targets' then
      if not (change ? 'calories' and change ? 'proteinG' and change ? 'carbsG' and change ? 'fatG') then
        raise exception 'A targets change needs calories, protein, carbs and fat'
          using errcode = '22023';
      end if;
      change := change || '{"inUse": true}';
      perform public.check_coach_targets(change);
    when 'food_log' then
      change := public.food_log_change(change);
    when 'workouts' then
      if not coalesce(
        jsonb_typeof(change -> 'workouts') = 'array'
          and jsonb_array_length(change -> 'workouts') between 1 and 3
          and (
            select bool_and(public.is_whole_workout(w)) and count(distinct w ->> 'id') = count(*)
            from jsonb_array_elements(change -> 'workouts') w
          ),
        false
      ) then
        raise exception 'A change to workouts names 1 to 3 different ones, each whole'
          using errcode = '22023';
      end if;
    when 'alternative' then
      if not coalesce(
        change ? 'workoutId' and jsonb_typeof(change -> 'name') = 'string'
          and btrim(change ->> 'name') <> ''
          and coalesce(jsonb_typeof(change -> 'currentName'), 'null') in ('string', 'null')
          and jsonb_typeof(change -> 'exercises') = 'array'
          and jsonb_array_length(change -> 'exercises') > 0,
        false
      ) then
        raise exception 'An alternative needs its workout, name and exercises'
          using errcode = '22023';
      end if;
      change := jsonb_strip_nulls(change || jsonb_build_object(
        'name', btrim(change ->> 'name'),
        'currentName', nullif(btrim(change ->> 'currentName'), '')
      ));
    when 'alternative_switch' then
      if not (change ? 'workoutId' and change ? 'alternativeId') then
        raise exception 'A switch needs its workout and alternative' using errcode = '22023';
      end if;
    when 'note' then
      if not coalesce(
        jsonb_typeof(change -> 'id') = 'number'
          and (change ? 'category' or change ? 'text' or change ? 'reviewOn'),
        false
      ) then
        raise exception 'A note change needs its id and what to change' using errcode = '22023';
      end if;
      -- Only the fields it may change, so that nothing else is set on the note.
      change := jsonb_build_object('id', change -> 'id')
        || jsonb_strip_nulls(jsonb_build_object(
          'category', change -> 'category', 'text', change -> 'text'
        ))
        || case when change ? 'reviewOn'
          then jsonb_build_object('reviewOn', change -> 'reviewOn') else '{}' end;
      change := coalesce((
        select p.change from public.coach_proposals p
        where p.thread_id = checked_coach_change.thread_id
          and p.user_id = (select auth.uid())
          and p.kind = 'note'
          and p.status = 'pending'
          and p.expires_at > now()
          and p.change -> 'id' = checked_coach_change.change -> 'id'
          -- Only while the note is as it saw it, or it would undo what the user changed since.
          and p.before = public.coach_proposal_state('note', checked_coach_change.change)
        order by p.id desc
        limit 1
      ), '{}') || checked_coach_change.change;
    when 'note_archive' then
      if not coalesce(
        jsonb_typeof(change -> 'id') = 'number' and jsonb_typeof(change -> 'reason') = 'string',
        false
      ) then
        raise exception 'Archiving a note needs its id and why' using errcode = '22023';
      end if;
      change := jsonb_build_object('id', change -> 'id', 'reason', change -> 'reason');
    when 'recipe' then
      change := public.coach_recipe_change(change);
    -- A whole recipe, as a new one is, and the id of the one it changes.
    when 'recipe_change' then
      if coalesce(jsonb_typeof(change -> 'id'), '') <> 'number' then
        raise exception 'A recipe change needs its id' using errcode = '22023';
      end if;
      change := jsonb_build_object('id', change -> 'id') || public.coach_recipe_change(change);
    when 'favourites' then
      change := public.coach_favourites_change(change);
    -- A weight in kg, on today unless a day is given; log_weight() checks both.
    when 'weight' then
      if coalesce(jsonb_typeof(change -> 'weightKg'), '') <> 'number'
        or coalesce(jsonb_typeof(change -> 'day'), 'string') <> 'string' then
        raise exception 'A weight needs its kilograms' using errcode = '22023';
      end if;
      change := jsonb_build_object(
        'weightKg', change -> 'weightKg',
        'day', coalesce(change -> 'day', to_jsonb(checked_coach_change.today))
      );
    -- Today's values, in centimetres or percent, of kinds the table knows; the table checks them.
    when 'measurements' then
      if not coalesce(
        jsonb_typeof(change -> 'values') = 'object'
          and exists (select 1 from jsonb_object_keys(change -> 'values'))
          and (
            select bool_and(
              v.key = any (enum_range(null::public.body_measurement)::text[])
                and jsonb_typeof(v.value) = 'number'
            )
            from jsonb_each(change -> 'values') v
          ),
        false
      ) then
        raise exception 'Measurements need their kinds and values' using errcode = '22023';
      end if;
      change := jsonb_build_object(
        'values', change -> 'values', 'day', to_jsonb(checked_coach_change.today)
      );
    -- A whole workout but its id, which saving it gives.
    when 'new_workout' then
      if not coalesce(
        jsonb_typeof(change -> 'name') = 'string' and btrim(change ->> 'name') <> ''
          and jsonb_typeof(change -> 'weekdays') = 'array'
          and jsonb_typeof(change -> 'exercises') = 'array'
          and jsonb_array_length(change -> 'exercises') > 0,
        false
      ) then
        raise exception 'A new workout needs its name, weekdays and exercises'
          using errcode = '22023';
      end if;
      change := jsonb_build_object(
        'name', btrim(change ->> 'name'),
        'weekdays', change -> 'weekdays',
        'exercises', change -> 'exercises'
      );
    when 'workout_archive' then
      if coalesce(jsonb_typeof(change -> 'workoutId'), '') <> 'number' then
        raise exception 'Archiving needs the workout' using errcode = '22023';
      end if;
      change := jsonb_build_object('workoutId', change -> 'workoutId');
  end case;

  before := public.coach_proposal_state(kind, change);
  if kind in ('workout', 'workouts', 'alternative', 'alternative_switch') and before is null then
    raise exception 'Workout not found' using errcode = 'BB006';
  end if;
  -- One in the plan: an archived one is not there to archive.
  if kind = 'workout_archive' and not coalesce((before ->> 'active')::boolean, false) then
    raise exception 'Workout not found' using errcode = 'BB006';
  end if;
  -- A note in use only: neither archived nor waiting for the user's yes.
  if kind in ('note', 'note_archive') and coalesce((before ->> 'archived')::boolean, true) then
    raise exception 'Note not found' using errcode = 'P0002';
  end if;
  if kind = 'recipe' and before is not null then
    raise exception 'A recipe of that name exists' using errcode = 'BB068';
  end if;
  if kind = 'recipe_change' then
    if before is null then
      raise exception 'Recipe not found' using errcode = 'P0002';
    end if;
    -- Renamed, it may not take the name of another recipe in use.
    named := public.coach_recipe_state(change);
    if named is not null and named ->> 'id' is distinct from change ->> 'id' then
      raise exception 'A recipe of that name exists' using errcode = 'BB068';
    end if;
  end if;
  -- None of the foods to add is a favourite, and every one to remove is.
  if kind = 'favourites' and before -> 'starred' <> change -> 'remove' then
    raise exception 'A food to add is a favourite, or one to remove is not'
      using errcode = 'BB069';
  end if;

  if kind = 'alternative' then
    -- The one in use keeps a name it has.
    if exists (
      select 1 from jsonb_array_elements(before -> 'alternatives') a
      where (a ->> 'inUse')::boolean and a ->> 'name' is not null
    ) then
      change := change - 'currentName';
    end if;
    names := array(
      select lower(a ->> 'name') from jsonb_array_elements(before -> 'alternatives') a
      where a ->> 'name' is not null
    );
    if lower(change ->> 'name') = any (names)
      or lower(change ->> 'currentName') = any (names || lower(change ->> 'name')) then
      raise exception 'An alternative of that name exists' using errcode = 'BB049';
    end if;
  elsif kind = 'alternative_switch' then
    if not exists (
      select 1 from jsonb_array_elements(before -> 'alternatives') a
      where a -> 'id' = change -> 'alternativeId'
    ) then
      raise exception 'Alternative not found' using errcode = 'P0002';
    end if;
    if (change ->> 'alternativeId')::bigint = public.alternative_in_use(before) then
      raise exception 'The alternative is in use already' using errcode = 'BB050';
    end if;
  end if;

  return jsonb_build_object('change', change, 'before', before);
end;
$$;

-- As before, and measurements, of their day only, as a weight is, with the day's rows locked.
create or replace function public.decide_coach_proposal(
  proposal_id bigint,
  decision public.coach_proposal_decision,
  today date
)
returns public.coach_proposal_status
language plpgsql
-- Writes proposals, which callers may only read. The changes run as the owner, through
-- save_workout(), save_own_nutrition_targets(), save_recipe(), the food log's and the
-- alternatives' functions, which keep to the caller's own rows by auth.uid() themselves, past the
-- tables' policies, and for a note, a recipe, the favourites and the measurements as changes that
-- keep to the caller's own by auth.uid() too.
security definer
set search_path = ''
as $$
declare
  proposal public.coach_proposals;
begin
  -- A note's row before the user's lock, as propose_coach_change() takes them.
  perform 1 from public.coach_notes n
  where n.id = (
      select (p.change ->> 'id')::bigint from public.coach_proposals p
      where p.id = decide_coach_proposal.proposal_id
        and p.user_id = (select auth.uid())
        and p.kind in ('note', 'note_archive')
    )
    and n.user_id = (select auth.uid())
  for update;
  -- The user's lock first, as save_workout() takes it, then the workout's row, so that nothing
  -- changes between the check and the change.
  perform public.lock_user_limits((select auth.uid()));
  select * into proposal from public.coach_proposals p
  where p.id = decide_coach_proposal.proposal_id and p.user_id = (select auth.uid())
  for update;
  if not found then
    raise exception 'Proposal not found' using errcode = 'P0002';
  end if;
  -- recalculate_nutrition_targets() changes the targets without the user's lock, and the app
  -- changes entries and recipes without it, so their rows are locked too.
  perform 1 from public.workouts w
  where w.id = any (public.coach_proposal_workout_ids(proposal.kind, proposal.change))
    and w.user_id = proposal.user_id
  order by w.id
  for update;
  case proposal.kind
    when 'targets' then
      perform 1 from public.own_nutrition_targets o where o.user_id = proposal.user_id for update;
    when 'food_log' then
      perform 1 from public.meal_entries e
      where e.id = any (public.food_log_entry_ids(proposal.change)) and e.user_id = proposal.user_id
      for update;
    when 'recipe', 'recipe_change' then
      perform public.lock_coach_recipes(proposal.user_id, proposal.change);
    when 'measurements' then
      perform 1 from public.body_measurements m
      where m.user_id = proposal.user_id and m.measured_on = (proposal.change ->> 'day')::date
      order by m.kind
      for update;
    else null;
  end case;

  case decision
    when 'keep' then
      if proposal.status <> 'pending' then
        raise exception 'Proposal already decided' using errcode = 'BB036';
      end if;
      proposal.status := 'kept';
    when 'apply' then
      if proposal.status <> 'pending' or proposal.expires_at <= now() then
        raise exception 'Proposal already decided or out of date' using errcode = 'BB036';
      end if;
      -- A weight or measurements are of the day they were proposed on, which the card calls
      -- today: on a later day they are out of date, as log_weight() would refuse it (ADR 0211).
      if proposal.kind in ('weight', 'measurements')
        and (proposal.change ->> 'day')::date <> decide_coach_proposal.today then
        raise exception 'Proposal out of date' using errcode = 'BB036';
      end if;
      if public.coach_proposal_state(proposal.kind, proposal.change)
        is distinct from proposal.before then
        raise exception 'Changed since the proposal' using errcode = 'BB035';
      end if;
      -- The floor may have risen since, as with a sex set meanwhile.
      if proposal.kind = 'targets' then
        perform public.check_coach_targets(proposal.change);
      end if;
      perform public.apply_coach_change(proposal.kind, proposal.change, decide_coach_proposal.today);
      proposal.after := public.coach_proposal_state(proposal.kind, proposal.change);
      proposal.status := 'applied';
    when 'undo' then
      if proposal.status <> 'applied' then
        raise exception 'Proposal not applied' using errcode = 'BB036';
      end if;
      if public.coach_proposal_state(proposal.kind, proposal.change)
        is distinct from proposal.after then
        raise exception 'Changed since the proposal was applied' using errcode = 'BB035';
      end if;
      perform public.undo_coach_change(
        proposal.kind, proposal.change, proposal.before, proposal.after, decide_coach_proposal.today
      );
      proposal.status := 'undone';
  end case;

  update public.coach_proposals p
  set status = proposal.status, after = proposal.after, decided_at = now()
  where p.id = proposal.id;
  return proposal.status;
end;
$$;

-- The consent page now says an assistant sees and logs the body measurements, with body fat.
create or replace function public.assistant_consent_version()
returns text
language sql
immutable
set search_path = ''
as $$
  select '2026-12-15';
$$;
