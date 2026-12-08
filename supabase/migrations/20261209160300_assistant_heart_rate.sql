-- A connected assistant reads a workout's heart rate zones as Bite and the app do (#874, ADR 0209,
-- ADR 0211): by the highest heart rate max_heart_rate() gives, from the profile's age or the
-- highest a workout measured. The assistant may not read the age (ADR 0208), so the function reads
-- the caller's own rows itself and gives only the beats a minute; as before (20261208230000)
-- otherwise. It reads only; neither it nor Bite changes a workout's heart rate.
alter function public.max_heart_rate() security definer;
grant execute on function public.max_heart_rate() to assistant;
