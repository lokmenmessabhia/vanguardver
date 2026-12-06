## Cahier des charges Hackathon — R2 Pédagogie

D ec 3, 2026

Le défi : livrer en 48 h un module Pédagogie fonctionnel du Portail Universitaire Interactif (PUI) couvrant l'emploi du temps avec détection de conflits, les présences par QR Code et les ressources pédagogiques. Extrait du CDC PUI v6.0, section 6.

·

Samir

## 1. Contexte et objectif du défi

Le PUI est le guichet numérique unique de l'université : il dématérialise les processus et les fait valider sur plusieurs niveaux (Département N1 → Faculté N2 → Rectorat N3). La rubrique R2 Pédagogie couvre la vie pédagogique quotidienne des enseignants et des étudiants.

Objectif du hackathon : produire un prototype démontrable de bout en bout, utilisable par trois profils (étudiant, enseignant, chef de département), qui remplace les emplois du temps affichés, les feuilles de présence papier et l'envoi de cours par e-mail.

Principe non négociable. Les notes et résultats sont saisis exclusivement sur le système national PROGRES. Le module ne doit offrir aucune saisie ni modification de notes ; il peut seulement les afficher en lecture seule.

## Problèmes à résoudre :

- Conflits d'emploi du temps (enseignant, salle ou groupe pris deux fois sur le même créneau) découverts trop tard

- Feuilles de présence papier, longues à remplir et impossibles à exploiter pour le suivi d'assiduité

- Supports de cours dispersés, sans contrôle d'accès ni versionnement

## 2. Périmètre

Le MVP couvre trois modules : emploi du temps, présences et ressources. Les équipes qui le terminent peuvent attaquer les bonus, notés séparément.

| Module Statut Réf. CDC v6 M1 — Emploi du temps (saisie, conflits, vues, MVP obligatoire 6.1 publication) |
| --- |


| Module | Statut | Réf. CDC v6 |
| --- | --- | --- |
| M2 — Présences et absences (QR Code, | MVP obligatoire 6.3 |   |
| justificatifs, seuils) |   |   |
| M3 — Ressources pédagogiques (dépôt, accès par | MVP obligatoire 6.4 |   |
| module, versions) |   |   |
| M4 — Fiches de vœux enseignants et affectation | Bonus | 6.2 |
| des charges |   |   |
| M5 — Encadrement des mémoires et thèses | Bonus | 6.5 |
| M6 — CV académique et liste de publications | Bonus | 6.6, 6.7 |
| (import ORCID) |   |   |

Hors périmètre : saisie des notes (PROGRES uniquement), application mobile native, signature électronique qualifiée (PKI), paie des heures complémentaires, modules des autres rubriques (seule la vérification de disponibilité des salles R13 est simulée).

## 3. Acteurs et droits d'accès

Le prototype doit permettre de se connecter sous au moins quatre profils de démo (étudiant, enseignant, chef de département, doyen) et n'afficher que les actions autorisées pour chacun.

| Profil | Rôle dans R2 |
| --- | --- |
| A1 Étudiant | Consulte son emploi du temps et ses ressources, |
|   | dépose ses justificatifs d'absence, voit son taux |
|   | d'absentéisme |
| A2 Enseignant | Consulte ses cours, fait l'appel (web ou QR), |
|   | dépose ses ressources, signale une absence ou |
|   | propose un rattrapage |
| A3 Personnel ATS Consulte l'emploi du temps (support logistique) |   |
| N1 Département | Saisit, valide et publie l'EDT ; valide les justificatifs ; |
|   | propose une exclusion pour absentéisme |
| N2 Faculté | Supervise, confirme les exclusions pour |
|   | absentéisme |
| N3 Rectorat | Consultation globale et indicateurs |


Matrice à respecter (extrait RBAC du CDC v6 — complet, partiel ou lecture seule, aucun accès) :

| Module | A1 | A2 | A3 | N1 | N2 N3 N4 |
| --- | --- | --- | --- | --- | --- |
| Emploi du temps |   |   |   |   |   |
| Fiche de vœux enseignant |   |   |   |   |   |
| Présences / absences |   |   |   |   |   |
| Ressources pédagogiques |   |   |   |   |   |
| CV académique et publications |   |   |   |   |   |
| Encadrement mémoires / thèses |   |   |   |   |   |

