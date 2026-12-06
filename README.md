# PUI — R2 Pédagogie

**Plateforme de gestion pédagogique du Portail Universitaire Interactif (PUI) — Université Badji Mokhtar Annaba.**
Emploi du temps sans conflit, appel par QR Code, absences et justificatifs, ressources pédagogiques,
EMD, absences des enseignants, vœux et charges — pour les six profils de l’université.

Réalisé par l’**équipe Vanguard** pendant le hackathon :
**Mebarki Rostoum · Messabhia Lokmane · Lamraoui Abdelbasset**
(certificat de paternité du code : [section 9](#9-certificat-de-paternité-du-code)).

> **Aucune note n’est saisie dans ce module.** Les résultats restent exclusivement dans PROGRES :
> aucun champ, écran ou endpoint de note n’existe dans le code.

**Stack :** React 19 · Vite · TypeScript · Material UI · Express · Supabase (PostgreSQL, Auth, RLS, Realtime, Storage) · Zod · Swagger.

---

## Sommaire

1. [Démarrage rapide](#1-démarrage-rapide)
2. [Comptes de démonstration](#2-comptes-de-démonstration)
3. [Configuration (`.env`)](#3-configuration-env)
4. [Commandes](#4-commandes)
5. [Architecture](#5-architecture)
6. [Rôles et droits](#6-rôles-et-droits)
7. [Fonctionnalités](#7-fonctionnalités)
8. [Sécurité](#8-sécurité)
9. [Certificat de paternité du code](#9-certificat-de-paternité-du-code)
10. [Tests et qualité](#10-tests-et-qualité)
11. [Documentation complémentaire](#11-documentation-complémentaire)

---

## 1. Démarrage rapide

### Prérequis
- **Node.js ≥ 22** et npm (ou Docker, voir plus bas) ;
- un projet **Supabase** avec **toutes** les migrations de `supabase/migrations/` appliquées
  **dans l’ordre, de `0001` à `0020`**, avant le premier `npm run seed`.

### Lancer en local

```bash
cp .env.example .env      # puis renseigner les clés Supabase (voir section 3)
npm install
npm run seed:reset        # données de démonstration
npm run dev               # API (4000) + interface (5173)
```

| Adresse | Contenu |
|---|---|
| **http://localhost:5173** | Application |
| **http://localhost:4000/api/docs** | Documentation de l’API (Swagger UI) |
| http://localhost:4000/api/openapi.json | Spécification OpenAPI 3.0 |
| http://localhost:4000/api/health | État de l’API |

Sur le réseau local (démo en salle), la console de `npm run dev` affiche l’adresse
`http://<IP-du-PC>:5173` à ouvrir sur les téléphones ; le QR Code d’appel encode automatiquement
cette adresse.

### Variante Docker Compose

Même projet Supabase et même `.env` ; Docker remplace Node.js. Une seule image construit
l’interface et lance l’API, qui sert aussi l’application :

```bash
docker compose up --build -d                    # http://localhost:4000
docker compose --profile seed run --rm seed     # données de démo (= npm run seed:reset)
docker compose logs -f app
docker compose down
```

- `VITE_SUPABASE_URL` et `VITE_SUPABASE_PUBLISHABLE_KEY` sont lues **au build** : relancer
  `docker compose up --build` après les avoir changées.
- `HOST_PORT=8080` change le port publié.
- Renseigner `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` pour que les clés des notifications du
  navigateur survivent à la recréation du conteneur, et `APP_PUBLIC_URL` pour les liens des QR Codes.

### Production sans Docker

```bash
npm run build     # interface compilée dans dist/
npm run start     # serveur Express : API + dist/ sur le port PORT (4000)
```

---

## 2. Comptes de démonstration

Mot de passe commun : **`Demo123!`**

| Compte | Profil | Usage en démo |
|---|---|---|
| `etudiant.a@demo.local` | A1 — Étudiant | EDT, scan du QR, ressources G1 |
| `etudiant.b@demo.local` | A1 — Étudiant | Au-dessus du seuil d’absences, alerte, justificatif |
| `etudiant.autre@demo.local` | A1 — Étudiant | Groupe G2 : accès à une ressource de G1 refusé (403) |
| `enseignant@demo.local` | A2 — Enseignant | Appel web et QR, rattrapage, ressources M1/M2 |
| `enseignant2@demo.local` | A2 — Enseignant | Second enseignant (M2, M3, M5) |
| `n1@demo.local` | N1 — Chef de département | EDT, conflits, publication, justificatifs, seuils, exclusions, vœux |
| `n1.math@demo.local` | N1 — Chef de département | Mathématiques : EMD en brouillon, campagne de vœux à moitié remplie |
| `n1.genie@demo.local` | N1 — Chef de département | Ingénieurs : affectation validée (vacataires, heures complémentaires) |
| `doyen@demo.local` | N2 — Doyen | Supervision de la faculté, décision finale d’exclusion, salles |
| `ats@demo.local` | A3 — Personnel ATS | Consultation logistique de l’EDT (lecture seule) |
| `rectorat@demo.local` | N3 — Rectorat | Calendrier universitaire, indicateurs globaux (lecture seule) |

### Jeu de données
3 départements, 15 groupes (≈ 440 étudiants), 19 enseignants avec grade, 20 modules, 23 salles ;
≈ 830 séances sur 14 semaines (vacances, jours fériés et examens exclus, grille Ramadan appliquée),
planifiées sans conflit ; 8 semaines d’historique d’appels (≈ 16 000 présences, 60 justificatifs) ;
26 EMD, 6 absences d’enseignants, 3 campagnes de vœux, 5 étudiants endettés. Dans chaque groupe,
un étudiant atteint le seuil et un autre est au préavis.
`npm run seed:check` reconstruit tout hors ligne et vérifie l’absence de conflit.

Scénario de démonstration pas à pas (7 min) : [docs/DEMO.md](docs/DEMO.md).

---

## 3. Configuration (`.env`)

Copier `.env.example` en `.env`. **Ne jamais committer `.env`.**

| Variable | Obligatoire | Rôle |
|---|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | oui | Client Supabase du navigateur (clé publique, protégée par RLS) |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | oui | Accès serveur à Supabase — **clé secrète, jamais dans une variable `VITE_*`** |
| `QR_SECRET` | oui en production | Clé HMAC des QR Codes d’appel (changer la valeur par défaut) |
| `PORT` | non (4000) | Port de l’API |
| `APP_PUBLIC_URL` | recommandé | Adresse publique de l’application (liens des QR Codes et des e-mails) |
| `APP_ORIGIN` | non | Origines autorisées en plus du site lui-même (CORS), séparées par des virgules |
| `APP_ALLOW_LAN` | non (`true`) | Autorise les origines du réseau local ; `false` en production |
| `TRUST_PROXY` | non | `1` derrière Docker ou Nginx, pour lire la vraie adresse IP du client |
| `RATE_LIMIT_MAX`, `RATE_LIMIT_WRITE_MAX` | non (1000, 300) | Quotas de requêtes et d’écritures par 5 minutes |
| `QR_TOKEN_TTL_SECONDS` | non (20) | Durée de vie d’un QR (renouvelé en continu) |
| `QR_ENFORCE_WINDOW`, `QR_SCAN_WINDOW_MINUTES` | non (`false`, 15) | Fenêtre de scan autour du créneau |
| `SUPABASE_BUCKET_RESOURCES`, `SUPABASE_BUCKET_JUSTIFICATIONS` | non | Buckets privés (`ressources`, `justifications`) |
| `SUPABASE_SIGNED_URL_TTL_SECONDS` | non (120) | Durée des liens signés de téléchargement |
| `EMAILJS_SERVICE_ID`, `EMAILJS_TEMPLATE_ID`, `EMAILJS_PUBLIC_KEY`, `EMAILJS_PRIVATE_KEY` | non | E-mails ([docs/EMAIL.md](docs/EMAIL.md)) ; sans eux, les e-mails sont seulement journalisés |
| `EMAIL_REDIRECT_TO` | non | Démo : tous les e-mails partent vers cette adresse de test |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | non | Notifications du navigateur (générées automatiquement si vides) |

Les buckets Supabase Storage privés sont créés par la migration `0004_storage_buckets.sql` ou par
`npm run seed`. **Aucun fichier n’est écrit sur le disque du serveur.**

---

## 4. Commandes

```bash
npm run dev                 # API Express (4000) + interface Vite (5173), rechargement à chaud
npm run build               # interface compilée dans dist/
npm run start               # serveur de production : API + dist/
npm run seed                # injecte / met à jour les données de démo dans Supabase
npm run seed:reset          # réinitialise les données de démo
npm run seed:check          # construit le jeu de données hors ligne et vérifie l’absence de conflit
npm run storage:migrate     # envoie d’anciens fichiers locaux vers Supabase Storage
npm run typecheck           # vérification TypeScript
npm test                    # 112 tests
npm run certificate         # génère le certificat de paternité du code
npm run certificate:verify  # compare le code actuel au certificat
npx tsx scripts/i18n-missing.ts <fichiers>   # textes tr() sans traduction EN/AR
```

---

## 5. Architecture

```
Navigateur (React + MUI, FR/EN/AR)
   │  apiFetch : jeton Supabase + délégation éventuelle (x-delegation-id)
   ▼
API Express (/api, 123 routes) ── sécurité : CSP, quotas, CORS (server/security.ts)
   │  vérifie le jeton (supabase.auth.getUser), le rôle et le périmètre (rbac.ts)
   │  règles métier : conflits, R13, seuils, QR, EMD, vœux…
   ▼
Supabase : PostgreSQL + RLS (28 tables) · Auth · Realtime · Storage privé
```

| Couche | Choix | Rôle |
|---|---|---|
| Interface | React 19, Vite, TypeScript, Material UI | Responsive dès 360 px, français, anglais et arabe (RTL) |
| Temps réel | Supabase Realtime (`postgres_changes`) | EDT, présences, notifications et ressources à jour sans recharger |
| Authentification | Supabase Auth (`app_metadata`) | Rôle `A1`…`N3`, département, faculté, `groupeIds`, `moduleIds` |
| Base de données | Supabase PostgreSQL + RLS | Schéma normalisé, index composites, politiques RLS, 20 migrations |
| API métier | Express + Zod | Toutes les règles et tous les contrôles de droits côté serveur |
| Fichiers | Supabase Storage (buckets privés) | Liens signés courts, délivrés seulement après contrôle des droits |
| Documentation | OpenAPI 3.0 + Swagger UI | `/api/docs` ; erreurs au format `{ error, details }` |
| Notifications | Application, navigateur (Web Push), e-mail (EmailJS) | Canaux choisis par chaque utilisateur |

### Organisation du code

| Dossier | Contenu |
|---|---|
| `src/` | Interface : `pages/` (une page par écran), `components/`, `utils/`, `i18nHub.ts` (traductions) |
| `server/` | API : `app.ts` (application Express), `index.ts` (démarrage et tâches périodiques), `routes/`, `services/` (règles métier), `rbac.ts`, `security.ts`, `seed.ts` |
| `shared/` | Types et règles partagés entre interface et serveur (créneaux, sous-groupes, semaines…) |
| `supabase/migrations/` | Schéma SQL `0001` → `0020` |
| `tests/` | Tests unitaires (`node:test`) |
| `docs/` | Documentation, scénario de démo, présentation, certificat |
| `scripts/` | Certificat de paternité, migration de fichiers, contrôle des traductions |

---

## 6. Rôles et droits

| Profil | Qui | Peut |
|---|---|---|
| **A1** | Étudiant | Voir son EDT, scanner le QR, suivre ses absences, déposer un justificatif, accéder aux ressources de ses modules |
| **A2** | Enseignant | Faire l’appel (liste ou QR), clôturer, déposer des ressources, déclarer une absence, remplir ses vœux |
| **A3** | Personnel ATS | Consulter l’EDT et l’occupation des salles (lecture seule) |
| **N1** | Chef de département | Construire et publier l’EDT et les EMD, traiter les justificatifs, régler les seuils, instruire les exclusions, gérer vœux et affectations, déléguer |
| **N2** | Doyen | Superviser la faculté, attribuer les salles, prendre la décision finale d’exclusion |
| **N3** | Rectorat | Calendrier universitaire, indicateurs globaux (lecture seule) |

- Les droits sont vérifiés **côté serveur** à chaque requête, puis par les politiques **RLS** de la base.
- **Délégation** (`/delegations`, migration `0020`) : le chef de département délègue tout ou partie de
  ses droits à un adjoint, pour une période donnée. Chaque action faite par délégation est tracée avec
  la personne qui a agi **et** le chef pour le compte duquel elle a agi.

---

## 7. Fonctionnalités

### Pages

| Page | Adresse | Profils |
|---|---|---|
| Aujourd’hui (cockpit) | `/` | tous |
| Emploi du temps | `/emploi-du-temps` | tous |
| Appel d’une séance | `/seances/:id/appel` | A2 (depuis l’EDT) |
| Scan du QR | `/scan` | A1 |
| Mes absences | `/mes-absences` | A1 |
| Justificatifs | `/justificatifs` | N1 (N2, N3 en lecture) ; l’étudiant dépose depuis « Mes absences » |
| Ressources | `/ressources` | A1, A2, N1, N2, N3 |
| EMD | `/emd` | A1, A2, N1, N2, N3 |
| Absences des enseignants | `/absences-enseignants` | A2, N1, N2, N3 |
| Étudiants endettés / Mes dettes | `/dettes` | A1, N1, N2, N3 |
| Vœux et affectation | `/voeux` | A2, N1, N2, N3 |
| Charges des enseignants | `/charges` | N1, N2, N3 |
| Statistiques | `/statistiques` | N1, N2, N3 |
| Éditions PDF | `/editions` | tous |
| Calendrier universitaire | `/calendrier` (saisi dans `/parametres` par N3) | A1, A2, A3 |
| Paramètres | `/parametres` | N1, N2, N3 |
| Délégations | `/delegations` | N1 |
| Journal d’audit | `/audit` | N1, N2, N3 |
| Profil académique | `/profil-academique` | A1, A2, N1–N3 |

### M1 — Emploi du temps
- **Saisie et conflits (E-01 → E-03)** : brouillons N1, détection serveur des conflits enseignant /
  salle / groupe / section (409 avec propositions de créneaux libres), salles indisponibles refusées
  (R13), type de salle respecté (RG-07).
- **Vues par rôle (E-04, E-05)** : brouillons visibles du seul N1, bascule semaine / semestre.
- **Publication (E-06)** : verrouillage, notifications, historique horodaté.
- **Export** : fichier `.ics` (Google Agenda, Outlook) et impression PDF de la semaine ou du semestre.
- **Rattrapages (E-08)** : signalement, proposition, validation N1 avec contrôles complets.
- **Déplacement d’une séance publiée** par glisser-déposer, avec contrôles et notifications.
- **Formats de séance avancés (E-11)** :
  - TP de 3 h sur deux créneaux consécutifs (jamais à cheval sur la pause) ;
  - séances « une semaine sur deux » (semaine A ou B) ;
  - sous-groupes de TP A et B : chaque moitié du groupe a sa séance, sans conflit entre elles ;
  - **alternance A/B** : l’enseignant a le TP chaque semaine, le sous-groupe A en semaine A et le B en
    semaine B. Chaque étudiant ne voit et n’imprime que les semaines de sa moitié ; l’appel et le QR
    ne concernent que la moitié de la semaine.
- **Reconduction d’un semestre (E-13)** : la semaine type du semestre précédent est recopiée en
  brouillons, en gardant les formats (hebdomadaire, une semaine sur deux, sous-groupes, TP de 3 h).
- **Import CSV (E-14)** : modèle téléchargeable, colonnes `recurrence` (`hebdomadaire`, `quinzaine`,
  `ponctuelle`) et `sous_groupe` ; rapport ligne par ligne (créée, conflit, erreur).

### M2 — Présences et absences
- **Appel (P-01, P-02)** : liste pré-remplie ou QR Code tournant signé (voir [docs/QR.md](docs/QR.md)),
  validation par l’enseignant, scan refusé hors groupe ou expiré, une seule présence par étudiant.
- **Liste d’appel papier de secours (P-09)** : PDF imprimable avec cases à cocher et signatures.
- **Justificatifs (P-03)** : dépôt par l’étudiant (2 Mo max, photos compressées dans le navigateur),
  validation ou refus motivé par N1, **revue rapide** (aperçu à gauche, décision à droite,
  raccourcis ← → A R Entrée).
- **Seuils (P-04, P-05)** : taux d’absence calculé automatiquement, préavis puis alerte à l’étudiant
  et au N1 ; seuil réglable par module ; les CM comptent ou non selon le réglage du module.
- **Rapports (P-06)** : assiduité par groupe en CSV et PV imprimable.
- **Exclusions (P-07, P-08)** : instruction N1 → décision N2 avec QR de vérification, transmission
  idempotente à PROGRES (simulé).

### M3 — Ressources pédagogiques
- Dépôt multi-formats (25 Mo max) par glisser-déposer, arborescence **Spécialité → Niveau → Module**,
  historique des versions.
- Accès contrôlé côté serveur, y compris par lien direct ; aperçu intégré (PDF, images, vidéo, texte)
  sans jamais exposer d’URL publique du stockage.
- Favoris, récents, recherche, filtres, tri ; compteur de téléchargements et statistiques par module.

### EMD (examens)
- Contrôle des conflits surveillant / salle / section / capacité / calendrier, **au plus 2 EMD par jour
  et par section** (E-12).
- Désignation automatique des surveillants libres, répartition des étudiants par salle
  (ordre alphabétique, au prorata des capacités) et **listes d’émargement PDF par salle**.
- Publication, annulation et envoi des convocations aux surveillants.

### Absences des enseignants
- **Détection automatique** d’une séance sans appel 15 min après son début (RG-14), déclaration,
  régularisation, décision N1, remplacement contrôlé ou rattrapage, tableau de bord.
- **Synthèse mensuelle (AE-08)** envoyée automatiquement aux doyens (N1 : département, N2 : faculté,
  N3 : université).

### Vœux, affectation et charges
- Campagne de vœux du département, relance automatique deux jours avant la clôture, proposition
  d’affectation automatique, vacataires, heures complémentaires, validation (V-01 → V-06).
- **Récapitulatif des charges (V-08)** par enseignant et par matière, mêmes totaux que l’écran.

### Paramètres et calendrier
- Grille horaire normale (avec pause) et grille Ramadan, pondérations CM/TD/TP, charge de référence par
  grade, seuil d’absences (5 par défaut).
- Calendrier universitaire (N3) : jours fériés et vacances exclus des séances, bascule automatique sur la
  grille Ramadan.
- Attribution des salles aux départements par le doyen.
- Étudiants endettés (RG-21) : séances du module en dette ajoutées à l’EDT et à la liste d’appel.

### Communication
- **Notifications** dans l’application, dans le navigateur (Web Push) et par e-mail ; chaque
  utilisateur choisit ses canaux (N-04, menu du compte).
- **E-mails aux enseignants** (boutons verts « Envoyer aux enseignants » sur l’EDT, « Envoyer aux
  surveillants » sur les EMD, « Relancer les enseignants sans ressources ») : après chaque publication,
  une fenêtre propose d’envoyer ou non ; aperçu du message par enseignant, choix des destinataires,
  une relance d’un type par enseignant et par jour.
- Les listes (séances de la semaine, surveillances, modules, charges) arrivent dans l’e-mail sous forme
  de **tableau**, séances annulées barrées. Modèle EmailJS : [docs/EMAIL.md](docs/EMAIL.md).

### Aujourd’hui, copilote et confort
- **Cockpit « Aujourd’hui »** selon le rôle : séance en cours ou prochaine avec compte à rebours,
  « À traiter », « Radar » (modules en préavis, séances à clôturer, étudiants au-delà du seuil),
  indicateurs repliables.
- **Copilote pédagogique** (barre supérieure) : questions en français ou en anglais comprises
  localement, **sans IA externe** ; il lit les données avec les droits de l’utilisateur, en lecture
  seule, et renvoie vers la bonne page pour toute modification.
- **Éditions PDF** : EDT de groupe (D-01), EDT enseignant (D-02), occupation des salles (D-03),
  planning des EMD et convocations (D-04), état des charges (D-05).
- **Liens profonds** : `/justificatifs?review=1`, `/justificatifs?tab=0..3`, `/emploi-du-temps#rattrapages`.
- **Journal d’audit** horodaté de toutes les actions sensibles.
- **Mode dégradé** : panne simulée de R13 / PROGRES signalée clairement.
- **Trilingue** : français, anglais, arabe (de droite à gauche).

---

## 8. Sécurité

- **Authentification** : jeton Supabase vérifié par le serveur à chaque requête ; rôle et périmètre lus
  dans `app_metadata` (non modifiables par l’utilisateur).
- **Autorisation** : contrôle des droits dans chaque service, puis politiques RLS dans la base.
- **Fichiers** : buckets privés, liens signés de 2 minutes, délivrés seulement après contrôle ; un
  justificatif n’est visible que de l’étudiant et de son chef de département.
- **QR Code d’appel** : jeton signé HMAC-SHA256, valable 20 s, lié à la séance ; seul un étudiant inscrit
  au groupe (ou au sous-groupe) peut scanner, une seule fois.
- **En-têtes HTTP** (`server/security.ts`) : Content-Security-Policy sans script externe,
  `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (caméra réservée au site),
  HSTS derrière HTTPS.
- **Limitation des requêtes** comptée par utilisateur (empreinte du jeton), sinon par IP, pour ne pas
  bloquer un amphi derrière une même adresse : 1000 requêtes et 300 écritures par 5 min, 15 scans QR
  par minute ; réponse 429 avec `Retry-After`.
- **CORS en liste blanche** : le site lui-même, `APP_ORIGIN`, `APP_PUBLIC_URL` et le réseau local
  (`APP_ALLOW_LAN=false` en production).
- **Données envoyées dans les e-mails** échappées côté serveur.
- **Secrets** : `.env` jamais versionné ; la clé secrète Supabase n’est jamais envoyée au navigateur.

---

## 9. Certificat de paternité du code

Le projet porte un certificat qui prouve qui l’a écrit et dans quel état exact était le code :

- `docs/authorship/manifest.sha256` : empreinte SHA-256 de chaque fichier ;
- `docs/authorship/CERTIFICATE.md` et `certificate.html` (imprimable) : auteurs, date, empreinte globale
  du code et identifiant du certificat ;
- une copie encodée est intégrée à l’application : dans la console du navigateur (F12), taper
  **`show-cert`** sur n’importe quelle page affiche le certificat.

```bash
npm run certificate          # régénérer après des modifications
npm run certificate:verify   # liste les fichiers modifiés depuis le certificat
```

Modifier un seul octet d’un seul fichier change l’empreinte globale. Pour une preuve d’antériorité,
déposer l’empreinte auprès d’un tiers daté (horodatage OpenTimestamps, courriel, dépôt git distant).

---

## 10. Tests et qualité

```bash
npm run typecheck
npm test
```

**112 tests** couvrent notamment : conflits d’emploi du temps et sous-groupes, TP de 3 h, alternance et
reconduction, contrôle des droits (RBAC) et délégations, jetons QR, seuils et règles LMD, EMD
(conflits, limite par jour, répartition par salle), import CSV, copilote, notifications et e-mails
(tableaux, échappement), quotas, en-têtes de sécurité et CORS.

---

## 11. Documentation complémentaire

| Document | Contenu |
|---|---|
| [docs/DEMO.md](docs/DEMO.md) | Scénario de démonstration de 7 minutes |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | Modèle de données et migrations |
| [docs/QR.md](docs/QR.md) | Fonctionnement de l’appel par QR Code |
| [docs/EMAIL.md](docs/EMAIL.md) | E-mails : événements, configuration et modèle EmailJS |
| [docs/authorship/CERTIFICATE.md](docs/authorship/CERTIFICATE.md) | Certificat de paternité du code |
| [cahier_de_charge.md](cahier_de_charge.md) | Cahier des charges du hackathon |
| `/api/docs` | Documentation interactive de l’API (Swagger) |
