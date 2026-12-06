alter table public.audit_logs replica identity full;

alter publication supabase_realtime add table public.audit_logs;