Note : la matrice marque A1 sur « Présences » au sens de la saisie ; l'étudiant doit tout de même voir ses propres absences et déposer ses justificatifs (exigence P-03).

## 4. Exigences fonctionnelles

Chaque exigence MVP doit être démontrable devant le jury ; le critère d'acceptation sert de test.

## M1 — Emploi du temps

| ID | Exigence | Priorité Critère d'acceptation |
| --- | --- | --- |
| E-01 Saisie des séances par le |   | MVP Une séance créée apparaît dans les |
|   | département : module, type | vues concernées |
|   | (CM/TD/TP), groupe, enseignant, |   |
|   | salle, jour, créneau |   |
| E- | Détection automatique des | MVP L'enregistrement d'un conflit est |
| 02 | conflits enseignant, salle ou | bloqué avec un message précisant |
|   | groupe sur le même créneau | la ressource en conflit |
| E- | Vérification de disponibilité de la | MVP Une salle marquée « maintenance » |
| 03 | salle auprès du module R13 (API | dans le mock est refusée |
|   | simulée) |   |
| E- | Vues personnalisées : étudiant | MVP Chaque profil de démo voit |
| 04 | (son groupe), enseignant (ses | uniquement ce qui le concerne |
|   | cours), département (tout) |   |
| E- | Vues semaine et semestre | MVP Bascule entre les deux vues sans |
| 05 |   | rechargement complet |


| ID | Exigence | Priorité Critère d'acceptation |   |
| --- | --- | --- | --- |
| E- | Publication de l'EDT officiel avec | MVP | Après publication, toute |
| 06 | verrouillage après validation N1 |   | modification passe par une |
|   |   |   | demande de rattrapage ou de |
|   |   |   | remplacement |
| E- | Export PDF imprimable et iCal | Bonus | Le fichier .ics s'importe dans Google |
| 07 |   |   | Agenda ou Outlook |
| E- | Signalement d'absence enseignant | Bonus | Le rattrapage crée une séance sans |
| 08 | et proposition de remplacement ou |   | conflit et notifie étudiants et |
|   | rattrapage |   | enseignant |

## M2 — Présences et absences

| ID | Exigence | Priorité Critère d'acceptation |
| --- | --- | --- |
| P-01 Appel par l'enseignant depuis |   | MVP La liste est pré-remplie avec les |
|   | l'interface web (liste du groupe, | inscrits du groupe de la séance |
|   | case présent/absent) |   |
| P- | Appel par QR Code : l'enseignant | MVP Un code expiré ou scanné hors du |
| 02 | affiche un code à durée limitée, | groupe est refusé |
|   | l'étudiant le scanne depuis son |   |
|   | téléphone (web responsive) |   |
| P- | Dépôt d'un justificatif par l'étudiant | MVP Le statut de l'absence change et |
| 03 | et validation (justifiée / injustifiée) | l'étudiant est notifié |
|   | par N1 |   |
| P- | Calcul automatique du taux | MVP Le taux affiché correspond au |
| 04 | d'absentéisme par étudiant et par | calcul manuel sur le jeu de données |
|   | module |   |
| P- | Alerte de dépassement de seuil | MVP L'alerte part dès la séance qui fait |
| 05 | (seuil configurable) à l'étudiant et | franchir le seuil |
|   | au département |   |
| P- | Rapport d'assiduité par groupe pour | Bonus Export PDF ou CSV d'un groupe |
| 06 | le jury de délibération |   |
| P- | Exclusion de l'examen pour | Bonus Voir workflow W3 |
| 07 | absentéisme : workflow N1 → N2 |   |
|   | avec notification officielle |   |


| ID | Exigence | Priorité Critère d'acceptation |   |
| --- | --- | --- | --- |
| P- | Transmission des absences | Bonus | Le mock reçoit un message unique |
| 08 | finalisées vers PROGRES (API |   | par absence, sans doublon en cas |
|   | simulée) |   | de nouvel essai |

## M3 — Ressources pédagogiques

