-- A new version of the consent to share with friends ends the sharing of the old one (#975, ADR 0238):
-- agreeing to the new text shares nothing until the user turns it on again, and while the user has
-- not agreed, the screens show nothing shared, as shares() already decides.

-- As before (20261227120000_friend_sharing.sql), and settings kept from a consent that no longer
-- holds, as one of an older text, go before the new consent is recorded.
create or replace function public.give_friends_consent()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_id uuid := public.friends_caller();
begin
  perform public.lock_sharing(caller_id);
  if public.friends_consent_given_at(caller_id) is null then
    delete from public.share_defaults d where d.user_id = caller_id;
    delete from public.share_exceptions e where e.user_id = caller_id;
    insert into public.friends_consents (user_id, consent_version)
    values (caller_id, public.friends_consent_version());
  end if;
end;
$$;

-- As before (20261227120000_friend_sharing.sql), and without a consent that holds, nothing is
-- shown as shared: what is stored waits only to be removed by the next consent.
create or replace function public.my_sharing()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with caller as (select public.friends_caller() as id)
  select jsonb_build_object(
    'consentGivenAt', public.friends_consent_given_at(caller.id),
    'defaults', coalesce((
      select jsonb_agg(d.scope order by d.scope)
      from public.share_defaults d
      where d.user_id = caller.id and public.friends_consent_given_at(caller.id) is not null
    ), '[]'),
    'friends', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'userId', f.friend_id,
          'exceptions', coalesce((
            select jsonb_object_agg(e.scope, e.shared)
            from public.share_exceptions e
            where e.user_id = caller.id and e.friend_id = f.friend_id
              and public.friends_consent_given_at(caller.id) is not null
          ), '{}'),
          'sharesWithMe', to_jsonb(public.shared_scopes(f.friend_id, caller.id))
        )
        order by f.created_at desc
      )
      from public.friendships f where f.user_id = caller.id
    ), '[]')
  )
  from caller;
$$;
