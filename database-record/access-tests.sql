begin;
create temp table audit_test_ids as select gen_random_uuid() u1,gen_random_uuid() u2,gen_random_uuid() p1,gen_random_uuid() p2,gen_random_uuid() c,gen_random_uuid() a1,gen_random_uuid() a2;
grant select on audit_test_ids to authenticated;
insert into auth.users(id,email) select u1,u1::text||'@example.invalid' from audit_test_ids union all select u2,u2::text||'@example.invalid' from audit_test_ids;
insert into public.profiles(id,user_id,email,full_name) select p1,u1,u1::text||'@example.invalid','TEST Member One' from audit_test_ids union all select p2,u2,u2::text||'@example.invalid','TEST Member Two' from audit_test_ids;
insert into public.user_roles(profile_id,role) select p1,'member'::public.app_role from audit_test_ids union all select p2,'member'::public.app_role from audit_test_ids;
insert into public.companies(id,name,code) select c,'Temporary verification '||c::text,substring(c::text,1,8) from audit_test_ids;
insert into public.member_company_allocations(profile_id,company_id) select p1,c from audit_test_ids union all select p2,c from audit_test_ids;
insert into public.audits(id,company_id,year,quarter,code,title,lead_profile_id) select a1,c,2026,1,'TEST1','Temporary audit one',p1 from audit_test_ids union all select a2,c,2026,1,'TEST2','Temporary audit two',p2 from audit_test_ids;
insert into public.findings(audit_id,title,risk_rating,assignee_profile_id) select a1,'Test finding one','High',p1 from audit_test_ids union all select a2,'Test finding two','Low',p2 from audit_test_ids;
insert into public.stage_schedules(audit_id,stage) select a1,'Planning'::public.audit_stage from audit_test_ids union all select a2,'Planning'::public.audit_stage from audit_test_ids;
insert into public.notifications(profile_id,audit_id,source_type,source_id,message,reminder_date) select p1,a1,'test',a1,'Test',current_date from audit_test_ids union all select p2,a2,'test',a2,'Test',current_date from audit_test_ids;
select set_config('request.jwt.claims',json_build_object('sub',u1,'role','authenticated')::text,true) from audit_test_ids;
set local role authenticated;
do $$ begin
 if (select count(*) from public.findings)<>1 then raise exception 'Member findings scope failed';end if;
 if (select count(*) from public.stage_schedules)<>1 then raise exception 'Member schedules scope failed';end if;
 if (select count(*) from public.notifications)<>1 then raise exception 'Member reminders scope failed';end if;
 if (select count(*) from public.system_events)<>0 then raise exception 'Member system history scope failed';end if;
 begin insert into public.findings(audit_id,title,risk_rating) select a2,'Unauthorized','Low' from audit_test_ids;raise exception 'Unauthorized insert succeeded';exception when insufficient_privilege then null;end;
 begin update public.audits set risk_score=25 where id=(select a1 from audit_test_ids);raise exception 'Unauthorized planning change succeeded';exception when insufficient_privilege then null;end;
end $$;
reset role;
update public.user_roles set role='admin' where profile_id=(select p1 from audit_test_ids);
set local role authenticated;
do $$ begin
 if (select count(*) from public.findings)<2 then raise exception 'Admin group findings failed';end if;
 if (select count(*) from public.stage_schedules)<2 then raise exception 'Admin group schedules failed';end if;
end $$;
reset role;
-- Verify daily reminders are idempotent and open findings block full audit closure.
update public.findings set due_date=(now() at time zone 'Asia/Colombo')::date - 2 where audit_id in(select a1 from audit_test_ids);
select private.generate_audit_reminders();
create temp table reminder_count as select count(*) n from public.notifications where source_type='finding' and audit_id=(select a1 from audit_test_ids);
select private.generate_audit_reminders();
do $$ begin
 if (select count(*) from public.notifications where source_type='finding' and audit_id=(select a1 from audit_test_ids))<>(select n from reminder_count) then raise exception 'Duplicate reminders';end if;
 if (select n from reminder_count)<1 then raise exception 'Reminders not generated';end if;
 begin update public.audits set stage='Closed' where id=(select a1 from audit_test_ids);raise exception 'Open findings closure guard failed';exception when raise_exception then if SQLERRM not like 'Open findings remain.%' then raise;end if;end;
 update public.audits set stage='Planning' where id=(select a1 from audit_test_ids);
 if not exists(select 1 from public.stage_schedules where audit_id=(select a1 from audit_test_ids) and stage='Planning' and actual_start is not null) then raise exception 'Stage date capture failed';end if;
end $$;
rollback;
select 'PASS: member/admin RLS, denied direct writes, reminder idempotency, finding closure guard, stage dates. All fixtures rolled back.' as verification;
