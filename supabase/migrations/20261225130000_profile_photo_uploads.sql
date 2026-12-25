-- Profile photos (ADR 0236) sit directly in the user's folder, as the app writes them and as
-- deleting a user removes them, and a token that outlives its user uploads none, as nothing would
-- ever remove the file: as the photos of exercises (20261106110000_let_nothing_stop_deleting_a_user.sql).
create function public.can_upload_profile_photo()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from auth.users u where u.id = (select auth.uid()));
$$;

revoke execute on function public.can_upload_profile_photo() from public, anon;
grant execute on function public.can_upload_profile_photo() to authenticated;

drop policy "Users with an account upload their own profile photos" on storage.objects;
create policy "Users with an account upload their own profile photos"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and cardinality(storage.foldername(name)) = 1
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
    and public.can_upload_profile_photo()
  );
