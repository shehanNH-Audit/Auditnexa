-- Additive phase 2 migration. Apply after IA2027_REVIEW_ONLY.sql on isolated staging first.
begin;
create table public.ia27_entries (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.companies(id) on delete restrict,
 catalog_id uuid not null,
 task_id uuid references public.ia27_tasks(id) on delete restrict,
 owner_id uuid not null references public.profiles(id) on delete restrict,
 period_key text not null check(period_key ~ '^2027-(0[1-9]|1[0-2])$'),
 record_key text not null check(length(trim(record_key)) between 1 and 180),
 record_date date not null check(record_date between date '2027-01-01' and date '2027-12-31'),
 measure_id text not null default '',
 payload jsonb not null default '{}'::jsonb check(jsonb_typeof(payload)='object'),
 evidence text not null default '',
 status text not null default 'Draft' check(status in ('Draft','Submitted','Rework','Verified')),
 revision integer not null default 0 check(revision>=0),
 submitted_at timestamptz,
 reviewed_by uuid references public.profiles(id) on delete restrict,
 reviewed_at timestamptz,
 review_note text not null default '',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(company_id,catalog_id) references public.ia27_catalog(company_id,id) on delete restrict,
 check(to_char(record_date,'YYYY-MM')=period_key),
 check(reviewed_by is distinct from owner_id),
 check(status<>'Verified' or (reviewed_by is not null and reviewed_at is not null and length(trim(evidence))>0)),
 unique(company_id,catalog_id,record_key,period_key)
);
create unique index ia27_entry_measure_unique on public.ia27_entries(company_id,catalog_id,measure_id,period_key) where measure_id<>'';
create index ia27_entry_owner_period on public.ia27_entries(company_id,period_key,owner_id);
create index ia27_entry_task on public.ia27_entries(task_id) where task_id is not null;
create table public.ia27_entry_history (
 id bigint generated always as identity primary key,
 entry_id uuid not null references public.ia27_entries(id) on delete restrict,
 before_data jsonb, after_data jsonb not null, changed_at timestamptz not null default now()
);
create function public.ia27_entry_guard() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.task_id is not null and not exists(select 1 from public.ia27_tasks t where t.id=new.task_id and t.company_id=new.company_id and t.assigned_to=new.owner_id and t.period_key=new.period_key) then
  raise exception 'Task must belong to the same company, month and owner';
 end if;
 if tg_op='UPDATE' and (new.company_id,new.catalog_id,new.owner_id,new.period_key,new.record_key,new.measure_id,new.task_id) is distinct from (old.company_id,old.catalog_id,old.owner_id,old.period_key,old.record_key,old.measure_id,old.task_id) then
  raise exception 'Entry identity is immutable';
 end if;
 if tg_op='UPDATE' and (new.revision<>old.revision+1 or (old.status='Verified' and new.status<>'Draft')) then raise exception 'Entry revision conflict or invalid amendment'; end if;
 return new;
end $$;
create function public.ia27_entry_history_trigger() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 insert into public.ia27_entry_history(entry_id,before_data,after_data) values(new.id,case when tg_op='UPDATE' then to_jsonb(old) else null end,to_jsonb(new));return new;
end $$;
create trigger ia27_entry_guard before insert or update on public.ia27_entries for each row execute function public.ia27_entry_guard();
create trigger ia27_entry_history after insert or update on public.ia27_entries for each row execute function public.ia27_entry_history_trigger();
revoke all on function public.ia27_entry_guard(),public.ia27_entry_history_trigger() from public,anon,authenticated;
alter table public.ia27_entries enable row level security;
alter table public.ia27_entry_history enable row level security;
revoke all on public.ia27_entries,public.ia27_entry_history from public,anon,authenticated;
grant select,insert,update on public.ia27_entries to service_role;
grant select,insert on public.ia27_entry_history to service_role;
grant usage,select on sequence public.ia27_entry_history_id_seq to service_role;
commit;
