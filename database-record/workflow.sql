create or replace function private.can_view_audit(_audit_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select private.is_admin() or exists(select 1 from public.audits a where a.id=_audit_id and a.lead_profile_id=private.current_profile_id()) or exists(select 1 from public.tasks t where t.audit_id=_audit_id and t.assignee_profile_id=private.current_profile_id()) or exists(select 1 from public.findings f where f.audit_id=_audit_id and f.assignee_profile_id=private.current_profile_id())
$$;
revoke update on public.audits,public.tasks from authenticated;
revoke insert,update,delete on public.audit_events from authenticated;
create or replace function private.capture_stage_dates() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.stage is distinct from old.stage then
  if new.stage='Closed' and exists(select 1 from public.findings where audit_id=new.id and status<>'Closed') then raise exception 'Open findings remain. Issue the report and use Follow-up until actions are verified closed.';end if;
  if new.stage > old.stage then
   insert into public.stage_schedules(audit_id,stage,actual_end) values(new.id,old.stage,(now() at time zone 'Asia/Colombo')::date)
   on conflict(audit_id,stage) do update set actual_end=excluded.actual_end;
  end if;
  insert into public.stage_schedules(audit_id,stage,actual_start,actual_end) values(new.id,new.stage,(now() at time zone 'Asia/Colombo')::date,null)
  on conflict(audit_id,stage) do update set actual_start=coalesce(public.stage_schedules.actual_start,excluded.actual_start),actual_end=null;
 end if;
 return new;
end;$$;
revoke all on function private.capture_stage_dates() from public,anon,authenticated;
create trigger audit_stage_dates after update of stage on public.audits for each row execute function private.capture_stage_dates();
-- Keep compatibility with the previous UI until the new source is deployed.
grant update(status) on public.tasks to authenticated;
grant insert on public.audit_events to authenticated;
