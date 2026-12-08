-- Bite proposes what a connected assistant can change, and the assistant what Bite proposes
-- (ADR 0211). Three new kinds of proposal: the weight of a day (as log_weight() logs it), a new
-- workout (as save_workout() saves it), and archiving one (set_workout_active()); each applied and
-- undone through the app's functions. Their checks, with the others, move to
-- checked_coach_change(), which apply_assistant_change() uses too, so that an assistant adds an
-- alternative, puts one in use, saves a recipe and changes the favourites by the same rules.

-- As before (20261126100100), and the new kinds: the day's weight, the ids of the active workouts of
-- the new one's name, and whether the workout to archive is in the plan.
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
    when kind = 'workout_archive' then (
      select jsonb_build_object('active', w.active)
      from public.workouts w
      where w.id = (change ->> 'workoutId')::bigint and w.user_id = (select auth.uid())
    )
  end;
$$;

-- As before, and logs the weight, saves a new workout, or archives one.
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
    when 'recipe' then
      perform public.check_coach_foods(change -> 'ingredients');
      perform public.save_recipe(
        null,
        change ->> 'name',
        (change ->> 'servings')::smallint,
        (change ->> 'servingUnit')::public.portion_unit,
        (
          select jsonb_agg(
            jsonb_strip_nulls(jsonb_build_object(
              'food_id', i -> 'foodId',
              'custom_food_id', i -> 'customFoodId',
              'grams', i -> 'grams',
              'portion_unit', i -> 'portionUnit',
              'portion_count', i -> 'portionCount'
            ))
            order by n
          )
          from jsonb_array_elements(change -> 'ingredients') with ordinality as x(i, n)
        )
      );
    when 'favourites' then
      perform public.check_coach_foods(change -> 'add');
      perform public.star_coach_foods(change -> 'add', true);
      perform public.star_coach_foods(change -> 'remove', false);
    -- As the app logs the weight, with its checks: today, or a recent day the health store filled.
    when 'weight' then
      perform public.log_weight((change ->> 'weightKg')::numeric, today, (change ->> 'day')::date);
    when 'new_workout' then perform public.save_workout(change, today);
    when 'workout_archive' then
      perform public.set_workout_active((change ->> 'workoutId')::bigint, false, today);
  end case;
end;
$$;

-- As before, and the weight as it was, the new workout deleted, or the archived one back.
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
    -- The workout it saved, deleted as the app deletes one: the ids its name has now and had not.
    when 'new_workout' then
      perform public.delete_workout(w::bigint, today)
      from jsonb_object_keys(after) w
      where not before ? w;
    when 'workout_archive' then
      perform public.set_workout_active((change ->> 'workoutId')::bigint, true, today);
    -- A note's change too: what it replaces names every field it may change.
    else perform public.apply_coach_change(kind, before, today);
  end case;
end;
$$;

