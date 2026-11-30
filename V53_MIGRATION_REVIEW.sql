-- V53 PROPOSED MIGRATION — REVIEW AND APPROVE BEFORE APPLYING.
-- Existing routine_activities and routine_work_logs are untouched.
create table if not exists public.v53_duty_rosters (
 id uuid primary key default gen_random_uuid(), activity_id uuid not null references public.routine_activities(id),
 staff_id uuid not null references public.profiles(id),
 weekday integer not null check (weekday between 0 and 6),
 shift_start time not null default '19:00', shift_end time not null default '07:00',
 effective_from date not null, effective_to date,
 active boolean not null default true,
 created_by uuid references public.profiles(id), created_at timestamptz not null default now(),
 check(effective_to is null or effective_to>=effective_from),
 unique(activity_id,staff_id,weekday,shift_start,effective_from)
);
create table if not exists public.v53_duty_records (
 id uuid primary key default gen_random_uuid(), roster_id uuid not null references public.v53_duty_rosters(id),
 shift_date date not null, staff_id uuid not null references public.profiles(id),
 status text not null default 'In progress' check(status in ('In progress','Completed','Exception noted','Not applicable')),
 duty_type text not null check(duty_type in ('Cash verification','Returned drugs','Stock verification','Gate pass','Linen','Staff meals','Other')),
 details jsonb not null default '{}'::jsonb, item_lines jsonb not null default '[]'::jsonb,
 summary text not null default '', exceptions text not null default '', evidence_reference text not null default '',
 started_at timestamptz not null default now(), submitted_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(roster_id,shift_date), check(jsonb_typeof(details)='object' and jsonb_typeof(item_lines)='array')
);
create table if not exists public.v53_amendment_requests (
 id uuid primary key default gen_random_uuid(), record_id uuid not null references public.v53_duty_records(id),
 requested_by uuid not null references public.profiles(id), reason text not null check(length(trim(reason))>=10),
 proposed_changes jsonb not null, status text not null default 'Pending' check(status in ('Pending','Approved','Rejected')),
 decided_by uuid references public.profiles(id), decision_note text, requested_at timestamptz not null default now(), decided_at timestamptz
);
create table if not exists public.v53_duty_events (
 id bigint generated always as identity primary key, record_id uuid references public.v53_duty_records(id),
 roster_id uuid references public.v53_duty_rosters(id), actor_id uuid references public.profiles(id),
 event_type text not null, before_data jsonb, after_data jsonb, reason text,
 created_at timestamptz not null default now()
);
-- All writes use authenticated server functions with actor/role validation. Deny direct browser writes.
alter table public.v53_duty_rosters enable row level security;
alter table public.v53_duty_records enable row level security;
alter table public.v53_amendment_requests enable row level security;
alter table public.v53_duty_events enable row level security;
revoke all on public.v53_duty_rosters, public.v53_duty_records, public.v53_amendment_requests, public.v53_duty_events from anon, authenticated;
create index if not exists v53_records_shift_date on public.v53_duty_records(shift_date,staff_id);
create index if not exists v53_roster_staff on public.v53_duty_rosters(staff_id,active);
create index if not exists v53_amendments_pending on public.v53_amendment_requests(status,requested_at);
