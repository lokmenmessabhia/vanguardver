import { z } from 'zod';

export const sessionInputSchema = z
  .object({
    moduleId: z.string().min(1),
    type: z.enum(['CM', 'TD', 'TP']),
    groupeId: z.string().optional().default(''),
    sectionKey: z.string().optional(),
    enseignantId: z.string().min(1),
    salleCode: z.string().min(1),
    jour: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format YYYY-MM-DD.'),
    creneau: z.object({
      debut: z.string().regex(/^\d{2}:\d{2}$/, 'Heure de début invalide.'),
      fin: z.string().regex(/^\d{2}:\d{2}$/, 'Heure de fin invalide.'),
    }),
    semestre: z.string().min(1),
    recurrence: z.enum(['hebdomadaire', 'ponctuelle', 'quinzaine']).optional().default('ponctuelle'),
    sousGroupe: z.enum(['A', 'B', 'AB']).optional(),
    weeks: z.number().int().min(1).max(24).optional().default(14),
    scope: z.enum(['single', 'series']).optional().default('single'),
  })
  .refine((data) => Boolean(data.groupeId || (data.type === 'CM' && data.sectionKey)), {
    message: 'Groupe ou section obligatoire.',
    path: ['groupeId'],
  });

export const attendanceSchema = z.object({
  records: z
    .array(
      z.object({
        etudiantId: z.string().min(1),
        statut: z.enum(['present', 'absent']),
      }),
    )
    .min(1),
});

export const justificationDecisionSchema = z.object({
  statut: z.enum(['accepte', 'refuse']),
  motif: z.string().max(1000).default(''),
});

export const resourceMetadataSchema = z.object({
  moduleId: z.string().min(1),
  type: z.enum(['cours', 'td', 'annales', 'bibliographie', 'video']),
  intitule: z.string().max(160).optional().default(''),
  audienceGroupeId: z.string().optional().or(z.literal('')),
  commentaire: z.string().max(500).optional(),
});

export const qrScanSchema = z.object({
  token: z.string().min(20),
});

export const qrValidationSchema = z.object({
  etudiantId: z.string().min(1),
  decision: z.enum(['validee', 'refusee']),
});

export const moduleThresholdSchema = z
  .object({
    /** Ancien seuil en ratio (compatibilité). */
    seuilAbsence: z.number().min(0.05).max(0.8).optional(),
    /** RG-12 : seuil en nombre d'absences injustifiées. */
    seuilAbsences: z.number().int().min(1).max(50).optional(),
  })
  .refine((v) => v.seuilAbsence !== undefined || v.seuilAbsences !== undefined, {
    message: 'Seuil obligatoire.',
  });

export const rattrapageProposalSchema = z.object({
  jour: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format YYYY-MM-DD.'),
  creneau: z.object({
    debut: z.string().regex(/^\d{2}:\d{2}$/, 'Heure de début invalide.'),
    fin: z.string().regex(/^\d{2}:\d{2}$/, 'Heure de fin invalide.'),
  }),
  salleCode: z.string().min(1),
  motif: z.string().trim().min(3, 'Motif obligatoire (3 caractères min.).').max(500),
});

export const rattrapageDecisionSchema = z.object({
  decision: z.enum(['confirmee', 'refusee']),
  motif: z.string().max(500).optional().default(''),
});

export const exclusionProposalSchema = z.object({
  etudiantId: z.string().min(1),
  moduleId: z.string().min(1),
  groupeId: z.string().min(1),
  avis: z.string().trim().min(3, 'Avis motivé obligatoire.').max(1000),
});

export const exclusionDecisionSchema = z.object({
  decision: z.enum(['confirmee', 'rejetee']),
  motif: z.string().trim().min(3, 'Motif obligatoire.').max(1000),
});

export const resilienceUpdateSchema = z.object({
  r13Degraded: z.boolean().optional(),
  progresDegraded: z.boolean().optional(),
});

export const voeuCampaignSchema = z.object({
  moduleId: z.string().min(1),
});

export const voeuSubmissionSchema = z.object({
  campagneId: z.string().min(1),
  enseignantId: z.string().min(1),
  moduleId: z.string().min(1),
  niveau: z.string().min(1, 'Niveau obligatoire.'),
  typeCours: z.enum(['CM', 'TD', 'TP']),
  creneaux: z
    .array(
      z.object({
        debut: z.string().regex(/^\d{2}:\d{2}$/, 'Heure de début invalide.'),
        fin: z.string().regex(/^\d{2}:\d{2}$/, 'Heure de fin invalide.'),
      }),
    )
    .max(7)
    .default([]),
  contraintes: z.string().max(1000).default(''),
});

export const cvUpsertSchema = z.object({
  grade: z.string().max(255).default(''),
  formation: z.string().max(1000).default(''),
  enseignement: z.string().max(4000).default(''),
  recherche: z.string().max(4000).default(''),
  encadrements: z.string().max(4000).default(''),
});

