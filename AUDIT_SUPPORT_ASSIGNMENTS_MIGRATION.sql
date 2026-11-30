-- Apply before deploying the accompanying application files.
-- Support assignment changes are restricted to the authenticated admin-only server function.
create table if not exists public.audit_support_auditors (
  audit_id uuid not null references public.audits(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (audit_id, profile_id)
);
create index if not exists audit_support_auditors_profile_idx on public.audit_support_auditors(profile_id);
alter table public.audit_support_auditors enable row level security;
revoke all on public.audit_support_auditors from anon, authenticated;
grant select on public.audit_support_auditors to authenticated;
drop policy if exists audit_support_read on public.audit_support_auditors;
create policy audit_support_read on public.audit_support_auditors for select to authenticated
using (exists (select 1 from public.audits a where a.id = audit_id));
