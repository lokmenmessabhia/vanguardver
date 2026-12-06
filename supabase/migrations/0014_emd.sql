-- R2 Pédagogie — 0014 : Examens de moyenne durée (EMD) — E-09 / E-11 / E-12
-- Table dédiée plutôt qu'un type 'EMD' dans seances : un EMD mobilise plusieurs salles
-- et plusieurs surveillants pour une section entière, ce que le modèle « 1 salle / 1 enseignant »
-- des séances ne peut pas représenter.

create table if not exists public.emds (
  id text primary key default gen_random_uuid()::text,
  module_id text not null references public.modules(id) on delete restrict,
  module_intitule text not null,
  semestre text not null,
  section_key text not null,
  section_label text not null,
  groupe_ids text[] not null default '{}',
  jour date not null,
  heure_debut time not null,
  heure_fin time not null,
  salles text[] not null default '{}',
  surveillants text[] not null default '{}',     -- ids users (A2)
  surveillants_noms text[] not null default '{}',
  effectif integer not null default 0 check (effectif >= 0),
  capacite integer not null default 0 check (capacite >= 0),
  statut text not null default 'brouillon' check (statut in ('brouillon', 'publiee', 'annulee')),
  departement text not null,
  faculte text not null,
  created_by text references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  constraint emds_creneau_valide check (heure_debut < heure_fin)
);

create index if not exists emds_jour_idx on public.emds (jour, heure_debut);
create index if not exists emds_dept_semestre_idx on public.emds (departement, semestre);
create index if not exists emds_module_idx on public.emds (module_id);

alter table public.emds enable row level security;
grant select on public.emds to authenticated;
grant all on public.emds to service_role;

drop policy if exists "emds_select_scoped" on public.emds;
create policy "emds_select_scoped" on public.emds
for select to authenticated
using (
  ((select private.app_role()) = 'N1' and departement = (select private.app_departement()))
  or (
    statut = 'publiee'
    and (
      (select private.app_role()) in ('N3', 'A3')
      or ((select private.app_role()) = 'N2' and faculte = (select private.app_faculte()))
      or ((select private.app_role()) = 'A2' and (select auth.uid())::text = any (surveillants))
      or ((select private.app_role()) = 'A1' and exists (
        select 1 from jsonb_array_elements_text((select private.app_group_ids())) g(id)
        where g.id = any (groupe_ids)
      ))
    )
  )
);

alter table public.emds replica identity full;
alter publication supabase_realtime add table public.emds;
