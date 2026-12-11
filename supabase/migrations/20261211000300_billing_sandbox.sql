-- Isolate sandbox subscription state from existing live profile data.
begin;
create table if not exists public.reviewr_billing_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  stripe_customer_id text not null unique,
  stripe_subscription_id text not null unique,
  stripe_price_id text not null,
  status text not null,
  paid boolean not null default false,
  livemode boolean not null default false check (livemode = false),
  updated_at timestamptz not null default now()
);
alter table public.reviewr_billing_subscriptions enable row level security;
revoke all on public.reviewr_billing_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on public.reviewr_billing_subscriptions to service_role;
commit;
