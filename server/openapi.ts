const errorResponse = {
  description: 'Erreur',
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/Erreur' },
    },
  },
};

const pathId = (name = 'id', description = 'Identifiant de la ressource') => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'string' },
});

const jsonResponse = (description: string, schema?: Record<string, unknown>) => ({
  description,
  ...(schema
    ? { content: { 'application/json': { schema } } }
    : {}),
});

export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'API R2 Pédagogie — PUI',
    version: '0.2.0',
    description:
      'API du module R2 Pédagogie : emploi du temps, présences et ressources. ' +
      'Les notes restent exclusivement sur PROGRES : aucune route de notes n’est exposée. ' +
      'Les routes `/mock/*` simulent R13 et PROGRES pour la démonstration.',
  },
  servers: [{ url: '/api' }],
  tags: [
    { name: 'Santé', description: 'Disponibilité du service.' },
    { name: 'Profil', description: 'Utilisateur connecté et catalogue de référence.' },
    { name: 'Emploi du temps', description: 'Séances, conflits, publication et rattrapages (M1).' },
    { name: 'Présences', description: 'Appel web, QR tournant et dossiers de présence (M2).' },
    { name: 'Justificatifs', description: 'Dépôt et instruction des justificatifs (M2 / W2).' },
    { name: 'Ressources', description: 'Dépôt, versions, téléchargement et RBAC (M3).' },
    { name: 'Seuils', description: 'Configuration du seuil d’absentéisme par module (P-05).' },
    { name: 'Exclusions', description: 'Instruction N1 et décision N2 (W3 / P-07).' },
    { name: 'Vœux', description: 'Campagnes de vœux enseignants et soumissions (B-01).' },
    { name: 'CV', description: 'CV académique structuré et export PDF (B-04).' },
    { name: 'Affectations', description: 'Calcul des affectations de charges selon les vœux (B-02).' },
    { name: 'Mémoires', description: 'Suivi des mémoires encadrés par jalons (B-03).' },
    { name: 'Publications', description: 'Import ORCID et suivi des publications (B-05).' },
    { name: 'Audit', description: 'Journal d’audit horodaté.' },
    { name: 'Mocks', description: 'Simulations R13 / PROGRES et résilience.' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'Supabase JWT' },
    },
    schemas: {
      Erreur: {
        type: 'object',
        properties: {
          error: { type: 'string' },
          details: { type: 'object', additionalProperties: true },
        },
      },
      Conflit: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['enseignant', 'salle', 'section', 'groupe'] },
          message: { type: 'string' },
          seanceId: { type: 'string' },
          moduleIntitule: { type: 'string' },
          salleCode: { type: 'string' },
          creneau: { $ref: '#/components/schemas/Creneau' },
          jour: { type: 'string' },
        },
      },
      Creneau: {
        type: 'object',
        required: ['debut', 'fin'],
        properties: {
          debut: { type: 'string', example: '08:00' },
          fin: { type: 'string', example: '09:30' },
        },
      },
      SeanceInput: {
        type: 'object',
        required: [
          'moduleId',
          'type',
          'enseignantId',
          'salleCode',
          'jour',
          'creneau',
          'semestre',
        ],
        properties: {
          moduleId: { type: 'string', example: 'M1' },
          type: { type: 'string', enum: ['CM', 'TD', 'TP'] },
          groupeId: { type: 'string', example: 'G1' },
          sectionKey: { type: 'string' },
          enseignantId: { type: 'string', example: 'ENS-01' },
          salleCode: { type: 'string', example: 'A101' },
          jour: { type: 'string', example: '2026-12-06' },
          creneau: { $ref: '#/components/schemas/Creneau' },
          semestre: { type: 'string', example: '2026-S1' },
          recurrence: { type: 'string', enum: ['hebdomadaire', 'ponctuelle'] },
          weeks: { type: 'integer', minimum: 1, maximum: 24 },
          scope: { type: 'string', enum: ['single', 'series'] },
        },
      },
      Seance: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          moduleId: { type: 'string' },
          type: { type: 'string', enum: ['CM', 'TD', 'TP'] },
          groupeId: { type: 'string' },
          enseignantId: { type: 'string' },
          salleCode: { type: 'string' },
          jour: { type: 'string', example: '2026-12-03' },
          creneau: { $ref: '#/components/schemas/Creneau' },
          semestre: { type: 'string' },
          statut: {
            type: 'string',
            enum: ['brouillon', 'publiee', 'annulee', 'rattrapage'],
          },
          departement: { type: 'string' },
          faculte: { type: 'string' },
          moduleIntitule: { type: 'string' },
          groupeLibelle: { type: 'string' },
          enseignantNom: { type: 'string' },
          salleLibelle: { type: 'string' },
          replacesSeanceId: { type: 'string', nullable: true },
          appelClosAt: { type: 'string', format: 'date-time', nullable: true },
          publishedAt: { type: 'string', format: 'date-time', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      AttendanceRecord: {
        type: 'object',
        required: ['etudiantId', 'statut'],
        properties: {
          etudiantId: { type: 'string' },
          statut: { type: 'string', enum: ['present', 'absent'] },
        },
      },
      AttendanceInput: {
        type: 'object',
        required: ['records'],
        properties: {
          records: {
            type: 'array',
            minItems: 1,
            items: { $ref: '#/components/schemas/AttendanceRecord' },
          },
        },
      },
      JustificationDecision: {
        type: 'object',
        required: ['statut'],
        properties: {
          statut: { type: 'string', enum: ['accepte', 'refuse'] },
          motif: { type: 'string', maxLength: 1000 },
        },
      },
      ResourceMetadata: {
        type: 'object',
        required: ['moduleId', 'type'],
        properties: {
          moduleId: { type: 'string', example: 'M1' },
          type: {
            type: 'string',
            enum: ['cours', 'td', 'annales', 'bibliographie', 'video'],
          },
          intitule: { type: 'string', maxLength: 160 },
          audienceGroupeId: { type: 'string', description: 'Vide = tous les groupes du module.' },
          commentaire: { type: 'string', maxLength: 500 },
        },
      },
      Resource: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          moduleId: { type: 'string' },
          type: { type: 'string' },
          intitule: { type: 'string' },
          fichierNom: { type: 'string' },
          taille: { type: 'number' },
          mimeType: { type: 'string' },
          audienceGroupeId: { type: 'string', nullable: true },
          auteurId: { type: 'string' },
          auteurNom: { type: 'string' },
          departement: { type: 'string' },
          faculte: { type: 'string' },
          version: { type: 'number' },
          telechargements: { type: 'number' },
          versions: { type: 'array', items: { type: 'object' } },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      ThresholdInput: {
        type: 'object',
        required: ['seuilAbsence'],
        properties: {
          seuilAbsence: { type: 'number', minimum: 0.05, maximum: 0.8, example: 0.3 },
        },
      },
      RattrapageProposal: {
        type: 'object',
        required: ['jour', 'creneau', 'salleCode', 'motif'],
        properties: {
          jour: { type: 'string', example: '2026-12-10' },
          creneau: { $ref: '#/components/schemas/Creneau' },
          salleCode: { type: 'string', example: 'B201' },
          motif: { type: 'string', minLength: 3, maxLength: 500 },
        },
      },
      RattrapageDecision: {
        type: 'object',
        required: ['decision'],
        properties: {
          decision: { type: 'string', enum: ['confirmee', 'refusee'] },
          motif: { type: 'string', maxLength: 500 },
        },
      },
      ExclusionProposal: {
        type: 'object',
        required: ['etudiantId', 'moduleId', 'groupeId', 'avis'],
        properties: {
          etudiantId: { type: 'string' },
          moduleId: { type: 'string' },
          groupeId: { type: 'string' },
          avis: { type: 'string', minLength: 3, maxLength: 1000 },
        },
      },
      VoeuCampaign: {
        type: 'object',
        required: ['id', 'moduleId', 'ouvertPar', 'statut', 'createdAt'],
        properties: {
          id: { type: 'string' },
          moduleId: { type: 'string' },
          moduleIntitule: { type: 'string' },
          ouvertPar: { type: 'string' },
          statut: { type: 'string', enum: ['ouverte', 'closee'] },
          createdAt: { type: 'string', format: 'date-time' },
          closedAt: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      VoeuSubmission: {
        type: 'object',
        required: ['campagneId', 'moduleId', 'niveau', 'typeCours'],
        properties: {
          campagneId: { type: 'string' },
          enseignantId: { type: 'string' },
          moduleId: { type: 'string' },
          niveau: { type: 'string' },
          typeCours: { type: 'string', enum: ['CM', 'TD', 'TP'] },
          creneaux: { type: 'array', items: { $ref: '#/components/schemas/Creneau' } },
          contraintes: { type: 'string', maxLength: 1000 },
        },
      },
      VoeuStats: {
        type: 'object',
        required: ['campagneId', 'moduleId', 'statut', 'expectedTeachers', 'submitted', 'taux'],
        properties: {
          campagneId: { type: 'string' },
          moduleId: { type: 'string' },
          moduleIntitule: { type: 'string' },
          statut: { type: 'string', enum: ['ouverte', 'closee'] },
          expectedTeachers: { type: 'integer', minimum: 0 },
          submitted: { type: 'integer', minimum: 0 },
          taux: { type: 'number', minimum: 0, maximum: 1 },
        },
      },
      Memoire: {
        type: 'object',
        required: ['id', 'encadrantId', 'etudiantId', 'sujet', 'statut', 'createdAt', 'updatedAt'],
        properties: {
          id: { type: 'string' },
          encadrantId: { type: 'string' },
          etudiantId: { type: 'string' },
          moduleId: { type: 'string' },
          sujet: { type: 'string', maxLength: 2000 },
          statut: { type: 'string', enum: ['sujet_propense', 'sujet_valide', 'redaction', 'presoutenance', 'depot'] },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      Publication: {
        type: 'object',
        required: ['id', 'userId', 'source', 'titre', 'auteurs', 'statut', 'createdAt', 'updatedAt'],
        properties: {
          id: { type: 'string' },
          userId: { type: 'string' },
          source: { type: 'string', enum: ['ORCID', 'manuel'] },
          orcid: { type: 'string' },
          doi: { type: 'string' },
          titre: { type: 'string' },
          auteurs: { type: 'array', items: { type: 'string' } },
          statut: { type: 'string', enum: ['importee', 'doublon'] },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      Cv: {
        type: 'object',
        required: ['id', 'userId', 'grade', 'formation', 'enseignement', 'recherche', 'encadrements', 'createdAt', 'updatedAt'],
        properties: {
          id: { type: 'string' },
          userId: { type: 'string' },
          grade: { type: 'string', maxLength: 255 },
          formation: { type: 'string', maxLength: 1000 },
          enseignement: { type: 'string', maxLength: 4000 },
          recherche: { type: 'string', maxLength: 4000 },
          encadrements: { type: 'string', maxLength: 4000 },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      CvUpsert: {
        type: 'object',
        required: ['grade', 'formation', 'enseignement', 'recherche', 'encadrements'],
        properties: {
          userId: { type: 'string', description: 'Vide ou identifiant du enseignant (A2 : auto).' },
          grade: { type: 'string', maxLength: 255 },
          formation: { type: 'string', maxLength: 1000 },
          enseignement: { type: 'string', maxLength: 4000 },
          recherche: { type: 'string', maxLength: 4000 },
          encadrements: { type: 'string', maxLength: 4000 },
        },
      },
      AffectationEntry: {
        type: 'object',
        required: ['moduleId', 'moduleIntitule', 'niveau', 'typeCours', 'heures', 'enseignants'],
        properties: {
          moduleId: { type: 'string' },
          moduleIntitule: { type: 'string' },
          niveau: { type: 'string' },
          typeCours: { type: 'string', enum: ['CM', 'TD', 'TP'] },
          heures: { type: 'integer', minimum: 0 },
          enseignants: {
            type: 'array',
            items: {
              type: 'object',
              required: ['enseignantId', 'enseignantNom', 'statut'],
              properties: {
                enseignantId: { type: 'string' },
                enseignantNom: { type: 'string' },
                statut: { type: 'string' },
                voeuId: { type: 'string' },
              },
            },
          },
        },
      },
      ModuleAffectation: {
        type: 'object',
        required: ['moduleId', 'moduleIntitule', 'niveau', 'volumes', 'recap', 'heuresComplementaires'],
        properties: {
          moduleId: { type: 'string' },
          moduleIntitule: { type: 'string' },
          niveau: { type: 'string' },
          volumes: {
            type: 'object',
            required: ['cm', 'td', 'tp'],
            properties: { cm: { type: 'integer' }, td: { type: 'integer' }, tp: { type: 'integer' } },
          },
          recap: { type: 'array', items: { $ref: '#/components/schemas/AffectationEntry' } },
          heuresComplementaires: {
            type: 'array',
            items: {
              type: 'object',
              required: ['enseignantId', 'enseignantNom', 'heuresComplementaires'],
              properties: {
                enseignantId: { type: 'string' },
                enseignantNom: { type: 'string' },
                heuresComplementaires: { type: 'number', minimum: 0 },
              },
            },
          },
        },
      },
      ExclusionDecision: {
        type: 'object',
        required: ['decision', 'motif'],
        properties: {
          decision: { type: 'string', enum: ['confirmee', 'rejetee'] },
          motif: { type: 'string', minLength: 3, maxLength: 1000 },
        },
      },
      ResilienceUpdate: {
        type: 'object',
        properties: {
          r13Degraded: { type: 'boolean' },
          progresDegraded: { type: 'boolean' },
        },
      },
      QrToken: {
        type: 'object',
        properties: {
          token: { type: 'string' },
          expiresAt: { type: 'string', format: 'date-time' },
          scanUrl: { type: 'string', format: 'uri' },
          dataUrl: { type: 'string', description: 'Image PNG en data-URL.' },
          ttlSeconds: { type: 'integer' },
          windowMinutes: { type: 'integer' },
        },
      },
      QrScanInput: {
        type: 'object',
        required: ['token'],
        properties: { token: { type: 'string', minLength: 20 } },
      },
      QrValidation: {
        type: 'object',
        required: ['etudiantId', 'decision'],
        properties: {
          etudiantId: { type: 'string' },
          decision: { type: 'string', enum: ['validee', 'refusee'] },
        },
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/health': {
      get: {
        tags: ['Santé'],
        summary: 'État du service',
        security: [],
        responses: { '200': jsonResponse('Service disponible') },
      },
    },

    // ----- Profil & catalogue -----
    '/me': {
      get: {
        tags: ['Profil'],
        summary: 'Profil et claims de l’utilisateur connecté',
        responses: { '200': jsonResponse('Profil et claims'), '401': errorResponse },
      },
    },
    '/catalog': {
      get: {
        tags: ['Profil'],
        summary: 'Modules, groupes, enseignants et salles visibles pour le rôle',
        responses: { '200': jsonResponse('Catalogue filtré selon le rôle') },
      },
    },

    // ----- Emploi du temps -----
    '/sessions': {
      get: {
        tags: ['Emploi du temps'],
        summary: 'Séances visibles par l’utilisateur',
        parameters: [
          {
            name: 'semestre',
            in: 'query',
            required: false,
            schema: { type: 'string', example: '2026-S1' },
          },
        ],
        responses: { '200': jsonResponse('Liste des séances', { type: 'array', items: { $ref: '#/components/schemas/Seance' } }) },
      },
      post: {
        tags: ['Emploi du temps'],
        summary: 'Créer une séance en brouillon (N1)',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/SeanceInput' } } },
        },
        responses: {
          '201': jsonResponse('Séance créée', { $ref: '#/components/schemas/Seance' }),
          '403': { ...errorResponse, description: 'Rôle ou département non autorisé' },
          '409': {
            description: 'Conflit enseignant, salle ou groupe (ou salle en maintenance)',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    error: { type: 'string' },
                    details: {
                      type: 'object',
                      properties: {
                        conflicts: { type: 'array', items: { $ref: '#/components/schemas/Conflit' } },
                      },
                    },
                  },
                },
              },
            },
          },
          '422': errorResponse,
        },
      },
    },
    '/sessions/{id}': {
      patch: {
        tags: ['Emploi du temps'],
        summary: 'Modifier une séance en brouillon (N1)',
        parameters: [pathId('id', 'Identifiant de la séance')],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/SeanceInput' } } },
        },
        responses: {
          '200': jsonResponse('Séance mise à jour', { $ref: '#/components/schemas/Seance' }),
          '403': errorResponse,
          '409': { ...errorResponse, description: 'Séance publiée/verrouillée ou créneau en conflit' },
          '422': errorResponse,
        },
      },
      delete: {
        tags: ['Emploi du temps'],
        summary: 'Supprimer une séance ou série en brouillon (N1)',
        parameters: [
          pathId('id', 'Identifiant de la séance'),
          {
            name: 'scope',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['single', 'series'], default: 'single' },
          },
        ],
        responses: {
          '200': jsonResponse('Brouillon supprimé'),
          '403': errorResponse,
          '409': { ...errorResponse, description: 'Séance déjà publiée' },
        },
      },
    },
    '/timetable/publish': {
      post: {
        tags: ['Emploi du temps'],
        summary: 'Publier et verrouiller les brouillons du département (N1, W1)',
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { semestre: { type: 'string', example: '2026-S1' } },
              },
            },
          },
        },
        responses: {
          '200': jsonResponse('Nombre de séances publiées', {
            type: 'object',
            properties: { published: { type: 'integer' } },
          }),
          '400': { ...errorResponse, description: 'Aucun brouillon à publier' },
          '403': errorResponse,
          '409': { ...errorResponse, description: 'Conflit ou salle en maintenance' },
        },
      },
    },
    '/rooms/{code}/availability': {
      get: {
        tags: ['Emploi du temps'],
        summary: 'Disponibilité d’une salle (contrôle R13 mock)',
        parameters: [pathId('code', 'Code de la salle')],
        responses: {
          '200': jsonResponse('Disponibilité', {
            type: 'object',
            properties: {
              code: { type: 'string' },
              disponible: { type: 'boolean' },
              statut: { type: 'string', enum: ['disponible', 'maintenance'] },
              source: { type: 'string', example: 'R13-mock' },
            },
          }),
          '404': errorResponse,
        },
      },
    },
    '/sessions/{id}/rattrapage': {
      post: {
        tags: ['Emploi du temps'],
        summary: 'Signaler une absence / proposer un rattrapage (A2 titulaire ou N1, W4)',
        parameters: [pathId('id', 'Identifiant de la séance d’origine')],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/RattrapageProposal' } } },
        },
        responses: {
          '201': jsonResponse('Proposition enregistrée'),
          '403': errorResponse,
          '409': { ...errorResponse, description: 'Séance non publiée, salle indisponible ou créneau en conflit' },
          '422': errorResponse,
        },
      },
    },
    '/rattrapages': {
      get: {
        tags: ['Emploi du temps'],
        summary: 'Lister les demandes de rattrapage / remplacement visibles (W4)',
        responses: { '200': jsonResponse('Demandes de rattrapage') },
      },
    },
    '/rattrapages/{id}/decision': {
      post: {
        tags: ['Emploi du temps'],
        summary: 'Confirmer ou refuser un rattrapage (N1, W4)',
        parameters: [pathId('id', 'Identifiant du rattrapage')],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/RattrapageDecision' } } },
        },
        responses: {
          '200': jsonResponse('Décision appliquée'),
          '400': { ...errorResponse, description: 'Séance non reconnue comme rattrapage' },
          '403': errorResponse,
          '409': { ...errorResponse, description: 'Déjà traitée ou créneau en conflit' },
        },
      },
    },

    // ----- Présences & QR -----
    '/sessions/{id}/roster': {
      get: {
        tags: ['Présences'],
        summary: 'Liste d’appel pré-remplie (A2 titulaire ou responsable)',
        parameters: [pathId('id', 'Identifiant de la séance')],
        responses: {
          '200': jsonResponse('Liste d’appel'),
          '403': { ...errorResponse, description: 'Réservé aux enseignants et responsables' },
        },
      },
    },
    '/sessions/{id}/attendance': {
      post: {
        tags: ['Présences'],
        summary: 'Enregistrer l’appel web (A2 titulaire, P-01)',
        parameters: [pathId('id', 'Identifiant de la séance')],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/AttendanceInput' } } },
        },
        responses: {
          '200': jsonResponse('Présences enregistrées'),
          '403': errorResponse,
          '422': errorResponse,
        },
      },
    },
    '/sessions/{id}/close': {
      post: {
        tags: ['Présences'],
        summary: 'Clôturer l’appel et marquer les non pointés absents',
        parameters: [pathId('id', 'Identifiant de la séance')],
        responses: {
          '200': jsonResponse('Appel clôturé'),
          '403': errorResponse,
          '409': { ...errorResponse, description: 'Demandes QR encore en attente' },
        },
      },
    },
    '/sessions/{id}/qr/token': {
      get: {
        tags: ['Présences'],
        summary: 'Générer le QR tournant d’une séance (A2 titulaire, P-02)',
        parameters: [pathId('id', 'Identifiant de la séance')],
        responses: {
          '200': jsonResponse('Jeton QR, URL de scan et image data-URL', { $ref: '#/components/schemas/QrToken' }),
          '403': { ...errorResponse, description: 'Rôle non enseignant ou enseignant non titulaire' },
          '409': {
            ...errorResponse,
            description: 'Séance annulée ou non publiée, ou hors fenêtre si QR_ENFORCE_WINDOW=true',
          },
        },
      },
    },
    '/qr/scan': {
      post: {
        tags: ['Présences'],
        summary: 'Scanner un QR et créer une demande de présence (A1)',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/QrScanInput' } } },
        },
        responses: {
          '201': jsonResponse('Demande de présence créée'),
          '200': jsonResponse('Rescan idempotent'),
          '401': { ...errorResponse, description: 'Jeton invalide ou falsifié' },
          '403': { ...errorResponse, description: 'Hors groupe ou rôle non étudiant' },
          '409': { ...errorResponse, description: 'Jeton expiré, appel clôturé ou présence déjà enregistrée' },
        },
      },
    },
    '/sessions/{id}/qr/validate': {
      post: {
        tags: ['Présences'],
        summary: 'Valider ou refuser une demande QR (A2 titulaire)',
        parameters: [pathId('id', 'Identifiant de la séance')],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/QrValidation' } } },
        },
        responses: {
          '200': jsonResponse('Décision enregistrée'),
          '403': errorResponse,
          '404': { ...errorResponse, description: 'Scan introuvable' },
          '409': { ...errorResponse, description: 'Scan déjà traité ou appel clôturé' },
        },
      },
    },
    '/me/absences': {
      get: {
        tags: ['Présences'],
        summary: 'Absences, justificatifs et taux de l’étudiant connecté (A1)',
        responses: {
          '200': jsonResponse('Tableau de bord des absences'),
          '403': { ...errorResponse, description: 'Réservé aux étudiants' },
        },
      },
    },

    // ----- Justificatifs -----
    '/absences/{presenceId}/justification': {
      post: {
        tags: ['Justificatifs'],
        summary: 'Déposer un justificatif pour une absence (A1, W2)',
        parameters: [pathId('presenceId', 'Identifiant de la présence')],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['fichier'],
                properties: {
                  fichier: { type: 'string', format: 'binary', description: 'PDF, JPG ou PNG — 2 Mo max. (les images sont compressées par le client)' },
                },
              },
            },
          },
        },
        responses: {
          '201': jsonResponse('Justificatif déposé'),
          '403': errorResponse,
          '422': { ...errorResponse, description: 'Fichier manquant ou format/taille invalide' },
        },
      },
    },
    '/justifications': {
      get: {
        tags: ['Justificatifs'],
        summary: 'File des justificatifs visibles (N1/N2/N3)',
        parameters: [
          {
            name: 'statut',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['en_attente', 'accepte', 'refuse'] },
          },
        ],
        responses: { '200': jsonResponse('Justificatifs'), '403': errorResponse },
      },
    },
    '/justifications/{id}': {
      patch: {
        tags: ['Justificatifs'],
        summary: 'Accepter ou refuser un justificatif (N1, W2)',
        parameters: [pathId('id', 'Identifiant du justificatif')],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/JustificationDecision' } } },
        },
        responses: { '200': jsonResponse('Décision enregistrée'), '403': errorResponse },
      },
    },
    '/justifications/{id}/file': {
      get: {
        tags: ['Justificatifs'],
        summary: 'Télécharger le fichier d’un justificatif (RBAC + URL signée)',
        parameters: [pathId('id', 'Identifiant du justificatif')],
        responses: {
          '302': { description: 'Redirection vers une URL signée Supabase Storage' },
          '403': { ...errorResponse, description: 'Accès au justificatif non autorisé' },
          '404': { ...errorResponse, description: 'Fichier absent du bucket' },
        },
      },
    },

    // ----- Ressources -----
    '/resources': {
      get: {
        tags: ['Ressources'],
        summary: 'Lister les ressources d’un module (R-02/R-03)',
        parameters: [
          {
            name: 'moduleId',
            in: 'query',
            required: true,
            schema: { type: 'string', example: 'M1' },
          },
        ],
        responses: {
          '200': jsonResponse('Ressources visibles', { type: 'array', items: { $ref: '#/components/schemas/Resource' } }),
          '403': errorResponse,
          '422': { ...errorResponse, description: 'moduleId manquant' },
        },
      },
      post: {
        tags: ['Ressources'],
        summary: 'Déposer une ressource (A2, R-01)',
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                allOf: [
                  { $ref: '#/components/schemas/ResourceMetadata' },
                  {
                    type: 'object',
                    required: ['fichier'],
                    properties: { fichier: { type: 'string', format: 'binary', description: '25 Mo max.' } },
                  },
                ],
              },
            },
          },
        },
        responses: {
          '201': jsonResponse('Ressource créée', { $ref: '#/components/schemas/Resource' }),
          '403': errorResponse,
          '422': { ...errorResponse, description: 'Fichier ou métadonnées invalides' },
        },
      },
    },
    '/resources/{id}': {
      get: {
        tags: ['Ressources'],
        summary: 'Détail d’une ressource et de ses versions',
        parameters: [pathId('id', 'Identifiant de la ressource')],
        responses: {
          '200': jsonResponse('Détail de la ressource', { $ref: '#/components/schemas/Resource' }),
          '403': errorResponse,
          '404': errorResponse,
        },
      },
    },
    '/resources/{id}/versions': {
      post: {
        tags: ['Ressources'],
        summary: 'Ajouter une version à une ressource (A2, R-04)',
        parameters: [pathId('id', 'Identifiant de la ressource')],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['fichier'],
                properties: {
                  fichier: { type: 'string', format: 'binary', description: '25 Mo max.' },
                  commentaire: { type: 'string', maxLength: 500 },
                },
              },
            },
          },
        },
        responses: {
          '201': jsonResponse('Version ajoutée', { $ref: '#/components/schemas/Resource' }),
          '403': errorResponse,
          '422': errorResponse,
        },
      },
    },
    '/resources/{id}/download': {
      get: {
        tags: ['Ressources'],
        summary: 'Télécharger une ressource après contrôle RBAC (R-03)',
        parameters: [
          pathId('id', 'Identifiant de la ressource'),
          {
            name: 'version',
            in: 'query',
            required: false,
            schema: { type: 'string', description: 'Identifiant de version (défaut : dernière).' },
          },
        ],
        responses: {
          '302': { description: 'Redirection vers une URL signée Supabase Storage' },
          '403': { ...errorResponse, description: 'Accès refusé (module ou groupe)' },
          '404': { ...errorResponse, description: 'Ressource, version ou fichier introuvable' },
        },
      },
    },

    // ----- Notifications -----
    '/notifications/{id}/read': {
      post: {
        tags: ['Profil'],
        summary: 'Marquer une notification comme lue',
        parameters: [pathId('id', 'Identifiant de la notification')],
        responses: {
          '200': jsonResponse('Notification marquée comme lue'),
          '404': { ...errorResponse, description: 'Notification introuvable pour cet utilisateur' },
        },
      },
    },

    // ----- Seuils -----
    '/modules/{id}/threshold': {
      patch: {
        tags: ['Seuils'],
        summary: 'Configurer le seuil d’absentéisme d’un module (N1, P-05)',
        parameters: [pathId('id', 'Identifiant du module')],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ThresholdInput' } } },
        },
        responses: {
          '200': jsonResponse('Module mis à jour'),
          '403': errorResponse,
          '422': errorResponse,
        },
      },
    },

    // ----- Rapports & exclusions -----
    '/groups/{id}/attendance-report': {
      get: {
        tags: ['Présences'],
        summary: 'Rapport d’assiduité par groupe (JSON ou CSV, P-06)',
        parameters: [
          pathId('id', 'Identifiant du groupe'),
          {
            name: 'moduleId',
            in: 'query',
            required: false,
            schema: { type: 'string' },
          },
          {
            name: 'format',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['json', 'csv'], default: 'json' },
          },
        ],
        responses: {
          '200': {
            description: 'Rapport JSON ou CSV',
            content: {
              'application/json': { schema: { type: 'object' } },
              'text/csv': { schema: { type: 'string' } },
            },
          },
          '403': errorResponse,
        },
      },
    },
    '/exclusions': {
      get: {
        tags: ['Exclusions'],
        summary: 'Candidats et dossiers d’exclusion (N1/N2/N3, W3)',
        responses: { '200': jsonResponse('Dossiers d’exclusion'), '403': errorResponse },
      },
      post: {
        tags: ['Exclusions'],
        summary: 'Instruire une proposition d’exclusion (N1, W3)',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ExclusionProposal' } } },
        },
        responses: {
          '201': jsonResponse('Proposition créée'),
          '403': errorResponse,
          '409': { ...errorResponse, description: 'Dossier déjà existant' },
          '422': errorResponse,
        },
      },
    },
    '/exclusions/{id}': {
      patch: {
        tags: ['Exclusions'],
        summary: 'Confirmer ou rejeter une exclusion avec QR et transmission PROGRES (N2, W3)',
        parameters: [pathId('id', 'Identifiant du dossier d’exclusion')],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ExclusionDecision' } } },
        },
        responses: {
          '200': jsonResponse('Décision enregistrée'),
          '403': errorResponse,
          '422': errorResponse,
        },
      },
    },
    '/progres/transmit-absences': {
      post: {
        tags: ['Exclusions'],
        summary: 'Transmission idempotente des absences finalisées vers PROGRES (N1/N2, P-08)',
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  caseId: { type: 'string' },
                  groupId: { type: 'string' },
                  moduleId: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          '200': jsonResponse('Résultat de transmission'),
          '403': errorResponse,
        },
      },
    },

    // ----- Vœux (B-01) -----
    '/voeux/campagnes': {
      get: {
        tags: ['Vœux'],
        summary: 'Lister les campagnes de vœux (N1 : département ; A2 : modules rattachés)',
        responses: { '200': jsonResponse('Campagnes de vœux'), '403': errorResponse },
      },
      post: {
        tags: ['Vœux'],
        summary: 'Ouvrir une campagne de vœux pour un module (N1, B-01)',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/VoeuCampaign' } } },
        },
        responses: { '201': jsonResponse('Campagne créée'), '403': errorResponse, '422': errorResponse },
      },
    },
    '/voeux/campagnes/{id}': {
      post: {
        tags: ['Vœux'],
        summary: 'Fermer une campagne de vœux (N1, B-01)',
        parameters: [pathId('id', 'Identifiant de la campagne')],
        responses: { '200': jsonResponse('Campagne fermée'), '403': errorResponse, '404': errorResponse },
      },
    },
    '/voeux/campagnes/{id}/stats': {
      get: {
        tags: ['Vœux'],
        summary: 'Statistiques de soumission d’une campagne de vœux (N1, B-01)',
        parameters: [pathId('id', 'Identifiant de la campagne')],
        responses: { '200': jsonResponse('Statistiques campagne', { $ref: '#/components/schemas/VoeuStats' }), '403': errorResponse, '404': errorResponse },
      },
    },
    '/voeux/campagnes/{id}/voeux': {
      get: {
        tags: ['Vœux'],
        summary: 'Lister les vœux soumis à une campagne (N1, B-01)',
        parameters: [pathId('id', 'Identifiant de la campagne')],
        responses: { '200': jsonResponse('Vœux de la campagne'), '403': errorResponse, '404': errorResponse },
      },
    },
    '/voeux': {
      post: {
        tags: ['Vœux'],
        summary: 'Soumettre un vœu de charge de cours (A2, B-01)',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/VoeuSubmission' } } },
        },
        responses: { '201': jsonResponse('Vœu soumis'), '403': errorResponse, '409': { ...errorResponse, description: 'Vœu déjà soumis ou campagne fermée' }, '422': errorResponse },
      },
    },

    // ----- Mémoires (B-03) -----
    '/memoires': {
      get: {
        tags: ['Mémoires'],
        summary: 'Lister les mémoires encadrés (A2 : les siens ; N1/N2/N3 : périmètre)',
        responses: { '200': jsonResponse('Mémoires'), '403': errorResponse, '404': errorResponse },
      },
      post: {
        tags: ['Mémoires'],
        summary: 'Créer un suivi de mémoire encadré (B-03)',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/Memoire' } } },
        },
        responses: { '201': jsonResponse('Mémoire créé'), '403': errorResponse, '404': errorResponse, '422': errorResponse },
      },
    },
    '/memoires/{id}': {
      patch: {
        tags: ['Mémoires'],
        summary: 'Faire avancer un jalon du suivi de mémoire (B-03)',
        parameters: [pathId('id', 'Identifiant du mémoire')],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { type: 'object', required: ['statut'], properties: { statut: { type: 'string', enum: ['sujet_propense', 'sujet_valide', 'redaction', 'presoutenance', 'depot'] } } } } },
        },
        responses: { '200': jsonResponse('Mémoire mis à jour'), '403': errorResponse, '404': errorResponse, '422': errorResponse },
      },
    },

    // ----- Affectations (B-02) -----
    '/affectations/modules/{id}': {
      get: {
        tags: ['Affectations'],
        summary: 'Calcul des affectations de charges selon les vœux et besoins (B-02)',
        parameters: [pathId('id', 'Identifiant du module')],
        responses: { '200': jsonResponse('Affectation calculée', { $ref: '#/components/schemas/ModuleAffectation' }), '403': errorResponse, '404': errorResponse },
      },
    },

    // ----- CV (B-04) -----
    '/cvs': {
      get: {
        tags: ['CV'],
        summary: 'Lister les CV académiques (A2 : propre ; N1/N2/N3 : enseignants du périmètre)',
        responses: { '200': jsonResponse('CV des enseignants'), '403': errorResponse, '404': errorResponse },
      },
      post: {
        tags: ['CV'],
        summary: 'Créer / mettre à jour un CV académique (B-04)',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/CvUpsert' } } },
        },
        responses: { '201': jsonResponse('CV sauvegardé'), '403': errorResponse, '404': errorResponse, '422': errorResponse },
      },
    },

    // ----- Publications (B-05) -----
    '/publications': {
      get: {
        tags: ['Publications'],
        summary: 'Lister les publications (A2 : les siennes ; N1/N2/N3 : périmètre)',
        responses: { '200': jsonResponse('Publications'), '403': errorResponse, '404': errorResponse },
      },
    },
    '/publications/orcid': {
      post: {
        tags: ['Publications'],
        summary: 'Importer les publications via ORCID (B-05)',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { type: 'object', required: ['orcid'], properties: { orcid: { type: 'string', pattern: '^\\d{4}-\\d{4}-\\d{4}-\\d{3}[\\dX]$' } } } } },
        },
        responses: { '200': jsonResponse('Résultat de l’import'), '400': errorResponse, '422': errorResponse, '502': errorResponse },
      },
    },

    // ----- Audit -----
    '/audit-logs': {
      get: {
        tags: ['Audit'],
        summary: 'Journal d’audit horodaté (N1/N2/N3)',
        parameters: [
          { name: 'entite', in: 'query', required: false, schema: { type: 'string' } },
          { name: 'entiteId', in: 'query', required: false, schema: { type: 'string' } },
          { name: 'limit', in: 'query', required: false, schema: { type: 'integer', minimum: 1, maximum: 500 } },
        ],
        responses: { '200': jsonResponse('Entrées d’audit'), '403': errorResponse },
      },
    },

    // ----- Mocks -----
    '/mock/r13/availability': {
      get: {
        tags: ['Mocks'],
        summary: 'Mock R13 — disponibilité d’une salle',
        security: [],
        parameters: [
          { name: 'room', in: 'query', required: true, schema: { type: 'string', example: 'MAINT-1' } },
        ],
        responses: {
          '200': jsonResponse('Disponibilité simulée'),
          '422': { ...errorResponse, description: 'Salle manquante' },
          '503': { ...errorResponse, description: 'R13 en mode dégradé' },
        },
      },
    },
    '/mock/r13/rooms': {
      get: {
        tags: ['Mocks'],
        summary: 'Mock R13 — inventaire des salles',
        security: [],
        responses: { '200': jsonResponse('Salles') },
      },
    },
    '/mock/progres/groupes/{id}/etudiants': {
      get: {
        tags: ['Mocks'],
        summary: 'Mock PROGRES — étudiants d’un groupe',
        security: [],
        parameters: [pathId('id', 'Identifiant du groupe')],
        responses: { '200': jsonResponse('Étudiants du groupe'), '404': errorResponse },
      },
    },
    '/mock/progres/absences': {
      post: {
        tags: ['Mocks'],
        summary: 'Mock PROGRES — transmission idempotente des absences finalisées (P-08)',
        security: [],
        parameters: [
          {
            name: 'Idempotency-Key',
            in: 'header',
            required: true,
            schema: { type: 'string' },
          },
        ],
        requestBody: {
          required: false,
          content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } },
        },
        responses: {
          '201': jsonResponse('Transmis'),
          '200': jsonResponse('Déjà transmis (idempotent)'),
          '422': { ...errorResponse, description: 'Clé d’idempotence manquante' },
          '503': { ...errorResponse, description: 'PROGRES en mode dégradé' },
        },
      },
    },
    '/mock/resilience': {
      get: {
        tags: ['Mocks'],
        summary: 'État des modes dégradés R13/PROGRES',
        responses: { '200': jsonResponse('État de résilience') },
      },
      post: {
        tags: ['Mocks'],
        summary: 'Basculer le mode dégradé R13/PROGRES (N1/N2/N3)',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ResilienceUpdate' } } },
        },
        responses: {
          '200': jsonResponse('État mis à jour'),
          '403': { ...errorResponse, description: 'Réservé aux responsables' },
          '422': errorResponse,
        },
      },
    },
  },
};
