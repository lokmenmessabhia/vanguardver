import { createHash } from 'node:crypto';
import QRCode from 'qrcode';
import type { AuthUser } from '../auth.js';
import type { ExclusionCandidate, ExclusionCase, Group, Module } from '../../shared/types.js';
import { fetchAllRows, mapGroup, mapModule, mapSession, supabase } from '../supabase.js';
import { HttpError, sessionEnd } from '../utils.js';
import { writeAudit } from './audit.js';
import { notifyN1Department, notifyN2Faculty, notifyUser } from './notifications.js';
import { emailUser, longDate } from './mailer.js';
import { computeRateSummary } from './rates.js';
import { recordProgresTransmission } from './resilience.js';

function makeCaseId(etudiantId: string, moduleId: string): string {
  return `${etudiantId}_${moduleId}`;
}

function makeVerificationCode(caseId: string, decidedAt: string): string {
  const hash = createHash('sha256').update(`${caseId}:${decidedAt}`).digest('hex').slice(0, 12).toUpperCase();
  return `EXCL-${hash}`;
}

/**
 * Étudiants au-dessus du seuil, pour tous les groupes et modules du périmètre, en quelques requêtes
 * paginées (au lieu d'un rapport d'assiduité par couple groupe × module). Mêmes règles que
 * getGroupAttendanceReport : séances publiées ou de rattrapage tenues, CM comptés seulement si le
 * module le prévoit, absences moins justificatifs acceptés, matière comptée et seuil en nombre.
 */
async function computeExclusionCandidates(
  groups: Group[],
  modules: Module[],
  existingCases: Map<string, ExclusionCase>,
): Promise<ExclusionCandidate[]> {
  if (!groups.length || !modules.length) return [];
  const groupIds = groups.map((g) => g.id);
  const departements = [...new Set(groups.map((g) => g.departement))];
  const moduleById = new Map(modules.map((m) => [m.id, m]));

  const [sessionRows, absentRows, acceptedRows] = await Promise.all([
    fetchAllRows((from, to) =>
      supabase
        .from('seances')
        .select('id, module_id, type, groupe_id, jour, heure_debut, heure_fin, statut, appel_clos_at')
        .in('groupe_id', groupIds)
        .in('statut', ['publiee', 'rattrapage'])
        .order('id')
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase
        .from('presences')
        .select('id, seance_id, etudiant_id')
        .eq('statut', 'absent')
        .in('departement', departements)
        .order('id')
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase
        .from('justificatifs')
        .select('presence_id')
        .eq('statut', 'accepte')
        .in('departement', departements)
        .order('presence_id')
        .range(from, to),
    ),
  ]);

  const now = new Date();
  // Séances tenues par couple groupe × module.
  const heldByGroupModule = new Map<string, Set<string>>();
  const sessionKey = new Map<string, string>();
  for (const row of sessionRows) {
    const session = mapSession({
      ...row,
      semestre: '',
      enseignant_id: '',
      salle_code: '',
      departement: '',
      faculte: '',
      module_intitule: '',
      groupe_libelle: '',
      enseignant_nom: '',
      salle_libelle: '',
    });
    const mod = moduleById.get(session.moduleId);
    if (!mod) continue;
    if (session.type === 'CM' && !mod.compterAbsencesCm) continue;
    if (!(sessionEnd(session) <= now || session.appelClosAt)) continue;
    const key = `${session.groupeId}|${session.moduleId}`;
    const set = heldByGroupModule.get(key) || new Set<string>();
    set.add(session.id);
    heldByGroupModule.set(key, set);
    sessionKey.set(session.id, key);
  }

  const accepted = new Set(acceptedRows.map((r) => String(r.presence_id)));
  const unjustified = new Map<string, number>();
  for (const row of absentRows) {
    const key = sessionKey.get(String(row.seance_id));
    if (!key || accepted.has(String(row.id))) continue;
    const studentKey = `${key}|${row.etudiant_id}`;
    unjustified.set(studentKey, (unjustified.get(studentKey) || 0) + 1);
  }

  const candidates: ExclusionCandidate[] = [];
  for (const group of groups) {
    for (const mod of modules) {
      if (mod.departement !== group.departement || !mod.absencesComptees) continue;
      const held = heldByGroupModule.get(`${group.id}|${mod.id}`)?.size || 0;
      if (!held) continue;
      for (const student of group.etudiants) {
        const injustifiees = unjustified.get(`${group.id}|${mod.id}|${student.id}`) || 0;
        // RG-12 : alerte au-delà du seuil (6e absence pour un seuil de 5).
        if (injustifiees <= mod.seuilAbsences) continue;
        if (existingCases.has(makeCaseId(student.id, mod.id))) continue;
        candidates.push({
          etudiantId: student.id,
          etudiantNom: student.nom,
          moduleId: mod.id,
          moduleIntitule: mod.intitule,
          groupeId: group.id,
          groupeLibelle: group.libelle,
          departement: group.departement,
          faculte: group.faculte,
          seancesTenues: held,
          absencesInjustifiees: injustifiees,
          tauxInjustifie: injustifiees / held,
          seuil: mod.seuilAbsences,
        });
      }
    }
  }
  return candidates;
}

