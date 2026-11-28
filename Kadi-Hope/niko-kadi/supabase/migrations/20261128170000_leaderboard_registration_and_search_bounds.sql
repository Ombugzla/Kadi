create or replace function public.seed_online_leaderboard_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email_confirmed_at is not null and new.is_anonymous is not true then
    insert into public.online_leaderboard (user_id)
    values (new.id)
    on conflict (user_id) do nothing;
  else
    delete from public.online_leaderboard
    where user_id = new.id;
  end if;
  return new;
end;
$$;

revoke all on function public.seed_online_leaderboard_user() from public, anon, authenticated;

drop trigger if exists seed_online_leaderboard_on_auth_insert on auth.users;
create trigger seed_online_leaderboard_on_auth_insert
  after insert on auth.users
  for each row execute function public.seed_online_leaderboard_user();

drop trigger if exists seed_online_leaderboard_on_auth_update on auth.users;
create trigger seed_online_leaderboard_on_auth_update
  after update of email_confirmed_at, is_anonymous on auth.users
  for each row execute function public.seed_online_leaderboard_user();

insert into public.online_leaderboard (user_id)
select account.id
from auth.users as account
where account.email_confirmed_at is not null
  and account.is_anonymous is not true
on conflict (user_id) do nothing;

create or replace function public.search_registered_players(p_query text)
returns table (
  user_id uuid,
  display_name text,
  avatar jsonb,
  relationship text,
  request_id uuid
)
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select
    profile.user_id,
    profile.display_name,
    profile.avatar,
    case
      when friend.user_low is not null then 'friend'
      when incoming.id is not null then 'incoming'
      when outgoing.id is not null then 'outgoing'
      else 'none'
    end,
    coalesce(incoming.id, outgoing.id)
  from public.player_profiles as profile
  join auth.users as account
    on account.id = profile.user_id
    and account.email_confirmed_at is not null
    and account.is_anonymous is not true
  left join public.player_friends as friend
    on friend.user_low = least((select auth.uid()), profile.user_id)
    and friend.user_high = greatest((select auth.uid()), profile.user_id)
  left join public.player_friend_requests as incoming
    on incoming.requester_id = profile.user_id
    and incoming.recipient_id = (select auth.uid())
    and incoming.status = 'pending'
  left join public.player_friend_requests as outgoing
    on outgoing.requester_id = (select auth.uid())
    and outgoing.recipient_id = profile.user_id
    and outgoing.status = 'pending'
  where public.is_verified_player()
    and profile.user_id <> (select auth.uid())
    and char_length(btrim(coalesce(p_query, ''))) >= 2
    and position(lower(btrim(p_query)) in lower(profile.display_name)) > 0
  order by lower(profile.display_name), profile.user_id
  limit 30;
$$;

revoke all on function public.search_registered_players(text) from public, anon;
grant execute on function public.search_registered_players(text) to authenticated;
