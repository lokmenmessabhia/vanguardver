import type { AuthUser } from './auth.js';
import type { Module, Session } from '../shared/types.js';

export function isN1(user: AuthUser): boolean {
  return user.role === 'N1';
}

export function isTeacher(user: AuthUser): boolean {
  return user.role === 'A2';
}

export function isStudent(user: AuthUser): boolean {
  return user.role === 'A1';
}

export function canManageDepartment(user: AuthUser, department?: string): boolean {
  return user.role === 'N1' && !!department && user.departement === department;
}

export function canReadDepartment(user: AuthUser, department?: string, faculte?: string): boolean {
  if (user.role === 'N3' || user.role === 'A3') return true;
  if (user.role === 'N1') return !!department && user.departement === department;
  // Doyen (N2) : lecture restreinte aux départements de la faculté supervisée.
  if (user.role === 'N2') {
    return !!department && !!faculte && user.faculte === faculte;
  }
  return false;
}

export function canReadSession(user: AuthUser, session: Session): boolean {
  if (user.role === 'N3' || user.role === 'A3') return true;
  if (user.role === 'N2') return user.faculte === session.faculte;
  if (user.role === 'N1') return user.departement === session.departement;
  if (user.role === 'A2') return user.uid === session.enseignantId;
  if (user.role === 'A1') {
    const groupIds = user.groupeIds || [];
    if (groupIds.includes(session.groupeId)) return true;
    if (
      session.type === 'CM' &&
      session.sectionGroupIds?.some((id) => groupIds.includes(id))
    ) {
      return true;
    }
    return false;
  }
  return false;
}

export function canRecordAttendance(user: AuthUser, session: Session): boolean {
  return user.role === 'A2' && user.uid === session.enseignantId && session.statut !== 'annulee';
}

export function canManageModule(user: AuthUser, module: Module): boolean {
  if (user.role !== 'A2') return false;
  return (user.moduleIds || []).includes(module.id);
}

export function canReadResource(
  user: AuthUser,
  resource: {
    departement: string;
    faculte: string;
    moduleId: string;
    audienceGroupeId?: string | null;
    auteurId?: string;
  },
): boolean {
  if (user.role === 'N3') return true;
  if (user.role === 'N1') return user.departement === resource.departement;
  if (user.role === 'N2') return user.faculte === resource.faculte;
  if (user.role === 'A2') {
    if (resource.auteurId && resource.auteurId === user.uid) return true;
    return (user.moduleIds || []).includes(resource.moduleId);
  }
  if (user.role === 'A1') {
    const moduleAllowed = (user.moduleIds || []).includes(resource.moduleId);
    const groupAllowed =
      !resource.audienceGroupeId ||
      (user.groupeIds || []).includes(resource.audienceGroupeId);
    return moduleAllowed && groupAllowed;
  }
  return false;
}

// ===== Bonus B-01 : Campagne de vœux & analytics =====

export function canManageVoeuCampaign(user: AuthUser, department?: string): boolean {
  // Chef de département : CRUD complet (Dept)
  // Doyen : lecture seule (Fac)
  // Rectorat : lecture (Univ)
  if (user.role === 'N1') return !!department && user.departement === department;
  if (user.role === 'N2') return true;
  if (user.role === 'N3') return true;
  return false;
}

export function canReadVoeuCampaign(user: AuthUser, department?: string, faculte?: string): boolean {
  // N1 (département) · N2 (faculté) · N3 (université)
  if (user.role === 'N3') return true;
  if (user.role === 'N2') return true;
  if (user.role === 'N1') return !!department && user.departement === department;
  return false;
}

export function canComputeAffectation(user: AuthUser, department?: string, faculte?: string): boolean {
  // Affectation des charges : N1 (Dept) · N2 (Fac, validation) · N3 (Univ)
  if (user.role === 'N1') return !!department && user.departement === department;
  if (user.role === 'N2') return !!faculte && user.faculte === faculte;
  if (user.role === 'N3') return true;
  return false;
}

// ===== Bonus B-02 : Affectation des charges & heures complémentaires =====

export function canReadAffectation(user: AuthUser, department?: string, faculte?: string): boolean {
  if (user.role === 'N1') return !!department && user.departement === department;
  if (user.role === 'N2') return !!faculte && user.faculte === faculte;
  if (user.role === 'N3') return true;
  if (user.role === 'A2') return true; // enseignant : charge propre (R Own)
  return false;
}

// ===== Bonus B-04 : CV académique =====

export function canReadCv(user: AuthUser, department?: string, faculte?: string): boolean {
  if (user.role === 'N3') return true;
  if (user.role === 'N2') return !!faculte && user.faculte === faculte;
  if (user.role === 'N1') return !!department && user.departement === department;
  if (user.role === 'A2') return true; // CV propre (C/R/U/D Own)
  return false;
}

// ===== Bonus B-05 : Publications ORCID =====

export function canReadPublications(user: AuthUser, department?: string, faculte?: string): boolean {
  if (user.role === 'N3') return true;
  if (user.role === 'N2') return !!faculte && user.faculte === faculte;
  if (user.role === 'N1') return !!department && user.departement === department;
  if (user.role === 'A2') return true; // publications propres (C/R/U/D Own)
  if (user.role === 'A1') return true; // liste publique (R Public)
  return false;
}
