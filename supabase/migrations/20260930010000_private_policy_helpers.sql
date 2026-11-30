-- Keep SECURITY DEFINER lookup helpers outside the exposed Data API schema.
create schema if not exists private;
grant usage on schema private to authenticated;

alter function public.current_profile_id() set schema private;
alter function public.is_admin() set schema private;
alter function public.is_allocated(uuid) set schema private;
alter function public.can_view_audit(uuid) set schema private;

create or replace function private.is_allocated(_company_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.member_company_allocations a
    where a.company_id = _company_id and a.profile_id = private.current_profile_id()
  )
$$;

create or replace function private.can_view_audit(_audit_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_admin() or exists (
    select 1 from public.audits a
    where a.id = _audit_id and a.lead_profile_id = private.current_profile_id()
  ) or exists (
    select 1 from public.tasks t
    where t.audit_id = _audit_id and t.assignee_profile_id = private.current_profile_id()
  )
$$;

-- Policy expression trees track the moved functions by OID. The helpers are
-- executable for policy evaluation, while private is absent from exposed schemas.
