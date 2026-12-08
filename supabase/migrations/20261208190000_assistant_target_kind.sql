-- The kind of target an exercise takes, which the connector's workouts and exercise search read
-- (#847, ADR 0208): a computed field of `exercises`, so a function the role has to be granted
-- like the others, with the one it calls, which 20261208150000_assistant_reads.sql left out.
grant execute on function public.target_kind(public.exercises) to assistant;
grant execute on function public.metric_target_kind(public.exercise_metric[]) to assistant;
