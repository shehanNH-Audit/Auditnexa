-- V52 PROPOSAL ONLY: DO NOT APPLY WITHOUT EXPLICIT APPROVAL
-- Additive tables, no updates/deletes to existing audits or V51 records.
create table public.v52_audit_universe (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.companies(id),
 code text not null, title text not null,
 department text, process_owner text,
 inherent_likelihood integer not null default 3 check (inherent_likelihood between 1 and 5),
 inherent_impact integer not null default 3 check (inherent_impact between 1 and 5),
 residual_likelihood integer not null default 3 check (residual_likelihood between 1 and 5),
 residual_impact integer not null default 3 check (residual_impact between 1 and 5),
 risk_rationale text, selection_reason text,
 audit_frequency_months integer not null default 12 check (audit_frequency_months between 1 and 120),
 last_audit_date date, status text not null default 'Active' check (status in ('Active','Inactive')),
 notes text, created_by uuid references public.profiles(id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(company_id,code), unique(id,company_id)
);
create table public.v52_universe_audit_links (
 id uuid primary key default gen_random_uuid(), universe_id uuid not null,
 company_id uuid not null, audit_id uuid not null,
 created_by uuid references public.profiles(id), created_at timestamptz not null default now(),
 unique(universe_id,audit_id),
 foreign key(universe_id,company_id) references public.v52_audit_universe(id,company_id)
);
-- Ensure link company matches engagement company without altering existing audits.
create function public.v52_set_link_company() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 select company_id into new.company_id from public.audits where id=new.audit_id;
 if new.company_id is null then raise exception 'Audit engagement not found'; end if;
 return new;
end $$;
create trigger v52_audit_company before insert on public.v52_universe_audit_links for each row execute function public.v52_set_link_company();
create table public.v52_universe_step_links (
 id uuid primary key default gen_random_uuid(), universe_id uuid not null references public.v52_audit_universe(id),
 step_id uuid not null references public.v51_program_steps(id),
 created_by uuid references public.profiles(id), created_at timestamptz not null default now(),
 unique(universe_id,step_id)
);
create function public.v52_check_step_coverage() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.v51_program_steps s join public.v52_universe_audit_links l on l.audit_id=s.audit_id where s.id=new.step_id and l.universe_id=new.universe_id) then
  raise exception 'Link the engagement to this auditable area before linking its program step';
 end if;
 return new;
end $$;
create trigger v52_step_coverage before insert on public.v52_universe_step_links for each row execute function public.v52_check_step_coverage();
create index v52_universe_company_idx on public.v52_audit_universe(company_id);
create index v52_coverage_audit_idx on public.v52_universe_audit_links(audit_id);
create index v52_step_step_idx on public.v52_universe_step_links(step_id);
alter table public.v52_audit_universe enable row level security;
alter table public.v52_universe_audit_links enable row level security;
alter table public.v52_universe_step_links enable row level security;
-- Read access: same administrator/engagement lead visibility model as existing audit system.
create policy v52_universe_read on public.v52_audit_universe for select to authenticated using (
 private.is_admin() or exists(select 1 from public.audits a where a.company_id=v52_audit_universe.company_id and private.can_view_audit(a.id))
);
create policy v52_universe_insert on public.v52_audit_universe for insert to authenticated with check(private.is_admin() and created_by=private.current_profile_id());
create policy v52_universe_update on public.v52_audit_universe for update to authenticated using(private.is_admin()) with check(private.is_admin());
create policy v52_coverage_read on public.v52_universe_audit_links for select to authenticated using(private.can_view_audit(audit_id));
create policy v52_coverage_insert on public.v52_universe_audit_links for insert to authenticated with check(private.is_admin() and created_by=private.current_profile_id());
create policy v52_step_read on public.v52_universe_step_links for select to authenticated using(
 exists(select 1 from public.v51_program_steps s where s.id=step_id and private.can_view_audit(s.audit_id))
);
create policy v52_step_insert on public.v52_universe_step_links for insert to authenticated with check(private.is_admin() and created_by=private.current_profile_id());
grant select,insert,update on public.v52_audit_universe to authenticated;
grant select,insert on public.v52_universe_audit_links,public.v52_universe_step_links to authenticated;
revoke execute on function public.v52_set_link_company(),public.v52_check_step_coverage() from public,anon,authenticated;
