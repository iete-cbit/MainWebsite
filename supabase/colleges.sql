-- =============================================================================
-- CBIT IETE Student Forum — Optional Supabase Postgres College Directory (AISHE)
-- Enables trigram fuzzy search across all 71,700+ official Indian institutions.
-- Note: The live website already works out of the box using the bundled
-- data/aishe-colleges.json.gz index. Run this only if you also want the full
-- directory queryable directly inside Supabase SQL / Analytics.
-- =============================================================================

create extension if not exists pg_trgm;

create table if not exists public.iete_colleges (
  aishe_code text primary key,
  name text not null,
  state text not null default '',
  district text not null default '',
  category text not null default 'C',
  website_host text not null default '',
  aliases text[] not null default '{}',
  verified boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_iete_colleges_name_trgm
  on public.iete_colleges using gin (name gin_trgm_ops);

create index if not exists idx_iete_colleges_host
  on public.iete_colleges (website_host)
  where website_host <> '';

create index if not exists idx_iete_colleges_state_district
  on public.iete_colleges (state, district);

create or replace function public.iete_search_colleges(
  p_query text,
  p_limit integer default 12
)
returns table (
  aishe_code text,
  name text,
  state text,
  district text,
  category text,
  website_host text,
  verified boolean,
  score real
)
language sql
stable
security definer
set search_path = public
as $$
  with q as (
    select upper(trim(coalesce(p_query, ''))) as term
  )
  select
    c.aishe_code,
    c.name,
    c.state,
    c.district,
    c.category,
    c.website_host,
    c.verified,
    greatest(
      similarity(c.name, q.term),
      case when c.name like q.term || '%' then 1.0 else 0.0 end,
      case when q.term = any(c.aliases) then 1.2 else 0.0 end
    )::real as score
  from public.iete_colleges c, q
  where q.term <> ''
    and (
      q.term = any(c.aliases)
      or c.name % q.term
      or c.name like '%' || q.term || '%'
    )
  order by score desc, c.name asc
  limit least(greatest(coalesce(p_limit, 12), 1), 30);
$$;

-- Security: keep RLS enabled and only allow server/service_role writes.
alter table public.iete_colleges enable row level security;
revoke all on table public.iete_colleges from anon, authenticated;
grant all on table public.iete_colleges to service_role;
revoke execute on function public.iete_search_colleges(text, integer) from anon, authenticated;
grant execute on function public.iete_search_colleges(text, integer) to service_role;
