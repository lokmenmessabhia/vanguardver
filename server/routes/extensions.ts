import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { AuthUser } from '../auth.js';
import { mapRoom, supabase } from '../supabase.js';
import { asyncHandler, HttpError } from '../utils.js';
import {
  affectationAssignSchema,
  calendrierPeriodeSchema,
  chargesSchema,
  deptCampaignSchema,
  detteChoiceSchema,
  detteCreateSchema,
  emdCancelSchema,
  emdInputSchema,
  ficheVoeuxSchema,
  grilleSchema,
  moduleAttendanceSchema,
  moveSessionSchema,
  ponderationsSchema,
  salleAttributionSchema,
  teacherAbsenceDecisionSchema,
  teacherAbsenceDeclareSchema,
  teacherAbsenceRespondSchema,
} from '../schemas.js';
import {
  createCalendrierPeriode,
  deleteCalendrierPeriode,
  getAttributedRoomCodes,
  getDepartmentSettings,
  listCalendrier,
  listFacultyDepartments,
  listSalleAttributions,
  saveCharges,
  saveGrille,
  savePonderations,
  setDepartmentRooms,
  updateModuleAttendanceSettings,
} from '../services/settings.js';
import { getConflictReport, movePublishedSession, replaceSessionTeacher } from '../services/sessions.js';
import { cancelEmd, createEmd, deleteEmd, getEmdEmargement, listEmds, publishEmds } from '../services/emd.js';
import {
  decideTeacherAbsence,
  declareTeacherAbsence,
  detectPresumedAbsences,
  getMonthlyTeacherAbsenceReport,
  sendMonthlyTeacherAbsenceReports,
  getTeacherAbsenceStats,
  listAvailableReplacements,
  listTeacherAbsences,
  respondPresumedAbsence,
} from '../services/teacherAbsences.js';
import {
  chooseDetteGroup,
  createDette,
  deleteDette,
  getDetteOptions,
  listDepartmentStudents,
  listDettes,
} from '../services/dettes.js';
import {
  assignAffectation,
  closeDeptCampaign,
  createDeptCampaign,
  getAffectationOverview,
  getCampaignDetail,
  listDeptCampaigns,
  proposeAffectation,
  remindTeachers,
  submitFiche,
  validateAffectation,
} from '../services/voeuxDept.js';
import { getIndicators } from '../services/indicators.js';
import { buildAttendanceSheet, importAttendanceSheet } from '../services/attendanceSheet.js';
import { getRoomOccupancy, getStatsOverview, getTeacherLoads } from '../services/stats.js';
import { deletePushSubscription, getPushPublicKey, savePushSubscription, sendPushToUser } from '../services/push.js';

import {
  createDelegation,
  listDelegationCandidates,
  listDepartmentDelegations,
  revokeDelegation,
  SCOPE_LABELS,
} from '../services/delegations.js';
import { writeAudit } from '../services/audit.js';
import { previewTeacherReminders, sendTeacherReminders } from '../services/teacherReminders.js';
import { importTimetableCsv, listTimetableSemesters, reconductTimetable } from '../services/timetableImport.js';
import { REMINDER_KINDS, type ReminderKind } from '../reminderContent.js';
import { DELEGATION_SCOPES } from '../../shared/types.js';

const router = Router();
const sheetUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const DEFAULT_SEMESTER = '2026-S1';

function parse<S extends z.ZodTypeAny>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new HttpError(422, 'Données invalides.', result.error.flatten());
  }
  return result.data;
}

const actorOf = (req: { user?: AuthUser }) => req.user as AuthUser;
const semestreOf = (value: unknown) => String(value || DEFAULT_SEMESTER);

// ---------------------------------------------------------------------------
// Paramètres de département
// ---------------------------------------------------------------------------