export async function listExclusions(
  actor: AuthUser,
): Promise<{ candidates: ExclusionCandidate[]; cases: ExclusionCase[] }> {
  if (!['N1', 'N2', 'N3'].includes(actor.role)) {
    throw new HttpError(403, 'Procédure d’exclusion réservée aux responsables pédagogiques.');
  }

  let auditQuery = supabase
    .from('audit_logs')
    .select('*')
    .eq('entite', 'exclusion')
    .order('created_at', { ascending: true });

  if (actor.role === 'N1') {
    if (!actor.departement) throw new HttpError(403, 'Département non configuré.');
    auditQuery = auditQuery.eq('departement', actor.departement);
  } else if (actor.role === 'N2') {
    if (!actor.faculte) throw new HttpError(403, 'Faculté non configurée.');
    auditQuery = auditQuery.eq('faculte', actor.faculte);
  }

  let groupQuery = supabase
    .from('groupes')
    .select('*, groupe_etudiants(etudiant_id, etudiant_nom, ordre)');
  let moduleQuery = supabase.from('modules').select('*');
  if (actor.role === 'N1' && actor.departement) {
    groupQuery = groupQuery.eq('departement', actor.departement);
    moduleQuery = moduleQuery.eq('departement', actor.departement);
  } else if (actor.role === 'N2' && actor.faculte) {
    groupQuery = groupQuery.eq('faculte', actor.faculte);
    moduleQuery = moduleQuery.eq('faculte', actor.faculte);
  }

  const [{ data: auditRows, error: auditErr }, { data: groupRows }, { data: moduleRows }] =
    await Promise.all([auditQuery, groupQuery, moduleQuery]);
  if (auditErr) throw new HttpError(500, auditErr.message);

  const casesMap = new Map<string, ExclusionCase>();
  for (const row of auditRows || []) {
    const id = String(row.entite_id);
    const meta = (row.metadata || {}) as Record<string, unknown>;
    if (row.action === 'EXCLUSION_PROPOSEE') {
      casesMap.set(id, {
        id,
        etudiantId: String(meta.etudiantId || ''),
        etudiantNom: String(meta.etudiantNom || ''),
        moduleId: String(meta.moduleId || ''),
        moduleIntitule: String(meta.moduleIntitule || ''),
        groupeId: String(meta.groupeId || ''),
        departement: String(row.departement || meta.departement || ''),
        faculte: String(row.faculte || meta.faculte || ''),
        tauxInjustifie: Number(meta.tauxInjustifie || 0),
        seuil: Number(meta.seuil || 0),
        statut: 'proposee',
        avisN1: String(meta.avis || ''),
        proposeePar: String(row.acteur_nom || 'N1'),
        proposeeAt: String(row.created_at),
      });
    } else if (row.action === 'EXCLUSION_CONFIRMEE' || row.action === 'EXCLUSION_REJETEE') {
      const existing = casesMap.get(id);
      if (existing) {
        existing.statut = row.action === 'EXCLUSION_CONFIRMEE' ? 'confirmee' : 'rejetee';
        existing.motifN2 = String(meta.motif || '');
        existing.decidedBy = String(row.acteur_nom || 'N2');
        existing.decidedAt = String(row.created_at);
        if (meta.verificationCode) existing.verificationCode = String(meta.verificationCode);
        if (meta.progresTransmittedAt) {
          existing.progresTransmittedAt = String(meta.progresTransmittedAt);
        }
        if (meta.progresKey) existing.progresKey = String(meta.progresKey);
      }
    } else if (row.action === 'PROGRES_ABSENCES_TRANSMISES') {
      const existing = casesMap.get(id);
      if (existing) {
        existing.progresTransmittedAt = String(row.created_at);
        if (meta.progresKey) existing.progresKey = String(meta.progresKey);
      }
    }
  }

  const cases = await Promise.all(
    [...casesMap.values()]
      .sort((a, b) => (a.proposeeAt < b.proposeeAt ? 1 : -1))
      .map(async (c) => {
        if (c.verificationCode && !c.verificationQrDataUrl) {
          const payload = JSON.stringify({
            ref: c.verificationCode,
            etudiant: c.etudiantNom,
            module: c.moduleId,
            statut: c.statut,
            decidedAt: c.decidedAt,
          });
          c.verificationQrDataUrl = await QRCode.toDataURL(payload, { width: 180, margin: 1 });
        }
        return c;
      }),
  );

  const groups = (groupRows || []).map((r) =>
    mapGroup(
      r,
      Array.isArray(r.groupe_etudiants) ? (r.groupe_etudiants as Record<string, unknown>[]) : [],
    ),
  );
  const modules = (moduleRows || []).map(mapModule);

  const candidates = await computeExclusionCandidates(groups, modules, casesMap);
  return { candidates, cases };
}

