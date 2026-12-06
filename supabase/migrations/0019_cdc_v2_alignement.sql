-- R2 Pédagogie — 0019 : alignement sur le CDC v2.0
-- RG-07 type de salle · V-01 date d'ouverture · V-02 créneaux indisponibles · AE-02/AE-04 statut
-- d'absence sur la séance · AE-03 absence levée · e-mails des utilisateurs.

-- 1. RG-07 : type de salle (amphi, salle de TD, salle de TP, laboratoire)
alter table public.salles add column if not exists type text;
update public.salles set type = case
  when code ilike 'AMPHI%' then 'amphi'
  when code ilike '%LAB%' then 'labo'
  else 'td'
end
where type is null;
alter table public.salles alter column type set default 'td';
alter table public.salles alter column type set not null;
alter table public.salles drop constraint if exists salles_type_check;
alter table public.salles add constraint salles_type_check check (type in ('amphi', 'td', 'tp', 'labo'));

-- 2. E-mails (notifications par e-mail : surveillances d'EMD, charge définitive, remplacements…)
alter table public.users add column if not exists email text;

-- 3. V-01 : date d'ouverture de la campagne ; V-02 / RG-08 : créneaux déclarés indisponibles
alter table public.campagnes_voeux add column if not exists date_ouverture date;
alter table public.voeux add column if not exists indisponibles jsonb not null default '[]'::jsonb;

-- 4. AE-02 / AE-04 : la séance porte le statut d'absence de l'enseignant (visible des étudiants)
alter table public.seances add column if not exists enseignant_absent text;
alter table public.seances drop constraint if exists seances_enseignant_absent_check;
alter table public.seances add constraint seances_enseignant_absent_check
  check (enseignant_absent is null or enseignant_absent in ('presume', 'confirme'));

-- 5. AE-03 : le chef de département peut lever une absence (enseignant présent)
alter table public.absences_enseignants drop constraint if exists absences_enseignants_statut_check;
alter table public.absences_enseignants add constraint absences_enseignants_statut_check check (statut in (
  'presumee', 'declaree', 'regularisee', 'justifiee', 'injustifiee', 'levee', 'annulee'
));
