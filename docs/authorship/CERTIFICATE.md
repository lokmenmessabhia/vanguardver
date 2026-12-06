# Certificat de paternité du code source

**Projet :** R2 Pédagogie — Plateforme de gestion pédagogique (PUI · UBMA)

**Auteurs :**
- Mebarki Rostoum
- Messabhia Lokmane
- Lamraoui Abdelbasset

| Élément | Valeur |
|---|---|
| Date de génération (UTC) | 2026-12-05T12:36:11.850Z |
| Fichiers couverts | 241 |
| Empreinte globale SHA-256 du code | `c75e386ce3030b1375a61d3f77aabb7da9891cec30e061d578ad16a07a54a9a4` |
| Identifiant du certificat (SHA-256) | `fc5be596e0fae869dd641597418a350755aa6a4071a766781170773a9bae1349` |
| Dernier commit git | `d3d631347eb99905cd4eb5eeed100c88c2b905ad` (plus des modifications non validées, incluses dans l’empreinte) |
| Premier commit git | `071b25eb2336aa885cbc07a266fd07787faf2598 2026-12-03T14:28:28+01:00` |

## Déclaration

Les personnes nommées ci-dessus déclarent être les auteurs du code source, de la conception et de
la documentation de ce projet, réalisés dans le cadre du hackathon. L’empreinte globale ci-dessus
identifie de façon unique l’état exact du code à la date indiquée : la modification d’un seul octet
d’un seul fichier produit une empreinte différente.

## Vérification

1. `docs/authorship/manifest.sha256` contient l’empreinte SHA-256 de chaque fichier
   (fins de ligne normalisées en LF).
2. L’empreinte globale est le SHA-256 de ce manifeste.
3. Pour comparer le code actuel au certificat :

```bash
npx tsx scripts/authorship-certificate.ts --verify
```

Pour une preuve d’antériorité opposable, déposez l’empreinte globale auprès d’un tiers daté
(horodatage OpenTimestamps, courriel à soi-même, dépôt git distant ou constat).