-- What a change of a kind is, checked, and how things stand before it (ADR 0211): for Bite's
-- proposals, which keep it for the user to apply, and for a connected assistant, which applies it
-- at once. Taken out of propose_coach_change() (20261126100100), as it was there, with the new
-- kinds: the weight of a day, a new workout, and archiving one. Callers take the user's lock first.
create function public.checked_coach_change(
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

revoke execute on function public.checked_coach_change(public.coach_proposal_kind, jsonb, bigint, date)
  from public, anon, authenticated;

-- As before (20261126100100), its checks in checked_coach_change().
create or replace function public.propose_coach_change(
  thread_id bigint,
  kind public.coach_proposal_kind,
  change jsonb,
  today date
)
returns bigint
language plpgsql
-- Writes proposals, which callers may only read.
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  before jsonb;
  checked jsonb;
  proposed_id bigint;
begin
  if caller_id is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  -- A note's row before the user's lock, in the order archiving one in the notebook takes them,
  -- as check_coach_note_limit() takes the user's lock once the row is locked.
  if kind in ('note', 'note_archive') then
    perform 1 from public.coach_notes n
    where n.id = (change ->> 'id')::bigint and n.user_id = caller_id
    for update;
  end if;
  perform public.lock_user_limits(caller_id);
  if not exists (
    select 1 from public.coach_threads t
    where t.id = propose_coach_change.thread_id and t.user_id = caller_id
  ) then
    raise exception 'Thread not found' using errcode = 'P0002';
  end if;
  if (
    select count(*) from public.coach_proposals p
    where p.user_id = caller_id and p.status = 'pending' and p.expires_at > now()
  ) >= 20 or (
    select count(*) from public.coach_proposals p
    where p.user_id = caller_id and p.created_at > now() - interval '1 day'
  ) >= 100 then
    raise exception 'Too many proposals' using errcode = 'BB038';
  end if;

  checked := public.checked_coach_change(kind, change, propose_coach_change.thread_id, today);
  change := checked -> 'change';
  -- None before, as for targets the user never set, is SQL null, not JSON's.
  before := nullif(checked -> 'before', 'null');

  -- Tried, so that the real functions' checks refuse it with their own errors rather than copies
  -- of them here, and rolled back on purpose by the error only this block catches. Nothing but
  -- BBTRY may be caught here, or a tried change would be kept.
  begin
    perform public.apply_coach_change(kind, change, propose_coach_change.today);
    raise exception 'Tried' using errcode = 'BBTRY';
  exception when sqlstate 'BBTRY' then
    null;
  end;

  insert into public.coach_proposals (user_id, thread_id, kind, change, before)
  values (caller_id, propose_coach_change.thread_id, kind, change, before)
  returning id into proposed_id;
  return proposed_id;
end;
$$;

-- A connected assistant's change of what Bite proposes and the app does (ADR 0211): an alternative
-- of a workout added or put in use, a new recipe, and changes to the favourites, checked as Bite's
-- proposals are and applied at once, as the assistant's other changes are (ADR 0210). An
-- alternative comes as Bite's does, from the one in use with an edit (`edit`), or 22023.
create function public.apply_assistant_change(
  kind public.coach_proposal_kind,
  change jsonb,
  today date
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  checked jsonb;
begin
  if caller_id is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if kind is null or kind not in ('alternative', 'alternative_switch', 'recipe', 'favourites') then
    raise exception 'Not a change an assistant makes here' using errcode = '22023';
  end if;
  -- The user's lock, then the workout's and the recipe's rows, as decide_coach_proposal() takes them.
  perform public.lock_user_limits(caller_id);
  perform 1 from public.workouts w
  where w.id = any (public.coach_proposal_workout_ids(kind, change)) and w.user_id = caller_id
  for update;
  if kind = 'alternative' then
    if not (change ? 'edit') then
      raise exception 'An alternative comes with its edit' using errcode = '22023';
    end if;
    change := (change - 'edit') || jsonb_build_object('exercises', public.edited_workout_exercises(
      public.workout_to_propose((change ->> 'workoutId')::bigint), change -> 'edit'
    ));
  elsif kind = 'recipe' then
    perform 1 from public.recipes r
    where r.user_id = caller_id
      and public.food_name_key(r.name) = public.food_name_key(change ->> 'name')
    for update;
  end if;
  checked := public.checked_coach_change(kind, change, null, apply_assistant_change.today);
  perform public.apply_coach_change(kind, checked -> 'change', apply_assistant_change.today);
end;
$$;

revoke execute on function public.apply_assistant_change(public.coach_proposal_kind, jsonb, date)
  from public, anon, authenticated;
grant execute on function public.apply_assistant_change(public.coach_proposal_kind, jsonb, date)
  to assistant;

-- As before (20261102140100), and the workout archiving one archives.
create or replace function public.coach_proposal_workout_ids(
  kind public.coach_proposal_kind,
  change jsonb
)
returns bigint[]
language sql
immutable
set search_path = ''
as $$
  select case
    when kind = 'workout' then array[(change ->> 'id')::bigint]
    when kind = 'workouts' then
      array(select (w ->> 'id')::bigint from jsonb_array_elements(change -> 'workouts') w)
    when kind in ('alternative', 'alternative_switch', 'workout_archive') then
      array[(change ->> 'workoutId')::bigint]
    else '{}'
  end;
$$;

-- As before (20261126100100), and a weight proposal applied on a later day than its own is out of
-- date (BB036), as the card that calls it today is.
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
-- tables' policies, and for a note, a recipe and the favourites as changes that keep to the
-- caller's own by auth.uid() too.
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
    when 'recipe' then
      perform 1 from public.recipes r
      where r.user_id = proposal.user_id
        and public.food_name_key(r.name) = public.food_name_key(proposal.change ->> 'name')
      order by r.id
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
      -- A weight is of the day it was proposed on, which the card calls today: on a later day it
      -- is out of date, as log_weight() would refuse it (ADR 0211).
      if proposal.kind = 'weight' and (proposal.change ->> 'day')::date <> decide_coach_proposal.today then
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
