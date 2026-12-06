export type Role = 'A1' | 'A2' | 'A3' | 'N1' | 'N2' | 'N3';

export type SessionStatus = 'brouillon' | 'publiee' | 'rattrapage' | 'annulee';
export type SessionType = 'CM' | 'TD' | 'TP';
export type PresenceStatus = 'present' | 'absent';
export type PresenceMode = 'web' | 'qr';
export type PresenceValidation = 'en_attente' | 'validee' | 'refusee';
export type JustificationStatus = 'en_attente' | 'accepte' | 'refuse';
export type ResourceType = 'cours' | 'td' | 'annales' | 'bibliographie' | 'video';

export interface UserProfile {
  id: string;
  nom: string;
  profil: Role;
  departement: string;
  faculte: string;
  grade?: string | null;
  email?: string | null;
}

export interface StudentRef {
  id: string;
  nom: string;
}

export interface Group {
  id: string;
  libelle: string;
  specialite: string;
  niveau: string;
  section: string;
  etudiants: StudentRef[];
  departement: string;
  faculte: string;
}

export interface Module {
  id: string;
  intitule: string;
  niveau: string;
  volumes: { cm: number; td: number; tp: number };
  /** Ancien seuil en ratio (0..1), conservé pour compatibilité. */
  seuilAbsence: number;
  /** RG-12 : seuil en nombre d'absences injustifiées (5 par défaut). */
  seuilAbsences: number;
  /** RG-11 : la matière est-elle soumise au suivi d'assiduité ? */
  absencesComptees: boolean;
  /** RG-11 : les absences en cours magistral (CM) sont-elles comptées ? */
  compterAbsencesCm: boolean;
  departement: string;
  faculte: string;
  specialite: string;
}

export type RoomType = 'amphi' | 'td' | 'tp' | 'labo';

export interface Room {
  code: string;
  batiment: string;
  /** RG-07 : amphi (CM), salle de TD, salle de TP ou laboratoire. */
  type?: RoomType;
  capacite: number;
  equipements: string[];
  statut: 'disponible' | 'maintenance';
}

export interface TimeSlot {
  debut: string;
  fin: string;
}

export interface Session {
  id: string;
  moduleId: string;
  type: SessionType;
  groupeId: string;
  enseignantId: string;
  salleCode: string;
  jour: string;
  creneau: TimeSlot;
  semestre: string;
  statut: SessionStatus;
  departement: string;
  faculte: string;
  moduleIntitule: string;
  groupeLibelle: string;
  enseignantNom: string;
  salleLibelle: string;
  createdAt?: string;
  publishedAt?: string;
  replacesSeanceId?: string;
  appelClosAt?: string;
  section?: string;
  sectionKey?: string;
  sectionLabel?: string;
  sectionGroupIds?: string[];
  isWeekly?: boolean;
  seriesId?: string;
  /** RG-08 : avertissements non bloquants renvoyés à l'enregistrement. */
  warnings?: string[];
  /** AE-02 / AE-04 : enseignant absent présumé ou absence confirmée. */
  enseignantAbsent?: 'presume' | 'confirme' | null;
}

export interface Presence {
  id: string;
  seanceId: string;
  etudiantId: string;
  etudiantNom: string;
  statut: PresenceStatus;
  mode: PresenceMode;
  validation?: PresenceValidation;
  horodatage: string;
  moduleId: string;
  groupeId: string;
  enseignantId: string;
  departement: string;
  faculte: string;
}

export interface Justification {
  id: string;
  presenceId: string;
  seanceId: string;
  etudiantId: string;
  etudiantNom: string;
  moduleId: string;
  moduleIntitule: string;
  fichier: string;
  fichierNom: string;
  statut: JustificationStatus;
  motif: string;
  validateurId: string | null;
  submittedAt: string;
  decidedAt: string | null;
  departement: string;
  faculte: string;
  enseignantId: string;
  seanceDate: string;
}

export interface Resource {
  id: string;
  moduleId: string;
  intitule: string;
  type: ResourceType;
  version: number;
  fichier: string;
  fichierNom: string;
  mime: string;
  taille: number;
  auteurId: string;
  auteurNom: string;
  date: string;
  audienceGroupeId: string | null;
  departement: string;
  faculte: string;
  moduleIntitule: string;
  currentVersion: number;
  telechargements: number;
}

export interface ResourceVersion {
  id: string;
  version: number;
  fichier: string;
  fichierNom: string;
  mime: string;
  taille: number;
  auteurId: string;
  auteurNom: string;
  date: string;
  commentaire?: string;
}

