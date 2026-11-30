-- V47 PROPOSED ONLY. DO NOT EXECUTE UNTIL OWNER APPROVES.
-- Creates append-only verification evidence; no existing tables or records are altered.
create table if not exists public.ca_kpi_verifications (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null,
 import_id uuid not null references public.ca_imports(id) on delete restrict,
 category text not null,
 reporting_period text not null,
 metric_name text not null,
 dashboard_total numeric not null,
 source_total numeric not null,
 variance numeric not null,
 status text not null default 'verified' check (status = 'verified'),
 reviewer_name text not null check (length(trim(reviewer_name)) > 0),
 evidence_reference text not null check (length(trim(evidence_reference)) > 0),
 notes text not null default '',
 verified_by uuid not null default auth.uid(),
 verified_at timestamptz not null default now(),
 constraint ca_kpi_verifications_period_check check (reporting_period = 'all' or reporting_period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
 constraint ca_kpi_verifications_equal_totals check (abs(variance) <= greatest(0.02,abs(dashboard_total)*0.00000001)),
 constraint ca_kpi_verifications_variance_check check (abs(variance-(dashboard_total-source_total)) < 0.001)
);
create index if not exists ca_kpi_verifications_company_import_idx on public.ca_kpi_verifications(company_id,import_id,reporting_period,verified_at desc);
alter table public.ca_kpi_verifications enable row level security;
revoke all on public.ca_kpi_verifications from public,anon,authenticated;
grant select,insert on public.ca_kpi_verifications to authenticated;
-- Reuse the existing app's internal audit administrator access control.
create policy ca_kpi_verifications_admin_read on public.ca_kpi_verifications for select to authenticated using ((select public.ca_is_admin()));
create policy ca_kpi_verifications_admin_insert on public.ca_kpi_verifications for insert to authenticated
 with check ((select public.ca_is_admin()) and verified_by=(select auth.uid())
 and exists (select 1 from public.ca_imports i where i.id=import_id and i.company_id=company_id and i.category=category));
-- No UPDATE or DELETE grants/policies: audit records are append-only.
