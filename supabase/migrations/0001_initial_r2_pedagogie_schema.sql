-- R2 Pedagogie: Migration from Firebase Firestore to Supabase PostgreSQL
-- Schema, constraints, composite indexes, RLS policies, and Realtime setup.

create schema if not exists private;
grant usage on schema private to authenticated;

create or replace function private.app_role()
returns text
language sql
stable
set search_path = ''
as $$
  select auth.jwt() -> 'app_metadata' ->> 'role';
$$;

create or replace function private.app_departement()
returns text
language sql
stable
set search_path = ''
as $$
  select auth.jwt() -> 'app_metadata' ->> 'departement';
$$;

create or replace function private.app_faculte()
returns text
language sql
stable
set search_path = ''
as $$
  select auth.jwt() -> 'app_metadata' ->> 'faculte';
$$;

create or replace function private.app_group_ids()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.jwt() -> 'app_metadata' -> 'groupeIds', '[]'::jsonb);
$$;

create or replace function private.app_module_ids()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.jwt() -> 'app_metadata' -> 'moduleIds', '[]'::jsonb);
$$;

grant execute on function
  private.app_role(),
  private.app_departement(),
  private.app_faculte(),
  private.app_group_ids(),
  private.app_module_ids()
to authenticated;

-- 1. Users (profile metadata; id matches auth.uid()::text for login accounts, or staff code e.g. ENS-03)
create table public.users (
  id text primary key,
  nom text not null,
  profil text not null check (profil in ('A1', 'A2', 'A3', 'N1', 'N2', 'N3')),
  departement text not null,
  faculte text not null,
  created_at timestamptz not null default now()
);

-- 2. Notifications (scoped to owning user)
create table public.notifications (
  id text primary key default gen_random_uuid()::text,
  user_id text not null references public.users(id) on delete cascade,
  dedup_key text,
  type text not null check (type in ('edt_publie', 'justificatif', 'seuil', 'systeme')),
  titre text not null,
  message text not null,
  lien text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint notifications_user_dedup_unique unique (user_id, dedup_key)
);

-- 3. Groupes & normalized members
create table public.groupes (
  id text primary key,
  libelle text not null,
  specialite text not null,
  niveau text not null,
  section text not null,
  departement text not null,
  faculte text not null
);

create table public.groupe_etudiants (
  groupe_id text not null references public.groupes(id) on delete cascade,
  etudiant_id text not null,
  etudiant_nom text not null,
  ordre integer not null default 0,
  primary key (groupe_id, etudiant_id)
);

-- 4. Modules
create table public.modules (
  id text primary key,
  intitule text not null,
  niveau text not null,
  volume_cm integer not null default 0 check (volume_cm >= 0),
  volume_td integer not null default 0 check (volume_td >= 0),
  volume_tp integer not null default 0 check (volume_tp >= 0),
  seuil_absence numeric(5,4) not null check (seuil_absence >= 0 and seuil_absence <= 1),
  departement text not null,
  faculte text not null,
  specialite text not null
);

-- 5. Salles
create table public.salles (
  code text primary key,
  batiment text not null,
  capacite integer not null check (capacite > 0),
  equipements text[] not null default '{}',
  statut text not null check (statut in ('disponible', 'maintenance'))
);

-- 6. Seances
create table public.seances (
  id text primary key,
  module_id text not null references public.modules(id) on delete restrict,
  type text not null check (type in ('CM', 'TD', 'TP')),
  groupe_id text not null references public.groupes(id) on delete restrict,
  enseignant_id text not null references public.users(id) on delete restrict,
  salle_code text not null references public.salles(code) on delete restrict,
  jour date not null,
  heure_debut time not null,
  heure_fin time not null,
  semestre text not null,
  statut text not null check (statut in ('brouillon', 'publiee', 'rattrapage', 'annulee')),
  departement text not null,
  faculte text not null,
  module_intitule text not null,
  groupe_libelle text not null,
  enseignant_nom text not null,
  salle_libelle text not null,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  appel_clos_at timestamptz,
  replaces_seance_id text references public.seances(id) on delete set null,
  constraint seances_creneau_valid check (heure_debut < heure_fin)
);

-- 7. Presences (deterministic id: {seance_id}_{etudiant_id})
create table public.presences (
  id text primary key,
  seance_id text not null references public.seances(id) on delete cascade,
  etudiant_id text not null,
  etudiant_nom text not null,
  statut text not null check (statut in ('present', 'absent')),
  mode text not null check (mode in ('web', 'qr')),
  validation text check (validation in ('en_attente', 'validee', 'refusee')),
  horodatage timestamptz not null default now(),
  validee_at timestamptz,
  validee_par text references public.users(id) on delete set null,
  module_id text not null references public.modules(id) on delete restrict,
  groupe_id text not null references public.groupes(id) on delete restrict,
  enseignant_id text not null references public.users(id) on delete restrict,
  departement text not null,
  faculte text not null,
  constraint presences_seance_etudiant_unique unique (seance_id, etudiant_id)
);