export type NotificationType =
  | 'edt_publie'
  | 'justificatif'
  | 'seuil'
  | 'systeme'
  | 'preavis'
  | 'seance_modifiee'
  | 'emd'
  | 'absence_enseignant'
  | 'remplacement'
  | 'voeux'
  | 'affectation'
  | 'salle'
  | 'dette'
  | 'calendrier';

export interface Notification {
  id: string;
  type: NotificationType;
  titre: string;
  message: string;
  lien?: string;
  readAt: string | null;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  acteurId: string;
  acteurNom: string;
  action: string;
  entite: string;
  entiteId: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
  /** Action faite par délégation : chef de département pour le compte duquel l'acteur a agi. */
  delegationId?: string | null;
  pourCompteDeId?: string | null;
  pourCompteDeNom?: string | null;
}

/** Périmètres de droits R2 que le chef de département peut déléguer à son adjoint. */
export type DelegationScope = 'edt' | 'emd' | 'absences' | 'enseignants' | 'voeux' | 'dettes' | 'parametres';

export const DELEGATION_SCOPES: DelegationScope[] = ['edt', 'emd', 'absences', 'enseignants', 'voeux', 'dettes', 'parametres'];

export const DELEGATION_SCOPE_LABELS: Record<DelegationScope, string> = {
  edt: 'Emploi du temps, rattrapages et calendrier',
  emd: 'Examens (EMD) et surveillances',
  absences: 'Absences étudiants, justificatifs et exclusions',
  enseignants: 'Absences des enseignants et remplacements',
  voeux: 'Vœux et affectation des charges',
  dettes: 'Dettes (modules en dette)',
  parametres: 'Paramètres du département',
};

export interface Delegation {
  id: string;
  departement: string;
  delegantId: string;
  delegantNom: string;
  delegataireId: string;
  delegataireNom: string;
  perimetres: DelegationScope[];
  dateDebut: string;
  dateFin: string | null;
  motif: string | null;
  statut: 'active' | 'revoquee';
  /** Active et dans sa période de validité aujourd'hui. */
  enVigueur: boolean;
  createdAt: string;
  revokedAt: string | null;
}

/** Délégation sous laquelle la requête est faite (mode « adjoint »). */
export interface ActingDelegation {
  id: string;
  delegantId: string;
  delegantNom: string;
  perimetres: DelegationScope[];
  roleReel: Role;
  departementReel?: string;
}

export interface RateSummary {
  moduleId: string;
  moduleIntitule: string;
  seuil: number;
  seancesTenues: number;
  absences: number;
  absencesJustifiees: number;
  absencesInjustifiees: number;
  taux: number;
  tauxInjustifie: number;
  alerte: boolean;
  /** Une absence injustifiée de plus déclenche l'alerte. */
  preavis?: boolean;
  /** false si la matière n'est pas soumise au suivi (RG-11). */
  comptee?: boolean;
}

export interface StudentAbsenceView {
  presence: Presence;
  session: Session | null;
  justification: Justification | null;
}

export interface AbsenceDashboard {
  summaries: RateSummary[];
  absences: StudentAbsenceView[];
}

export interface AuthClaims {
  role: Role;
  departement?: string;
  faculte?: string;
  groupeIds?: string[];
  moduleIds?: string[];
}

export interface DemoAccount {
  email: string;
  password: string;
  label: string;
  role: Role;
  description: string;
}

export interface RattrapageRequest {
  id: string;
  replacesSeanceId: string;
  moduleId: string;
  moduleIntitule: string;
  type: SessionType;
  groupeId: string;
  groupeLibelle: string;
  enseignantId: string;
  enseignantNom: string;
  salleCode: string;
  salleLibelle: string;
  jour: string;
  creneau: TimeSlot;
  semestre: string;
  departement: string;
  faculte: string;
  statut: 'en_attente' | 'confirmee' | 'refusee';
  motif: string;
  decisionMotif?: string;
  createdAt?: string;
  decidedAt?: string;
  degradedR13?: boolean;
  originalSession?: Session | null;
}

export interface GroupAttendanceReportRow {
  etudiantId: string;
  etudiantNom: string;
  seancesTenues: number;
  presents: number;
  absents: number;
  justifiees: number;
  injustifiees: number;
  taux: number;
  tauxInjustifie: number;
  seuil: number;
  alerte: boolean;
}

export interface GroupAttendanceReport {
  groupId: string;
  groupLibelle: string;
  departement: string;
  moduleId: string | null;
  moduleIntitule: string;
  generatedAt: string;
  rows: GroupAttendanceReportRow[];
}

