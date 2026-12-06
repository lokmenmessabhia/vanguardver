import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { AuthUser } from '../auth.js';
import { requireAuth } from '../auth.js';
import type { Group, Module, Room, UserProfile } from '../../shared/types.js';
import { JUSTIFICATION_MAX_BYTES, JUSTIFICATION_MAX_LABEL, JUSTIFICATION_MIME_TYPES } from '../../shared/justification.js';
import { asyncHandler, HttpError } from '../utils.js';
import {
  JUSTIFICATIONS_BUCKET,
  bucketForObjectPath,
  createSignedUrl,
  removeObject,
  uploadObject,
} from '../storage.js';
import {
  mapGroup,
  mapModule,
  mapRoom,
  mapSession,
  mapUserProfile,
  supabase,
} from '../supabase.js';
import {
  attendanceSchema,
  exclusionDecisionSchema,
  exclusionProposalSchema,
  justificationDecisionSchema,
  moduleThresholdSchema,
  memoireCreateSchema,
  memoireTransitionSchema,
  orcidImportSchema,
  qrScanSchema,
  qrValidationSchema,
  rattrapageDecisionSchema,
  rattrapageProposalSchema,
  resilienceUpdateSchema,
  resourceMetadataSchema,
  sessionInputSchema,
  voeuCampaignSchema,
  voeuSubmissionSchema,
  cvUpsertSchema,
} from '../schemas.js';
import {
  closeAttendance,
  decideJustification,
  getJustification,
  getRoster,
  listJustifications,
  saveAttendance,
  submitJustification,
} from '../services/attendance.js';
import { listAuditLogs } from '../services/audit.js';
import { listReceivedDelegations } from '../services/delegations.js';
import {
  decideExclusion,
  listExclusions,
  proposeExclusion,
  transmitAbsencesToProgres,
} from '../services/exclusions.js';
import { issueQrToken, scanQr, validateQrScan } from '../services/qr.js';
import {
  buildGroupAttendanceCsv,
  getGroupAttendanceReport,
  updateModuleThreshold,
} from '../services/rates.js';
import {
  getResilienceStatus,
  recordProgresTransmission,
  updateResilienceStatus,
} from '../services/resilience.js';
import {
  createResource,
  addResourceVersion,
  getResourceDetail,
  getResourceForDownload,
  listResources,
  validateUpload,
} from '../services/resources.js';
import {
  createSession,
  decideRattrapage,
  deleteDraftSession,
  getGroup,
  getRoom,
  listRattrapages,
  listSessionsForActor,
  proposeRattrapage,
  publishTimetable,
  updateDraftSession,
} from '../services/sessions.js';
import {
  closeVoeuCampaign,
  createVoeuCampaign,
  getVoeuStats,
  listVoeuCampaigns,
  listVoeus,
  submitVoeu,
} from '../services/voeux.js';
import { listCvs, upsertCv } from '../services/cvs.js';
import { computeModuleAffectation } from '../services/affectations.js';
import { advanceMemoire, createMemoire, listMemoires } from '../services/memoires.js';
import { deletePublication, importOrcidPublications, listPublications } from '../services/publications.js';
import { updateModuleAttendanceSettings } from '../services/settings.js';
import extensionsRouter from './extensions.js';
import { getNotificationPreferences, saveNotificationPreferences } from '../services/notificationPreferences.js';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new HttpError(422, 'Données invalides.', result.error.flatten());
  }
  return result.data;
}

function mapGroupsWithMembers(rows: Record<string, unknown>[] | null): Group[] {
  return (rows || []).map((row) => {
    const members = Array.isArray(row.groupe_etudiants)
      ? (row.groupe_etudiants as Record<string, unknown>[])
      : [];
    return mapGroup(row, members);
  });
}

router.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'r2-pedagogie', time: new Date().toISOString() });
});

router.get(
  '/mock/r13/availability',
  asyncHandler(async (req, res) => {
    const code = String(req.query.room || req.query.code || '');
    if (!code) throw new HttpError(422, 'Salle obligatoire.');
    if (getResilienceStatus().r13Degraded) {
      return res.status(503).json({
        room: code,
        available: true,
        status: 'degraded',
        degraded: true,
        source: 'R13-mock',
        message: 'Service R13 indisponible : mode dégradé actif (vérification locale).',
      });
    }
    const room = await getRoom(code);
    return res.json({
      room: room.code,
      available: room.statut !== 'maintenance',
      status: room.statut,
      degraded: false,
      source: 'R13-mock',
      checkedAt: new Date().toISOString(),
    });
  }),
);

