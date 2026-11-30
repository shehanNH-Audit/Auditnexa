-- Additive; does not alter or delete existing audit data.
create table if not exists public.ca_saved_dashboards (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.companies(id),
 report_type text not null,
 filename text not null,
 source_sheet text not null,
 dashboard_sheet text,
 record_count integer not null check (record_count >= 0),
 metric_name text not null,
 metric_total numeric not null,
 valid_count integer not null check (valid_count >= 0),
 group_name text,
 date_name text,
 breakdown jsonb not null default '[]'::jsonb,
 trend jsonb not null default '[]'::jsonb,
 created_by uuid default auth.uid(),
 created_at timestamptz not null default now()
);
create index if not exists ca_saved_dashboards_company_time on public.ca_saved_dashboards(company_id,created_at desc);
alter table public.ca_saved_dashboards enable row level security;
create policy ca_saved_dashboards_admin_select on public.ca_saved_dashboards for select to authenticated using ((select public.ca_is_admin()));
create policy ca_saved_dashboards_admin_insert on public.ca_saved_dashboards for insert to authenticated with check ((select public.ca_is_admin()) and created_by = (select auth.uid()));
grant select,insert on public.ca_saved_dashboards to authenticated;
