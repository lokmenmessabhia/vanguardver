-- R2 Pédagogie — 0012 : Paramètres de département et attribution des salles
-- RG-02 / C-02 : grilles horaires (normale + Ramadan, avec pause)
-- RG-15 / RG-18 : pondérations CM/TD/TP et charge de référence par grade
-- RG-11 / RG-12 : matière comptée, comptage des absences en CM, seuil en nombre d'absences
-- Attribution des salles par le doyen (N2) aux départements (N1)

-- 1. Grilles horaires par département
create table if not exists public.grilles_horaires (
  departement text not null,
  type text not null check (type in ('normale', 'ramadan')),
  creneaux jsonb not null default '[]'::jsonb,       -- [{ "debut": "08:00", "fin": "09:30" }, ...]
  pause jsonb,                                         -- { "debut": "12:30", "fin": "13:00" } ou null
  updated_by text references public.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (departement, type)
);

-- 2. Pondérations des types d'enseignement (heures équivalentes / heures base)
create table if not exists public.ponderations (
  departement text not null,
  type text not null check (type in ('CM', 'TD', 'TP')),
  coefficient numeric(4,2) not null check (coefficient > 0 and coefficient <= 5),
  updated_at timestamptz not null default now(),
  primary key (departement, type)
);

-- 3. Charge de référence hebdomadaire (heures base) par grade
create table if not exists public.charges_reference (
  departement text not null,
  grade text not null,
  volume_hebdo numeric(5,2) not null check (volume_hebdo >= 0),
  updated_at timestamptz not null default now(),
  primary key (departement, grade)
);

alter table public.users add column if not exists grade text;

-- 4. Modules : matière comptée, CM comptés, seuil en nombre d'absences (RG-12 : 5 par défaut)
alter table public.modules add column if not exists absences_comptees boolean not null default true;
alter table public.modules add column if not exists compter_absences_cm boolean not null default false;
alter table public.modules add column if not exists seuil_absences integer not null default 5
  check (seuil_absences between 1 and 50);
-- L'ancien seuil en ratio est conservé pour compatibilité, mais n'est plus utilisé par le calcul.
alter table public.modules alter column seuil_absence set default 0.25;

-- 5. Attribution des salles aux départements (doyen)
create table if not exists public.salles_attributions (
  salle_code text not null references public.salles(code) on delete cascade,
  departement text not null,
  faculte text not null,
  attribue_par text references public.users(id) on delete set null,
  attribue_at timestamptz not null default now(),
  primary key (salle_code, departement)
);
create index if not exists salles_attributions_dept_idx on public.salles_attributions (departement);

-- RLS : lecture seule côté client, écritures via l'API Express
alter table public.grilles_horaires enable row level security;
alter table public.ponderations enable row level security;
alter table public.charges_reference enable row level security;
alter table public.salles_attributions enable row level security;

grant select on public.grilles_horaires, public.ponderations, public.charges_reference, public.salles_attributions
  to authenticated;
grant all on public.grilles_horaires, public.ponderations, public.charges_reference, public.salles_attributions
  to service_role;

drop policy if exists "grilles_select_authenticated" on public.grilles_horaires;
create policy "grilles_select_authenticated" on public.grilles_horaires
for select to authenticated using (true);

drop policy if exists "ponderations_select_authenticated" on public.ponderations;
create policy "ponderations_select_authenticated" on public.ponderations
for select to authenticated using (true);

drop policy if exists "charges_select_authenticated" on public.charges_reference;
create policy "charges_select_authenticated" on public.charges_reference
for select to authenticated using (true);

drop policy if exists "salles_attributions_select_authenticated" on public.salles_attributions;
create policy "salles_attributions_select_authenticated" on public.salles_attributions
for select to authenticated using (true);