| ID | Exigence | Priorité Critère d'acceptation |
| --- | --- | --- |
| R-01 Dépôt de ressources : cours (PDF, |   | MVP Upload avec contrôle de format et |
|   | PPT, vidéo), TD, annales, | de taille |
|   | bibliographies |   |
| R- | Organisation par spécialité, niveau et | MVP Navigation arborescente |
| 02 | module | fonctionnelle |
| R- | Accès réservé aux étudiants inscrits | MVP Un étudiant d'un autre groupe |
| 03 | au module | reçoit un refus, y compris par lien |
|   |   | direct |
| R- | Versionnement : nouvelle version | MVP L'historique des versions est |
| 04 | sans perte des précédentes | consultable |
| R- | Statistiques de consultation | Bonus Compteur visible côté enseignant |
| 05 | (téléchargements, taux de |   |
|   | visualisation) |   |
| R- | Forum de questions/réponses par | Bonus Fil de discussion enseignant- |
| 06 | module | étudiants |

## Modules bonus

| ID | Exigence | Réf. |
| --- | --- | --- |
| B-01 Campagne de vœux : ouverture par le |   | 6.2 |
|   | département, formulaire (matières, niveaux, |   |
|   | CM/TD/TP, créneaux préférés, contraintes), taux |   |
|   | de soumission en temps réel |   |
| B-02 Affectation des charges optimisée selon vœux et |   | 6.2 |
|   | besoins, tableau récapitulatif, calcul des heures |   |
|   | complémentaires |   |


| ID | Exigence | Réf. |
| --- | --- | --- |
| B-03 Suivi des mémoires encadrés par jalons : sujet, |   | 6.5 |
|   | validation, rédaction, pré-soutenance, dépôt final |   |
| B-04 CV académique structuré (grade, formation, |   | 6.6 |
|   | enseignement, recherche, encadrements) et |   |
|   | export PDF institutionnel |   |
| B-05 Import des publications via ORCID, détection des |   | 6.7 |
|   | doublons, liste formatée APA 7 / IEEE |   |

## 5. Workflows à implémenter

Chaque workflow affiche une timeline (étapes franchies, étape en cours, étapes à venir) et horodate chaque action pour la traçabilité.

## W1 — Publication de l'emploi du temps (MVP)

- 1. N1 saisit les séances du semestre ; le système bloque les conflits (E-02) et interroge R13 (E-03).

- 2. N1 valide l'EDT complet ; il passe au statut « Publié » et se verrouille.

- 3. Étudiants et enseignants concernés reçoivent une notification et voient leur vue personnalisée.

## W2 — Justification d'une absence (MVP)

- 1. L'enseignant fait l'appel (web ou QR) ; l'absence est enregistrée « non justifiée ».

- 2. L'étudiant dépose un justificatif (PDF ou photo) ; accusé de réception horodaté.

- 3. N1 accepte ou refuse avec motif ; l'étudiant est notifié et le taux d'absentéisme est recalculé.

## W3 — Exclusion de l'examen pour absentéisme (bonus)

- 1. Le seuil est dépassé : alerte automatique à l'étudiant et au département.

- 2. N1 instruit et propose l'exclusion avec avis motivé.

- 3. N2 confirme ou rejette.

- 4. Décision officielle générée (PDF avec QR Code de vérification) et notifiée ; absences finalisées transmises au mock PROGRES.

## W4 — Rattrapage d'une séance (bonus)

- 1. L'enseignant signale son absence et propose un créneau.

- 2. Le système vérifie conflits et salle ; N1 confirme.

- 3. Étudiants et enseignant sont notifiés ; la séance apparaît dans l'EDT.


## 6. Modèle de données et intégrations

Le modèle ci-dessous est indicatif ; les équipes peuvent l'adapter en le justifiant.

| Entité | Attributs principaux |
| --- | --- |
| Utilisateur | id, nom, profil (A1/A2/A3/N1/N2/N3), département, |
|   | faculté |
| Groupe | id, spécialité, niveau, section, liste d'étudiants |
| Module | id, intitulé, niveau, volumes CM/TD/TP, seuil |
|   | d'absence |
| Salle | code, bâtiment, capacité, équipements, statut |
|   | (fourni par le mock R13) |
| Séance | id, module, type, groupe, enseignant, salle, jour, |
|   | créneau, semestre, statut (brouillon / publiée / |
|   | rattrapage) |
| Présence | séance, étudiant, statut (présent / absent), mode |
|   | (web / QR), horodatage |
| Justificatif absence, fichier, statut (en attente / accepté / |   |
|   | refusé), motif, validateur |
| Ressource id, module, type, version, fichier, auteur, date |   |

