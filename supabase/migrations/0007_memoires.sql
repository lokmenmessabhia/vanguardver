-- R2 Pedagogie — Bonus B-03 : Suivi des mémoires encadrés par jalons

create table public.memoires (
  id text primary key default gen_random_uuid()::text,
  encadrant_id text not null references public.users(id) on delete cascade,
  etudiant_id text not null references public.users(id) on delete cascade,
  module_id text references public.modules(id) on delete set null,
  sujet text not null default '',
  statut text not null default 'sujet_propense' check (statut in ('sujet_propense', 'sujet_valide', 'redaction', 'presoutenance', 'depot')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index memoires_encadrant_idx on public.memoires (encadrant_id);

alter table public.memoires enable row level security;

create policy "memoires_select_scope" on public.memoires
for select to authenticated
using (
  (select auth.uid())::text = encadrant_id
  or (select private.app_role()) in ('N3', 'N2', 'N1')
);

create policy "memoires_insert_encadrant" on public.memoires
for insert to authenticated
with check ((select auth.uid())::text = encadrant_id);

create policy "memoires_update_scope" on public.memoires
for update to authenticated
using (
  (select auth.uid())::text = encadrant_id
  or (select private.app_role()) in ('N3', 'N2', 'N1')
);

grant all on public.memoires to service_role;
grant all on public.memoires to authenticated;

alter publication supabase_realtime add table public.memoires;