export interface ExclusionCandidate {
  etudiantId: string;
  etudiantNom: string;
  moduleId: string;
  moduleIntitule: string;
  groupeId: string;
  groupeLibelle: string;
  departement: string;
  faculte: string;
  seancesTenues: number;
  absencesInjustifiees: number;
  tauxInjustifie: number;
  seuil: number;
}

export interface ExclusionCase {
  id: string;
  etudiantId: string;
  etudiantNom: string;
  moduleId: string;
  moduleIntitule: string;
  groupeId: string;
  departement: string;
  faculte: string;
  tauxInjustifie: number;
  seuil: number;
  statut: 'proposee' | 'confirmee' | 'rejetee';
  avisN1: string;
  motifN2?: string;
  proposeePar: string;
  proposeeAt: string;
  decidedBy?: string;
  decidedAt?: string;
  verificationCode?: string;
  verificationQrDataUrl?: string;
  progresTransmittedAt?: string;
  progresKey?: string;
}

export interface SystemResilienceStatus {
  r13Degraded: boolean;
  progresDegraded: boolean;
}

export type VoeuCampaignStatut = 'ouverte' | 'closee';

export interface VoeuCampaign {
  id: string;
  moduleId: string;
  moduleIntitule?: string;
  ouvertPar: string;
  statut: VoeuCampaignStatut;
  createdAt: string;
  closedAt?: string | null;
}

export interface VoeuCreneau {
  debut: string;
  fin: string;
}

export interface Voeu {
  id: string;
  campagneId: string;
  enseignantId: string;
  moduleId: string;
  moduleIntitule?: string;
  niveau: string;
  typeCours: SessionType;
  creneaux: VoeuCreneau[];
  contraintes: string;
  statut: string;
  createdAt: string;
  updatedAt: string;
}

export interface VoeuStats {
  campagneId: string;
  moduleId: string;
  moduleIntitule?: string;
  statut: VoeuCampaignStatut;
  expectedTeachers: number;
  submitted: number;
  taux: number;
}

export interface Cv {
  id: string;
  userId: string;
  grade: string;
  formation: string;
  enseignement: string;
  recherche: string;
  encadrements: string;
  createdAt: string;
  updatedAt: string;
}

export type AffectationType = 'CM' | 'TD' | 'TP';

export interface AffectationTeacherRef {
  enseignantId: string;
  enseignantNom: string;
  statut: string;
  voeuId?: string;
}

export interface AffectationEntry {
  moduleId: string;
  moduleIntitule: string;
  niveau: string;
  typeCours: AffectationType;
  heures: number;
  enseignants: AffectationTeacherRef[];
}

export interface HeuresComplementaires {
  enseignantId: string;
  enseignantNom: string;
  heuresComplementaires: number;
}

export interface ModuleAffectation {
  moduleId: string;
  moduleIntitule: string;
  niveau: string;
  volumes: { cm: number; td: number; tp: number };
  recap: AffectationEntry[];
  heuresComplementaires: HeuresComplementaires[];
}

export type MemoireStatut =
  | 'sujet_propense'
  | 'sujet_valide'
  | 'redaction'
  | 'presoutenance'
  | 'depot';

export interface Memoire {
  id: string;
  encadrantId: string;
  etudiantId: string;
  moduleId?: string;
  sujet: string;
  statut: MemoireStatut;
  createdAt: string;
  updatedAt: string;
}

export type PublicationSource = 'ORCID' | 'manuel';

export type PublicationStatut = 'importee' | 'doublon';

export interface Publication {
  id: string;
  userId: string;
  source: PublicationSource;
  orcid?: string;
  doi?: string;
  titre: string;
  auteurs: string[];
  statut: PublicationStatut;
  createdAt: string;
  updatedAt: string;
}

// ===== Paramètres de département (RG-02, RG-15, RG-18) =====

export type GrilleType = 'normale' | 'ramadan';

export interface GrilleHoraire {
  departement: string;
  type: GrilleType;
  creneaux: TimeSlot[];
  pause: TimeSlot | null;
  updatedAt?: string;
}

export interface Ponderation {
  departement: string;
  type: SessionType;
  coefficient: number;
}

export interface ChargeReference {
  departement: string;
  grade: string;
  volumeHebdo: number;
}

export interface DepartmentSettings {
  departement: string;
  grilles: { normale: GrilleHoraire | null; ramadan: GrilleHoraire | null };
  ponderations: Ponderation[];
  charges: ChargeReference[];
}

export interface SalleAttribution {
  salleCode: string;
  departement: string;
  faculte: string;
  attribuePar?: string | null;
  attribueAt: string;
}

// ===== Calendrier universitaire (RG-19, RG-20) =====

export type CalendrierPeriodeType = 'semestre' | 'ferie' | 'vacances' | 'ramadan' | 'examens';

