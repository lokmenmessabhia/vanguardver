import type { Module, Presence, Session } from '../shared/types.js';
import { sessionEnd } from './utils.js';

/**
 * Groupes dans lesquels un étudiant suit un module : ceux de ses appels (présence ou absence)
 * dans ce module, plus le groupe imposé par l'appelant. Sans aucun appel, on retombe sur les
 * groupes du profil. Un étudiant en dette suit souvent le module dans un autre groupe que le sien.
 */
export function moduleGroups(presences: Pick<Presence, 'groupeId'>[], explicit: string | undefined, fallback: string[]): string[] {
  const groups = new Set<string>();
  if (explicit) groups.add(explicit);
  for (const presence of presences) if (presence.groupeId) groups.add(presence.groupeId);
  if (groups.size === 0) for (const group of fallback) if (group) groups.add(group);
  return [...groups];
}

/** Séance tenue : publiée (ou rattrapage), terminée ou appel clos ; CM seulement si le module les compte (RG-11). */
export function isHeldSession(
  session: Session,
  module: Pick<Module, 'compterAbsencesCm'>,
  groups: Set<string>,
  now: Date,
): boolean {
  return (
    groups.has(session.groupeId) &&
    (session.statut === 'publiee' || session.statut === 'rattrapage') &&
    (session.type !== 'CM' || module.compterAbsencesCm) &&
    (sessionEnd(session) <= now || Boolean(session.appelClosAt))
  );
}

export function countModuleAbsences(params: {
  sessions: Session[];
  presences: Presence[];
  acceptedPresenceIds: Set<string>;
  module: Pick<Module, 'compterAbsencesCm'>;
  groups: string[];
  now: Date;
}): { seancesTenues: number; absences: number; absencesJustifiees: number } {
  const groups = new Set(params.groups);
  const held = new Set(
    params.sessions.filter((s) => isHeldSession(s, params.module, groups, params.now)).map((s) => s.id),
  );
  let absences = 0;
  let absencesJustifiees = 0;
  const counted = new Set<string>();
  for (const presence of params.presences) {
    if (presence.statut !== 'absent' || !held.has(presence.seanceId) || counted.has(presence.seanceId)) continue;
    counted.add(presence.seanceId);
    absences += 1;
    if (params.acceptedPresenceIds.has(presence.id)) absencesJustifiees += 1;
  }
  return { seancesTenues: held.size, absences, absencesJustifiees };
}