-- 8. Justificatifs
create table public.justificatifs (
  id text primary key,
  presence_id text not null references public.presences(id) on delete cascade,
  seance_id text not null references public.seances(id) on delete cascade,
  etudiant_id text not null,
  etudiant_nom text not null,
  module_id text not null references public.modules(id) on delete restrict,
  module_intitule text not null,
  fichier text not null,
  fichier_nom text not null,
  statut text not null check (statut in ('en_attente', 'accepte', 'refuse')),
  motif text not null default '',
  validateur_id text references public.users(id) on delete set null,
  submitted_at timestamptz not null default now(),
  decided_at timestamptz,
  departement text not null,
  faculte text not null,
  enseignant_id text not null references public.users(id) on delete restrict,
  seance_date date not null
);

-- 9. Ressources & Versions
create table public.ressources (
  id text primary key,
  module_id text not null references public.modules(id) on delete restrict,
  intitule text not null,
  type text not null check (type in ('cours', 'td', 'annales', 'bibliographie', 'video')),
  version integer not null default 1 check (version >= 1),
  current_version integer not null default 1 check (current_version >= 1),
  fichier text not null,
  fichier_nom text not null,
  mime text not null,
  taille bigint not null check (taille >= 0),
  auteur_id text not null references public.users(id) on delete restrict,
  auteur_nom text not null,
  date timestamptz not null default now(),
  audience_groupe_id text references public.groupes(id) on delete set null,
  departement text not null,
  faculte text not null,
  module_intitule text not null,
  telechargements integer not null default 0 check (telechargements >= 0)
);

create table public.ressource_versions (
  id text not null,
  resource_id text not null references public.ressources(id) on delete cascade,
  version integer not null check (version >= 1),
  fichier text not null,
  fichier_nom text not null,
  mime text not null,
  taille bigint not null check (taille >= 0),
  auteur_id text not null references public.users(id) on delete restrict,
  auteur_nom text not null,
  date timestamptz not null default now(),
  commentaire text,
  primary key (resource_id, id),
  constraint ressource_versions_unique_num unique (resource_id, version)
);

-- 10. Audit Logs
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  acteur_id text not null,
  acteur_nom text not null,
  action text not null,
  entite text not null,
  entite_id text not null,
  metadata jsonb not null default '{}'::jsonb,
  departement text,
  faculte text,
  created_at timestamptz not null default now()
);

-- Indexes (matching firestore.indexes.json + FKs + RLS lookup columns)
create index users_profil_departement_idx on public.users (profil, departement);
create index notifications_user_created_at_idx on public.notifications (user_id, created_at desc);
create index groupe_etudiants_etudiant_id_idx on public.groupe_etudiants (etudiant_id);

create index seances_semestre_groupe_jour_idx on public.seances (semestre, groupe_id, jour);
create index seances_semestre_enseignant_jour_idx on public.seances (semestre, enseignant_id, jour);
create index seances_semestre_departement_jour_idx on public.seances (semestre, departement, jour);
create index seances_semestre_faculte_jour_idx on public.seances (semestre, faculte, jour);
create index seances_semestre_jour_statut_idx on public.seances (semestre, jour, statut);
create index seances_module_groupe_idx on public.seances (module_id, groupe_id);
create index seances_salle_code_idx on public.seances (salle_code);
create index seances_enseignant_id_idx on public.seances (enseignant_id);
create index seances_groupe_id_idx on public.seances (groupe_id);
create index seances_replaces_seance_id_idx on public.seances (replaces_seance_id) where replaces_seance_id is not null;

create index presences_etudiant_module_idx on public.presences (etudiant_id, module_id);
create index presences_module_id_idx on public.presences (module_id);
create index presences_groupe_id_idx on public.presences (groupe_id);
create index presences_enseignant_id_idx on public.presences (enseignant_id);
create index presences_validee_par_idx on public.presences (validee_par) where validee_par is not null;
create index presences_departement_idx on public.presences (departement);
create index presences_faculte_idx on public.presences (faculte);

create index justificatifs_dept_statut_submitted_idx on public.justificatifs (departement, statut, submitted_at desc);
create index justificatifs_etudiant_submitted_idx on public.justificatifs (etudiant_id, submitted_at desc);
create index justificatifs_seance_id_idx on public.justificatifs (seance_id);
create index justificatifs_module_id_idx on public.justificatifs (module_id);
create index justificatifs_enseignant_id_idx on public.justificatifs (enseignant_id);
create index justificatifs_validateur_id_idx on public.justificatifs (validateur_id) where validateur_id is not null;
create unique index justificatifs_one_active_per_presence_idx on public.justificatifs (presence_id) where statut in ('en_attente', 'accepte');

create index ressources_module_date_idx on public.ressources (module_id, date desc);
create index ressources_auteur_id_idx on public.ressources (auteur_id);
create index ressources_audience_groupe_idx on public.ressources (audience_groupe_id) where audience_groupe_id is not null;
create index ressource_versions_res_ver_idx on public.ressource_versions (resource_id, version desc);
create index ressource_versions_auteur_id_idx on public.ressource_versions (auteur_id);

