alter table public.audits
 add column if not exists risk_assessed boolean not null default false,
 add column if not exists risk_score integer check (risk_score between 1 and 25),
 add column if not exists frequency_months integer not null default 12 check (frequency_months between 1 and 120),
 add column if not exists estimated_staff_days numeric not null default 0 check (estimated_staff_days >= 0),
 add column if not exists report_issued_date date;
create table if not exists public.findings (
 id uuid primary key default gen_random_uuid(), audit_id uuid not null references public.audits(id) on delete cascade,
 title text not null, description text not null default '', risk_rating text not null check(risk_rating in ('Low','Medium','High','Critical')),
 category text not null default 'Observation', department text not null default '', repeat_finding boolean not null default false,
 action_owner text not null default '', assignee_profile_id uuid references public.profiles(id) on delete set null,
 management_response text not null default '', agreed_action text not null default '', due_date date,
 status text not null default 'Open' check(status in ('Open','In progress','Pending verification','Closed')),
 closure_evidence text not null default '', closed_at timestamptz, verified_by uuid references public.profiles(id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists findings_audit_idx on public.findings(audit_id);
create index if not exists findings_assignee_idx on public.findings(assignee_profile_id);
create table if not exists public.stage_schedules (
 id uuid primary key default gen_random_uuid(), audit_id uuid not null references public.audits(id) on delete cascade,
 stage public.audit_stage not null, planned_start date, target_date date, actual_start date, actual_end date,
 unique(audit_id,stage), check(planned_start is null or target_date is null or planned_start <= target_date),
 check(actual_start is null or actual_end is null or actual_start <= actual_end)
);
create index if not exists schedules_audit_idx on public.stage_schedules(audit_id);
create table if not exists public.notifications (
 id uuid primary key default gen_random_uuid(), profile_id uuid not null references public.profiles(id) on delete cascade,
 audit_id uuid references public.audits(id) on delete cascade, source_type text not null, source_id uuid not null,
 message text not null, reminder_date date not null, read_at timestamptz, created_at timestamptz not null default now(),
 unique(profile_id,source_type,source_id,reminder_date)
);
create index if not exists notifications_profile_idx on public.notifications(profile_id,reminder_date);
create table if not exists public.system_events (
 id uuid primary key default gen_random_uuid(), actor_profile_id uuid references public.profiles(id),
 event_type text not null, details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists system_events_actor_idx on public.system_events(actor_profile_id);
alter table public.findings enable row level security;
alter table public.stage_schedules enable row level security;
alter table public.notifications enable row level security;
alter table public.system_events enable row level security;
create policy findings_read on public.findings for select to authenticated using (
 private.is_admin() or assignee_profile_id=private.current_profile_id() or exists(select 1 from public.audits a where a.id=audit_id and a.lead_profile_id=private.current_profile_id())
);
create policy schedules_read on public.stage_schedules for select to authenticated using(private.can_view_audit(audit_id));
create policy notifications_read on public.notifications for select to authenticated using(profile_id=private.current_profile_id());
create policy system_events_read on public.system_events for select to authenticated using(private.is_admin());
grant select on public.findings,public.stage_schedules,public.notifications,public.system_events to authenticated;
revoke all on public.findings,public.stage_schedules,public.notifications,public.system_events from anon;
-- Writes go through authorized server functions only.
