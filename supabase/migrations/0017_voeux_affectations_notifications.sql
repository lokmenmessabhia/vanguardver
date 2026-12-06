-- R2 Pédagogie — 0017 : Campagne de vœux de département, affectations (V-05 / V-06),
-- et élargissement des types de notifications.

-- 1. Campagne de vœux à l'échelle du département (l'ancienne campagne par module reste valide)
alter table public.campagnes_voeux alter column module_id drop not null;
alter table public.campagnes_voeux add column if not exists departement text;
alter table public.campagnes_voeux add column if not exists semestre text;
alter table public.campagnes_voeux add column if not exists titre text;
alter table public.campagnes_voeux add column if not exists date_limite date;
alter table public.campagnes_voeux add column if not exists relance_at timestamptz;
alter table public.campagnes_voeux add column if not exists affectation_statut text not null default 'aucune'
  check (affectation_statut in ('aucune', 'proposee', 'validee'));
alter table public.campagnes_voeux add column if not exists validated_at timestamptz;

update public.campagnes_voeux c
set departement = m.departement
from public.modules m
where c.module_id = m.id and c.departement is null;

-- Rang de préférence d'un vœu (1 = premier choix)
alter table public.voeux add column if not exists rang integer not null default 1 check (rang between 1 and 20);

-- 2. Affectations proposées / validées
create table if not exists public.affectations (
  id text primary key default gen_random_uuid()::text,
  campagne_id text not null references public.campagnes_voeux(id) on delete cascade,
  departement text not null,
  module_id text not null references public.modules(id) on delete cascade,
  module_intitule text not null,
  type text not null check (type in ('CM', 'TD', 'TP')),
  cible text not null,                      -- clé de section (CM) ou id de groupe (TD/TP)
  cible_libelle text not null,
  heures_hebdo numeric(5,2) not null check (heures_hebdo >= 0),
  enseignant_id text references public.users(id) on delete set null,
  enseignant_nom text,
  vacataire boolean not null default false,
  origine text not null check (origine in ('voeu', 'vacataire', 'manuel')),
  rang_voeu integer,
  statut text not null default 'proposee' check (statut in ('proposee', 'validee')),
  created_at timestamptz not null default now(),
  validated_by text references public.users(id) on delete set null,
  validated_at timestamptz,
  constraint affectations_unite_unique unique (campagne_id, module_id, type, cible)
);

create index if not exists affectations_campagne_idx on public.affectations (campagne_id);
create index if not exists affectations_enseignant_idx on public.affectations (enseignant_id);

alter table public.affectations enable row level security;
grant select on public.affectations to authenticated;
grant all on public.affectations to service_role;

drop policy if exists "affectations_select_scoped" on public.affectations;
create policy "affectations_select_scoped" on public.affectations
for select to authenticated
using (
  (select private.app_role()) in ('N2', 'N3')
  or ((select private.app_role()) = 'N1' and departement = (select private.app_departement()))
  or ((select private.app_role()) = 'A2' and enseignant_id = (select auth.uid())::text)
);

-- La lecture N1 des campagnes doit aussi couvrir les campagnes de département (module_id null)
drop policy if exists "campagnes_voeux_select_dept" on public.campagnes_voeux;
create policy "campagnes_voeux_select_dept" on public.campagnes_voeux
for select to authenticated
using (
  (select private.app_role()) in ('N2', 'N3', 'A2')
  or ((select private.app_role()) = 'N1' and departement = (select private.app_departement()))
);

-- 3. Types de notifications élargis (M4)
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'edt_publie', 'justificatif', 'seuil', 'systeme',
  'preavis', 'seance_modifiee', 'emd', 'absence_enseignant', 'remplacement',
  'voeux', 'affectation', 'salle', 'dette', 'calendrier'
));
