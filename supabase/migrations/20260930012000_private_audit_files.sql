-- Private objects are issued short-lived signed URLs by authorized server code.
insert into storage.buckets (id, name, public)
values ('audit-files', 'audit-files', false)
on conflict (id) do nothing;