/** Département consulté : le sien, ou celui demandé par un responsable N2/N3. */
async function resolveDepartment(actor: AuthUser, requested?: unknown): Promise<string> {
  const wanted = requested ? String(requested) : '';
  if (actor.role === 'N3') return wanted || actor.departement || '';
  if (actor.role === 'N2') {
    if (!wanted) return actor.departement || '';
    const depts = await listFacultyDepartments(actor.faculte);
    if (!depts.includes(wanted)) throw new HttpError(403, 'Département hors de votre faculté.');
    return wanted;
  }
  return actor.departement || '';
}

router.get(
  '/settings/department',
  asyncHandler(async (req, res) => {
    const departement = await resolveDepartment(actorOf(req), req.query.departement);
    res.json(await getDepartmentSettings(departement));
  }),
);

router.put(
  '/settings/grilles',
  asyncHandler(async (req, res) => {
    res.json(await saveGrille(parse(grilleSchema, req.body), actorOf(req)));
  }),
);

router.put(
  '/settings/ponderations',
  asyncHandler(async (req, res) => {
    res.json(await savePonderations(parse(ponderationsSchema, req.body), actorOf(req)));
  }),
);

router.put(
  '/settings/charges',
  asyncHandler(async (req, res) => {
    res.json(await saveCharges(parse(chargesSchema, req.body).charges, actorOf(req)));
  }),
);

router.patch(
  '/modules/:id/attendance-settings',
  asyncHandler(async (req, res) => {
    res.json(await updateModuleAttendanceSettings(String(req.params.id), parse(moduleAttendanceSchema, req.body), actorOf(req)));
  }),
);

/** Contexte utile à la saisie de l'EDT : grilles, calendrier, salles attribuées. */
router.get(
  '/settings/timetable-context',
  asyncHandler(async (req, res) => {
    const actor = actorOf(req);
    const departement = await resolveDepartment(actor, req.query.departement);
    const [settings, calendrier, attributed] = await Promise.all([
      getDepartmentSettings(departement),
      listCalendrier(),
      getAttributedRoomCodes(departement),
    ]);
    res.json({
      departement,
      grilles: settings.grilles,
      calendrier,
      sallesAttribuees: attributed ? [...attributed] : null,
    });
  }),
);

router.get(
  '/settings/salles',
  asyncHandler(async (req, res) => {
    const actor = actorOf(req);
    if (!['N1', 'N2', 'N3'].includes(actor.role)) throw new HttpError(403, 'Accès réservé aux responsables.');
    const faculte = actor.role === 'N3' ? undefined : actor.faculte;
    const [{ data, error }, attributions, departements] = await Promise.all([
      supabase.from('salles').select('*').order('code'),
      listSalleAttributions(faculte),
      listFacultyDepartments(faculte),
    ]);
    if (error) throw new HttpError(500, error.message);
    res.json({
      salles: (data || []).map(mapRoom),
      attributions: actor.role === 'N1' ? attributions.filter((a) => a.departement === actor.departement) : attributions,
      departements: actor.role === 'N1' ? departements.filter((d) => d === actor.departement) : departements,
    });
  }),
);

router.put(
  '/settings/salles',
  asyncHandler(async (req, res) => {
    const input = parse(salleAttributionSchema, req.body);
    res.json(await setDepartmentRooms(input.departement, input.salles, actorOf(req)));
  }),
);

// ---------------------------------------------------------------------------
// Calendrier universitaire (N3)
// ---------------------------------------------------------------------------

router.get(
  '/calendrier',
  asyncHandler(async (_req, res) => {
    res.json(await listCalendrier());
  }),
);

router.post(
  '/calendrier',
  asyncHandler(async (req, res) => {
    const input = parse(calendrierPeriodeSchema, req.body);
    res.status(201).json(await createCalendrierPeriode({ ...input, semestre: input.semestre ?? null }, actorOf(req)));
  }),
);

router.delete(
  '/calendrier/:id',
  asyncHandler(async (req, res) => {
    await deleteCalendrierPeriode(String(req.params.id), actorOf(req));
    res.json({ ok: true });
  }),
);