router.get(
  '/mock/r13/rooms',
  asyncHandler(async (_req, res) => {
    const { data, error } = await supabase.from('salles').select('*');
    if (error) throw new HttpError(500, error.message);
    res.json((data || []).map(mapRoom));
  }),
);

router.get(
  '/mock/progres/groupes/:id/etudiants',
  asyncHandler(async (req, res) => {
    const group = await getGroup(String(req.params.id));
    res.json({ groupId: group.id, students: group.etudiants });
  }),
);

router.post(
  '/mock/progres/absences',
  asyncHandler(async (req, res) => {
    const key = String(req.headers['idempotency-key'] || req.body?.idempotencyKey || '');
    if (!key) throw new HttpError(422, 'Idempotency-Key obligatoire.');
    const tx = recordProgresTransmission(key, req.body);
    if (tx.degraded) {
      return res.status(503).json({
        ok: false,
        degraded: true,
        idempotencyKey: key,
        error: 'Mock PROGRES indisponible (mode dégradé).',
      });
    }
    return res.status(tx.duplicate ? 200 : 201).json({
      ok: true,
      duplicate: tx.duplicate,
      idempotencyKey: key,
      transmittedAt: tx.transmittedAt,
    });
  }),
);

router.use(requireAuth);
// Paramètres, calendrier, EMD, absences enseignants, dettes, vœux de département, éditions.
router.use(extensionsRouter);

router.get(
  '/me',
  asyncHandler(async (req, res) => {
    const user = req.user as AuthUser;
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', user.uid)
      .maybeSingle();
    if (error) throw new HttpError(500, error.message);
    res.json({
      uid: user.uid,
      email: user.email,
      role: user.role,
      departement: user.departement,
      faculte: user.faculte,
      groupeIds: user.groupeIds || [],
      moduleIds: user.moduleIds || [],
      profile: data ? mapUserProfile(data) : null,
      delegation: user.delegation || null,
      delegationsRecues: await listReceivedDelegations(user.uid),
    });
  }),
);

