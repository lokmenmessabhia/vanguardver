-- R2 Pedagogie — Bonus B-05 : Import des publications via ORCID

create table public.publications (
  id text primary key default gen_random_uuid()::text,
  user_id text not null references public.users(id) on delete cascade,
  source text not null default 'manuel' check (source in ('ORCID', 'manuel')),
  orcid text,
  doi text,
  titre text not null default '',
  auteurs jsonb not null default '[]'::jsonb,
  statut text not null default 'importee' check (statut in ('importee', 'doublon')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index publications_user_idx on public.publications (user_id);

alter table public.publications enable row level security;

create policy "publications_select_scope" on public.publications
for select to authenticated
using (
  (select auth.uid())::text = user_id
  or (select private.app_role()) in ('N3', 'N2', 'N1')
);

create policy "publications_insert_own" on public.publications
for insert to authenticated
with check ((select auth.uid())::text = user_id);

create policy "publications_update_own" on public.publications
for update to authenticated
using ((select auth.uid())::text = user_id);

grant all on public.publications to service_role;
grant all on public.publications to authenticated;

alter publication supabase_realtime add table public.publications;
