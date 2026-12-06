-- R2 Pedagogie — Bonus B-04 : CV académique structuré

create table public.cvs (
  id text primary key default gen_random_uuid()::text,
  user_id text not null references public.users(id) on delete cascade,
  grade text not null default '',
  formation text not null default '',
  enseignement text not null default '',
  recherche text not null default '',
  encadrements text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index cvs_user_idx on public.cvs (user_id);
create unique index cvs_user_id_unique on public.cvs (user_id);

alter table public.cvs enable row level security;
alter table public.cvs replica identity full;

create policy "cvs_select_own" on public.cvs
for select to authenticated
using ((select auth.uid())::text = user_id);

create policy "cvs_insert_own" on public.cvs
for insert to authenticated
with check ((select auth.uid())::text = user_id);

create policy "cvs_update_own" on public.cvs
for update to authenticated
using ((select auth.uid())::text = user_id);

create policy "cvs_select_supervised" on public.cvs
for select to authenticated
using (
  (select private.app_role()) = 'N3'
  or (
    (select private.app_role()) = 'N2'
    and exists (
      select 1 from public.users u
      where u.id = public.cvs.user_id
        and u.faculte = (select private.app_faculte())
    )
  )
  or (
    (select private.app_role()) = 'N1'
    and exists (
      select 1 from public.users u
      where u.id = public.cvs.user_id
        and u.departement = (select private.app_departement())
    )
  )
);

grant all on public.cvs to service_role;
grant all on public.cvs to authenticated;

alter publication supabase_realtime add table public.cvs;