router.get(
  '/catalog',
  asyncHandler(async (req, res) => {
    const user = req.user as AuthUser;
    let modules: Module[] = [];
    let groups: Group[] = [];
    let teachers: UserProfile[] = [];
    let rooms: Room[] = [];

    if (user.role === 'N1') {
      const [mods, grps, teach, rms] = await Promise.all([
        supabase.from('modules').select('*').eq('departement', user.departement || ''),
        supabase
          .from('groupes')
          .select('*, groupe_etudiants(etudiant_id, etudiant_nom, ordre)')
          .eq('departement', user.departement || ''),
        // Un enseignant peut intervenir dans plusieurs départements de la faculté.
        supabase
          .from('users')
          .select('*')
          .eq('profil', 'A2')
          .eq('faculte', user.faculte || ''),
        supabase.from('salles').select('*'),
      ]);
      modules = (mods.data || []).map(mapModule);
      groups = mapGroupsWithMembers(grps.data);
      teachers = (teach.data || []).map(mapUserProfile);
      rooms = (rms.data || []).map(mapRoom);
    } else if (user.role === 'A2') {
      const moduleIds = user.moduleIds || [];
      const [modsRes, grpsDeptRes, sessionsRes, selfRes, rmsRes] = await Promise.all([
        moduleIds.length
          ? supabase.from('modules').select('*').in('id', moduleIds)
          : Promise.resolve({ data: [] }),
        user.departement
          ? supabase
              .from('groupes')
              .select('*, groupe_etudiants(etudiant_id, etudiant_nom, ordre)')
              .eq('departement', user.departement)
          : Promise.resolve({ data: [] }),
        supabase.from('seances').select('groupe_id').eq('enseignant_id', user.uid),
        supabase.from('users').select('*').eq('id', user.uid).maybeSingle(),
        supabase.from('salles').select('*'),
      ]);
      modules = (modsRes.data || []).map(mapModule);
      const deptGroups = mapGroupsWithMembers(grpsDeptRes.data);
      const deptGroupIds = new Set(deptGroups.map((g) => g.id));
      const extraGroupIds = [
        ...new Set((sessionsRes.data || []).map((row) => String(row.groupe_id))),
      ].filter((id) => Boolean(id) && !deptGroupIds.has(id));
      if (extraGroupIds.length) {
        const { data: extraGrps } = await supabase
          .from('groupes')
          .select('*, groupe_etudiants(etudiant_id, etudiant_nom, ordre)')
          .in('id', extraGroupIds);
        groups = [...deptGroups, ...mapGroupsWithMembers(extraGrps)];
      } else {
        groups = deptGroups;
      }
      if (selfRes.data) teachers = [mapUserProfile(selfRes.data)];
      rooms = (rmsRes.data || []).map(mapRoom);
    } else if (user.role === 'A1') {
      const moduleIds = user.moduleIds || [];
      const groupIds = user.groupeIds || [];
      const [modsRes, grpsRes, rmsRes] = await Promise.all([
        moduleIds.length
          ? supabase.from('modules').select('*').in('id', moduleIds)
          : Promise.resolve({ data: [] }),
        groupIds.length
          ? supabase
              .from('groupes')
              .select('*, groupe_etudiants(etudiant_id, etudiant_nom, ordre)')
              .in('id', groupIds)
          : Promise.resolve({ data: [] }),
        supabase.from('salles').select('*'),
      ]);
      modules = (modsRes.data || []).map(mapModule);
      groups = mapGroupsWithMembers(grpsRes.data);
      rooms = (rmsRes.data || []).map(mapRoom);
    } else if (user.role === 'N2') {
      // Doyen (N2) : lecture restreinte aux départements de la faculté supervisée.
      const [mods, grps, teach, rms] = await Promise.all([
        supabase.from('modules').select('*').eq('faculte', user.faculte || ''),
        supabase
          .from('groupes')
          .select('*, groupe_etudiants(etudiant_id, etudiant_nom, ordre)')
          .eq('faculte', user.faculte || ''),
        supabase.from('users').select('*').eq('profil', 'A2').eq('faculte', user.faculte || ''),
        supabase.from('salles').select('*'),
      ]);
      modules = (mods.data || []).map(mapModule);
      groups = mapGroupsWithMembers(grps.data);
      teachers = (teach.data || []).map(mapUserProfile);
      rooms = (rms.data || []).map(mapRoom);
    } else {
      // Rectorat (N3) : consultation globale.
      const [mods, grps, teach, rms] = await Promise.all([
        supabase.from('modules').select('*'),
        supabase
          .from('groupes')
          .select('*, groupe_etudiants(etudiant_id, etudiant_nom, ordre)'),
        supabase.from('users').select('*').eq('profil', 'A2'),
        supabase.from('salles').select('*'),
      ]);
      modules = (mods.data || []).map(mapModule);
      groups = mapGroupsWithMembers(grps.data);
      teachers = (teach.data || []).map(mapUserProfile);
      rooms = (rms.data || []).map(mapRoom);
    }

    res.json({ modules, groups, teachers, rooms });
  }),
);

router.get(
  '/sessions',
  asyncHandler(async (req, res) => {
    const user = req.user as AuthUser;
    const semestre = String(req.query.semestre || '2026-S1');
    const sessions = await listSessionsForActor(user, semestre);
    res.json(sessions);
  }),
);

router.post(
  '/sessions',
  asyncHandler(async (req, res) => {
    const input = parse(sessionInputSchema, req.body);
    const session = await createSession(input, req.user as AuthUser);
    res.status(201).json(session);
  }),
);

router.patch(
  '/sessions/:id',
  asyncHandler(async (req, res) => {
    const input = parse(sessionInputSchema, req.body);
    const session = await updateDraftSession(String(req.params.id), input, req.user as AuthUser);
    res.json(session);
  }),
);

router.delete(
  '/sessions/:id',
  asyncHandler(async (req, res) => {
    const rawScope = req.query.scope || req.body?.scope;
    const scope = rawScope === 'series' ? 'series' : 'single';
    const result = await deleteDraftSession(String(req.params.id), req.user as AuthUser, scope);
    res.json(result);
  }),
);

