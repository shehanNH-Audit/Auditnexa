-- Routine work module for Audit Command.
-- All writes are performed by authenticated server functions using the service role.
create table if not exists public.routine_activities (
  id uuid primary key default gen_random_uuid(),
  title text not null unique,
  category text not null,
  audit_linkage text not null default '',
  responsible text not null default '',
  frequency text not null check (frequency in ('Daily','Monthly','As needed','Periodic','Annual','Risk-based','Night shift','Proposed')),
  treatment text not null default '',
  source_status text not null default 'To be validated' check (source_status in ('Currently performed','Proposed / not verified','To be validated')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
create table if not exists public.routine_work_logs (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.routine_activities(id) on delete restrict,
  work_date date not null,
  assigned_to uuid references public.profiles(id) on delete set null,
  status text not null default 'Not started' check (status in ('Not started','In progress','Completed','Exception noted','Not applicable')),
  duration_minutes integer not null default 0 check (duration_minutes between 0 and 1440),
  summary text not null default '',
  exceptions text not null default '',
  evidence_reference text not null default '',
  reviewer_comment text not null default '',
  recorded_by uuid references public.profiles(id) on delete set null,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (activity_id, work_date, assigned_to)
);
create index if not exists routine_logs_date_idx on public.routine_work_logs(work_date desc);
create index if not exists routine_logs_assignee_idx on public.routine_work_logs(assigned_to);
create index if not exists routine_logs_activity_idx on public.routine_work_logs(activity_id);
alter table public.routine_activities enable row level security;
alter table public.routine_work_logs enable row level security;
revoke all on public.routine_activities, public.routine_work_logs from anon, authenticated;

insert into public.routine_activities
(title,category,audit_linkage,responsible,frequency,treatment,source_status)
values
('Cash / lab / car park daily reconciliations','Finance','Cash & Banking','Finance / cashier; IA currently checks','Daily','Operational reconciliation belongs to Finance. IA performs independent review and exception testing.','To be validated'),
('Gate passes and goods receiving','Procurement','Procurement; Inventory','Departments / stores; IA currently checks','As needed','Retain surprise testing; avoid IA operational sign-off.','To be validated'),
('Payment, consignment and cheque checks','Finance','Procurement; Consultant Fees','AP / Finance; IA currently checks','Monthly','Finance owns first-line controls; IA performs independent sample tests.','To be validated'),
('Pharmacy and general stores counts','Inventory','Inventory','Dilhani; Ravindu; Sameera','Periodic','Surprise counts plus annual risk-based review.','To be validated'),
('Linen stock and discards','Inventory','Inventory; Fixed Assets','Assigned audit team','Periodic','IA reports exceptions; management approves disposal.','To be validated'),
('Fixed assets and doctor payments','Finance','Fixed Assets; Revenue','Amila (supervised)','Monthly','No intern approval of payments; retain independent review.','To be validated'),
('Outside locations / construction yard','Branch operations','Branch; Inventory','Nihal / assigned team','Periodic','Risk-based site visits; protect Assistant Manager supervision time.','To be validated'),
('Compliance reviews','Governance','Regulatory & Governance','Dilhani','Monthly','Independent testing; compliance ownership remains with management.','To be validated'),
('Surprise cash / out labs / record room','Surprise reviews','Cash; Laboratory; Governance','Rotating team','Risk-based','Schedule unannounced visits and document exceptions.','To be validated'),
('Transport, security, meals, beverages, renovation','Administration','Administration; HR; Engineering','Assigned team','Monthly','Exception-based checks; record actual days and evidence.','To be validated'),
('Return drugs from wards','Pharmacy','Inventory; Theatre','Pharmacy; IA currently checks','As needed','Pharmacy retains custody; IA performs sample testing of returns.','To be validated'),
('Night: MO availability, room occupancy, pending BHT','Night audit','Clinical; Revenue; Critical Care','Roshan / Antony','Night shift','Document exceptions and escalate to clinical management; no clinical decisions.','Currently performed'),
('Night: pharmacy stock, cash count, staff meals','Night audit','Inventory; Cash; Administration','Roshan / Antony','Night shift','Surprise verification only; no cash custody or stock adjustment.','Currently performed'),
('Night: housekeeping attendance, kitchen GRN','Night audit','HR; Procurement; Outsourcing','Roshan / Antony','Night shift','Observe and report variances; management owns receipt and approval.','Currently performed'),
('Night: emergency log, gas/equipment, CCTV','Night audit','Critical Care; Engineering; Security','Roshan / Antony','Proposed','Introduce only with an approved protocol; not confirmed as live.','Proposed / not verified'),
('Night: incidents and shift handover','Night audit','All relevant engagements','Roshan / Antony','Proposed','Use incident log and handover; escalate urgent patient-safety risks immediately.','Proposed / not verified')
on conflict (title) do nothing;