// ---------------------------------------------------------------------------
// Séances publiées : déplacement et remplacement
// ---------------------------------------------------------------------------

// Feuille d'appel Excel : téléchargement puis import (Prénom, Nom, Présence oui/non).
router.get(
  '/sessions/:id/attendance-sheet',
  asyncHandler(async (req, res) => {
    const { buffer, filename } = await buildAttendanceSheet(String(req.params.id), actorOf(req));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }),
);

router.post(
  '/sessions/:id/attendance-sheet',
  sheetUpload.single('fichier'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new HttpError(422, 'Fichier Excel obligatoire.');
    res.json(await importAttendanceSheet(String(req.params.id), req.file.buffer, actorOf(req)));
  }),
);

// E-14 : import CSV d'un EDT existant (rapport des conflits ligne par ligne).
const timetableImportSchema = z.object({
  semestre: z.string().min(1),
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  semaines: z.number().int().min(1).max(24).optional(),
});

router.post(
  '/timetable/import-csv',
  sheetUpload.single('fichier'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new HttpError(422, 'Fichier CSV obligatoire.');
    const meta = parse(timetableImportSchema, { ...req.body, semaines: req.body?.semaines ? Number(req.body.semaines) : undefined });
    res.json(
      await importTimetableCsv(actorOf(req), {
        csv: req.file.buffer.toString('utf8'),
        semestre: meta.semestre,
        weekStart: meta.weekStart,
        semaines: meta.semaines || 14,
      }),
    );
  }),
);

// E-13 : reconduction de l'EDT d'un semestre précédent.
router.get(
  '/timetable/semesters',
  asyncHandler(async (req, res) => {
    res.json(await listTimetableSemesters(actorOf(req)));
  }),
);

const reconductSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  semaines: z.number().int().min(1).max(24).optional(),
});

router.post(
  '/timetable/reconduct',
  asyncHandler(async (req, res) => {
    const input = parse(reconductSchema, req.body);
    res.json(await reconductTimetable(actorOf(req), { ...input, semaines: input.semaines || 14 }));
  }),
);

router.get(
  '/timetable/conflicts',
  asyncHandler(async (req, res) => {
    res.json(await getConflictReport(actorOf(req), semestreOf(req.query.semestre)));
  }),
);

router.post(
  '/sessions/:id/move',
  asyncHandler(async (req, res) => {
    res.json(await movePublishedSession(String(req.params.id), parse(moveSessionSchema, req.body), actorOf(req)));
  }),
);

router.post(
  '/sessions/:id/replace',
  asyncHandler(async (req, res) => {
    const { remplacantId } = parse(z.object({ remplacantId: z.string().min(1) }), req.body);
    res.json(await replaceSessionTeacher(String(req.params.id), remplacantId, actorOf(req)));
  }),
);

// ---------------------------------------------------------------------------
// EMD
// ---------------------------------------------------------------------------

router.get(
  '/emds',
  asyncHandler(async (req, res) => {
    res.json(await listEmds(actorOf(req), req.query.semestre ? String(req.query.semestre) : undefined));
  }),
);

router.post(
  '/emds',
  asyncHandler(async (req, res) => {
    res.status(201).json(await createEmd(parse(emdInputSchema, req.body), actorOf(req)));
  }),
);

router.post(
  '/emds/publish',
  asyncHandler(async (req, res) => {
    res.json(await publishEmds(semestreOf(req.body?.semestre), actorOf(req)));
  }),
);

router.delete(
  '/emds/:id',
  asyncHandler(async (req, res) => {
    await deleteEmd(String(req.params.id), actorOf(req));
    res.json({ ok: true });
  }),
);

router.get(
  '/emds/:id/emargement',
  asyncHandler(async (req, res) => {
    res.json(await getEmdEmargement(String(req.params.id), actorOf(req)));
  }),
);