router.post(
  '/timetable/publish',
  asyncHandler(async (req, res) => {
    const semestre = String(req.body?.semestre || '2026-S1');
    const result = await publishTimetable(req.user as AuthUser, semestre);
    res.json(result);
  }),
);

router.get(
  '/rooms/:code/availability',
  asyncHandler(async (req, res) => {
    const room = await getRoom(String(req.params.code));
    res.json({
      code: room.code,
      disponible: room.statut !== 'maintenance',
      statut: room.statut,
      source: 'R13-mock',
    });
  }),
);

router.get(
  '/sessions/:id/qr/token',
  asyncHandler(async (req, res) => {
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const xfHost = typeof req.headers['x-forwarded-host'] === 'string' ? req.headers['x-forwarded-host'] : undefined;
    const xfProto = typeof req.headers['x-forwarded-proto'] === 'string' ? req.headers['x-forwarded-proto'] : 'http';
    const requestOrigin = originHeader || (xfHost ? `${xfProto}://${xfHost}` : undefined);
    const data = await issueQrToken(String(req.params.id), req.user as AuthUser, requestOrigin);
    res.json(data);
  }),
);

router.post(
  '/qr/scan',
  asyncHandler(async (req, res) => {
    const input = parse(qrScanSchema, req.body);
    const result = await scanQr(input.token, req.user as AuthUser);
    res.status(result.duplicate ? 200 : 201).json(result);
  }),
);

router.post(
  '/sessions/:id/qr/validate',
  asyncHandler(async (req, res) => {
    const input = parse(qrValidationSchema, req.body);
    const presence = await validateQrScan({
      sessionId: String(req.params.id),
      etudiantId: input.etudiantId,
      decision: input.decision,
      actor: req.user as AuthUser,
    });
    res.json(presence);
  }),
);

router.get(
  '/sessions/:id/roster',
  asyncHandler(async (req, res) => {
    const user = req.user as AuthUser;
    if (user.role === 'A1' || user.role === 'A3') {
      throw new HttpError(403, 'Liste d’appel réservée aux enseignants et aux responsables.');
    }
    const data = await getRoster(String(req.params.id), user);
    res.json(data);
  }),
);

router.post(
  '/sessions/:id/attendance',
  asyncHandler(async (req, res) => {
    const input = parse(attendanceSchema, req.body);
    const result = await saveAttendance(String(req.params.id), input.records, req.user as AuthUser);
    res.json(result);
  }),
);

router.post(
  '/sessions/:id/close',
  asyncHandler(async (req, res) => {
    const result = await closeAttendance(String(req.params.id), req.user as AuthUser);
    res.json(result);
  }),
);

router.get(
  '/me/absences',
  asyncHandler(async (req, res) => {
    const user = req.user as AuthUser;
    if (user.role !== 'A1') {
      throw new HttpError(403, 'Réservé aux étudiants.');
    }
    const { getStudentAbsenceDashboard } = await import('../services/rates.js');
    const data = await getStudentAbsenceDashboard(
      user.uid,
      user.moduleIds || [],
      user.groupeIds || [],
    );
    res.json(data);
  }),
);

router.post(
  '/absences/:presenceId/justification',
  upload.single('fichier'),
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) throw new HttpError(422, 'Fichier obligatoire.');
    if (!JUSTIFICATION_MIME_TYPES.includes(file.mimetype) || file.size > JUSTIFICATION_MAX_BYTES) {
      throw new HttpError(422, `Justificatif accepté : PDF, JPG ou PNG, ${JUSTIFICATION_MAX_LABEL} maximum.`);
    }
    const ext = path.extname(file.originalname).toLowerCase() || '.bin';
    const objectPath = `justifications/${req.user!.uid}/${randomUUID()}${ext}`;
    await uploadObject(JUSTIFICATIONS_BUCKET, objectPath, file.buffer, file.mimetype);
    let justification;
    try {
      justification = await submitJustification({
        presenceId: String(req.params.presenceId),
        actor: req.user as AuthUser,
        fichier: objectPath,
        fichierNom: file.originalname,
      });
    } catch (error) {
      await removeObject(JUSTIFICATIONS_BUCKET, objectPath);
      throw error;
    }
    res.status(201).json(justification);
  }),
);

