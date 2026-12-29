-- Isolated staging only, no real data.
begin;
create temp table results(name text,passed boolean);
do $$
declare c uuid;p uuid;q uuid;s uuid;rejected boolean;
begin
insert into public.companies(name,code) values('Synthetic KPI snapshot company','KPI-SNAP-QA') returning id into c;
insert into public.profiles(email,full_name,job_title) values('snapshot-owner@example.invalid','Synthetic Owner','Auditor') returning id into p;
insert into public.profiles(email,full_name,job_title) values('snapshot-reviewer@example.invalid','Synthetic Reviewer','Manager') returning id into q;
insert into public.ia27_kpi_snapshots(company_id,profile_id,period_key,revision,score,source_fingerprint,calculation,approved_by,note) values(c,p,'2027-01',1,.8,repeat('a',64),'{"synthetic":true}',q,'Synthetic signature') returning id into s;
insert into results values('independent signed snapshot created',(select score=.8 from public.ia27_kpi_snapshots where id=s));
rejected:=false;begin
insert into public.ia27_kpi_snapshots(company_id,profile_id,period_key,revision,score,source_fingerprint,calculation,approved_by,note) values(c,p,'2027-01',2,.9,repeat('b',64),'{}',p,'Synthetic self signature');
exception when check_violation then rejected:=true;end;insert into results values('self signature rejected',rejected);
rejected:=false;begin
insert into public.ia27_kpi_snapshots(company_id,profile_id,period_key,revision,score,source_fingerprint,calculation,approved_by,note) values(c,p,'2027-01',1,.9,repeat('b',64),'{}',q,'Synthetic duplicate');
exception when unique_violation then rejected:=true;end;insert into results values('duplicate revision rejected',rejected);
insert into public.ia27_kpi_snapshots(company_id,profile_id,period_key,revision,score,source_fingerprint,calculation,approved_by,note) values(c,p,'2027-01',2,.9,repeat('b',64),'{}',q,'Synthetic amendment');
insert into results values('amendment retains initial record',(select count(*)=2 and min(score)=.8 and max(score)=.9 from public.ia27_kpi_snapshots where company_id=c));
end $$;
insert into results select 'snapshot service role may not update or delete',not has_table_privilege('service_role','public.ia27_kpi_snapshots','UPDATE,DELETE');
insert into results select 'RLS and browser access denied',relrowsecurity and not has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE') and not has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE') from pg_class where oid='public.ia27_kpi_snapshots'::regclass;
select * from results order by name;
do $$begin if exists(select 1 from results where not passed)then raise exception 'Snapshot assertion failed';end if;end$$;
rollback;
