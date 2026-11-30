create extension if not exists pg_cron;
create or replace function private.generate_audit_reminders() returns void
language sql security definer set search_path='' as $$
 insert into public.notifications(profile_id,audit_id,source_type,source_id,message,reminder_date)
 select distinct recipient.id,item.audit_id,item.kind,item.id,
   case when item.due_date < (now() at time zone 'Asia/Colombo')::date then 'Overdue: ' else 'Due soon: ' end || item.title || ' — ' || item.due_date::text,
   (now() at time zone 'Asia/Colombo')::date
 from (
  select a.id,a.id audit_id,a.lead_profile_id owner_id,'audit' kind,a.code||' / '||a.title title,a.target_date due_date from public.audits a where a.stage<>'Closed'
  union all select t.id,t.audit_id,t.assignee_profile_id,'task',t.title,t.due_date from public.tasks t where t.status<>'Completed'
  union all select f.id,f.audit_id,f.assignee_profile_id,'finding',f.title,f.due_date from public.findings f where f.status<>'Closed'
  union all select d.id,d.audit_id,a.lead_profile_id,'approval',d.title||' pending approval',(d.created_at at time zone 'Asia/Colombo')::date+7 from public.documents d join public.audits a on a.id=d.audit_id where d.status='Pending review' and a.stage<>'Closed'
  union all select s.id,s.audit_id,a.lead_profile_id,'stage',a.code||' / '||s.stage::text,s.target_date from public.stage_schedules s join public.audits a on a.id=s.audit_id where s.actual_end is null and a.stage<>'Closed'
 ) item
 join public.profiles recipient on recipient.revoked_at is null and
  (recipient.id=item.owner_id or ((item.kind='approval' or item.due_date<(now() at time zone 'Asia/Colombo')::date) and exists(select 1 from public.user_roles r where r.profile_id=recipient.id and r.role='admin')))
 where item.due_date <= (now() at time zone 'Asia/Colombo')::date + 7
 on conflict(profile_id,source_type,source_id,reminder_date) do nothing;
$$;
revoke all on function private.generate_audit_reminders() from public,anon,authenticated;
select cron.schedule('audit-command-daily-reminders','30 2 * * *','select private.generate_audit_reminders()');
select private.generate_audit_reminders();