create index audit_logs_entite_id_created_idx on public.audit_logs (entite, entite_id, created_at desc);
create index audit_logs_dept_created_idx on public.audit_logs (departement, created_at desc);
create index audit_logs_faculte_created_idx on public.audit_logs (faculte, created_at desc);

-- Grants: client roles are read-only; all writes go through Express API with secret key
revoke all on all tables in schema public from anon, authenticated;
grant select on
  public.users,
  public.notifications,
  public.groupes,
  public.groupe_etudiants,
  public.modules,
  public.salles,
  public.seances,
  public.presences,
  public.justificatifs,
  public.ressources,
  public.ressource_versions,
  public.audit_logs
to authenticated;
grant all on all tables in schema public to service_role;

-- Enable Row Level Security on every public table
alter table public.users enable row level security;
alter table public.notifications enable row level security;
alter table public.groupes enable row level security;
alter table public.groupe_etudiants enable row level security;
alter table public.modules enable row level security;
alter table public.salles enable row level security;
alter table public.seances enable row level security;
alter table public.presences enable row level security;
alter table public.justificatifs enable row level security;
alter table public.ressources enable row level security;
alter table public.ressource_versions enable row level security;
alter table public.audit_logs enable row level security;

-- RLS Policies (matching firestore.rules; read-only for authenticated clients)
create policy "users_select_scoped" on public.users
for select to authenticated
using (
  (select auth.uid())::text = id
  or (select private.app_role()) = 'N3'
  or ((select private.app_role()) = 'N1' and departement = (select private.app_departement()))
  or ((select private.app_role()) = 'N2' and faculte = (select private.app_faculte()))
);

create policy "notifications_select_owner" on public.notifications
for select to authenticated
using ((select auth.uid())::text = user_id);

create policy "groupes_select_scoped" on public.groupes
for select to authenticated
using (
  (select private.app_role()) in ('N3', 'A3')
  or ((select private.app_role()) = 'N1' and departement = (select private.app_departement()))
  or ((select private.app_role()) = 'N2' and faculte = (select private.app_faculte()))
  or ((select private.app_role()) = 'A1' and (select private.app_group_ids()) ? id)
);

create policy "groupe_etudiants_select_scoped" on public.groupe_etudiants
for select to authenticated
using (
  exists (
    select 1 from public.groupes g where g.id = groupe_id
  )
);

create policy "modules_select_authenticated" on public.modules
for select to authenticated
using (true);

create policy "salles_select_authenticated" on public.salles
for select to authenticated
using (true);

create policy "seances_select_scoped" on public.seances
for select to authenticated
using (
  (select private.app_role()) in ('N3', 'A3')
  or ((select private.app_role()) = 'N1' and departement = (select private.app_departement()))
  or ((select private.app_role()) = 'N2' and faculte = (select private.app_faculte()))
  or ((select private.app_role()) = 'A2' and enseignant_id = (select auth.uid())::text)
  or ((select private.app_role()) = 'A1' and (select private.app_group_ids()) ? groupe_id)
);

create policy "presences_select_scoped" on public.presences
for select to authenticated
using (
  (select private.app_role()) = 'N3'
  or ((select private.app_role()) = 'N1' and departement = (select private.app_departement()))
  or ((select private.app_role()) = 'N2' and faculte = (select private.app_faculte()))
  or ((select private.app_role()) = 'A2' and enseignant_id = (select auth.uid())::text)
  or ((select private.app_role()) = 'A1' and etudiant_id = (select auth.uid())::text)
);

create policy "justificatifs_select_scoped" on public.justificatifs
for select to authenticated
using (
  (select private.app_role()) = 'N3'
  or ((select private.app_role()) = 'N1' and departement = (select private.app_departement()))
  or ((select private.app_role()) = 'N2' and faculte = (select private.app_faculte()))
  or ((select private.app_role()) = 'A2' and enseignant_id = (select auth.uid())::text)
  or ((select private.app_role()) = 'A1' and etudiant_id = (select auth.uid())::text)
);

create policy "ressources_select_scoped" on public.ressources
for select to authenticated
using (
  (select private.app_role()) = 'N3'
  or ((select private.app_role()) = 'N1' and departement = (select private.app_departement()))
  or ((select private.app_role()) = 'N2' and faculte = (select private.app_faculte()))
  or (
    (select private.app_role()) in ('A1', 'A2')
    and (select private.app_module_ids()) ? module_id
    and (audience_groupe_id is null or (select private.app_group_ids()) ? audience_groupe_id)
  )
);

create policy "ressource_versions_select_scoped" on public.ressource_versions
for select to authenticated
using (
  exists (
    select 1 from public.ressources r where r.id = resource_id
  )
);

create policy "audit_logs_select_scoped" on public.audit_logs
for select to authenticated
using (
  (select private.app_role()) = 'N3'
  or ((select private.app_role()) = 'N1' and departement = (select private.app_departement()))
  or ((select private.app_role()) = 'N2' and faculte = (select private.app_faculte()))
);

-- Enable Realtime for tables watched by the React frontend
alter table public.seances replica identity full;
alter table public.presences replica identity full;
alter table public.notifications replica identity full;

alter publication supabase_realtime add table public.seances, public.presences, public.notifications;
