-- Run in a test database first. Postproxy identifiers are never writable by browser clients.
begin;
create table if not exists public.reviewr_postproxy_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  group_id text unique,
  profile_id text,
  placement_id text unique,
  business_id uuid unique references public.businesses(id) on delete set null,
  oauth_state_hash text,
  oauth_expires_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.reviewr_postproxy_connections enable row level security;
revoke all on public.reviewr_postproxy_connections from anon, authenticated;
grant select, insert, update, delete on public.reviewr_postproxy_connections to service_role;

-- Atomic one-location binding; the caller must already have verified the placement
-- against the provider and the user's server-owned group.
create or replace function public.reviewr_bind_postproxy_location(
  p_user uuid, p_group text, p_profile text, p_placement text, p_name text, p_email text
) returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  c public.reviewr_postproxy_connections%rowtype;
  b uuid;
begin
  select * into c from public.reviewr_postproxy_connections
    where user_id = p_user for update;
  if not found or c.group_id is distinct from p_group or c.profile_id is distinct from p_profile then
    raise exception 'Connection not verified';
  end if;
  if c.business_id is not null then
    if c.placement_id = p_placement then return c.business_id; end if;
    raise exception 'Only one location is allowed';
  end if;
  if exists (select 1 from public.businesses where user_id = p_user) then
    raise exception 'Existing business requires migration';
  end if;
  insert into public.businesses(user_id,business_name,owner_email,notification_method,active)
    values(p_user,p_name,p_email,'email',true) returning id into b;
  update public.reviewr_postproxy_connections
    set placement_id=p_placement,business_id=b
    where user_id=p_user;
  return b;
end;
$$;
revoke all on function public.reviewr_bind_postproxy_location(uuid,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.reviewr_bind_postproxy_location(uuid,text,text,text,text,text) to service_role;
commit;