export async function proposeExclusion(params: {
  etudiantId: string;
  moduleId: string;
  groupeId: string;
  avis: string;
  actor: AuthUser;
}): Promise<ExclusionCase> {
  const { etudiantId, moduleId, groupeId, avis, actor } = params;
  if (actor.role !== 'N1' || !actor.departement) {
    throw new HttpError(403, 'Seul le chef de département (N1) peut instruire une exclusion.');
  }

  const [{ data: modRow }, { data: groupRow }] = await Promise.all([
    supabase.from('modules').select('*').eq('id', moduleId).maybeSingle(),
    supabase
      .from('groupes')
      .select('*, groupe_etudiants(etudiant_id, etudiant_nom, ordre)')
      .eq('id', groupeId)
      .maybeSingle(),
  ]);
  if (!modRow) throw new HttpError(404, 'Module introuvable.');
  if (!groupRow) throw new HttpError(404, 'Groupe introuvable.');

  const mod = mapModule(modRow);
  const group = mapGroup(
    groupRow,
    Array.isArray(groupRow.groupe_etudiants)
      ? (groupRow.groupe_etudiants as Record<string, unknown>[])
      : [],
  );
  if (mod.departement !== actor.departement || group.departement !== actor.departement) {
    throw new HttpError(403, 'Module ou groupe hors de votre département.');
  }

  const student = group.etudiants.find((s) => s.id === etudiantId);
  if (!student) throw new HttpError(404, 'Étudiant introuvable dans ce groupe.');

  const summary = await computeRateSummary(etudiantId, moduleId, groupeId);
  if (!summary || !summary.alerte) {
    throw new HttpError(409, 'Cet étudiant ne dépasse pas le seuil d’absentéisme injustifié.');
  }

  const caseId = makeCaseId(etudiantId, moduleId);
  const { data: existing } = await supabase
    .from('audit_logs')
    .select('id')
    .eq('entite', 'exclusion')
    .eq('entite_id', caseId)
    .eq('action', 'EXCLUSION_PROPOSEE')
    .limit(1);
  if (existing?.length) {
    throw new HttpError(409, 'Une proposition d’exclusion existe déjà pour cet étudiant sur ce module.');
  }

  await writeAudit({
    actor,
    action: 'EXCLUSION_PROPOSEE',
    entite: 'exclusion',
    entiteId: caseId,
    metadata: {
      etudiantId,
      etudiantNom: student.nom,
      moduleId,
      moduleIntitule: mod.intitule,
      groupeId,
      departement: mod.departement,
      faculte: mod.faculte,
      tauxInjustifie: summary.tauxInjustifie,
      seuil: summary.seuil,
      avis: avis.trim(),
    },
  });

  await notifyN2Faculty(
    mod.faculte,
    {
      type: 'seuil',
      titre: 'Proposition d’exclusion pour absentéisme',
      message: `${student.nom} (${mod.intitule}, ${Math.round(summary.tauxInjustifie * 100)} %) proposé(e) à l’exclusion par N1.`,
      lien: '/justificatifs',
    },
    `excl_prop_${caseId}`,
  );

  await notifyUser(
    etudiantId,
    {
      type: 'seuil',
      titre: 'Procédure d’exclusion instruite',
      message: `Votre département a transmis un avis motivé d’exclusion en ${mod.intitule} au Doyen (N2).`,
      lien: '/mes-absences',
    },
    `excl_prop_stu_${caseId}`,
  );

  const list = await listExclusions(actor);
  const created = list.cases.find((c) => c.id === caseId);
  if (!created) throw new HttpError(500, 'Erreur lors de la création du dossier.');
  return created;
}