Intégrations : les systèmes externes sont simulés par des API mock fournies ou écrites par l'équipe.

| Système | Flux dans R2 | Attendu au hackathon |
| --- | --- | --- |
| PROGRES | Lecture des inscriptions et groupes ; | Mock REST : GET groupes/ |
|   | envoi des absences finalisées ; | étudiants, POST absences |
|   | résultats en lecture seule | idempotent |
| R13 Salles | Disponibilité d'une salle sur un | Mock REST : GET disponibilité |
|   | créneau |   |
| CEIL | Lien vers les ressources | Simple lien (bonus) |
|   | linguistiques |   |
| ORCID | Import des publications | API publique ORCID (bonus B-05) |
| Notifications E-mail et notification in-app |   | In-app obligatoire ; e-mail facultatif |


Jeu de données de démo attendu : 1 faculté, 2 départements, 3 groupes d'environ 30 étudiants, 8 enseignants, 6 modules, 10 salles dont 1 en maintenance.

## 7. Exigences non fonctionnelles et stack

Les exigences ci-dessous reprennent les cibles du CDC v6, ramenées à ce qui est vérifiable en démo.

| Thème | Exigence hackathon |
| --- | --- |
| Sécurité | Authentification obligatoire ; contrôle des droits |
|   | côté serveur (pas seulement masquage dans |
|   | l'interface) ; journal horodaté des actions de |
|   | validation |
| Responsive Utilisable dès 360 px de large, indispensable pour |   |
|   | le scan QR côté étudiant |
| Performance Premier affichage < 1,5 s ; recherche < 300 ms sur |   |
|   | le jeu de démo |
| Multilingue | Français obligatoire ; arabe (RTL) et anglais en |
|   | bonus |
| Accessibilité Navigation clavier et contrastes suffisants |   |
|   | (objectif WCAG 2.1 AA) |
| Ergonomie | Code couleur des statuts : vert validé, orange en |
|   | attente, rouge urgent ou en retard |
| Résilience | Si un mock externe ne répond pas, le module reste |
|   | utilisable en mode dégradé avec un message clair |

Stack de référence du PUI (conseillée, non imposée) : React / Next.js + TypeScript, Tailwind CSS, back-end Spring Boot ou Node.js, PostgreSQL, Keycloak pour le SSO. Une stack plus légère est acceptée si l'API reste documentée (OpenAPI). Le prototype HTML PUI v5 fourni peut servir de référence visuelle.

## 8. Livrables et évaluation

Le jury note sur 100 points ; un MVP incomplet plafonne la note fonctionnelle à la part réellement démontrée.

Livrables attendus à la fin du hackathon :

Dépôt Git avec README (installation en une commande, comptes de démo)


Application déployée ou lançable localement (Docker Compose recommandé)

Documentation d'API (OpenAPI / Swagger)

Schéma de la base de données

Démo live de 7 minutes suivant le scénario ci-dessous, puis 3 minutes de questions

Scénario de démo imposé : le chef de département crée une séance en conflit (refusée), la corrige et publie l'EDT ; l'enseignant fait l'appel par QR Code ; un étudiant absent dépose un justificatif, validé par N1 ; un second étudiant franchit le seuil d'absence et l'alerte part ; un étudiant d'un autre groupe tente d'ouvrir une ressource protégée (refus).

| Critère | Points |
| --- | --- |
| Couverture fonctionnelle du MVP (M1, M2, M3) | 35 |
| Respect des règles métier : conflits, droits RBAC, | 15 |
| aucune saisie de notes |   |
| Expérience utilisateur et responsive | 15 |
| Qualité technique : architecture, API, tests, code | 15 |
| Fonctionnalités bonus | 10 |
| Qualité de la démo et du pitch | 10 |
| Total | 100 |

Questions ouvertes pour les organisateurs : durée exacte du hackathon (48 h supposées), taille des équipes, fourniture ou non des API mock PROGRES et R13.
