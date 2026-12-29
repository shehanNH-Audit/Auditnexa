-- STAGING ONLY. Synthetic dependency schema; not production migration.
begin;
create type public.app_role as enum ('admin','member');
create table public."companies" (
"id" uuid default gen_random_uuid() not null,
"name" text not null,
"code" text not null,
"description" text,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null
);
create table public."member_company_allocations" (
"id" uuid default gen_random_uuid() not null,
"profile_id" uuid not null,
"company_id" uuid not null,
"created_at" timestamp with time zone default now() not null
);
create table public."profiles" (
"id" uuid default gen_random_uuid() not null,
"user_id" uuid,
"email" text not null,
"full_name" text not null,
"job_title" text,
"invited_at" timestamp with time zone,
"password_changed_at" timestamp with time zone,
"invite_accepted_at" timestamp with time zone,
"revoked_at" timestamp with time zone,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null
);
create table public."routine_activities" (
"id" uuid default gen_random_uuid() not null,
"title" text not null,
"category" text not null,
"audit_linkage" text default ''::text not null,
"responsible" text default ''::text not null,
"frequency" text not null,
"treatment" text default ''::text not null,
"source_status" text default 'To be validated'::text not null,
"active" boolean default true not null,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null,
"updated_by" uuid
);
create table public."system_events" (
"id" uuid default gen_random_uuid() not null,
"actor_profile_id" uuid,
"event_type" text not null,
"details" jsonb default '{}'::jsonb not null,
"created_at" timestamp with time zone default now() not null
);
create table public."user_roles" (
"id" uuid default gen_random_uuid() not null,
"profile_id" uuid not null,
"role" app_role not null,
"created_at" timestamp with time zone default now() not null
);
create table public."v53_duty_records" (
"id" uuid default gen_random_uuid() not null,
"roster_id" uuid not null,
"shift_date" date not null,
"staff_id" uuid not null,
"status" text default 'In progress'::text not null,
"duty_type" text not null,
"details" jsonb default '{}'::jsonb not null,
"item_lines" jsonb default '[]'::jsonb not null,
"summary" text default ''::text not null,
"exceptions" text default ''::text not null,
"evidence_reference" text default ''::text not null,
"started_at" timestamp with time zone default now() not null,
"submitted_at" timestamp with time zone,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null
);
create table public."v53_duty_rosters" (
"id" uuid default gen_random_uuid() not null,
"activity_id" uuid not null,
"staff_id" uuid not null,
"weekday" integer not null,
"shift_start" time without time zone default '19:00:00'::time without time zone not null,
"shift_end" time without time zone default '07:00:00'::time without time zone not null,
"effective_from" date not null,
"effective_to" date,
"active" boolean default true not null,
"created_by" uuid,
"created_at" timestamp with time zone default now() not null,
"company_id" uuid
);
alter table public."companies" add constraint "companies_pkey" PRIMARY KEY (id);
alter table public."member_company_allocations" add constraint "member_company_allocations_pkey" PRIMARY KEY (id);
alter table public."member_company_allocations" add constraint "member_company_allocations_profile_id_company_id_key" UNIQUE (profile_id, company_id);
alter table public."profiles" add constraint "profiles_pkey" PRIMARY KEY (id);
alter table public."profiles" add constraint "profiles_user_id_key" UNIQUE (user_id);
alter table public."routine_activities" add constraint "routine_activities_frequency_check" CHECK ((frequency = ANY (ARRAY['Daily'::text, 'Monthly'::text, 'As needed'::text, 'Periodic'::text, 'Annual'::text, 'Risk-based'::text, 'Night shift'::text, 'Proposed'::text])));
alter table public."routine_activities" add constraint "routine_activities_source_status_check" CHECK ((source_status = ANY (ARRAY['Currently performed'::text, 'Proposed / not verified'::text, 'To be validated'::text])));
alter table public."routine_activities" add constraint "routine_activities_pkey" PRIMARY KEY (id);
alter table public."routine_activities" add constraint "routine_activities_title_key" UNIQUE (title);
alter table public."system_events" add constraint "system_events_pkey" PRIMARY KEY (id);
alter table public."user_roles" add constraint "user_roles_pkey" PRIMARY KEY (id);
alter table public."user_roles" add constraint "user_roles_profile_id_key" UNIQUE (profile_id);
alter table public."v53_duty_records" add constraint "v53_duty_records_check" CHECK (((jsonb_typeof(details) = 'object'::text) AND (jsonb_typeof(item_lines) = 'array'::text)));
alter table public."v53_duty_records" add constraint "v53_duty_records_duty_type_check" CHECK ((duty_type = ANY (ARRAY['Cash verification'::text, 'Returned drugs'::text, 'Stock verification'::text, 'Gate pass'::text, 'Linen'::text, 'Staff meals'::text, 'Other'::text])));
alter table public."v53_duty_records" add constraint "v53_duty_records_status_check" CHECK ((status = ANY (ARRAY['In progress'::text, 'Completed'::text, 'Exception noted'::text, 'Not applicable'::text])));
alter table public."v53_duty_records" add constraint "v53_duty_records_pkey" PRIMARY KEY (id);
alter table public."v53_duty_records" add constraint "v53_duty_records_roster_id_shift_date_key" UNIQUE (roster_id, shift_date);
alter table public."v53_duty_rosters" add constraint "v53_duty_rosters_check" CHECK (((effective_to IS NULL) OR (effective_to >= effective_from)));
alter table public."v53_duty_rosters" add constraint "v53_duty_rosters_weekday_check" CHECK (((weekday >= 0) AND (weekday <= 6)));
alter table public."v53_duty_rosters" add constraint "v53_duty_rosters_pkey" PRIMARY KEY (id);
alter table public."v53_duty_rosters" add constraint "v53_duty_rosters_activity_id_staff_id_weekday_shift_start_e_key" UNIQUE (activity_id, staff_id, weekday, shift_start, effective_from);
alter table public."member_company_allocations" add constraint "member_company_allocations_company_id_fkey" FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE;
alter table public."member_company_allocations" add constraint "member_company_allocations_profile_id_fkey" FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public."profiles" add constraint "profiles_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public."routine_activities" add constraint "routine_activities_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public."system_events" add constraint "system_events_actor_profile_id_fkey" FOREIGN KEY (actor_profile_id) REFERENCES profiles(id);
alter table public."user_roles" add constraint "user_roles_profile_id_fkey" FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public."v53_duty_records" add constraint "v53_duty_records_roster_id_fkey" FOREIGN KEY (roster_id) REFERENCES v53_duty_rosters(id);
alter table public."v53_duty_records" add constraint "v53_duty_records_staff_id_fkey" FOREIGN KEY (staff_id) REFERENCES profiles(id);
alter table public."v53_duty_rosters" add constraint "v53_duty_rosters_activity_id_fkey" FOREIGN KEY (activity_id) REFERENCES routine_activities(id);
alter table public."v53_duty_rosters" add constraint "v53_duty_rosters_company_id_fkey" FOREIGN KEY (company_id) REFERENCES companies(id);
alter table public."v53_duty_rosters" add constraint "v53_duty_rosters_created_by_fkey" FOREIGN KEY (created_by) REFERENCES profiles(id);
alter table public."v53_duty_rosters" add constraint "v53_duty_rosters_staff_id_fkey" FOREIGN KEY (staff_id) REFERENCES profiles(id);
alter table public."companies" enable row level security;
revoke all on public."companies" from public,anon,authenticated;
grant select,insert,update on public."companies" to service_role;
alter table public."member_company_allocations" enable row level security;
revoke all on public."member_company_allocations" from public,anon,authenticated;
grant select,insert,update on public."member_company_allocations" to service_role;
alter table public."profiles" enable row level security;
revoke all on public."profiles" from public,anon,authenticated;
grant select,insert,update on public."profiles" to service_role;
alter table public."routine_activities" enable row level security;
revoke all on public."routine_activities" from public,anon,authenticated;
grant select,insert,update on public."routine_activities" to service_role;
alter table public."system_events" enable row level security;
revoke all on public."system_events" from public,anon,authenticated;
grant select,insert,update on public."system_events" to service_role;
alter table public."user_roles" enable row level security;
revoke all on public."user_roles" from public,anon,authenticated;
grant select,insert,update on public."user_roles" to service_role;
alter table public."v53_duty_records" enable row level security;
revoke all on public."v53_duty_records" from public,anon,authenticated;
grant select,insert,update on public."v53_duty_records" to service_role;
alter table public."v53_duty_rosters" enable row level security;
revoke all on public."v53_duty_rosters" from public,anon,authenticated;
grant select,insert,update on public."v53_duty_rosters" to service_role;
commit;