export async function decideExclusion(params: {
  caseId: string;
  decision: 'confirmee' | 'rejetee';
  motif: string;
  actor: AuthUser;
}): Promise<{ exclusion: ExclusionCase; progresWarning?: string }> {
  const { caseId, decision, motif, actor } = params;
  if (actor.role !== 'N2' || !actor.faculte) {
    throw new HttpError(403, 'Seul le Doyen (N2) peut confirmer ou rejeter une exclusion.');
  }

  const list = await listExclusions(actor);
  const current = list.cases.find((c) => c.id === caseId);
  if (!current) throw new HttpError(404, 'Dossier d’exclusion introuvable.');
  if (current.faculte !== actor.faculte) {
    throw new HttpError(403, 'Dossier hors de votre faculté.');
  }
  if (current.statut !== 'proposee') {
    throw new HttpError(409, 'Ce dossier d’exclusion a déjà reçu une décision.');
  }

  const decidedAt = new Date().toISOString();
  const verificationCode = makeVerificationCode(caseId, decidedAt);
  let progresTransmittedAt: string | undefined;
  let progresKey: string | undefined;
  let progresWarning: string | undefined;

  if (decision === 'confirmee') {
    progresKey = `progres_excl_${caseId}`;
    const tx = recordProgresTransmission(progresKey, {
      etudiantId: current.etudiantId,
      moduleId: current.moduleId,
      tauxInjustifie: current.tauxInjustifie,
      decision: 'EXCLUSION_EXAMEN',
      verificationCode,
    });
    if (tx.degraded) {
      progresWarning =
        'Mode dégradé : l’API PROGRES n’a pas répondu. La décision est enregistrée et la transmission sera rejouée idempotentement.';
    } else {
      progresTransmittedAt = tx.transmittedAt;
    }
  }

  await writeAudit({
    actor,
    action: decision === 'confirmee' ? 'EXCLUSION_CONFIRMEE' : 'EXCLUSION_REJETEE',
    entite: 'exclusion',
    entiteId: caseId,
    metadata: {
      etudiantId: current.etudiantId,
      moduleId: current.moduleId,
      motif: motif.trim(),
      verificationCode,
      progresKey,
      progresTransmittedAt,
    },
  });

  if (progresTransmittedAt) {
    await writeAudit({
      actor,
      action: 'PROGRES_ABSENCES_TRANSMISES',
      entite: 'exclusion',
      entiteId: caseId,
      metadata: {
        progresKey,
        etudiantId: current.etudiantId,
        moduleId: current.moduleId,
      },
    });
  }

  emailUser(current.etudiantId, {
    subject: decision === 'confirmee' ? `Décision officielle : exclusion de l’examen — ${current.moduleIntitule}` : `Exclusion non retenue — ${current.moduleIntitule}`,
    heading: decision === 'confirmee' ? 'Exclusion de l’examen pour absentéisme' : 'La proposition d’exclusion est rejetée',
    message:
      decision === 'confirmee'
        ? `Le doyen confirme votre exclusion de l’examen de ${current.moduleIntitule} pour absentéisme. Référence de vérification : ${verificationCode}.`
        : `Le doyen a rejeté la proposition d’exclusion en ${current.moduleIntitule}.`,
    details: [`Motif : ${motif.trim()}`],
    actionPath: '/mes-absences',
  });
  await Promise.all([
    notifyUser(
      current.etudiantId,
      {
        type: 'seuil',
        titre: decision === 'confirmee' ? 'Décision officielle : exclusion' : 'Proposition d’exclusion rejetée',
        message:
          decision === 'confirmee'
            ? `Décision N2 (${verificationCode}) : exclusion confirmée en ${current.moduleIntitule}. Motif : ${motif.trim()}`
            : `Votre dossier d’exclusion en ${current.moduleIntitule} a été rejeté par N2. Motif : ${motif.trim()}`,
        lien: '/mes-absences',
      },
      `excl_dec_stu_${caseId}`,
    ),
    notifyN1Department(
      current.departement,
      {
        type: 'seuil',
        titre: decision === 'confirmee' ? 'Exclusion confirmée par N2' : 'Exclusion rejetée par N2',
        message: `${current.etudiantNom} (${current.moduleIntitule}) : ${decision === 'confirmee' ? `confirmée (${verificationCode})` : 'rejetée'}.`,
        lien: '/justificatifs',
      },
      `excl_dec_n1_${caseId}`,
    ),
  ]);

  const updated = (await listExclusions(actor)).cases.find((c) => c.id === caseId);
  if (!updated) throw new HttpError(500, 'Dossier introuvable après décision.');
  return { exclusion: updated, progresWarning };
}

