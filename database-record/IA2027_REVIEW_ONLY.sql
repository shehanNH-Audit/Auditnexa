-- AuditNexa 2027 additive migration. Review and test before production.
-- Existing tables and grants are unchanged. No private SOP data is included.
begin;
create table public.ia27_catalog (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.companies(id) on delete restrict,
 kind text not null check(kind in ('activity','finance','register','strategic','manager','kpi','compliance','implementation','dashboard','clarification','role')),
 ref text not null check(length(ref) between 1 and 180),
 title text not null check(length(title) between 1 and 1000),
 basis text not null default '',
 details jsonb not null default '{}'::jsonb check(jsonb_typeof(details)='object'),
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 unique(company_id,kind,ref), unique(company_id,id)
);
create table public.ia27_role_map (
 company_id uuid not null references public.companies(id) on delete restrict,
 profile_id uuid not null references public.profiles(id) on delete restrict,
 role_ref text not null,
 supervisor_id uuid references public.profiles(id) on delete restrict,
 updated_by uuid not null references public.profiles(id) on delete restrict,
 updated_at timestamptz not null default now(),
 primary key(company_id,profile_id),
 check(supervisor_id is distinct from profile_id)
);
create table public.ia27_tasks (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.companies(id) on delete restrict,
 catalog_id uuid not null,
 assigned_to uuid not null references public.profiles(id) on delete restrict,
 due_at timestamptz not null,
 period_key text not null check(period_key ~ '^[0-9]{4}-[0-9]{2}$'),
 priority text not null check(priority in ('P1','P2','P3','P4')),
 source text not null default 'planned' check(source in ('planned','v53')),
 roster_id uuid references public.v53_duty_rosters(id) on delete restrict,
 shift_date date,
 status text not null default 'Assigned' check(status in ('Assigned','In progress','Submitted','N/A requested','Rework','Verified','N/A approved')),
 evidence text not null default '',
 result text not null default '',
 submitted_at timestamptz,
 reviewed_at timestamptz,
 reviewer_id uuid references public.profiles(id) on delete restrict,
 accuracy boolean,
 review_note text not null default '',
 source_version timestamptz,
 revision integer not null default 0 check(revision>=0),
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 foreign key(company_id,catalog_id) references public.ia27_catalog(company_id,id) on delete restrict,
 check((source='v53' and roster_id is not null and shift_date is not null) or (source='planned' and roster_id is null and shift_date is null)),
 check(reviewer_id is distinct from assigned_to)
);
create unique index ia27_task_v53_unique on public.ia27_tasks(roster_id,shift_date) where source='v53';
create unique index ia27_task_planned_unique on public.ia27_tasks(company_id,catalog_id,assigned_to,due_at) where source='planned';
create index ia27_tasks_period on public.ia27_tasks(company_id,period_key,assigned_to);
create table public.ia27_kpi_approvals (
 company_id uuid not null references public.companies(id) on delete restrict,
 profile_id uuid not null references public.profiles(id) on delete restrict,
 catalog_id uuid not null,
 period_key text not null check(period_key ~ '^[0-9]{4}-[0-9]{2}$'),
 target numeric not null check(target>0 and target<=1),
 weight numeric not null check(weight>0 and weight<=1),
 measure text not null check(measure in ('completion','timeliness','accuracy','documentation','manual')),
 scope_kind text not null default '' check(scope_kind in ('','activity','finance','register','strategic','manager','compliance','implementation','dashboard','clarification')),
 scope_ref text not null default '',
 approved_by uuid not null references public.profiles(id) on delete restrict,
 approved_at timestamptz not null default now(),
 primary key(company_id,profile_id,catalog_id,period_key),
 foreign key(company_id,catalog_id) references public.ia27_catalog(company_id,id) on delete restrict,
 check(approved_by<>profile_id)
);
create table public.ia27_manual_measurements (
 company_id uuid not null,
 profile_id uuid not null,
 catalog_id uuid not null,
 period_key text not null,
 numerator numeric not null check(numerator>=0),
 denominator numeric not null check(denominator>=0 and numerator<=denominator),
 evidence text not null check(length(trim(evidence))>0),
 reviewed_by uuid not null references public.profiles(id) on delete restrict,
 reviewed_at timestamptz not null default now(),
 primary key(company_id,profile_id,catalog_id,period_key),
 foreign key(company_id,profile_id,catalog_id,period_key) references public.ia27_kpi_approvals(company_id,profile_id,catalog_id,period_key) on delete restrict,
 check(reviewed_by<>profile_id)
);
create table public.ia27_task_history (
 id bigint generated always as identity primary key,
 task_id uuid not null references public.ia27_tasks(id) on delete restrict,
 before_data jsonb,
 after_data jsonb not null,
 changed_at timestamptz not null default now()
);
create function public.ia27_history_trigger() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 insert into public.ia27_task_history(task_id,before_data,after_data)
 values(new.id,case when tg_op='UPDATE' then to_jsonb(old) else null end,to_jsonb(new));
 return new;
end $$;
revoke execute on function public.ia27_history_trigger() from public,anon,authenticated;
create trigger ia27_task_history after insert or update on public.ia27_tasks for each row execute function public.ia27_history_trigger();
alter table public.ia27_catalog enable row level security;
alter table public.ia27_role_map enable row level security;
alter table public.ia27_tasks enable row level security;
alter table public.ia27_kpi_approvals enable row level security;
alter table public.ia27_manual_measurements enable row level security;
alter table public.ia27_task_history enable row level security;
revoke all on public.ia27_catalog,public.ia27_role_map,public.ia27_tasks,public.ia27_kpi_approvals,public.ia27_manual_measurements,public.ia27_task_history from public,anon,authenticated;
grant select,insert,update on public.ia27_catalog,public.ia27_role_map,public.ia27_tasks,public.ia27_kpi_approvals,public.ia27_manual_measurements to service_role;
grant select,insert on public.ia27_task_history to service_role;
grant usage,select on sequence public.ia27_task_history_id_seq to service_role;
commit;
