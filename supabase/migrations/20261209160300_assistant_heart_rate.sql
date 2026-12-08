-- A connected assistant reads a workout's heart rate zones as Bite and the app do (#874, ADR 0209):
-- by the highest heart rate max_heart_rate() gives, from the profile's age or the highest a workout
-- measured. It reads only; neither it nor Bite changes a workout's heart rate (ADR 0211).
grant execute on function public.max_heart_rate() to assistant;
grant execute on function public.age_in_years(integer) to assistant;
