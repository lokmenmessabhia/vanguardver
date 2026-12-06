-- R2 Pédagogie — 0020 : délégation du chef de département à son adjoint chargé de la pédagogie.
-- Le chef (N1) délègue tout ou partie de ses droits R2 (périmètres) à un enseignant de son
-- département, pour une période donnée. Chaque action faite par délégation est tracée dans le
-- journal avec la personne qui a agi ET le chef pour le compte duquel elle a agi.

create table if not exists public.delegations (
  id text primary key default gen_random_uuid()::text,
  departement text not null,
  faculte text,
  delegant_id text not null references public.users(id) on delete cascade,
  delegataire_id text not null references public.users(id) on delete cascade,
  perimetres text[] not null,
  date_debut date not null default current_date,
  date_fin date,
  motif text,
  statut text not null default 'active',
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by text,
  constraint delegations_statut_check check (statut in ('active', 'revoquee')),
  constraint delegations_dates_check check (date_fin is null or date_fin >= date_debut),
  constraint delegations_self_check check (delegant_id <> delegataire_id),
  constraint delegations_perimetres_check check (
    cardinality(perimetres) > 0 and perimetres <@ array[
      'edt', 'emd', 'absences', 'enseignants', 'voeux', 'dettes', 'parametres'
    ]::text[]
  )
);
create index if not exists delegations_delegataire_idx on public.delegations (delegataire_id, statut);
create index if not exists delegations_departement_idx on public.delegations (departement, statut);

-- Lue et écrite uniquement par l'API (clé secrète), qui vérifie les droits.
alter table public.delegations enable row level security;
revoke all on public.delegations from anon, authenticated;
grant all on public.delegations to service_role;

-- Traçabilité : qui a agi (acteur_*) et pour le compte de qui (pour_compte_de_*).
alter table public.audit_logs add column if not exists delegation_id text;
alter table public.audit_logs add column if not exists pour_compte_de_id text;
alter table public.audit_logs add column if not exists pour_compte_de_nom text;
create index if not exists audit_logs_delegation_idx on public.audit_logs (delegation_id);

do $$
begin
  execute 'alter table public.delegations replica identity full';
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'delegations'
  ) then
    execute 'alter publication supabase_realtime add table public.delegations';
  end if;
end $$;
