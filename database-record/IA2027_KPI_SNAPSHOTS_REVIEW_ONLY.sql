-- Additive only, after both workspace and operations migrations.
begin;
create table public.ia27_kpi_snapshots (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.companies(id) on delete restrict,
 profile_id uuid not null references public.profiles(id) on delete restrict,
 period_key text not null check(period_key ~ '^2027-(0[1-9]|1[0-2])$'),
 revision integer not null check(revision>0),
 score numeric not null check(score>=0 and score<=1),
 source_fingerprint text not null check(length(source_fingerprint)=64),
 calculation jsonb not null check(jsonb_typeof(calculation)='object'),
 approved_by uuid not null references public.profiles(id) on delete restrict,
 note text not null check(length(trim(note))>=5),
 approved_at timestamptz not null default now(),
 check(approved_by<>profile_id),
 unique(company_id,profile_id,period_key,revision)
);
create index ia27_snapshot_period on public.ia27_kpi_snapshots(company_id,period_key,profile_id);
alter table public.ia27_kpi_snapshots enable row level security;
revoke all on public.ia27_kpi_snapshots from public,anon,authenticated,service_role;
grant select,insert on public.ia27_kpi_snapshots to service_role;
commit;