router.get(
  '/justifications',
  asyncHandler(async (req, res) => {
    const statut = req.query.statut
      ? (String(req.query.statut) as 'en_attente' | 'accepte' | 'refuse')
      : undefined;
    const justifications = await listJustifications(req.user as AuthUser, statut);
    res.json(justifications);
  }),
);

router.patch(
  '/justifications/:id',
  asyncHandler(async (req, res) => {
    const input = parse(justificationDecisionSchema, req.body);
    const justification = await decideJustification({
      id: String(req.params.id),
      actor: req.user as AuthUser,
      statut: input.statut,
      motif: input.motif || '',
    });
    res.json(justification);
  }),
);

router.get(
  '/justifications/:id/file',
  asyncHandler(async (req, res) => {
    const justification = await getJustification(String(req.params.id));
    const user = req.user as AuthUser;
    // Données personnelles (parfois médicales) : seuls l'étudiant et le chef de son département ouvrent le fichier.
    const allowed =
      (user.role === 'N1' && user.departement === justification.departement) ||
      (user.role === 'A1' && user.uid === justification.etudiantId);
    if (!allowed) throw new HttpError(403, 'Accès au justificatif non autorisé.');
    const signedUrl = await createSignedUrl(
      bucketForObjectPath(justification.fichier),
      justification.fichier,
      justification.fichierNom,
    );
    res.redirect(302, signedUrl);
  }),
);

router.get(
  '/resources',
  asyncHandler(async (req, res) => {
    const moduleId = String(req.query.moduleId || '');
    if (!moduleId) throw new HttpError(422, 'moduleId obligatoire.');
    const resources = await listResources(moduleId, req.user as AuthUser);
    res.json(resources);
  }),
);

router.post(
  '/resources',
  upload.single('fichier'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new HttpError(422, 'Fichier obligatoire.');
    validateUpload(req.file);
    const metadata = parse(resourceMetadataSchema, req.body);
    const resource = await createResource({
      actor: req.user as AuthUser,
      moduleId: metadata.moduleId,
      type: metadata.type,
      intitule: metadata.intitule || '',
      audienceGroupeId: metadata.audienceGroupeId || undefined,
      file: req.file,
    });
    res.status(201).json(resource);
  }),
);

router.get(
  '/resources/:id',
  asyncHandler(async (req, res) => {
    const detail = await getResourceDetail(String(req.params.id), req.user as AuthUser);
    res.json(detail);
  }),
);

router.post(
  '/resources/:id/versions',
  upload.single('fichier'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new HttpError(422, 'Fichier obligatoire.');
    validateUpload(req.file);
    const resource = await addResourceVersion({
      actor: req.user as AuthUser,
      resourceId: String(req.params.id),
      file: req.file,
      commentaire: String(req.body?.commentaire || ''),
    });
    res.status(201).json(resource);
  }),
);

router.get(
  '/resources/:id/download',
  asyncHandler(async (req, res) => {
    const versionId = req.query.version ? String(req.query.version) : undefined;
    const { signedUrl } = await getResourceForDownload(
      String(req.params.id),
      req.user as AuthUser,
      versionId,
    );
    res.redirect(302, signedUrl);
  }),
);

// N-04 : canaux choisis par l'utilisateur (application toujours ; e-mail et navigateur facultatifs).
router.get(
  '/notifications/preferences',
  asyncHandler(async (req, res) => {
    res.json(await getNotificationPreferences(req.user!.uid));
  }),
);

router.put(
  '/notifications/preferences',
  asyncHandler(async (req, res) => {
    res.json(await saveNotificationPreferences(req.user!.uid, req.body));
  }),
);

router.post(
  '/notifications/read-all',
  asyncHandler(async (req, res) => {
    const { error } = await supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', req.user!.uid)
      .is('read_at', null);
    if (error) throw new HttpError(500, error.message);
    res.json({ ok: true });
  }),
);

router.post(
  '/notifications/:id/read',
  asyncHandler(async (req, res) => {
    const { data, error } = await supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', String(req.params.id))
      .eq('user_id', req.user!.uid)
      .select('id')
      .maybeSingle();
    if (error) throw new HttpError(500, error.message);
    if (!data) throw new HttpError(404, 'Notification introuvable.');
    res.json({ ok: true });
  }),
);