router.post(
  '/emds/:id/cancel',
  asyncHandler(async (req, res) => {
    res.json(await cancelEmd(String(req.params.id), parse(emdCancelSchema, req.body).motif, actorOf(req)));
  }),
);

// ---------------------------------------------------------------------------
// Absences des enseignants
// ---------------------------------------------------------------------------

router.get(
  '/teacher-absences',
  asyncHandler(async (req, res) => {
    res.json(await listTeacherAbsences(actorOf(req)));
  }),
);

router.get(
  '/teacher-absences/stats',
  asyncHandler(async (req, res) => {
    res.json(await getTeacherAbsenceStats(actorOf(req)));
  }),
);

router.post(
  '/teacher-absences',
  asyncHandler(async (req, res) => {
    res.status(201).json(await declareTeacherAbsence(parse(teacherAbsenceDeclareSchema, req.body), actorOf(req)));
  }),
);

router.get(
  '/teacher-absences/monthly',
  asyncHandler(async (req, res) => {
    const mois = String(req.query.mois || '');
    res.json(await getMonthlyTeacherAbsenceReport(actorOf(req), mois));
  }),
);

// AE-08 : envoi immédiat de la synthèse d'un mois aux doyens (démo ; sinon automatique chaque mois).
router.post(
  '/teacher-absences/monthly/send',
  asyncHandler(async (req, res) => {
    const actor = actorOf(req);
    if (actor.role !== 'N3' && actor.role !== 'N2') throw new HttpError(403, 'Envoi réservé à la faculté et au rectorat.');
    const mois = String(req.body?.mois || '');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mois)) throw new HttpError(422, 'Mois invalide (format AAAA-MM).');
    res.json({ envoyes: await sendMonthlyTeacherAbsenceReports(mois, actor.role === 'N2' ? actor.faculte || '' : undefined) });
  }),
);

router.post(
  '/teacher-absences/detect',
  asyncHandler(async (req, res) => {
    const actor = actorOf(req);
    if (actor.role !== 'N1') throw new HttpError(403, 'Action réservée au chef de département.');
    res.json({ detectees: await detectPresumedAbsences() });
  }),
);

router.post(
  '/teacher-absences/:id/respond',
  asyncHandler(async (req, res) => {
    res.json(await respondPresumedAbsence(String(req.params.id), parse(teacherAbsenceRespondSchema, req.body), actorOf(req)));
  }),
);

router.get(
  '/teacher-absences/:id/replacements',
  asyncHandler(async (req, res) => {
    res.json(await listAvailableReplacements(String(req.params.id), actorOf(req)));
  }),
);

router.post(
  '/teacher-absences/:id/decision',
  asyncHandler(async (req, res) => {
    res.json(await decideTeacherAbsence(String(req.params.id), parse(teacherAbsenceDecisionSchema, req.body), actorOf(req)));
  }),
);

// ---------------------------------------------------------------------------
// Étudiants endettés (RG-21)
// ---------------------------------------------------------------------------

router.get(
  '/dettes',
  asyncHandler(async (req, res) => {
    res.json(await listDettes(actorOf(req)));
  }),
);

router.get(
  '/dettes/students',
  asyncHandler(async (req, res) => {
    res.json(await listDepartmentStudents(actorOf(req)));
  }),
);

router.post(
  '/dettes',
  asyncHandler(async (req, res) => {
    res.status(201).json(await createDette(parse(detteCreateSchema, req.body), actorOf(req)));
  }),
);

router.delete(
  '/dettes/:id',
  asyncHandler(async (req, res) => {
    await deleteDette(String(req.params.id), actorOf(req));
    res.json({ ok: true });
  }),
);

router.get(
  '/dettes/:id/options',
  asyncHandler(async (req, res) => {
    res.json(await getDetteOptions(String(req.params.id), actorOf(req), semestreOf(req.query.semestre)));
  }),
);

router.post(
  '/dettes/:id/choice',
  asyncHandler(async (req, res) => {
    const { groupeId } = parse(detteChoiceSchema, req.body);
    res.json(await chooseDetteGroup(String(req.params.id), groupeId, actorOf(req), semestreOf(req.body?.semestre)));
  }),
);

