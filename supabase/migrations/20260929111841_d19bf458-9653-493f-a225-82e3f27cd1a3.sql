-- enums
create type public.app_role as enum ('admin','member');
create type public.audit_stage as enum ('Planned','Planning','Program review','Fieldwork','Review','Draft report','Report review','Management response','Final report','Follow-up','Closed');
create type public.audit_priority as enum ('Low','Medium','High','Critical');
create type public.task_status as enum ('Pending','In progress','Blocked','Completed');
create type public.doc_kind as enum ('program','working_paper','draft_report','final_report','other');
create type public.doc_status as enum ('Pending review','Approved','Rejected');

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end; $$;

-- companies
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index companies_code_key on public.companies (lower(code));
create unique index companies_name_key on public.companies (lower(name));

-- profiles
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,
  email text not null,
  full_name text not null,
  job_title text,
  invited_at timestamptz,
  invite_accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index profiles_email_key on public.profiles (lower(email));

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (profile_id)
);

create table public.member_company_allocations (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (profile_id, company_id)
);

-- helper functions
create or replace function public.current_profile_id()
returns uuid language sql stable security definer set search_path = public as $$
  select p.id from public.profiles p
  where p.user_id = auth.uid() and p.revoked_at is null
  limit 1
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_roles r
    join public.profiles p on p.id = r.profile_id
    where p.user_id = auth.uid() and p.revoked_at is null and r.role = 'admin'
  )
$$;

create or replace function public.is_allocated(_company_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.member_company_allocations a
    where a.company_id = _company_id and a.profile_id = public.current_profile_id()
  )
$$;

