-- R2 Pédagogie — 0013 : Calendrier universitaire (RG-19 / C-01 / RG-20)
-- Géré par le rectorat (N3) : semestres, jours fériés, vacances, période de Ramadan, examens.
-- Utilisé pour dater les séances : pas de séance un jour férié ou en vacances,
-- et bascule automatique sur la grille Ramadan pendant la période de Ramadan.

create table if not exists public.calendrier_periodes (
  id text primary key default gen_random_uuid()::text,
  annee text not null,                       -- ex. '2026-2027'
  type text not null check (type in ('semestre', 'ferie', 'vacances', 'ramadan', 'examens')),
  libelle text not null,
  date_debut date not null,
  date_fin date not null,
  semestre text,                             -- ex. '2026-S1' (pour type = 'semestre' ou 'examens')
  created_by text references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint calendrier_periode_valide check (date_debut <= date_fin)
);

create index if not exists calendrier_periodes_dates_idx on public.calendrier_periodes (date_debut, date_fin);
create index if not exists calendrier_periodes_type_idx on public.calendrier_periodes (type);

alter table public.calendrier_periodes enable row level security;
grant select on public.calendrier_periodes to authenticated;
grant all on public.calendrier_periodes to service_role;

drop policy if exists "calendrier_select_authenticated" on public.calendrier_periodes;
create policy "calendrier_select_authenticated" on public.calendrier_periodes
for select to authenticated using (true);
