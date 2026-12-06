# E-mails (EmailJS)

Certains événements méritent plus qu’une notification dans l’application : l’utilisateur doit agir
ou se déplacer, ou la décision est officielle. R2 Pédagogie envoie alors aussi un e-mail via
[EmailJS](https://www.emailjs.com), depuis le serveur.

| Événement | Destinataire | Pourquoi un e-mail |
|---|---|---|
| Convocation de surveillance d’EMD | chaque surveillant (un seul e-mail listant toutes ses surveillances : date, horaire, salle, épreuve, effectif), si le chef choisit d’envoyer après la publication | convocation : il doit être présent |
| EMD annulé | ses surveillants | éviter un déplacement inutile |
| Remplaçant désigné | le remplaçant | il doit assurer une séance qu’il n’attend pas |
| Séance publiée déplacée | l’enseignant de la séance | changement d’horaire ou de salle |
| Absence présumée (+15 min sans appel) | l’enseignant | il doit régulariser |
| Campagne de vœux ouverte, relance | les enseignants (relance : retardataires seulement) | action attendue avant une date limite |
| Affectation validée ou modifiée | chaque enseignant concerné | charge définitive (document de référence) |
| Relances du chef de département (EDT de la semaine, surveillances d’EMD, ressources manquantes) | les enseignants choisis dans l’aperçu | envoyées seulement si le chef clique sur « Envoyer » (fenêtre après publication ou boutons verts) |
| Seuil d’absences dépassé | l’étudiant | risque d’exclusion avant la délibération |
| Décision d’exclusion (N2) | l’étudiant | décision officielle |

Les notifications de routine (EDT publié, justificatif accepté, préavis…) restent dans l’application
et le navigateur, pour ne pas épuiser le quota EmailJS.

## Configuration

1. Créer un compte EmailJS, ajouter un **Email Service** (Gmail, Outlook…) et un **Email Template**.
2. *Account → Security* : cocher **Allow EmailJS API for non-browser applications** (l’envoi part du serveur).
3. Renseigner dans `.env` : `EMAILJS_SERVICE_ID`, `EMAILJS_TEMPLATE_ID`, `EMAILJS_PUBLIC_KEY`,
   `EMAILJS_PRIVATE_KEY` (recommandé, *Account → API keys*) et `APP_PUBLIC_URL`.
4. Démonstration : `EMAIL_REDIRECT_TO=votre.adresse@exemple.org` envoie tout vers une seule boîte ;
   le destinataire réel apparaît dans le message. Les comptes de démo (`@demo.local`) n’ont pas de
   vraie boîte mail.
5. Adresses : colonne `users.email` (migration 0019) ; à défaut, l’adresse du compte de connexion.

Sans configuration, rien n’échoue : chaque e-mail est seulement journalisé dans la console du serveur.

## Modèle (template) EmailJS

Dans EmailJS → *Email Templates* → *Create New Template* :

| Champ | Valeur |
|---|---|
| **Subject** | `{{subject}}` |
| **To Email** | `{{to_email}}` |
| **From Name** | `R2 Pédagogie — UBMA` |
| **Reply To** | (vide, ou l’adresse du département) |

Contenu : cliquer sur **Edit Content → Code Editor**, coller le HTML ci-dessous, puis *Save*.
`{{{details}}}` (triple accolade) insère le HTML préparé par le serveur : un **tableau** pour les
listes (séances de la semaine, surveillances d’EMD, modules sans ressource, charge validée, EMD annulé —
ligne annulée barrée, statut en rouge), sinon des lignes séparées par `<br>` ; tout texte issu des
données est échappé côté serveur (`server/mailFormat.ts`). Le bloc `{{#original_recipient}}`
n’apparaît qu’en mode test (`EMAIL_REDIRECT_TO`).

```html
<!DOCTYPE html>
<html lang="fr">
<body style="margin:0;padding:0;background:#F5F7F5;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F7F5;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border:1px solid #D6DED8;border-radius:8px;font-family:Arial,Helvetica,sans-serif;color:#111A14;">
          <!-- En-tête -->
          <tr>
            <td style="background:#082615;padding:18px 24px;border-radius:8px 8px 0 0;">
              <div style="color:#FFFFFF;font-size:16px;font-weight:bold;">PUI · R2 Pédagogie</div>
              <div style="color:#A8C3B1;font-size:12px;margin-top:2px;">Université Badji Mokhtar — Annaba</div>
            </td>
          </tr>

          {{#original_recipient}}
          <!-- Bandeau visible uniquement en mode test -->
          <tr>
            <td style="background:#FFFBEB;border-bottom:1px solid #F5D9A8;padding:10px 24px;font-size:12px;color:#B45309;">
              <strong>E-mail de test.</strong> Destinataire réel : {{original_recipient}}
            </td>
          </tr>
          {{/original_recipient}}

          <!-- Corps -->
          <tr>
            <td style="padding:24px;">
              <h1 style="font-size:20px;line-height:1.3;margin:0 0 16px;color:#0E3B24;">{{heading}}</h1>
              <p style="font-size:15px;line-height:1.6;margin:0 0 12px;">Bonjour {{to_name}},</p>
              <p style="font-size:15px;line-height:1.6;margin:0 0 16px;">{{message}}</p>

              {{#details}}
              <div style="margin:0 0 20px;font-size:14px;line-height:1.7;color:#3D4A42;">{{{details}}}</div>
              {{/details}}

              <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 4px;">
                <tr>
                  <td style="background:#007A2F;border-radius:8px;">
                    <a href="{{action_url}}" style="display:inline-block;padding:12px 20px;color:#FFFFFF;font-size:15px;font-weight:bold;text-decoration:none;">{{action_label}}</a>
                  </td>
                </tr>
              </table>
              <p style="font-size:12px;color:#68756C;margin:12px 0 0;">Si le bouton ne fonctionne pas : <a href="{{action_url}}" style="color:#026AA2;">{{action_url}}</a></p>
            </td>
          </tr>

          <!-- Pied -->
          <tr>
            <td style="border-top:1px solid #D6DED8;padding:14px 24px;font-size:12px;line-height:1.5;color:#68756C;">
              Message envoyé automatiquement par R2 Pédagogie. Merci de ne pas répondre à cet e-mail ;
              pour toute question, contactez votre chef de département.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
```

Variables envoyées par le serveur (`server/services/mailer.ts`) : `to_email`, `to_name`, `subject`,
`heading`, `message`, `details` (HTML : tableau ou lignes séparées par `<br>`), `action_url`, `action_label`,
`original_recipient` (vide hors mode test).
