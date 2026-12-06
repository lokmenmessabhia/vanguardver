-- R2 Pédagogie — 0015 : Absences des enseignants (AE-01 … AE-08, RG-14)
-- origine 'declaree' : l'enseignant déclare une absence (à venir ou passée)
-- origine 'detectee' : aucun appel ouvert 15 min après le début de la séance (RG-14)

create table if not exists public.absences_enseignants (
  id text primary key default gen_random_uuid()::text,
  enseignant_id text not null references public.users(id) on delete cascade,
  enseignant_nom text not null,
  seance_id text references public.seances(id) on delete set null,
  date_debut date not null,
  date_fin date not null,
  origine text not null check (origine in ('declaree', 'detectee')),
  statut text not null check (statut in (
    'presumee',      -- détectée automatiquement, en attente de l'enseignant
    'declaree',      -- déclarée par l'enseignant, en attente du chef de département
    'regularisee',   -- l'enseignant a fourni un motif pour une absence détectée
    'justifiee',     -- décision N1
    'injustifiee',   -- décision N1
    'annulee'        -- fausse alerte (l'enseignant était présent)
  )),
  motif text not null default '',
  decision_motif text not null default '',
  decideur_id text references public.users(id) on delete set null,
  decided_at timestamptz,
  action text not null default 'aucune' check (action in ('aucune', 'remplacement', 'rattrapage')),
  remplacant_id text references public.users(id) on delete set null,
  remplacant_nom text,
  seances_ids text[] not null default '{}',     -- séances concernées par une déclaration sur une période
  departement text not null,
  faculte text not null,
  created_at timestamptz not null default now(),
  constraint absences_enseignants_periode check (date_debut <= date_fin)
);

create unique index if not exists absences_enseignants_detectee_unique
  on public.absences_enseignants (seance_id) where origine = 'detectee';
create index if not exists absences_enseignants_dept_idx on public.absences_enseignants (departement, created_at desc);
create index if not exists absences_enseignants_enseignant_idx on public.absences_enseignants (enseignant_id, created_at desc);

alter table public.absences_enseignants enable row level security;
grant select on public.absences_enseignants to authenticated;
grant all on public.absences_enseignants to service_role;

drop policy if exists "absences_enseignants_select_scoped" on public.absences_enseignants;
create policy "absences_enseignants_select_scoped" on public.absences_enseignants
for select to authenticated
using (
  (select private.app_role()) = 'N3'
  or ((select private.app_role()) = 'N1' and departement = (select private.app_departement()))
  or ((select private.app_role()) = 'N2' and faculte = (select private.app_faculte()))
  or ((select private.app_role()) = 'A2' and enseignant_id = (select auth.uid())::text)
);

-- RG-14 : horodatage d'ouverture de l'appel (liste d'appel ou QR ouverts par l'enseignant)
alter table public.seances add column if not exists appel_ouvert_at timestamptz;

alter table public.absences_enseignants replica identity full;
alter publication supabase_realtime add table public.absences_enseignants;