export interface CalendrierPeriode {
  id: string;
  annee: string;
  type: CalendrierPeriodeType;
  libelle: string;
  dateDebut: string;
  dateFin: string;
  semestre?: string | null;
}

// ===== EMD (E-09, E-11, E-12) =====

export type EmdStatut = 'brouillon' | 'publiee' | 'annulee';

export interface Emd {
  id: string;
  moduleId: string;
  moduleIntitule: string;
  semestre: string;
  sectionKey: string;
  sectionLabel: string;
  groupeIds: string[];
  jour: string;
  creneau: TimeSlot;
  salles: string[];
  surveillants: string[];
  surveillantsNoms: string[];
  effectif: number;
  capacite: number;
  statut: EmdStatut;
  departement: string;
  faculte: string;
  createdAt: string;
  publishedAt?: string | null;
}

export interface EmdConflict {
  type: 'surveillant' | 'salle' | 'section' | 'capacite' | 'calendrier';
  message: string;
}

// ===== Absences des enseignants (AE-01 … AE-08, RG-14) =====

export type AbsenceEnseignantStatut =
  | 'presumee'
  | 'declaree'
  | 'regularisee'
  | 'justifiee'
  | 'injustifiee'
  | 'levee'
  | 'annulee';

export interface AbsenceEnseignant {
  id: string;
  enseignantId: string;
  enseignantNom: string;
  seanceId?: string | null;
  seance?: Session | null;
  dateDebut: string;
  dateFin: string;
  origine: 'declaree' | 'detectee';
  statut: AbsenceEnseignantStatut;
  motif: string;
  decisionMotif: string;
  decideurId?: string | null;
  decidedAt?: string | null;
  action: 'aucune' | 'remplacement' | 'rattrapage';
  remplacantId?: string | null;
  remplacantNom?: string | null;
  seancesIds: string[];
  departement: string;
  faculte: string;
  createdAt: string;
}

export interface AbsenceEnseignantStats {
  enseignantId: string;
  enseignantNom: string;
  total: number;
  justifiees: number;
  injustifiees: number;
  enAttente: number;
  remplacees: number;
}

// ===== Étudiants endettés (RG-21) =====

export interface InscriptionDette {
  id: string;
  etudiantId: string;
  etudiantNom: string;
  groupeOrigineId: string;
  moduleId: string;
  moduleIntitule: string;
  groupeDetteId?: string | null;
  statut: 'a_choisir' | 'inscrit';
  departement: string;
  faculte: string;
  createdAt: string;
  chosenAt?: string | null;
}

export interface DetteOption {
  groupeId: string;
  groupeLibelle: string;
  seances: Session[];
  compatible: boolean;
  conflits: string[];
}

// ===== Campagne de vœux de département & affectations (V-01 … V-06) =====

export interface VoeuCampaignDept {
  id: string;
  titre: string;
  departement: string;
  semestre: string;
  dateLimite?: string | null;
  dateOuverture?: string | null;
  statut: VoeuCampaignStatut;
  affectationStatut: 'aucune' | 'proposee' | 'validee';
  relanceAt?: string | null;
  createdAt: string;
  closedAt?: string | null;
  validatedAt?: string | null;
}

export interface VoeuChoix {
  id: string;
  moduleId: string;
  moduleIntitule?: string;
  typeCours: SessionType;
  rang: number;
  creneaux: VoeuCreneau[];
  contraintes: string;
}

export interface VoeuTeacherStatus {
  enseignantId: string;
  enseignantNom: string;
  grade?: string | null;
  choix: number;
  soumis: boolean;
}

export interface Affectation {
  id: string;
  campagneId: string;
  moduleId: string;
  moduleIntitule: string;
  type: SessionType;
  cible: string;
  cibleLibelle: string;
  heuresHebdo: number;
  enseignantId?: string | null;
  enseignantNom?: string | null;
  vacataire: boolean;
  origine: 'voeu' | 'vacataire' | 'manuel';
  rangVoeu?: number | null;
  statut: 'proposee' | 'validee';
}

export interface ChargeEnseignant {
  enseignantId: string;
  enseignantNom: string;
  grade?: string | null;
  vacataire: boolean;
  heuresHebdo: number;
  /** Heures pondérées (heures base) selon RG-15. */
  heuresBase: number;
  chargeReference: number;
  /** Heures complémentaires = dépassement de la charge de référence (RG-18). */
  heuresComplementaires: number;
  surcharge: boolean;
}

export interface AffectationOverview {
  campagne: VoeuCampaignDept;
  affectations: Affectation[];
  charges: ChargeEnseignant[];
  nonCouvertes: number;
}
