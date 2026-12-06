-- R2 Pedagogie — Migration 0010 : Emploi du Temps (EDT) Département Ingénieurs (S7 2026-2027) Groupe 1 & Groupe 2

-- 1. Ajout du nouveau département et des groupes Ingénieurs G1 et G2
INSERT INTO public.groupes (id, libelle, specialite, niveau, section, departement, faculte)
VALUES
  ('ENG1', 'Ingénieurs — Sec. A · G1', 'Génie', 'Ingénieur', 'A', 'Département d''Ingénieurs', 'Faculté des Sciences'),
  ('ENG2', 'Ingénieurs — Sec. A · G2', 'Génie', 'Ingénieur', 'A', 'Département d''Ingénieurs', 'Faculté des Sciences')
ON CONFLICT (id) DO UPDATE SET
  libelle = EXCLUDED.libelle,
  specialite = EXCLUDED.specialite,
  niveau = EXCLUDED.niveau,
  section = EXCLUDED.section,
  departement = EXCLUDED.departement,
  faculte = EXCLUDED.faculte;

-- 2. Ajout des modules du semestre S7 pour le Département Ingénieurs
INSERT INTO public.modules (id, intitule, niveau, volume_cm, volume_td, volume_tp, seuil_absence, departement, faculte, specialite)
VALUES
  ('ENG-M1', 'Systèmes Distribués', 'Ingénieur', 24, 24, 12, 0.2500, 'Département d''Ingénieurs', 'Faculté des Sciences', 'Génie'),
  ('ENG-M2', 'Architecture Logicielles', 'Ingénieur', 20, 20, 10, 0.2500, 'Département d''Ingénieurs', 'Faculté des Sciences', 'Génie')
ON CONFLICT (id) DO UPDATE SET
  intitule = EXCLUDED.intitule,
  niveau = EXCLUDED.niveau,
  volume_cm = EXCLUDED.volume_cm,
  volume_td = EXCLUDED.volume_td,
  volume_tp = EXCLUDED.volume_tp,
  seuil_absence = EXCLUDED.seuil_absence,
  departement = EXCLUDED.departement,
  faculte = EXCLUDED.faculte,
  specialite = EXCLUDED.specialite;

-- 3. Ajout des nouvelles salles spécifiques au département Ingénieurs
INSERT INTO public.salles (code, batiment, capacite, equipements, statut)
VALUES
  ('AMPHI-2', 'Bâtiment central', 100, ARRAY['Vidéoprojecteur', 'Sono'], 'disponible'),
  ('AMPHI-3', 'Bâtiment central', 80, ARRAY['Vidéoprojecteur'], 'disponible'),
  ('ENG-LAB-1', 'Bâtiment ingénierie', 30, ARRAY['Postes', 'Réseau', 'Logiciels CAO'], 'disponible'),
  ('ENG-LAB-2', 'Bâtiment ingénierie', 30, ARRAY['Postes', 'Réseau'], 'disponible'),
  ('D101', 'Bâtiment ingénierie', 40, ARRAY['Vidéoprojecteur', 'Tableau'], 'disponible'),
  ('D102', 'Bâtiment ingénierie', 40, ARRAY['Vidéoprojecteur', 'Tableau'], 'disponible')
ON CONFLICT (code) DO NOTHING;

-- 4. Ajout des utilisateurs / enseignants référents
INSERT INTO public.users (id, nom, profil, departement, faculte)
VALUES
  ('ENS-ENG1', 'Dr. Tarek Boudjellal', 'A2', 'Département d''Ingénieurs', 'Faculté des Sciences'),
  ('ENS-ENG2', 'Pr. Rym Meziane', 'A2', 'Département d''Ingénieurs', 'Faculté des Sciences')
ON CONFLICT (id) DO UPDATE SET
  nom = EXCLUDED.nom,
  profil = EXCLUDED.profil,
  departement = EXCLUDED.departement,
  faculte = EXCLUDED.faculte;

-- 5. Indexation optimisée pour les requêtes de l'EDT Ingénieurs
CREATE INDEX IF NOT EXISTS seances_dept_eng_idx ON public.seances (departement, groupe_id, jour);

-- 6. Publication du schéma/données d'EDT prêts pour Supabase Realtime
-- Les politiques RLS existantes s'appliquent automatiquement sur le champ departement