// ---------------------------------------------------------------------------
// Campagne de vœux de département & affectation
// ---------------------------------------------------------------------------

router.get(
  '/voeux-dept',
  asyncHandler(async (req, res) => {
    res.json(await listDeptCampaigns(actorOf(req)));
  }),
);

router.post(
  '/voeux-dept',
  asyncHandler(async (req, res) => {
    res.status(201).json(await createDeptCampaign(parse(deptCampaignSchema, req.body), actorOf(req)));
  }),
);

router.get(
  '/voeux-dept/:id',
  asyncHandler(async (req, res) => {
    res.json(await getCampaignDetail(String(req.params.id), actorOf(req)));
  }),
);

router.put(
  '/voeux-dept/:id/fiche',
  asyncHandler(async (req, res) => {
    const fiche = parse(ficheVoeuxSchema, req.body);
    res.json(await submitFiche(String(req.params.id), fiche.choix, actorOf(req), fiche.indisponibles));
  }),
);

router.post(
  '/voeux-dept/:id/relance',
  asyncHandler(async (req, res) => {
    res.json(await remindTeachers(String(req.params.id), actorOf(req)));
  }),
);

router.post(
  '/voeux-dept/:id/close',
  asyncHandler(async (req, res) => {
    res.json(await closeDeptCampaign(String(req.params.id), actorOf(req)));
  }),
);

router.post(
  '/voeux-dept/:id/proposition',
  asyncHandler(async (req, res) => {
    res.json(await proposeAffectation(String(req.params.id), actorOf(req)));
  }),
);

router.get(
  '/voeux-dept/:id/affectations',
  asyncHandler(async (req, res) => {
    res.json(await getAffectationOverview(String(req.params.id), actorOf(req)));
  }),
);

router.post(
  '/voeux-dept/:id/validate',
  asyncHandler(async (req, res) => {
    res.json(await validateAffectation(String(req.params.id), actorOf(req)));
  }),
);

router.patch(
  '/affectations/:id',
  asyncHandler(async (req, res) => {
    res.json(await assignAffectation(String(req.params.id), parse(affectationAssignSchema, req.body), actorOf(req)));
  }),
);

// ---------------------------------------------------------------------------
// Indicateurs (tableaux de bord N1 / N2 / N3)
// ---------------------------------------------------------------------------

router.get(
  '/indicators',
  asyncHandler(async (req, res) => {
    res.json(await getIndicators(actorOf(req), semestreOf(req.query.semestre)));
  }),
);

// Statistiques (graphiques N1 / N2 / N3) et charges des enseignants depuis l'EDT.
router.get(
  '/stats/overview',
  asyncHandler(async (req, res) => {
    res.json(await getStatsOverview(actorOf(req), req.query.departement ? String(req.query.departement) : undefined));
  }),
);

router.get(
  '/stats/salles',
  asyncHandler(async (req, res) => {
    const actor = actorOf(req);
    // D-04 : le personnel ATS consulte aussi le plan d'occupation (support logistique).
    const viewer = actor.role === 'A3' ? { ...actor, role: 'N3' as const } : actor;
    res.json(await getRoomOccupancy(viewer, req.query.departement ? String(req.query.departement) : undefined, req.query.salle ? String(req.query.salle) : undefined));
  }),
);

router.get(
  '/stats/charges',
  asyncHandler(async (req, res) => {
    res.json(await getTeacherLoads(actorOf(req), req.query.departement ? String(req.query.departement) : undefined));
  }),
);

// Notifications du navigateur (Web Push)
router.get('/push/public-key', (_req, res) => {
  res.json({ publicKey: getPushPublicKey() });
});

