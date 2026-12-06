# Modèle de données — R2 Pédagogie (Supabase PostgreSQL)

Base de données relationnelle **Supabase PostgreSQL** avec **Row Level Security (RLS)** activée sur toutes les tables publiques et **Supabase Realtime** sur les tables métier.

Migrations SQL : `supabase/migrations/`
- `0001_initial_r2_pedagogie_schema.sql` — tables, contraintes, index, RLS, Realtime initial
- `0002_realtime_all_tables.sql` — réplication Realtime étendue
- `0003_fix_rls_policies.sql` — correction de visibilité enseignant (`A2`) sur `ressources` et masquage des brouillons `seances` hors `N1`
- `0004_storage_buckets.sql` — buckets Supabase Storage privés `ressources` et `justifications`

## Tables principales

- `users` (`id`, `nom`, `profil`, `departement`, `faculte`)
- `notifications` (`id`, `user_id`, `dedup_key`, `type`, `titre`, `message`, `lien`, `read_at`, `created_at`)
- `groupes` & `groupe_etudiants` (`groupe_id`, `etudiant_id`, `etudiant_nom`, `ordre`)
- `modules` (`id`, `intitule`, `niveau`, `volume_cm/td/tp`, `seuil_absence`, `departement`, `faculte`, `specialite`)
- `salles` (`code`, `batiment`, `capacite`, `equipements`, `statut`)
- `seances` (`id`, `module_id`, `type`, `groupe_id`, `enseignant_id`, `salle_code`, `jour`, `heure_debut`, `heure_fin`, `semestre`, `statut`, `replaces_seance_id`, `published_at`, `appel_clos_at`)
- `presences` (`id = {seance_id}_{etudiant_id}`, `statut`, `mode`, `validation`, `horodatage`)
- `justificatifs` (`id`, `presence_id`, `seance_id`, `etudiant_id`, `fichier`, `statut`, `motif`, `validateur_id`, `submitted_at`, `decided_at`)
- `ressources` & `ressource_versions` (`id`, `module_id`, `type`, `version`, `current_version`, `audience_groupe_id`, `auteur_id`, `telechargements`)
- `audit_logs` (`id`, `acteur_id`, `acteur_nom`, `action`, `entite`, `entite_id`, `metadata`, `departement`, `faculte`, `created_at`)

## Conventions & sécurité

- Aucune table ni colonne de notes ou résultats scolaires.
- Claims stockés dans `auth.users.raw_app_meta_data` (`role`, `departement`, `faculte`, `groupeIds`, `moduleIds`), lus par les fonctions `private.app_*()` en RLS.
- Toutes les écritures passent par l’API Express (`SUPABASE_SECRET_KEY`) après validation Zod et contrôle RBAC serveur.
- Les clients authentifiés sont en lecture seule via RLS (`SELECT` uniquement).
- Fichiers binaires : colonnes `fichier` = clé d’objet Storage (`resources/<moduleId>/<uuid>.<ext>` ou `justifications/<uid>/<uuid>.<ext>`). Les buckets sont privés, sans policy publique ; l’API Express vérifie le RBAC puis génère une URL signée de courte durée (`SUPABASE_SIGNED_URL_TTL_SECONDS`).
