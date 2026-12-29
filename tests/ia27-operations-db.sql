-- Staging only, synthetic records rolled back.
begin;
create temporary table results(name text primary key,passed boolean not null);
do $$
declare c uuid;c2 uuid;p uuid;q uuid;p2 uuid;a uuid;b uuid;t uuid;t2 uuid;e uuid;rejected boolean;
begin
insert into public.companies(name,code) values('Synthetic QA operations A','OPS-A') returning id into c;
insert into public.companies(name,code) values('Synthetic QA operations B','OPS-B') returning id into c2;
insert into public.profiles(email,full_name,job_title) values('ops-owner@example.invalid','Synthetic Owner','Auditor') returning id into p;
insert into public.profiles(email,full_name,job_title) values('ops-reviewer@example.invalid','Synthetic Reviewer','Manager') returning id into q;
insert into public.profiles(email,full_name,job_title) values('ops-other@example.invalid','Synthetic Other','Auditor') returning id into p2;
insert into public.ia27_catalog(company_id,kind,ref,title,created_by) values(c,'register','QA-R','Synthetic Register',q) returning id into a;
insert into public.ia27_catalog(company_id,kind,ref,title,created_by) values(c2,'register','QA-R','Synthetic Other Register',p2) returning id into b;
insert into public.ia27_tasks(company_id,catalog_id,assigned_to,period_key,due_at,priority,created_by) values(c,a,p,'2027-01','2027-01-02 17:00+05:30','P2',q) returning id into t;
insert into public.ia27_tasks(company_id,catalog_id,assigned_to,period_key,due_at,priority,created_by) values(c2,b,p2,'2027-01','2027-01-02 17:00+05:30','P2',p2) returning id into t2;
insert into public.ia27_entries(company_id,catalog_id,task_id,owner_id,period_key,record_key,record_date,payload,evidence,status) values(c,a,t,p,'2027-01','QA-1','2027-01-02','{"amount":5}','QA','Submitted') returning id into e;
insert into results values('linked structured record and initial history',(select count(*)=1 from public.ia27_entry_history where entry_id=e));
rejected:=false;begin
insert into public.ia27_entries(company_id,catalog_id,task_id,owner_id,period_key,record_key,record_date) values(c,a,t2,p,'2027-01','QA-2','2027-01-02');
exception when raise_exception then rejected:=true;end;insert into results values('cross-company task rejected',rejected);
rejected:=false;begin
insert into public.ia27_entries(company_id,catalog_id,owner_id,period_key,record_key,record_date) values(c,b,p,'2027-01','QA-2','2027-01-02');
exception when foreign_key_violation then rejected:=true;end;insert into results values('cross-company catalog rejected',rejected);
rejected:=false;begin
insert into public.ia27_entries(company_id,catalog_id,owner_id,period_key,record_key,record_date) values(c,a,p,'2027-01','QA-1','2027-01-02');
exception when unique_violation then rejected:=true;end;insert into results values('duplicate register source rejected',rejected);
rejected:=false;begin
update public.ia27_entries set status='Verified',reviewed_by=p,reviewed_at=now(),revision=1 where id=e;
exception when check_violation then rejected:=true;end;insert into results values('self review rejected',rejected);
update public.ia27_entries set status='Verified',reviewed_by=q,reviewed_at=now(),revision=1 where id=e;
insert into results values('independent review succeeds',(select status='Verified' from public.ia27_entries where id=e));
rejected:=false;begin
update public.ia27_entries set payload='{"amount":10}',revision=2 where id=e;
exception when raise_exception then rejected:=true;end;insert into results values('verified data cannot silently change',rejected);
update public.ia27_entries set status='Draft',reviewed_by=null,reviewed_at=null,review_note='QA amendment',revision=2 where id=e;
insert into results values('reopen preserves previous verified history',(select count(*)=3 from public.ia27_entry_history where entry_id=e));
rejected:=false;begin update public.ia27_entries set payload='{}',revision=2 where id=e;exception when raise_exception then rejected:=true;end;
insert into results values('stale revision rejected',rejected);
rejected:=false;begin update public.ia27_entries set owner_id=q,revision=3 where id=e;exception when raise_exception then rejected:=true;end;
insert into results values('entry identity immutable',rejected);
insert into public.ia27_entries(company_id,catalog_id,owner_id,period_key,record_key,record_date,measure_id) values(c,a,p,'2027-01','QA-M1','2027-01-02','SYNTHETIC-MEASURE');
rejected:=false;begin insert into public.ia27_entries(company_id,catalog_id,owner_id,period_key,record_key,record_date,measure_id) values(c,a,p,'2027-01','QA-M2','2027-01-02','SYNTHETIC-MEASURE');exception when unique_violation then rejected:=true;end;
insert into results values('one measure per period',rejected);
rejected:=false;begin insert into public.ia27_entries(company_id,catalog_id,owner_id,period_key,record_key,record_date) values(c,a,p,'2027-01','QA-3','2027-02-02');exception when check_violation then rejected:=true;end;
insert into results values('record date matches period',rejected);
end $$;
insert into results select 'RLS enabled and direct browser grants absent',bool_and(relrowsecurity and not has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE') and not has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE')) from pg_class where oid in ('public.ia27_entries'::regclass,'public.ia27_entry_history'::regclass);
select * from results order by name;
do $$ begin if exists(select 1 from results where not passed) then raise exception 'Operations assertion failed';end if;end $$;
rollback;
