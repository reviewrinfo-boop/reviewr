-- Development migration. Apply only after inspecting the target database.
begin;
create table if not exists public.reviewr_postproxy_replies (
  user_id uuid not null references auth.users(id) on delete cascade,
  placement_id text not null,
  review_id text not null,
  draft text,
  approved_text text,
  provider_reply_id text,
  status text not null check (status in ('generating','draft','generation_failed','sending','pending','published','failed','unknown')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(user_id, placement_id, review_id)
);
alter table public.reviewr_postproxy_replies enable row level security;
revoke all on public.reviewr_postproxy_replies from anon, authenticated;
grant select, insert, update, delete on public.reviewr_postproxy_replies to service_role;
create index if not exists reviewr_postproxy_replies_daily_idx
  on public.reviewr_postproxy_replies(user_id, created_at);

-- Reserve one draft per review and limit the cost of the beta to 30 attempts per user per UTC day.
create or replace function public.reviewr_claim_reply_draft(p_user uuid, p_placement text, p_review text)
returns boolean language plpgsql security invoker set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  if not exists (
    select 1 from public.reviewr_postproxy_connections c
    where c.user_id=p_user and c.placement_id=p_placement and c.business_id is not null
  ) then return false; end if;
  if (select count(*) from public.reviewr_postproxy_replies
      where user_id=p_user and created_at >= date_trunc('day',now() at time zone 'UTC') at time zone 'UTC') >= 30
  then return false; end if;
  insert into public.reviewr_postproxy_replies(user_id,placement_id,review_id,status)
    values(p_user,p_placement,p_review,'generating') on conflict do nothing;
  return found;
end;
$$;
revoke all on function public.reviewr_claim_reply_draft(uuid,text,text) from public, anon, authenticated;
grant execute on function public.reviewr_claim_reply_draft(uuid,text,text) to service_role;
commit;
