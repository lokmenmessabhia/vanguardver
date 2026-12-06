# Démonstration — 7 minutes (Supabase)

## Préparation

```bash
npm install
npm run seed:reset
npm run dev
```

Ouvrir **http://localhost:5173** et **http://localhost:4000/api/docs** (Swagger).
Mot de passe de tous les comptes : **`Demo123!`**.

## Scénario (7 min)

1. **N1 (`n1@demo.local`) — Conflits, R13 et publication W1**
   - Emploi du temps → **Nouvelle séance** → créer sur le créneau de démo → **3 conflits** bloqués.
   - Tester la salle `MAINT-1` → refusée par le mock R13.
   - Créer une séance valide (ex. G2, M2, Dr. Leila Mansouri, B201, demain) → **Publier** → passage en `publiee`, verrouillage, timeline W1 mise à jour, export `.ics` / PDF.
2. **Enseignant (`enseignant@demo.local`) — Appel QR & Web + Rattrapage W4**
   - Ouvrir la séance du jour → **Faire l’appel** → **Afficher le QR**.
   - Le QR est disponible pour toute séance publiée ou rattrapage, même hors créneau (mode démo). Si la séance du jour a été annulée lors d’une démo précédente, ouvrir la séance de rattrapage ou relancer `npm run seed`.
   - Étudiant A (`etudiant.a@demo.local`) ouvre le lien de scan → **Envoyer ma présence** → validation temps réel côté enseignant.
   - Mettre Sara (`etudiant.b@demo.local`) absente → **Clôturer**.
   - Optionnel : cliquer **Rattrapage** sur une séance publiée et montrer la validation N1 (W4).
3. **Étudiant B (`etudiant.b@demo.local`) & N1 — Justificatif W2, Seuil P-05, Exclusion W3**
   - **Mes absences** : alerte de seuil (33 % > 30 %), timeline W2 → **Déposer un justificatif**.
   - **N1 (`n1@demo.local`)** : **Justificatifs & Assiduité** → Accepter ou Refuser → notification + recalcul.
   - Montrer les onglets **Seuils configurables**, **Rapport d’assiduité (CSV / PROGRES)** et **Exclusions W3** (proposition N1 → confirmation N2 `doyen@demo.local` avec QR officiel).
4. **Ressources M3 & RBAC**
   - `enseignant@demo.local` → déposer une ressource sur M1 pour le groupe G1 → elle reste immédiatement visible pour l’enseignant, avec arborescence Spécialité → Niveau → Module et versions.
   - `etudiant.autre@demo.local` (G2) → M1 absent de l’arborescence ; test direct `RESS-M2-TD-G1` → **403**.
   - `etudiant.a@demo.local` (G1) → téléchargement autorisé.
5. **Supervision, Traçabilité & Résilience**
   - `doyen@demo.local` (N2), `ats@demo.local` (A3), `rectorat@demo.local` (N3) : lecture seule + aucune note.
   - Onglet **Traçabilité & Résilience** (`/audit`) : journal horodaté + simulation de panne R13 / PROGRES en mode dégradé.