export async function transmitAbsencesToProgres(params: {
  caseId?: string;
  groupId?: string;
  moduleId?: string;
  actor: AuthUser;
}): Promise<{ transmitted: boolean; duplicate: boolean; degraded: boolean; idempotencyKey: string; message: string }> {
  const { caseId, groupId, moduleId, actor } = params;
  if (!['N1', 'N2'].includes(actor.role)) {
    throw new HttpError(403, 'Transmission vers PROGRES réservée aux responsables N1/N2.');
  }
  const key = caseId
    ? `progres_excl_${caseId}`
    : `progres_grp_${groupId || 'all'}_${moduleId || 'all'}`;

  const tx = recordProgresTransmission(key, {
    caseId,
    groupId,
    moduleId,
    transmittedBy: actor.uid,
  });

  if (tx.degraded) {
    return {
      transmitted: false,
      duplicate: false,
      degraded: true,
      idempotencyKey: key,
      message: 'Mode dégradé : le mock PROGRES est indisponible. Réessayez sans risque de doublon grâce à la clé d’idempotence.',
    };
  }

  if (!tx.duplicate) {
    await writeAudit({
      actor,
      action: 'PROGRES_ABSENCES_TRANSMISES',
      entite: caseId ? 'exclusion' : 'groupe',
      entiteId: caseId || groupId || 'global',
      metadata: { progresKey: key, moduleId: moduleId || null },
    });
  }

  return {
    transmitted: true,
    duplicate: tx.duplicate,
    degraded: false,
    idempotencyKey: key,
    message: tx.duplicate
      ? `Déjà transmis à PROGRES (clé idempotente ${key} — aucun doublon créé).`
      : `Absences finalisées transmises à PROGRES (clé ${key}).`,
  };
}
