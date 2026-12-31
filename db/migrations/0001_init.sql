-- BukaKelas: two tables only. Run on every cold start, all statements are idempotent.
create table if not exists activity_sets (
  id uuid primary key default gen_random_uuid(),
  cache_key text not null,
  subject text not null,
  level text not null check (level in ('SD/MI', 'SMP/MTs', 'SMA/MA', 'SMK')),
  duration_min smallint not null check (duration_min in (5, 10, 15)),
  ideas jsonb not null check (
    jsonb_typeof(ideas) = 'array' and jsonb_array_length(ideas) = 3
  ),
  model text not null,
  created_at timestamptz not null default now()
);

create index if not exists activity_sets_cache_idx
  on activity_sets (cache_key, created_at desc);

create table if not exists rate_limits (
  ip_hash text not null,
  window_start timestamptz not null,
  request_count integer not null default 0,
  primary key (ip_hash, window_start)
);