router.patch(
  '/modules/:id/threshold',
  asyncHandler(async (req, res) => {
    const input = parse(moduleThresholdSchema, req.body);
    const updated =
      input.seuilAbsences !== undefined
        ? await updateModuleAttendanceSettings(
            String(req.params.id),
            { seuilAbsences: input.seuilAbsences },
            req.user as AuthUser,
          )
        : await updateModuleThreshold(String(req.params.id), input.seuilAbsence!, req.user as AuthUser);
    res.json(updated);
  }),
);

router.post(
  '/sessions/:id/rattrapage',
  asyncHandler(async (req, res) => {
    const input = parse(rattrapageProposalSchema, req.body);
    const created = await proposeRattrapage({
      originalSessionId: String(req.params.id),
      jour: input.jour,
      creneau: input.creneau,
      salleCode: input.salleCode,
      motif: input.motif,
      actor: req.user as AuthUser,
    });
    res.status(201).json(created);
  }),
);

router.get(
  '/rattrapages',
  asyncHandler(async (req, res) => {
    const items = await listRattrapages(req.user as AuthUser);
    res.json(items);
  }),
);

router.post(
  '/rattrapages/:id/decision',
  asyncHandler(async (req, res) => {
    const input = parse(rattrapageDecisionSchema, req.body);
    const updated = await decideRattrapage({
      id: String(req.params.id),
      decision: input.decision,
      motif: input.motif || '',
      actor: req.user as AuthUser,
    });
    res.json(updated);
  }),
);

