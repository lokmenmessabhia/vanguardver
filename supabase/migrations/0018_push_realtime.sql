-- R2 Pédagogie — 0018 : notifications du navigateur (Web Push) et temps réel des nouvelles tables.

-- 1. Abonnements Web Push : un appareil / navigateur par ligne. Lus et écrits uniquement par l'API
--    (clé secrète) ; aucun accès client.
create table if not exists public.push_subscriptions (
  id text primary key default gen_random_uuid()::text,
  user_id text not null references public.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant all on public.push_subscriptions to service_role;

-- 2. Temps réel : tables ajoutées par les migrations 0012 à 0017 qui ne l'étaient pas encore.
do $$
declare
  t text;
begin
  foreach t in array array[
    'affectations', 'inscriptions_dettes', 'calendrier_periodes', 'salles_attributions',
    'grilles_horaires', 'ponderations', 'charges_reference', 'audit_logs'
  ]
  loop
    execute format('alter table public.%I replica identity full', t);
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
