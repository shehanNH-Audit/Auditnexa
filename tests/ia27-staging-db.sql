-- Synthetic integration test, no live data. Run only against an isolated staging project.
-- All fixture rows and assertions are rolled back; no test users are created in Auth.
begin;
create temporary table ia27_test_results(name text primary key, passed boolean not null, detail text);
do $$
declare
 c uuid; c2 uuid; p uuid; reviewer uuid; p2 uuid; a uuid; other_a uuid; k uuid; r uuid; legacy uuid; t uuid; linked uuid;
 rejected boolean;
begin
 insert into public.companies(name,code) values('Synthetic QA Company A','QA-A') returning id into c;
 insert into public.companies(name,code) values('Synthetic QA Company B','QA-B') returning id into c2;
 insert into public.profiles(email,full_name,job_title) values('employee@example.invalid','Synthetic auditor','Auditor') returning id into p;
 insert into public.profiles(email,full_name,job_title) values('supervisor@example.invalid','Synthetic supervisor','Manager') returning id into reviewer;
 insert into public.profiles(email,full_name,job_title) values('other@example.invalid','Synthetic other-company employee','Auditor') returning id into p2;
 insert into public.member_company_allocations(profile_id,company_id) values(p,c),(reviewer,c),(p2,c2);
 insert into public.routine_activities(title,category,frequency) values('Synthetic legacy duty','Test','Daily') returning id into legacy;
 insert into public.v53_duty_rosters(activity_id,staff_id,weekday,effective_from,effective_to,company_id) values(legacy,p,1,'2027-01-01','2027-01-31',c) returning id into r;
 insert into public.ia27_catalog(company_id,kind,ref,title,created_by) values(c,'activity','QA-01','Synthetic duty',reviewer) returning id into a;
 insert into public.ia27_catalog(company_id,kind,ref,title,created_by) values(c2,'activity','QA-01','Synthetic other-company duty',p2) returning id into other_a;
 insert into public.ia27_catalog(company_id,kind,ref,title,details,created_by) values(c,'kpi','QA-KPI','Synthetic KPI','{"role_ref":"QA-ROLE"}',reviewer) returning id into k;
 insert into public.ia27_tasks(company_id,catalog_id,assigned_to,due_at,period_key,priority,created_by) values(c,a,p,'2027-01-05 17:00+05:30','2027-01','P2',reviewer) returning id into t;
 insert into ia27_test_results values('planned assignment creates history', (select count(*)=1 from public.ia27_task_history where task_id=t),'Create event exists');
 update public.ia27_tasks set status='Submitted',result='Synthetic result',evidence='QA-EVIDENCE',submitted_at='2027-01-05 16:00+05:30',revision=1 where id=t and revision=0;
 update public.ia27_tasks set status='Verified',reviewer_id=reviewer,reviewed_at='2027-01-06 10:00+05:30',accuracy=true,review_note='Synthetic review',revision=2 where id=t and revision=1;
 insert into ia27_test_results values('submission and independent review history',(select count(*)=3 from public.ia27_task_history where task_id=t),'Three versions stored');
 update public.ia27_tasks set status='Rework',revision=3 where id=t and revision=1;
 insert into ia27_test_results values('optimistic stale update does not change record',(select revision=2 and status='Verified' from public.ia27_tasks where id=t),'Stale revision rejected by WHERE predicate');
 rejected:=false;begin update public.ia27_tasks set reviewer_id=p where id=t;exception when check_violation then rejected:=true;end;
 insert into ia27_test_results values('self review rejected',rejected,'CHECK reviewer differs from assigned employee');
 rejected:=false;begin insert into public.ia27_tasks(company_id,catalog_id,assigned_to,due_at,period_key,priority,created_by) values(c,other_a,p,'2027-01-05 17:00+05:30','2027-01','P2',reviewer);exception when foreign_key_violation then rejected:=true;end;
 insert into ia27_test_results values('cross-company catalog denied',rejected,'Composite foreign key');
 rejected:=false;begin insert into public.ia27_tasks(company_id,catalog_id,assigned_to,due_at,period_key,priority,created_by) values(c,a,p,'2027-01-05 17:00+05:30','2027-01','P2',reviewer);exception when unique_violation then rejected:=true;end;
 insert into ia27_test_results values('duplicate planned assignment rejected',rejected,'Partial unique index');
 insert into public.ia27_tasks(company_id,catalog_id,assigned_to,due_at,period_key,priority,source,roster_id,shift_date,created_by) values(c,a,p,'2027-01-05 07:00+05:30','2027-01','P1','v53',r,'2027-01-04',reviewer) returning id into linked;
 insert into public.v53_duty_records(roster_id,shift_date,staff_id,status,duty_type,evidence_reference,submitted_at) values(r,'2027-01-04',p,'Completed','Other','QA-V53','2027-01-05 06:00+05:30');
 insert into ia27_test_results values('linked duty reads existing submission',(select count(*)=1 from public.ia27_tasks t join public.v53_duty_records d on d.roster_id=t.roster_id and d.shift_date=t.shift_date where t.id=linked and d.status='Completed'),'No second completion record needed');
 rejected:=false;begin insert into public.ia27_tasks(company_id,catalog_id,assigned_to,due_at,period_key,priority,source,roster_id,shift_date,created_by) values(c,a,p,'2027-01-05 07:00+05:30','2027-01','P1','v53',r,'2027-01-04',reviewer);exception when unique_violation then rejected:=true;end;
 insert into ia27_test_results values('duplicate linked occurrence rejected',rejected,'One link per roster/date');
 insert into public.ia27_kpi_approvals(company_id,profile_id,catalog_id,period_key,target,weight,measure,approved_by) values(c,p,k,'2027-01',1,1,'manual',reviewer);
 rejected:=false;begin update public.ia27_kpi_approvals set approved_by=p where company_id=c and profile_id=p;exception when check_violation then rejected:=true;end;
 insert into ia27_test_results values('self KPI approval rejected',rejected,'Independent approver required');
 rejected:=false;begin update public.ia27_kpi_approvals set weight=1.1 where company_id=c and profile_id=p;exception when check_violation then rejected:=true;end;
 insert into ia27_test_results values('invalid KPI weight rejected',rejected,'Weight constrained to 0–1');
 rejected:=false;begin insert into public.ia27_manual_measurements(company_id,profile_id,catalog_id,period_key,numerator,denominator,evidence,reviewed_by) values(c,p,k,'2027-01',12,10,'QA',reviewer);exception when check_violation then rejected:=true;end;
 insert into ia27_test_results values('invalid numerator rejected',rejected,'Numerator cannot exceed denominator');
 insert into public.ia27_manual_measurements(company_id,profile_id,catalog_id,period_key,numerator,denominator,evidence,reviewed_by) values(c,p,k,'2027-01',8,10,'QA evidence',reviewer);
 insert into ia27_test_results values('verified manual ratio persisted',(select numerator/denominator=0.8 from public.ia27_manual_measurements where company_id=c and profile_id=p),'Synthetic 8/10');
 insert into ia27_test_results values('legacy roster and record preserved',(select count(*)=1 from public.v53_duty_rosters where id=r) and (select count(*)=1 from public.v53_duty_records where roster_id=r),'Existing duty schema compatible');
end $$;
insert into ia27_test_results
select 'RLS enabled for all six initial IA27 tables',count(*)=6 and bool_and(relrowsecurity),'Initial workspace tables protected; later modules have their own assertions'
from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname in ('ia27_catalog','ia27_role_map','ia27_tasks','ia27_task_history','ia27_kpi_approvals','ia27_manual_measurements');
insert into ia27_test_results
select 'anon and authenticated direct access revoked',bool_and(not has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') and not has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE')),'Browser accesses server authorization only'
from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname like 'ia27_%';
insert into ia27_test_results
select 'service-role access granted',bool_and(has_table_privilege('service_role',c.oid,'SELECT') and has_table_privilege('service_role',c.oid,'INSERT')),'Required server DML available'
from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname like 'ia27_%';
select * from ia27_test_results order by name;
-- Assert failures as errors while keeping fixtures temporary.
do $$ begin if exists(select 1 from ia27_test_results where not passed) then raise exception 'IA27 staging assertion failed'; end if;end $$;
rollback;