export const memoireCreateSchema = z.object({
  encadrantId: z.string().min(1),
  etudiantId: z.string().min(1),
  moduleId: z.string().optional(),
  sujet: z.string().max(2000).default(''),
});

export const memoireTransitionSchema = z.object({
  statut: z.enum(['sujet_propense', 'sujet_valide', 'redaction', 'presoutenance', 'depot']),
});

export const orcidImportSchema = z.object({
  orcid: z.string().regex(/^(\d{4}-){3}\d{3}[\dX]$/, 'Identifiant ORCID invalide (format 0000-0000-0000-0000).'),
});

// ===== Extensions : paramètres, calendrier, EMD, absences enseignants, dettes, vœux département =====

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format YYYY-MM-DD.');
const hm = z.string().regex(/^\d{2}:\d{2}$/, 'Heure attendue au format HH:MM.');
const slotSchema = z.object({ debut: hm, fin: hm });

export const grilleSchema = z.object({
  type: z.enum(['normale', 'ramadan']),
  creneaux: z.array(slotSchema).min(1).max(12),
  pause: slotSchema.nullable().default(null),
});

export const ponderationsSchema = z.object({
  CM: z.number().positive().max(5).optional().default(1),
  TD: z.number().positive().max(5),
  TP: z.number().positive().max(5),
});

export const chargesSchema = z.object({
  charges: z.array(z.object({ grade: z.string().min(1).max(60), volumeHebdo: z.number().min(0).max(40) })).max(20),
});

export const moduleAttendanceSchema = z
  .object({
    absencesComptees: z.boolean().optional(),
    compterAbsencesCm: z.boolean().optional(),
    seuilAbsences: z.number().int().min(1).max(50).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Aucun paramètre fourni.' });

export const salleAttributionSchema = z.object({
  departement: z.string().min(1),
  salles: z.array(z.string().min(1)).max(200),
});

export const calendrierPeriodeSchema = z.object({
  annee: z.string().regex(/^\d{4}-\d{4}$/, 'Année universitaire attendue au format 2026-2027.'),
  type: z.enum(['semestre', 'ferie', 'vacances', 'ramadan', 'examens']),
  libelle: z.string().min(1).max(120),
  dateDebut: isoDate,
  dateFin: isoDate,
  semestre: z.string().max(20).nullable().optional(),
});

export const moveSessionSchema = z.object({
  jour: isoDate,
  creneau: slotSchema,
  salleCode: z.string().min(1).optional(),
  motif: z.string().max(500).optional(),
});

export const emdInputSchema = z.object({
  moduleId: z.string().min(1),
  sectionKey: z.string().min(1),
  jour: isoDate,
  creneau: slotSchema,
  salles: z.array(z.string().min(1)).min(1).max(10),
  surveillants: z.array(z.string().min(1)).max(30).default([]),
  semestre: z.string().min(1),
  autoSurveillants: z.boolean().optional().default(false),
});

export const emdCancelSchema = z.object({ motif: z.string().max(500).default('') });

export const teacherAbsenceDeclareSchema = z.object({
  dateDebut: isoDate,
  dateFin: isoDate,
  seanceId: z.string().min(1).optional(),
  motif: z.string().min(3, 'Motif obligatoire.').max(1000),
});

export const teacherAbsenceRespondSchema = z.object({
  reponse: z.enum(['present', 'regulariser']),
  motif: z.string().max(1000).default(''),
});

export const teacherAbsenceDecisionSchema = z.object({
  decision: z.enum(['justifiee', 'injustifiee', 'levee']),
  motif: z.string().max(1000).default(''),
  action: z.enum(['aucune', 'remplacement', 'rattrapage']).default('aucune'),
  remplacantId: z.string().min(1).optional(),
});

export const detteCreateSchema = z.object({
  etudiantId: z.string().min(1),
  moduleId: z.string().min(1),
});

export const detteChoiceSchema = z.object({ groupeId: z.string().min(1) });

export const deptCampaignSchema = z.object({
  titre: z.string().min(3).max(120),
  semestre: z.string().min(1),
  dateOuverture: isoDate.nullable().optional(),
  dateLimite: isoDate.nullable().optional(),
});

export const ficheVoeuxSchema = z.object({
  choix: z
    .array(
      z.object({
        moduleId: z.string().min(1),
        typeCours: z.enum(['CM', 'TD', 'TP']),
        rang: z.number().int().min(1).max(20),
        creneaux: z.array(slotSchema).max(10).default([]),
        contraintes: z.string().max(500).default(''),
      }),
    )
    .min(3, 'RG-17 Au moins 3 choix classés.')
    .max(20),
  indisponibles: z
    .array(z.object({ jour: z.number().int().min(0).max(4), debut: hm, fin: hm }))
    .max(30)
    .default([]),
});

export const affectationAssignSchema = z.object({
  enseignantId: z.string().min(1).nullable().optional(),
  vacataireNom: z.string().max(120).nullable().optional(),
  motif: z.string().max(500).nullable().optional(),
});
