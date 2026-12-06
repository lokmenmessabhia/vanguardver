-- R2 Pedagogie — Bonus B-01 : Campagne de vœux enseignants

create table public.campagnes_voeux (
  id text primary key default gen_random_uuid()::text,
  module_id text not null references public.modules(id) on delete cascade,
  ouvert_par text not null references public.users(id) on delete cascade,
  statut text not null default 'ouverte' check (statut in ('ouverte', 'closee')),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);

create table public.voeux (
  id text primary key default gen_random_uuid()::text,
  campagne_id text not null references public.campagnes_voeux(id) on delete cascade,
  enseignant_id text not null references public.users(id) on delete cascade,
  module_id text not null references public.modules(id) on delete cascade,
  niveau text not null,
  type_cours text not null check (type_cours in ('CM', 'TD', 'TP')),
  creneau jsonb not null default '[]'::jsonb,
  contraintes text not null default '',
  statut text not null default 'soumis',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index voeux_campagne_idx on public.voeux (campagne_id, created_at);
create index voeux_enseignant_module_idx on public.voeux (enseignant_id, module_id);

alter table public.campagnes_voeux enable row level security;
alter table public.voeux enable row level security;

create policy "campagnes_voeux_select_dept" on public.campagnes_voeux
for select to authenticated
using (
  (select private.app_role()) = 'N1'
  and exists (
    select 1 from public.modules m
    where m.id = public.campagnes_voeux.module_id
      and m.departement = (select private.app_departement())
  )
);

create policy "campagnes_voeux_insert_dept" on public.campagnes_voeux
for insert to authenticated
with check (
  (select private.app_role()) = 'N1'
  and exists (
    select 1 from public.modules m
    where m.id = campagnes_voeux.module_id
      and m.departement = (select private.app_departement())
  )
);

create policy "voeux_select_dept" on public.voeux
for select to authenticated
using (
  (select private.app_role()) = 'N1'
  and exists (
    select 1 from public.modules m
    where m.id = public.voeux.module_id
      and m.departement = (select private.app_departement())
  )
);

create policy "voeux_select_owner" on public.voeux
for select to authenticated
using ((select auth.uid())::text = enseignant_id);

create policy "voeux_insert_owner" on public.voeux
for insert to authenticated
with check ((select auth.uid())::text = enseignant_id);

grant all on public.campagnes_voeux, public.voeux to service_role;
grant all on public.campagnes_voeux, public.voeux to authenticated;

alter publication supabase_realtime add table public.campagnes_voeux, public.voeux;
