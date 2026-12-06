-- R2 Pédagogie — 0016 : Étudiants endettés (RG-21 / E-03 / E-10)
-- Un étudiant qui doit repasser un module d'un autre niveau est inscrit en « dette ».
-- Il choisit le groupe (TD/TP) dont les séances sont compatibles avec son propre EDT.

create table if not exists public.inscriptions_dettes (
  id text primary key default gen_random_uuid()::text,
  etudiant_id text not null,
  etudiant_nom text not null,
  groupe_origine_id text not null references public.groupes(id) on delete cascade,
  module_id text not null references public.modules(id) on delete cascade,
  module_intitule text not null,
  groupe_dette_id text references public.groupes(id) on delete set null,
  statut text not null default 'a_choisir' check (statut in ('a_choisir', 'inscrit')),
  departement text not null,
  faculte text not null,
  created_by text references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  chosen_at timestamptz,
  constraint inscriptions_dettes_unique unique (etudiant_id, module_id)
);

create index if not exists inscriptions_dettes_groupe_idx on public.inscriptions_dettes (groupe_dette_id);
create index if not exists inscriptions_dettes_dept_idx on public.inscriptions_dettes (departement);

alter table public.inscriptions_dettes enable row level security;
grant select on public.inscriptions_dettes to authenticated;
grant all on public.inscriptions_dettes to service_role;

drop policy if exists "inscriptions_dettes_select_scoped" on public.inscriptions_dettes;
create policy "inscriptions_dettes_select_scoped" on public.inscriptions_dettes
for select to authenticated
using (
  (select private.app_role()) = 'N3'
  or ((select private.app_role()) = 'N1' and departement = (select private.app_departement()))
  or ((select private.app_role()) = 'N2' and faculte = (select private.app_faculte()))
  or ((select private.app_role()) = 'A1' and etudiant_id = (select auth.uid())::text)
);
