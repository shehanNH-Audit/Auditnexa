-- Additive migration. Does not modify existing audit or routine-work records.
create table if not exists public.ca_imports (
 id uuid primary key default gen_random_uuid(),
 company_id uuid references public.companies(id),
 category text not null check (category in ('cancellations','discounts','cashier','occupancy','discharges','pharmacy','car_park')),
 filename text not null, file_hash text not null,
 row_count integer not null default 0,
 imported_by uuid not null default auth.uid(),
 imported_at timestamptz not null default now(),
 unique (company_id, category, file_hash)
);
create table if not exists public.ca_metrics (
 id uuid primary key default gen_random_uuid(),
 import_id uuid not null references public.ca_imports(id) on delete cascade,
 company_id uuid references public.companies(id),
 category text not null,
 metric_name text not null,
 period_date date,
 dimension text,
 value numeric not null,
 created_at timestamptz not null default now()
);
create index if not exists ca_metrics_category_period_idx on public.ca_metrics(category,period_date);
create index if not exists ca_metrics_company_idx on public.ca_metrics(company_id);
create table if not exists public.ca_thresholds (
 id uuid primary key default gen_random_uuid(),
 company_id uuid references public.companies(id),
 category text not null,
 metric_name text not null,
 operator text not null default 'gt' check (operator in ('gt','gte','lt','lte')),
 threshold numeric not null,
 enabled boolean not null default true,
 created_at timestamptz not null default now(),
 unique(company_id,category,metric_name)
);
create table if not exists public.ca_exceptions (
 id uuid primary key default gen_random_uuid(),
 company_id uuid references public.companies(id),
 metric_id uuid not null references public.ca_metrics(id),
 threshold_id uuid references public.ca_thresholds(id),
 severity text not null default 'Review' check (severity in ('Review','High','Critical')),
 status text not null default 'Open' check (status in ('Open','Investigating','Resolved','Dismissed')),
 note text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(metric_id,threshold_id)
);
-- Only existing application administrators may access monitoring data.
-- Replace with finer company-based policies before granting member access.
create or replace function public.ca_is_admin() returns boolean language sql stable security invoker set search_path=public as $$
 select exists (
  select 1 from public.profiles p join public.user_roles r on r.profile_id=p.id
  where p.user_id=(select auth.uid()) and r.role='admin' and p.revoked_at is null
 );
$$;
revoke all on function public.ca_is_admin() from public, anon;
grant execute on function public.ca_is_admin() to authenticated;
alter table public.ca_imports enable row level security;
alter table public.ca_metrics enable row level security;
alter table public.ca_thresholds enable row level security;
alter table public.ca_exceptions enable row level security;
create policy ca_imports_admin on public.ca_imports for all to authenticated using ((select public.ca_is_admin())) with check ((select public.ca_is_admin()));
create policy ca_metrics_admin on public.ca_metrics for all to authenticated using ((select public.ca_is_admin())) with check ((select public.ca_is_admin()));
create policy ca_thresholds_admin on public.ca_thresholds for all to authenticated using ((select public.ca_is_admin())) with check ((select public.ca_is_admin()));
create policy ca_exceptions_admin on public.ca_exceptions for all to authenticated using ((select public.ca_is_admin())) with check ((select public.ca_is_admin()));
grant select,insert,update,delete on public.ca_imports,public.ca_metrics,public.ca_thresholds,public.ca_exceptions to authenticated;