router.get(
  '/groups/:id/attendance-report',
  asyncHandler(async (req, res) => {
    const moduleId = req.query.moduleId ? String(req.query.moduleId) : undefined;
    const report = await getGroupAttendanceReport(
      String(req.params.id),
      moduleId,
      req.user as AuthUser,
    );
    if (req.query.format === 'csv') {
      const csv = buildGroupAttendanceCsv(report);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="assiduite-${report.groupId}${moduleId ? `-${moduleId}` : ''}.csv"`,
      );
      return res.send(csv);
    }
    return res.json(report);
  }),
);

router.get(
  '/exclusions',
  asyncHandler(async (req, res) => {
    const data = await listExclusions(req.user as AuthUser);
    res.json(data);
  }),
);

router.post(
  '/exclusions',
  asyncHandler(async (req, res) => {
    const input = parse(exclusionProposalSchema, req.body);
    const created = await proposeExclusion({
      etudiantId: input.etudiantId,
      moduleId: input.moduleId,
      groupeId: input.groupeId,
      avis: input.avis,
      actor: req.user as AuthUser,
    });
    res.status(201).json(created);
  }),
);

router.patch(
  '/exclusions/:id',
  asyncHandler(async (req, res) => {
    const input = parse(exclusionDecisionSchema, req.body);
    const result = await decideExclusion({
      caseId: String(req.params.id),
      decision: input.decision,
      motif: input.motif,
      actor: req.user as AuthUser,
    });
    res.json(result);
  }),
);

router.post(
  '/progres/transmit-absences',
  asyncHandler(async (req, res) => {
    const result = await transmitAbsencesToProgres({
      caseId: req.body?.caseId ? String(req.body.caseId) : undefined,
      groupId: req.body?.groupId ? String(req.body.groupId) : undefined,
      moduleId: req.body?.moduleId ? String(req.body.moduleId) : undefined,
      actor: req.user as AuthUser,
    });
    res.json(result);
  }),
);

router.get(
  '/audit-logs',
  asyncHandler(async (req, res) => {
    const logs = await listAuditLogs(req.user as AuthUser, {
      entite: req.query.entite ? String(req.query.entite) : undefined,
      entiteId: req.query.entiteId ? String(req.query.entiteId) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
      delegationOnly: req.query.delegation === '1',
    });
    res.json(logs);
  }),
);

router.get(
  '/voeux/campagnes',
  asyncHandler(async (req, res) => {
    const user = req.user as AuthUser;
    const campaigns = await listVoeuCampaigns(user);
    res.json(campaigns);
  }),
);

router.post(
  '/voeux/campagnes',
  asyncHandler(async (req, res) => {
    const input = parse(voeuCampaignSchema, req.body);
    const campaign = await createVoeuCampaign(input.moduleId, req.user as AuthUser);
    res.status(201).json(campaign);
  }),
);

router.post(
  '/voeux/campagnes/:id/close',
  asyncHandler(async (req, res) => {
    const campaign = await closeVoeuCampaign(String(req.params.id), req.user as AuthUser);
    res.json(campaign);
  }),
);

router.get(
  '/voeux/campagnes/:id/stats',
  asyncHandler(async (req, res) => {
    const stats = await getVoeuStats(String(req.params.id), req.user as AuthUser);
    res.json(stats);
  }),
);

router.get(
  '/voeux/campagnes/:id/voeux',
  asyncHandler(async (req, res) => {
    const items = await listVoeus(String(req.params.id), req.user as AuthUser);
    res.json(items);
  }),
);

router.post(
  '/voeux',
  asyncHandler(async (req, res) => {
    const input = parse(voeuSubmissionSchema, req.body);
    const voeu = await submitVoeu({ ...input, actor: req.user as AuthUser });
    res.status(201).json(voeu);
  }),
);

router.get(
  '/cvs',
  asyncHandler(async (req, res) => {
    const cvs = await listCvs(req.user as AuthUser);
    res.json(cvs);
  }),
);

router.post(
  '/cvs',
  asyncHandler(async (req, res) => {
    const input = parse(cvUpsertSchema, req.body);
    const actor = req.user as AuthUser;
    const targetUserId = req.body?.userId ? String(req.body.userId) : actor.uid;
    const cv = await upsertCv({
      userId: targetUserId,
      actor,
      grade: input.grade ?? '',
      formation: input.formation ?? '',
      enseignement: input.enseignement ?? '',
      recherche: input.recherche ?? '',
      encadrements: input.encadrements ?? '',
    });
    res.status(201).json(cv);
  }),
);

router.get(
  '/affectations/modules/:id',
  asyncHandler(async (req, res) => {
    const affectation = await computeModuleAffectation(String(req.params.id), req.user as AuthUser);
    res.json(affectation);
  }),
);

router.get(
  '/memoires',
  asyncHandler(async (req, res) => {
    const memoires = await listMemoires(req.user as AuthUser);
    res.json(memoires);
  }),
);

router.post(
  '/memoires',
  asyncHandler(async (req, res) => {
    const input = parse(memoireCreateSchema, req.body);
    const memoire = await createMemoire({
      encadrantId: input.encadrantId,
      etudiantId: input.etudiantId,
      moduleId: input.moduleId,
      sujet: input.sujet ?? '',
      actor: req.user as AuthUser,
    });
    res.status(201).json(memoire);
  }),
);

router.patch(
  '/memoires/:id',
  asyncHandler(async (req, res) => {
    const input = parse(memoireTransitionSchema, req.body);
    const memoire = await advanceMemoire(String(req.params.id), input.statut, req.user as AuthUser);
    res.json(memoire);
  }),
);

router.get(
  '/publications',
  asyncHandler(async (req, res) => {
    const publications = await listPublications(req.user as AuthUser);
    res.json(publications);
  }),
);

router.post(
  '/publications/orcid',
  asyncHandler(async (req, res) => {
    const input = parse(orcidImportSchema, req.body);
    const result = await importOrcidPublications(input.orcid, req.user as AuthUser);
    res.json(result);
  }),
);

router.delete(
  '/publications/:id',
  asyncHandler(async (req, res) => {
    await deletePublication(String(req.params.id), req.user as AuthUser);
    res.status(204).send();
  }),
);

router.get('/mock/resilience', (_req, res) => {
  res.json(getResilienceStatus());
});

router.post(
  '/mock/resilience',
  asyncHandler(async (req, res) => {
    const user = req.user as AuthUser;
    if (!['N1', 'N2', 'N3'].includes(user.role)) {
      throw new HttpError(403, 'Réservé aux responsables pour la démonstration de résilience.');
    }
    const patch = parse(resilienceUpdateSchema, req.body);
    res.json(updateResilienceStatus(patch));
  }),
);

export default router;
