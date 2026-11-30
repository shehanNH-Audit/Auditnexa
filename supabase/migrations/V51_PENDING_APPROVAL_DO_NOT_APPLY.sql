-- V51 PROPOSED SCHEMA. NOT APPLIED. Requires explicit approval, backup and staging validation.
-- Additive only: no DROP, DELETE, TRUNCATE, or changes to existing tables.
create table if not exists public.v51_program_steps (
 id uuid primary key default gen_random_uuid(), audit_id uuid not null references public.audits(id),
 step_no integer not null, title text not null, objective text not null default '', risk text not null default '',
 control_description text not null default '', control_owner text not null default '',
 test_procedure text not null default '', criteria text not null default '',
 status text not null default 'Not started' check(status in ('Not started','In progress','Ready for review','Reviewed','Needs rework')),
 preparer_id uuid references public.profiles(id), reviewer_id uuid references public.profiles(id),
 prepared_at timestamptz, reviewed_at timestamptz, reviewer_note text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(audit_id,step_no)
);
create table if not exists public.v51_workpapers (
 id uuid primary key default gen_random_uuid(), step_id uuid not null references public.v51_program_steps(id),
 reference text not null, test_result text not null default '', conclusion text not null default '',
 population_description text not null default '', population_size integer check(population_size>=0),
 sample_method text not null default '', sample_size integer check(sample_size>=0),
 sample_rationale text not null default '', exception_count integer not null default 0 check(exception_count>=0),
 status text not null default 'Draft' check(status in ('Draft','Submitted','Changes requested','Approved')),
 prepared_by uuid references public.profiles(id), reviewed_by uuid references public.profiles(id),
 submitted_at timestamptz, reviewed_at timestamptz, reviewer_note text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.v51_sample_items (
 id uuid primary key default gen_random_uuid(), workpaper_id uuid not null references public.v51_workpapers(id),
 item_reference text not null, sample_date date, sample_value numeric, test_result text not null default '',
 exception_note text not null default '', created_at timestamptz not null default now()
);
create table if not exists public.v51_evidence (
 id uuid primary key default gen_random_uuid(), workpaper_id uuid not null references public.v51_workpapers(id),
 file_name text not null, storage_path text not null unique, content_type text,
 uploaded_by uuid not null references public.profiles(id), created_at timestamptz not null default now()
);
create table if not exists public.v51_review_events (
 id uuid primary key default gen_random_uuid(), workpaper_id uuid not null references public.v51_workpapers(id),
 actor_id uuid not null references public.profiles(id), action text not null,
 note text not null default '', created_at timestamptz not null default now()
);
create index if not exists v51_steps_audit_idx on public.v51_program_steps(audit_id);
create index if not exists v51_papers_step_idx on public.v51_workpapers(step_id);
create index if not exists v51_samples_paper_idx on public.v51_sample_items(workpaper_id);
create index if not exists v51_evidence_paper_idx on public.v51_evidence(workpaper_id);
create index if not exists v51_reviews_paper_idx on public.v51_review_events(workpaper_id);
-- RLS policies use existing application authorization helpers. Verify functions in staging before approval.
-- Reviewers must be administrators; preparers are admins or engagement leads.
create or replace function public.v51_can_view(_audit uuid) returns boolean language sql stable security invoker set search_path = '' as $$
 select exists(select 1 from public.audits a where a.id=_audit and (private.is_admin() or private.can_view_audit(a.id)))
$$;
create or replace function public.v51_can_edit(_audit uuid) returns boolean language sql stable security invoker set search_path = '' as $$
 select exists(select 1 from public.audits a where a.id=_audit and (private.is_admin() or a.lead_profile_id=private.current_profile_id()))
$$;
revoke execute on function public.v51_can_view(uuid) from public, anon;
revoke execute on function public.v51_can_edit(uuid) from public, anon;
grant execute on function public.v51_can_view(uuid),public.v51_can_edit(uuid) to authenticated;
alter table public.v51_program_steps enable row level security;
alter table public.v51_workpapers enable row level security;
alter table public.v51_sample_items enable row level security;
alter table public.v51_evidence enable row level security;
alter table public.v51_review_events enable row level security;
create policy v51_steps_select on public.v51_program_steps for select to authenticated using(public.v51_can_view(audit_id));
create policy v51_steps_insert on public.v51_program_steps for insert to authenticated with check(public.v51_can_edit(audit_id));
create policy v51_steps_update on public.v51_program_steps for update to authenticated using(public.v51_can_edit(audit_id)) with check(public.v51_can_edit(audit_id));
create policy v51_papers_select on public.v51_workpapers for select to authenticated using(exists(select 1 from public.v51_program_steps s where s.id=step_id and public.v51_can_view(s.audit_id)));
create policy v51_papers_insert on public.v51_workpapers for insert to authenticated with check(exists(select 1 from public.v51_program_steps s where s.id=step_id and public.v51_can_edit(s.audit_id)));
create policy v51_papers_update on public.v51_workpapers for update to authenticated using(exists(select 1 from public.v51_program_steps s where s.id=step_id and public.v51_can_edit(s.audit_id))) with check(exists(select 1 from public.v51_program_steps s where s.id=step_id and public.v51_can_edit(s.audit_id)));
create policy v51_samples_select on public.v51_sample_items for select to authenticated using(exists(select 1 from public.v51_workpapers w join public.v51_program_steps s on s.id=w.step_id where w.id=workpaper_id and public.v51_can_view(s.audit_id)));
create policy v51_samples_insert on public.v51_sample_items for insert to authenticated with check(exists(select 1 from public.v51_workpapers w join public.v51_program_steps s on s.id=w.step_id where w.id=workpaper_id and public.v51_can_edit(s.audit_id)));
create policy v51_evidence_select on public.v51_evidence for select to authenticated using(exists(select 1 from public.v51_workpapers w join public.v51_program_steps s on s.id=w.step_id where w.id=workpaper_id and public.v51_can_view(s.audit_id)));
create policy v51_evidence_insert on public.v51_evidence for insert to authenticated with check(uploaded_by=private.current_profile_id() and exists(select 1 from public.v51_workpapers w join public.v51_program_steps s on s.id=w.step_id where w.id=workpaper_id and public.v51_can_edit(s.audit_id)));
create policy v51_reviews_select on public.v51_review_events for select to authenticated using(exists(select 1 from public.v51_workpapers w join public.v51_program_steps s on s.id=w.step_id where w.id=workpaper_id and public.v51_can_view(s.audit_id)));
create policy v51_reviews_insert on public.v51_review_events for insert to authenticated with check(actor_id=private.current_profile_id() and private.is_admin() and exists(select 1 from public.v51_workpapers w join public.v51_program_steps s on s.id=w.step_id where w.id=workpaper_id and public.v51_can_view(s.audit_id)));
grant select,insert,update on public.v51_program_steps,public.v51_workpapers to authenticated;
grant select,insert on public.v51_sample_items,public.v51_evidence,public.v51_review_events to authenticated;
-- IMPORTANT: production hardening must prevent self-approval and editing after approval
-- using DB-level constraints/RPCs; current UI approval is intentionally not activated.
-- Protect approvals even from direct REST updates.
create or replace function public.v51_guard_paper_review() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.status='Approved' and new is distinct from old then
  raise exception 'Approved working paper is locked';
 end if;
 if new.status='Approved' and old.status is distinct from new.status then
  if not private.is_admin() or old.prepared_by=private.current_profile_id() or old.status <> 'Submitted' then
   raise exception 'Only an independent administrator can approve submitted workpapers';
  end if;
  new.reviewed_by:=private.current_profile_id(); new.reviewed_at:=now();
 end if;
 if new.status='Changes requested' and old.status is distinct from new.status then
  if not private.is_admin() or old.prepared_by=private.current_profile_id() or old.status <> 'Submitted' then
   raise exception 'Only an independent administrator can request changes';
  end if;
  new.reviewed_by:=private.current_profile_id(); new.reviewed_at:=now();
 end if;
 if new.status='Submitted' and old.status is distinct from new.status then
  if old.status not in ('Draft','Changes requested') or old.prepared_by is distinct from private.current_profile_id() then
   raise exception 'Only the preparer may submit a draft or revised workpaper';
  end if;
  new.submitted_at:=now();
 end if;
 new.updated_at:=now(); return new;
end $$;
create trigger v51_guard_paper before update on public.v51_workpapers for each row execute function public.v51_guard_paper_review();

-- Do not permit adding samples or evidence to already-approved papers.
create or replace function public.v51_guard_child_insert() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if exists(select 1 from public.v51_workpapers w where w.id=new.workpaper_id and w.status='Approved') then
  raise exception 'Approved working paper is locked';
 end if;
 return new;
end $$;
create trigger v51_guard_sample before insert on public.v51_sample_items for each row execute function public.v51_guard_child_insert();
create trigger v51_guard_evidence before insert on public.v51_evidence for each row execute function public.v51_guard_child_insert();
