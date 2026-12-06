# Appel QR — dispositif retenu

Décision de démonstration : **QR + validation enseignant**. La fenêtre de scan de **± 15 minutes** autour du créneau est optionnelle : elle n’est appliquée que si `QR_ENFORCE_WINDOW=true`. Par défaut (mode démo), le QR peut être affiché et scanné à tout moment pour une séance `publiee` ou `rattrapage` non annulée.

## Parcours

1. L’enseignant ouvre la séance et clique **Afficher le QR de la séance**.
2. Le serveur signe un jeton court (HMAC SHA-256, 90 s) lié à la séance. Le QR encode une URL `/scan?token=…` ; il ne contient aucun nom.
3. L’étudiant scanne avec son téléphone, se connecte avec son compte Supabase, puis clique **Envoyer ma présence**.
4. Le serveur vérifie :
   - la signature et l’expiration du jeton ;
   - la séance publiée et non clôturée ;
   - l’appartenance de l’étudiant au **groupe exact de la séance**, y compris pour un CM ;
   - la fenêtre de scan (début − 15 min, fin + 15 min) uniquement si `QR_ENFORCE_WINDOW=true`.
5. Une demande est créée dans `presences/{seanceId}_{uid}` avec `mode: "qr"`, `statut: "present"` et `validation: "en_attente"`.
6. L’enseignant voit les demandes en temps réel dans la liste d’appel et clique **Valider** ou **Refuser**.
7. La clôture est refusée tant qu’une demande valide est en attente. Une validation passe la présence à `validee` ; un refus la passe à `absent`. Les demandes hors groupe sont supprimées à la clôture pour ne pas la bloquer.
8. L’étudiant voit le résultat en direct sur la page de scan et reçoit une notification.

> Le CM reste affiché au niveau de la section dans l’emploi du temps, mais son appel et son QR sont limités au groupe associé à la séance. Un étudiant d’un groupe voisin de la même section est refusé.

## Anti-fraude

- **Aucun champ nom** : l’identité vient exclusivement du jeton Supabase du compte connecté.
- **Un seul document par étudiant et par séance** : l’ID déterministe `{seanceId}_{uid}` rend le rescan idempotent ; deux scans ne créent pas deux présences.
- **QR partagé insuffisant** : même si une capture d’écran circule, l’enseignant doit valider chaque demande. C’est la protection principale retenue.
- **Jeton tournant** : l’URL est renouvelée toutes les 25 s côté interface ; le jeton expire après 90 s. Une capture ancienne ne fonctionne plus.
- **Contrôle serveur** : le groupe, la séance, l’état de l’appel et (si activée) la fenêtre sont vérifiés côté Express, pas seulement dans l’interface.
- **Clôture bloquée** si des demandes restent en attente.
- **Limite honnête** : le partage de mot de passe / de compte reste possible. Une protection forte exigerait MFA, attestation d’appareil ou contrôle visuel systématique.

## API

```http
GET /api/sessions/{id}/qr/token
Authorization: Bearer <enseignant titulaire>
→ 200 { token, expiresAt, scanUrl, dataUrl, ttlSeconds, windowMinutes }

POST /api/qr/scan
Authorization: Bearer <étudiant>
{ "token": "..." }
→ 201 { presence, session, duplicate: false }
→ 200 { presence, session, duplicate: true }   # rescan idempotent

POST /api/sessions/{id}/qr/validate
Authorization: Bearer <enseignant titulaire>
{ "etudiantId": "...", "decision": "validee" | "refusee" }
→ 200 presence mise à jour
```

## Configuration

```bash
QR_SECRET=une-valeur-longue-et-aléatoire
QR_TOKEN_TTL_SECONDS=90
QR_SCAN_WINDOW_MINUTES=15
QR_ENFORCE_WINDOW=false   # true en production pour n'autoriser que le créneau
APP_PUBLIC_URL=http://localhost:5173
```

`APP_PUBLIC_URL` est **optionnelle**. Si elle vaut `localhost` (ou est vide), l’API encode automatiquement l’**IPv4 LAN** du serveur en conservant le port du frontend (`5173` par défaut). Le téléphone doit être sur le même réseau Wi-Fi.

Pour forcer une adresse précise (plusieurs cartes réseau, port différent, domaine) :

```bash
APP_PUBLIC_URL=http://192.168.1.20:5173 npm run dev
```

En déploiement distant, utiliser la même variable avec l’URL publique réelle. Vite écoute déjà sur `0.0.0.0` (`host: true`). Utiliser un `QR_SECRET` long et aléatoire, jamais la valeur de démonstration.

## Démonstration sans téléphone

Ouvrir un deuxième navigateur ou une fenêtre privée, se connecter avec `etudiant.a@demo.local`, puis ouvrir le lien de scan copié depuis la boîte QR de l’enseignant. La validation doit être faite dans le navigateur de l’enseignant.

## Hors périmètre

- scan hors ligne ;
- MFA / attestation d’appareil ;
- géolocalisation ;
- QR imprimé permanent.