-- audits
create table public.audits (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  year int not null,
  quarter int not null check (quarter between 1 and 4),
  code text not null,
  title text not null,
  area text,
  priority public.audit_priority not null default 'Medium',
  lead_profile_id uuid references public.profiles(id) on delete set null,
  scope text,
  planned_start date,
  target_date date,
  stage public.audit_stage not null default 'Planned',
  program_approved boolean not null default false,
  report_approved boolean not null default false,
  closed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index audits_code_key on public.audits (company_id, year, lower(code));

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  audit_id uuid not null references public.audits(id) on delete cascade,
  title text not null,
  description text,
  assignee_profile_id uuid references public.profiles(id) on delete set null,
  status public.task_status not null default 'Pending',
  due_date date,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  audit_id uuid not null references public.audits(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete cascade,
  kind public.doc_kind not null,
  version int not null default 1,
  title text not null,
  storage_path text not null,
  status public.doc_status not null default 'Pending review',
  notes text,
  uploaded_by uuid references public.profiles(id) on delete set null,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index documents_version_key on public.documents (audit_id, kind, version);

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  audit_id uuid not null references public.audits(id) on delete cascade,
  document_id uuid references public.documents(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete cascade,
  author_profile_id uuid references public.profiles(id) on delete set null,
  body text not null,
  created_at timestamptz not null default now()
);

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  audit_id uuid not null references public.audits(id) on delete cascade,
  event_type text not null,
  from_stage public.audit_stage,
  to_stage public.audit_stage,
  actor_profile_id uuid references public.profiles(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);

create or replace function public.can_view_audit(_audit_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.audits a
    where a.id = _audit_id and a.lead_profile_id = public.current_profile_id()
  ) or exists (
    select 1 from public.tasks t
    where t.audit_id = _audit_id and t.assignee_profile_id = public.current_profile_id()
  )
$$;

-- integrity: assignments must stay inside the company
create or replace function public.check_audit_lead_allocation()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.lead_profile_id is not null and not exists (
    select 1 from public.member_company_allocations a
    where a.profile_id = new.lead_profile_id and a.company_id = new.company_id
  ) then
    raise exception 'Audit lead is not allocated to this company';
  end if;
  return new;
end; $$;
create trigger audits_lead_allocation before insert or update on public.audits
for each row execute function public.check_audit_lead_allocation();

create or replace function public.check_task_assignee_allocation()
returns trigger language plpgsql set search_path = public as $$
declare _company uuid;
begin
  if new.assignee_profile_id is not null then
    select company_id into _company from public.audits where id = new.audit_id;
    if not exists (
      select 1 from public.member_company_allocations a
      where a.profile_id = new.assignee_profile_id and a.company_id = _company
    ) then
      raise exception 'Assignee is not allocated to this audit''s company';
    end if;
  end if;
  if new.status = 'Completed' and new.completed_at is null then new.completed_at = now();
  elsif new.status <> 'Completed' then new.completed_at = null;
  end if;
  return new;
end; $$;
create trigger tasks_assignee_allocation before insert or update on public.tasks
for each row execute function public.check_task_assignee_allocation();

create trigger companies_touch before update on public.companies for each row execute function public.touch_updated_at();
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger audits_touch before update on public.audits for each row execute function public.touch_updated_at();
create trigger tasks_touch before update on public.tasks for each row execute function public.touch_updated_at();

-- grants
grant select on public.companies to authenticated;
grant all on public.companies to service_role;
grant select on public.profiles to authenticated;
grant update (full_name, job_title) on public.profiles to authenticated;
grant all on public.profiles to service_role;
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
grant select on public.member_company_allocations to authenticated;
grant all on public.member_company_allocations to service_role;
grant select on public.audits to authenticated;
grant update (stage) on public.audits to authenticated;
grant all on public.audits to service_role;
grant select on public.tasks to authenticated;
grant update (status) on public.tasks to authenticated;
grant all on public.tasks to service_role;
grant select, insert on public.documents to authenticated;
grant all on public.documents to service_role;
grant select, insert on public.feedback to authenticated;
grant all on public.feedback to service_role;
grant select, insert on public.audit_events to authenticated;
grant all on public.audit_events to service_role;

-- RLS
alter table public.companies enable row level security;
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.member_company_allocations enable row level security;
alter table public.audits enable row level security;
alter table public.tasks enable row level security;
alter table public.documents enable row level security;
alter table public.feedback enable row level security;
alter table public.audit_events enable row level security;

create policy companies_read on public.companies for select to authenticated
using (public.is_admin() or public.is_allocated(id));

create policy profiles_read on public.profiles for select to authenticated
using (public.is_admin() or id = public.current_profile_id());
create policy profiles_self_update on public.profiles for update to authenticated
using (id = public.current_profile_id()) with check (id = public.current_profile_id());

create policy user_roles_read on public.user_roles for select to authenticated
using (public.is_admin() or profile_id = public.current_profile_id());

create policy allocations_read on public.member_company_allocations for select to authenticated
using (public.is_admin() or profile_id = public.current_profile_id());

create policy audits_read on public.audits for select to authenticated
using (public.can_view_audit(id));
create policy audits_stage_update on public.audits for update to authenticated
using (public.is_admin() or lead_profile_id = public.current_profile_id())
with check (public.is_admin() or lead_profile_id = public.current_profile_id());

create policy tasks_read on public.tasks for select to authenticated
using (public.is_admin() or assignee_profile_id = public.current_profile_id());
create policy tasks_own_update on public.tasks for update to authenticated
using (public.is_admin() or assignee_profile_id = public.current_profile_id())
with check (public.is_admin() or assignee_profile_id = public.current_profile_id());

create policy documents_read on public.documents for select to authenticated
using (public.can_view_audit(audit_id));
create policy documents_insert on public.documents for insert to authenticated
with check (public.can_view_audit(audit_id) and uploaded_by = public.current_profile_id());

create policy feedback_read on public.feedback for select to authenticated
using (public.can_view_audit(audit_id));
create policy feedback_insert on public.feedback for insert to authenticated
with check (public.can_view_audit(audit_id) and author_profile_id = public.current_profile_id());

create policy events_read on public.audit_events for select to authenticated
using (public.can_view_audit(audit_id));
create policy events_insert on public.audit_events for insert to authenticated
with check (public.can_view_audit(audit_id) and actor_profile_id = public.current_profile_id());

-- Helper functions are internal to authenticated access policies.
revoke execute on function public.current_profile_id() from public, anon;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.is_allocated(uuid) from public, anon;
revoke execute on function public.can_view_audit(uuid) from public, anon;
grant execute on function public.current_profile_id() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_allocated(uuid) to authenticated;
grant execute on function public.can_view_audit(uuid) to authenticated;

-- seed
insert into public.companies (name, code, description)
values ('Access Motors', 'AML', 'Access Motors Limited');

insert into public.profiles (email, full_name, job_title)
values ('shehanasel@gmail.com', 'Group Internal Audit Administrator', 'Administrator');

insert into public.user_roles (profile_id, role)
select id, 'admin' from public.profiles where lower(email) = 'shehanasel@gmail.com';

insert into public.profiles (email, full_name, job_title)
values ('shehanjlr@gmail.com', 'Shehan', 'Assistant Manager Internal Audit');

insert into public.user_roles (profile_id, role)
select id, 'member' from public.profiles where lower(email) = 'shehanjlr@gmail.com';

insert into public.member_company_allocations (profile_id, company_id)
select p.id, c.id from public.profiles p, public.companies c
where lower(p.email) = 'shehanjlr@gmail.com' and c.code = 'AML';