router.post(
  '/push/subscribe',
  asyncHandler(async (req, res) => {
    const sub = parse(
      z.object({ endpoint: z.string().url(), keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }) }),
      req.body?.subscription,
    );
    await savePushSubscription(actorOf(req).uid, sub, String(req.headers['user-agent'] || ''));
    res.status(201).json({ ok: true });
  }),
);

router.post(
  '/push/unsubscribe',
  asyncHandler(async (req, res) => {
    const { endpoint } = parse(z.object({ endpoint: z.string().url() }), req.body);
    await deletePushSubscription(actorOf(req).uid, endpoint);
    res.json({ ok: true });
  }),
);

/** Notification d'essai sur les appareils de l'utilisateur connecté. */
router.post(
  '/push/test',
  asyncHandler(async (req, res) => {
    await sendPushToUser(actorOf(req).uid, {
      titre: 'Notifications activées',
      message: 'Vous recevrez désormais les alertes de R2 Pédagogie, même quand l’onglet est fermé.',
      lien: '/',
      type: 'systeme',
    });
    res.json({ ok: true });
  }),
);

// ---------------------------------------------------------------------------
// Délégation du chef de département à son adjoint chargé de la pédagogie
// ---------------------------------------------------------------------------

const delegationSchema = z.object({
  delegataireId: z.string().min(1),
  perimetres: z.array(z.enum(DELEGATION_SCOPES as [string, ...string[]])).min(1),
  dateDebut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateFin: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  motif: z.string().max(300).nullable().optional(),
});

router.get(
  '/delegations',
  asyncHandler(async (req, res) => {
    const actor = actorOf(req);
    const [delegations, candidats] = await Promise.all([listDepartmentDelegations(actor), listDelegationCandidates(actor)]);
    res.json({ delegations, candidats, perimetres: SCOPE_LABELS });
  }),
);

router.post(
  '/delegations',
  asyncHandler(async (req, res) => {
    const actor = actorOf(req);
    const input = parse(delegationSchema, req.body);
    const delegation = await createDelegation(actor, input as Parameters<typeof createDelegation>[1]);
    await writeAudit({
      actor,
      action: 'delegation.create',
      entite: 'delegation',
      entiteId: delegation.id,
      metadata: {
        adjoint: delegation.delegataireNom,
        perimetres: delegation.perimetres.map((p) => SCOPE_LABELS[p]),
        du: delegation.dateDebut,
        au: delegation.dateFin || 'sans limite',
        motif: delegation.motif || undefined,
      },
    });
    res.status(201).json(delegation);
  }),
);

router.post(
  '/delegations/:id/revoke',
  asyncHandler(async (req, res) => {
    const actor = actorOf(req);
    const delegation = await revokeDelegation(actor, String(req.params.id));
    await writeAudit({
      actor,
      action: 'delegation.revoke',
      entite: 'delegation',
      entiteId: delegation.id,
      metadata: { adjoint: delegation.delegataireNom },
    });
    res.json(delegation);
  }),
);

// ===== Relances des enseignants par le chef de département =====

const reminderKindOf = (value: unknown): ReminderKind => {
  const kind = String(value) as ReminderKind;
  if (!REMINDER_KINDS.includes(kind)) throw new HttpError(404, 'Type de relance inconnu.');
  return kind;
};
const reminderWeekOf = (value: unknown) => (value === 'next' ? 'next' : 'current');

router.get(
  '/relances/:kind',
  asyncHandler(async (req, res) => {
    res.json(await previewTeacherReminders(actorOf(req), reminderKindOf(req.params.kind), reminderWeekOf(req.query.week)));
  }),
);

const reminderSendSchema = z.object({
  week: z.enum(['current', 'next']).optional(),
  teacherIds: z.array(z.string().min(1)).min(1).max(500),
});

router.post(
  '/relances/:kind',
  asyncHandler(async (req, res) => {
    const input = parse(reminderSendSchema, req.body);
    res.json(await sendTeacherReminders(actorOf(req), reminderKindOf(req.params.kind), input.week || 'current', input.teacherIds));
  }),
);

export default router;
