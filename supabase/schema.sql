-- =============================================================================
-- CBIT IETE Student Forum — Future-Proof Supabase Schema (Postgres + Storage)
-- Run this once in: Supabase Dashboard → SQL Editor → New Query → Run
-- =============================================================================

-- 1. Key-value store for published website content (site:content) and fallback items
create table if not exists public.iete_kv (
  key text primary key,
  value jsonb not null,
  expires_at timestamptz null,
  updated_at timestamptz not null default now()
);

-- 2. Structured, indexed records for orders, members, fest registrations,
--    contact messages, and alumni profile requests.
create table if not exists public.iete_records (
  kind text not null,
  id text not null,
  status text not null default '',
  razorpay_order_id text null,
  payment_id text null,
  roll_no_norm text null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (kind, id)
);

-- Fast indexes so lookups stay instant at 100,000+ rows
create index if not exists idx_iete_records_kind_created
  on public.iete_records (kind, created_at desc);

create index if not exists idx_iete_records_order_id
  on public.iete_records (razorpay_order_id)
  where razorpay_order_id is not null;

create index if not exists idx_iete_records_member_roll
  on public.iete_records (kind, roll_no_norm)
  where kind = 'membership' and roll_no_norm is not null;

create index if not exists idx_iete_records_status
  on public.iete_records (kind, status);

-- 3. Atomic rate-limit counters (safe under heavy concurrent spikes)
create table if not exists public.iete_counters (
  key text primary key,
  count integer not null default 0,
  expires_at timestamptz not null
);

create or replace function public.iete_incr_counter(p_key text, p_ttl_seconds integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_exp timestamptz := now() + make_interval(secs => greatest(p_ttl_seconds, 1));
begin
  insert into public.iete_counters (key, count, expires_at)
  values (p_key, 1, v_exp)
  on conflict (key) do update
  set
    count = case when iete_counters.expires_at <= now() then 1 else iete_counters.count + 1 end,
    expires_at = case when iete_counters.expires_at <= now() then v_exp else iete_counters.expires_at end
  returning count into v_count;

  return v_count;
end;
$$;

-- 4. Security: enable Row Level Security with NO public policies.
--    Only your Vercel server using SUPABASE_SERVICE_ROLE_KEY can read/write these tables.
alter table public.iete_kv enable row level security;
alter table public.iete_records enable row level security;
alter table public.iete_counters enable row level security;

revoke all on table public.iete_kv from anon, authenticated;
revoke all on table public.iete_records from anon, authenticated;
revoke all on table public.iete_counters from anon, authenticated;
revoke execute on function public.iete_incr_counter(text, integer) from anon, authenticated;

-- Explicit grants for service_role (required on newer Supabase projects)
grant usage on schema public to service_role;
grant all on table public.iete_kv to service_role;
grant all on table public.iete_records to service_role;
grant all on table public.iete_counters to service_role;
grant execute on function public.iete_incr_counter(text, integer) to service_role;

-- 5. Public Storage Bucket for uploaded event, fest, wing, and merch photos (CDN served)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'iete-media',
  'iete-media',
  true,
  5242880, -- 5 MB max per image
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;
