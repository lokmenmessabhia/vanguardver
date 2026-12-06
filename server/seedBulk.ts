/**
 * Jeu de données étendu pour la démonstration : groupes, modules, enseignants et salles
 * supplémentaires, emploi du temps planifié sans conflit, historique d'appels sur 8 semaines,
 * justificatifs, absences enseignants, EMD, campagnes de vœux et étudiants endettés.
 *
 * Tout est déterministe (même résultat à chaque seed) et vérifié contre l'EDT existant :
 * le planificateur ne place un cours que si l'enseignant, la salle, le groupe et sa section
 * sont libres sur le créneau de la grille.
 */
import type {
  Group,
  Module,
  Presence,
  Room,
  Session,
  SessionType,
  StudentRef,
  TimeSlot,
  UserProfile,
} from '../shared/types.js';

export const FACULTY = 'Faculté des Sciences';
export const DEPT_INFO = 'Département Informatique';
export const DEPT_MATH = 'Département Mathématiques';
export const DEPT_GENIE = "Département d'Ingénieurs";

// ---------------------------------------------------------------------------
// Grille horaire et calendrier universitaire 2026-2027
// ---------------------------------------------------------------------------

/** RG-02 : grille normale par défaut du CDC (6 créneaux de 1 h 30, pause 12:50–13:00). */
export const GRID_NORMALE: TimeSlot[] = [
  { debut: '08:00', fin: '09:30' },
  { debut: '09:40', fin: '11:10' },
  { debut: '11:20', fin: '12:50' },
  { debut: '13:00', fin: '14:30' },
  { debut: '14:40', fin: '16:10' },
  { debut: '16:20', fin: '17:50' },
];
/** Grille Ramadan de démonstration (6 créneaux d'une heure, même rang que la grille normale). */
export const GRID_RAMADAN: TimeSlot[] = [
  { debut: '08:30', fin: '09:30' },
  { debut: '09:40', fin: '10:40' },
  { debut: '10:50', fin: '11:50' },
  { debut: '12:00', fin: '13:00' },
  { debut: '13:10', fin: '14:10' },
  { debut: '14:20', fin: '15:20' },
];

export interface SeedPeriod {
  type: 'semestre' | 'ferie' | 'vacances' | 'ramadan' | 'examens';
  libelle: string;
  debut: string;
  fin: string;
  semestre?: string;
}

/** Dates de démonstration (Ramadan et Aïd indicatifs). */
export const CALENDAR_PERIODS: SeedPeriod[] = [
  { type: 'semestre', libelle: 'Semestre 1', debut: '2026-09-27', fin: '2027-03-25', semestre: '2026-S1' },
  { type: 'ferie', libelle: 'Fête de la Révolution', debut: '2026-11-01', fin: '2026-11-01' },
  { type: 'vacances', libelle: 'Vacances d’hiver', debut: '2026-12-20', fin: '2027-01-02' },
  { type: 'ferie', libelle: 'Yennayer', debut: '2027-01-12', fin: '2027-01-12' },
  { type: 'ramadan', libelle: 'Ramadan 1448', debut: '2027-02-08', fin: '2027-03-09' },
  { type: 'ferie', libelle: 'Aïd el-Fitr', debut: '2027-03-10', fin: '2027-03-11' },
  { type: 'examens', libelle: 'EMD du semestre 1', debut: '2027-03-14', fin: '2027-03-25', semestre: '2026-S1' },
];

const within = (iso: string, p: SeedPeriod) => p.debut <= iso && iso <= p.fin;

/** Pas de cours un jour férié, en vacances ni pendant la période d'examens. */
export function isSeedBlocked(iso: string): boolean {
  return CALENDAR_PERIODS.some((p) => (p.type === 'ferie' || p.type === 'vacances' || p.type === 'examens') && within(iso, p));
}

/** Pendant le Ramadan, un créneau de la grille normale glisse sur le créneau Ramadan de même rang. */
export function seedSlotFor(iso: string, creneau: TimeSlot): TimeSlot {
  if (!CALENDAR_PERIODS.some((p) => p.type === 'ramadan' && within(iso, p))) return creneau;
  const index = GRID_NORMALE.findIndex((s) => s.debut === creneau.debut && s.fin === creneau.fin);
  return index >= 0 ? GRID_RAMADAN[index] : creneau;
}

// ---------------------------------------------------------------------------
// Utilitaires déterministes
// ---------------------------------------------------------------------------

function hashString(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Nombre pseudo-aléatoire reproductible dans [0, 1). */
function rand(key: string): number {
  return hashString(key) / 4294967296;
}

const FIRST_NAMES = [
  'Amine', 'Yasmine', 'Mehdi', 'Lina', 'Rayan', 'Inès', 'Walid', 'Sarah', 'Anis', 'Nour', 'Ilyes', 'Meriem',
  'Karim', 'Imane', 'Sofiane', 'Amira', 'Bilal', 'Chaima', 'Hamza', 'Rania', 'Nassim', 'Selma', 'Adel', 'Feriel',
  'Youcef', 'Asma', 'Oussama', 'Kenza', 'Riad', 'Maya', 'Zakaria', 'Dounia', 'Fares', 'Lydia', 'Islam', 'Nesrine',
  'Abdelkader', 'Hiba', 'Mohamed', 'Aya', 'Samy', 'Racha', 'Yanis', 'Manel', 'Ayoub', 'Sabrina', 'Idris', 'Malak',
];
const LAST_NAMES = [
  'Benali', 'Khelifi', 'Saadi', 'Cherif', 'Bensalem', 'Amrani', 'Brahimi', 'Djebbar', 'Messaoudi', 'Zitouni',
  'Guerfi', 'Hadjadj', 'Lounis', 'Meziani', 'Ouali', 'Rezig', 'Slimani', 'Taleb', 'Yahiaoui', 'Zerrouk',
  'Bekkouche', 'Dahmani', 'Ghezal', 'Kaddour', 'Belhadj', 'Boumediene', 'Chikhi', 'Derradji', 'Ferrah', 'Hamdi',
  'Kaci', 'Laouar', 'Mebarki', 'Nouri', 'Rahmoune', 'Sahraoui', 'Tebboune', 'Aissaoui', 'Benamara', 'Boukhari',
];

/** Nom d'étudiant réaliste et stable pour un identifiant donné. */
export function studentName(id: string): string {
  const h = hashString(id);
  return `${FIRST_NAMES[h % FIRST_NAMES.length]} ${LAST_NAMES[Math.floor(h / 97) % LAST_NAMES.length]}`;
}

function students(prefix: string, count: number): StudentRef[] {
  return Array.from({ length: count }, (_, i) => {
    const id = `ETU-${prefix}-${String(i + 1).padStart(2, '0')}`;
    return { id, nom: studentName(id) };
  });
}

export function toMinutes(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

function overlap(a: TimeSlot, b: TimeSlot): boolean {
  return toMinutes(a.debut) < toMinutes(b.fin) && toMinutes(b.debut) < toMinutes(a.fin);
}

export function weekdayOf(iso: string): number {
  return new Date(`${iso}T12:00:00Z`).getUTCDay();
}

export function sectionKeyOf(g: Pick<Group, 'departement' | 'specialite' | 'niveau' | 'section'>): string {
  return `${g.departement}::${g.specialite}::${g.niveau}::${g.section}`;
}

// ---------------------------------------------------------------------------
// Catalogue supplémentaire
// ---------------------------------------------------------------------------

export interface BulkCatalog {
  groups: Group[];
  modules: Module[];
  rooms: Room[];
  teachers: UserProfile[];
}

function mod(id: string, intitule: string, niveau: string, cm: number, td: number, tp: number, departement: string, specialite: string): Module {
  return {
    id,
    intitule,
    niveau,
    volumes: { cm, td, tp },
    seuilAbsence: 0.25,
    seuilAbsences: 5,
    absencesComptees: true,
    compterAbsencesCm: false,
    departement,
    faculte: FACULTY,
    specialite,
  };
}

function grp(id: string, libelle: string, specialite: string, niveau: string, section: string, departement: string, count: number): Group {
  return { id, libelle, specialite, niveau, section, etudiants: students(id, count), departement, faculte: FACULTY };
}

function teacher(id: string, nom: string, departement: string, grade: string): UserProfile {
  return { id, nom, profil: 'A2', departement, faculte: FACULTY, grade };
}

export function buildBulkCatalog(): BulkCatalog {
  return {
    groups: [
      grp('G7', 'L3 Informatique — Sec. B · G2', 'Informatique', 'L3', 'B', DEPT_INFO, 30),
      grp('G8', 'M1 Informatique — Sec. A · G1', 'Informatique', 'M1', 'A', DEPT_INFO, 26),
      grp('G9', 'M1 Informatique — Sec. A · G2', 'Informatique', 'M1', 'A', DEPT_INFO, 25),
      grp('G3B', 'M1 Mathématiques — Sec. A · G2', 'Mathématiques', 'M1', 'A', DEPT_MATH, 28),
      grp('G11', 'L3 Mathématiques — Sec. A · G1', 'Mathématiques', 'L3', 'A', DEPT_MATH, 32),
      grp('G12', 'L3 Mathématiques — Sec. A · G2', 'Mathématiques', 'L3', 'A', DEPT_MATH, 31),
      grp('ENG3', 'Ingénieurs — Sec. A · G3', 'Génie', 'Ingénieur', 'A', DEPT_GENIE, 29),
    ],
    modules: [
      mod('M8', 'Génie logiciel', 'L3', 21, 21, 0, DEPT_INFO, 'Informatique'),
      mod('M9', 'Systèmes d’exploitation', 'L3', 21, 14, 14, DEPT_INFO, 'Informatique'),
      mod('M10', 'Apprentissage automatique', 'M1', 21, 21, 0, DEPT_INFO, 'Informatique'),
      mod('M11', 'Sécurité informatique', 'M1', 21, 0, 21, DEPT_INFO, 'Informatique'),
      mod('M12', 'Architecture des ordinateurs', 'L2', 21, 21, 0, DEPT_INFO, 'Informatique'),
      mod('M13', 'Mathématiques discrètes', 'L2', 21, 21, 0, DEPT_INFO, 'Informatique'),
      mod('M14', 'Topologie', 'L3', 21, 21, 0, DEPT_MATH, 'Mathématiques'),
      mod('M15', 'Algèbre linéaire avancée', 'L3', 21, 21, 0, DEPT_MATH, 'Mathématiques'),
      mod('M16', 'Statistique inférentielle', 'M1', 21, 21, 0, DEPT_MATH, 'Mathématiques'),
      mod('ENG-M3', 'Réseaux avancés', 'Ingénieur', 21, 21, 0, DEPT_GENIE, 'Génie'),
      mod('ENG-M4', 'Cloud & DevOps', 'Ingénieur', 21, 0, 21, DEPT_GENIE, 'Génie'),
    ],
    rooms: [
      { code: 'AMPHI-4', batiment: 'Bâtiment central', type: 'amphi', capacite: 150, equipements: ['Vidéoprojecteur', 'Sono'], statut: 'disponible' },
      { code: 'B203', type: 'td', batiment: 'Bâtiment B', capacite: 35, equipements: ['Vidéoprojecteur'], statut: 'disponible' },
      { code: 'C303', type: 'td', batiment: 'Bâtiment C', capacite: 32, equipements: ['Tableau'], statut: 'disponible' },
      { code: 'E101', type: 'td', batiment: 'Bâtiment E', capacite: 40, equipements: ['Vidéoprojecteur', 'Tableau'], statut: 'disponible' },
      { code: 'E102', type: 'td', batiment: 'Bâtiment E', capacite: 40, equipements: ['Tableau'], statut: 'disponible' },
      { code: 'LAB-3', type: 'labo', batiment: 'Bâtiment informatique', capacite: 30, equipements: ['Postes', 'Réseau'], statut: 'disponible' },
      { code: 'ENG-LAB-3', type: 'labo', batiment: 'Bâtiment ingénierie', capacite: 30, equipements: ['Postes', 'Réseau', 'Cloud'], statut: 'disponible' },
    ],
    teachers: [
      teacher('ENS-09', 'Dr. Amel Bouzid', DEPT_INFO, 'MCB'),
      teacher('ENS-10', 'M. Riad Hamidi', DEPT_INFO, 'MAA'),
      teacher('ENS-11', 'Pr. Nassim Belkacem', DEPT_INFO, 'Professeur'),
      teacher('ENS-12', 'Mme Lina Ferhat', DEPT_INFO, 'MAB'),
      teacher('ENS-13', 'Dr. Walid Chaouch', DEPT_INFO, 'MCA'),
      teacher('ENS-14', 'Dr. Yasmina Toumi', DEPT_MATH, 'MCA'),
      teacher('ENS-15', 'M. Hocine Laib', DEPT_MATH, 'MAA'),
      teacher('ENS-ENG3', 'Dr. Sofiane Rahal', DEPT_GENIE, 'MAA'),
      teacher('ENS-ENG4', 'Mme Dounia Kherbache', DEPT_GENIE, 'MCB'),
    ],
  };
}

// ---------------------------------------------------------------------------
// Planification de l'emploi du temps (sans conflit)
// ---------------------------------------------------------------------------

export interface WeeklyNeed {
  key: string;
  moduleId: string;
  type: SessionType;
  /** Groupe du TD/TP, ou groupe de référence de la section pour un CM. */
  groupId: string;
  teacherId: string;
}

export interface PlannedSeries extends WeeklyNeed {
  weekday: number;
  creneau: TimeSlot;
  salleCode: string;
  groupLabel?: string;
}

interface Busy {
  weekday: number;
  creneau: TimeSlot;
  teacherId: string;
  salleCode: string;
  groupIds: string[];
}

/** Cours à placer. Le CM d'une section est porté par son premier groupe (convention de l'application). */
export function bulkNeeds(): WeeklyNeed[] {
  const n = (key: string, moduleId: string, type: SessionType, groupId: string, teacherId: string): WeeklyNeed => ({
    key,
    moduleId,
    type,
    groupId,
    teacherId,
  });
  return [
    // L3 Informatique — section A (G1, G2)
    n('L3A-M8-CM', 'M8', 'CM', 'G1', 'ENS-11'),
    n('L3A-G1-M8-TD', 'M8', 'TD', 'G1', 'ENS-09'),
    n('L3A-G2-M8-TD', 'M8', 'TD', 'G2', 'ENS-09'),
    n('L3A-M9-CM', 'M9', 'CM', 'G1', 'ENS-13'),
    n('L3A-G1-M9-TD', 'M9', 'TD', 'G1', 'ENS-10'),
    n('L3A-G2-M9-TD', 'M9', 'TD', 'G2', 'ENS-10'),
    n('L3A-G1-M9-TP', 'M9', 'TP', 'G1', 'ENS-12'),
    n('L3A-G2-M9-TP', 'M9', 'TP', 'G2', 'ENS-12'),
    n('L3A-G1-M2-TD', 'M2', 'TD', 'G1', 'ENS-06'),
    n('L3A-G1-M3-TD', 'M3', 'TD', 'G1', 'ENS-06'),
    n('L3A-M3-CM', 'M3', 'CM', 'G1', 'ENS-13'),
    n('L3A-G1-M6-TD', 'M6', 'TD', 'G1', 'ENS-05'),
    n('L3A-G2-M6-TD', 'M6', 'TD', 'G2', 'ENS-05'),
    // L3 Informatique — section B (G4, G7)
    n('L3B-M8-CM', 'M8', 'CM', 'G4', 'ENS-11'),
    n('L3B-G4-M8-TD', 'M8', 'TD', 'G4', 'ENS-10'),
    n('L3B-G7-M8-TD', 'M8', 'TD', 'G7', 'ENS-10'),
    n('L3B-M9-CM', 'M9', 'CM', 'G4', 'ENS-13'),
    n('L3B-G4-M9-TP', 'M9', 'TP', 'G4', 'ENS-12'),
    n('L3B-G7-M9-TP', 'M9', 'TP', 'G7', 'ENS-12'),
    n('L3B-G4-M6-TD', 'M6', 'TD', 'G4', 'ENS-05'),
    n('L3B-G7-M6-TD', 'M6', 'TD', 'G7', 'ENS-05'),
    // L2 Informatique — section A (G5, G6)
    n('L2A-M12-CM', 'M12', 'CM', 'G5', 'ENS-07'),
    n('L2A-G5-M12-TD', 'M12', 'TD', 'G5', 'ENS-09'),
    n('L2A-G6-M12-TD', 'M12', 'TD', 'G6', 'ENS-09'),
    n('L2A-M13-CM', 'M13', 'CM', 'G5', 'ENS-11'),
    n('L2A-G5-M13-TD', 'M13', 'TD', 'G5', 'ENS-06'),
    n('L2A-G6-M13-TD', 'M13', 'TD', 'G6', 'ENS-06'),
    // M1 Informatique — section A (G8, G9)
    n('M1I-M10-CM', 'M10', 'CM', 'G8', 'ENS-13'),
    n('M1I-G8-M10-TD', 'M10', 'TD', 'G8', 'ENS-09'),
    n('M1I-G9-M10-TD', 'M10', 'TD', 'G9', 'ENS-09'),
    n('M1I-M11-CM', 'M11', 'CM', 'G8', 'ENS-11'),
    n('M1I-G8-M11-TP', 'M11', 'TP', 'G8', 'ENS-12'),
    n('M1I-G9-M11-TP', 'M11', 'TP', 'G9', 'ENS-12'),
    // M1 Mathématiques — section A (G3, G3B)
    n('M1M-M16-CM', 'M16', 'CM', 'G3', 'ENS-14'),
    n('M1M-G3-M16-TD', 'M16', 'TD', 'G3', 'ENS-15'),
    n('M1M-G3B-M16-TD', 'M16', 'TD', 'G3B', 'ENS-15'),
    n('M1M-G3-M4-TD', 'M4', 'TD', 'G3', 'ENS-08'),
    n('M1M-G3B-M4-TD', 'M4', 'TD', 'G3B', 'ENS-08'),
    n('M1M-G3B-M5-TD', 'M5', 'TD', 'G3B', 'ENS-04'),
    // L3 Mathématiques — section A (G11, G12)
    n('L3M-M14-CM', 'M14', 'CM', 'G11', 'ENS-03'),
    n('L3M-G11-M14-TD', 'M14', 'TD', 'G11', 'ENS-15'),
    n('L3M-G12-M14-TD', 'M14', 'TD', 'G12', 'ENS-15'),
    n('L3M-M15-CM', 'M15', 'CM', 'G11', 'ENS-14'),
    n('L3M-G11-M15-TD', 'M15', 'TD', 'G11', 'ENS-08'),
    n('L3M-G12-M15-TD', 'M15', 'TD', 'G12', 'ENS-08'),
    // Ingénieurs — section A (ENG1, ENG2, ENG3)
    n('ENG-RA-CM', 'ENG-M3', 'CM', 'ENG1', 'ENS-ENG3'),
    n('ENG-G1-RA-TD', 'ENG-M3', 'TD', 'ENG1', 'ENS-ENG3'),
    n('ENG-G2-RA-TD', 'ENG-M3', 'TD', 'ENG2', 'ENS-ENG3'),
    n('ENG-G3-RA-TD', 'ENG-M3', 'TD', 'ENG3', 'ENS-ENG4'),
    n('ENG-CD-CM', 'ENG-M4', 'CM', 'ENG1', 'ENS-ENG4'),
    n('ENG-G1-CD-TP', 'ENG-M4', 'TP', 'ENG1', 'ENS-ENG4'),
    n('ENG-G2-CD-TP', 'ENG-M4', 'TP', 'ENG2', 'ENS-ENG4'),
    n('ENG-G3-CD-TP', 'ENG-M4', 'TP', 'ENG3', 'ENS-ENG3'),
    n('ENG-G3-SD-TD', 'ENG-M1', 'TD', 'ENG3', 'ENS-ENG1'),
    n('ENG-G3-AL-TP', 'ENG-M2', 'TP', 'ENG3', 'ENS-ENG2'),
  ];
}

const SLOT_ORDER = [0, 1, 3, 4, 2, 5];

function roomKind(code: string): 'amphi' | 'lab' | 'salle' {
  if (code.startsWith('AMPHI')) return 'amphi';
  if (code.includes('LAB')) return 'lab';
  return 'salle';
}

export function sectionLabelOf(g: Group): string {
  if (g.niveau === 'Ingénieur') return `Ingénieurs — Section ${g.section}`;
  return `${g.niveau} ${g.specialite} — Section ${g.section}`;
}

/**
 * Place chaque cours sur un créneau de la grille où l'enseignant, la salle, le groupe
 * (et toute sa section pour un CM) sont libres. Échoue bruyamment si un cours ne peut pas être placé.
 */
export function planBulkSeries(params: {
  existing: Session[];
  groups: Group[];
  rooms: Room[];
  needs: WeeklyNeed[];
  /** Créneaux à garder libres pour un groupe (ex. compatibilité d'un étudiant endetté). */
  reserved: { groupId: string; weekday: number; creneau: TimeSlot }[];
}): PlannedSeries[] {
  const { existing, groups, rooms, needs, reserved } = params;
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const sectionGroups = new Map<string, string[]>();
  for (const g of groups) {
    const key = sectionKeyOf(g);
    sectionGroups.set(key, [...(sectionGroups.get(key) || []), g.id]);
  }
  const attending = (type: SessionType, groupId: string): string[] => {
    const g = groupById.get(groupId);
    if (!g) return [groupId];
    return type === 'CM' ? sectionGroups.get(sectionKeyOf(g)) || [groupId] : [groupId];
  };

  const busy: Busy[] = existing.map((s) => ({
    weekday: weekdayOf(s.jour),
    creneau: s.creneau,
    teacherId: s.enseignantId,
    salleCode: s.salleCode,
    groupIds: attending(s.type, s.groupeId),
  }));
  for (const r of reserved) {
    busy.push({ weekday: r.weekday, creneau: r.creneau, teacherId: '__reserved__', salleCode: '__reserved__', groupIds: [r.groupId] });
  }

  const usable = rooms.filter((r) => r.statut !== 'maintenance');
  const planned: PlannedSeries[] = [];

  needs.forEach((need, index) => {
    const groupIds = attending(need.type, need.groupId);
    const size = groupIds.reduce((sum, gid) => sum + (groupById.get(gid)?.etudiants.length || 0), 0);
    const kind = need.type === 'CM' ? 'amphi' : need.type === 'TP' ? 'lab' : 'salle';
    const candidates = usable
      .filter((r) => roomKind(r.code) === kind && r.capacite >= size)
      .sort((a, b) => a.capacite - b.capacite);
    const isFree = (weekday: number, creneau: TimeSlot, maxPerDay: number) => {
      const sameDay = busy.filter((b) => b.weekday === weekday);
      if (sameDay.some((b) => overlap(b.creneau, creneau) && (b.teacherId === need.teacherId || b.groupIds.some((g) => groupIds.includes(g))))) {
        return null;
      }
      if (groupIds.some((g) => sameDay.filter((b) => b.groupIds.includes(g)).length >= maxPerDay)) return null;
      return candidates.find((room) => !sameDay.some((b) => b.salleCode === room.code && overlap(b.creneau, creneau))) || null;
    };

    let placed: PlannedSeries | null = null;
    for (const maxPerDay of [3, 4, 6]) {
      for (let d = 0; d < 5 && !placed; d += 1) {
        const weekday = (index + d) % 5;
        for (const slotIndex of SLOT_ORDER) {
          const creneau = GRID_NORMALE[slotIndex];
          const room = isFree(weekday, creneau, maxPerDay);
          if (room) {
            const group = groupById.get(need.groupId);
            placed = {
              ...need,
              weekday,
              creneau,
              salleCode: room.code,
              groupLabel: need.type === 'CM' && group ? sectionLabelOf(group) : undefined,
            };
            break;
          }
        }
      }
      if (placed) break;
    }
    if (!placed) throw new Error(`Seed : impossible de placer ${need.key} sans conflit.`);
    planned.push(placed);
    busy.push({ weekday: placed.weekday, creneau: placed.creneau, teacherId: need.teacherId, salleCode: placed.salleCode, groupIds });
  });
  return planned;
}

// ---------------------------------------------------------------------------
// Historique : séances passées, appels, justificatifs
// ---------------------------------------------------------------------------

export const HISTORY_WEEKS = 8;

/** Séances des 8 semaines passées, reprenant le créneau de chaque série hebdomadaire. */
export function buildHistorySessions(params: {
  weekly: Session[];
  addDaysIso: (iso: string, days: number) => string;
  excludeModuleIds: Set<string>;
}): Session[] {
  const templates = new Map<string, Session>();
  for (const s of params.weekly) {
    const match = /^SEANCE-W-(.+)-(\d+)$/.exec(s.id);
    if (!match || params.excludeModuleIds.has(s.moduleId)) continue;
    const current = templates.get(match[1]);
    if (!current || s.jour < current.jour) templates.set(match[1], s);
  }
  const history: Session[] = [];
  for (const [key, template] of templates) {
    for (let w = 1; w <= HISTORY_WEEKS; w += 1) {
      const jour = params.addDaysIso(template.jour, -7 * w);
      if (isSeedBlocked(jour)) continue;
      const creneau = seedSlotFor(jour, template.creneau);
      history.push({
        ...template,
        id: `SEANCE-H-${key}-${w}`,
        jour,
        creneau,
        statut: 'publiee',
        appelClosAt: new Date(`${jour}T${creneau.fin}:00`).toISOString(),
      });
    }
  }
  return history;
}

export interface JustifSpec {
  presence: Presence;
  session: Session;
  statut: 'en_attente' | 'accepte' | 'refuse';
  motif: string;
}

const JUSTIF_REASONS = ['Certificat médical', 'Convocation administrative', 'Décès d’un proche', 'Rendez-vous médical', 'Grève des transports'];

/**
 * Appels de l'historique. Dans chaque groupe :
 * - le 8e étudiant dépasse le seuil (6 absences) dans un module, avec un justificatif en attente ;
 * - le 13e est au seuil (5 absences : préavis, une de plus déclenche l'alerte) ;
 * - le 16e a 2 absences justifiées et acceptées ; le 21e un justificatif refusé ;
 * - les autres ont au plus 2 absences aléatoires par module. Les comptes de démo ne sont pas touchés.
 */
export function buildHistoryAttendance(params: {
  history: Session[];
  groups: Group[];
  protectedStudentIds: Set<string>;
}): { presences: Presence[]; justifs: JustifSpec[] } {
  const groupById = new Map(params.groups.map((g) => [g.id, g]));
  const presences: Presence[] = [];
  const justifs: JustifSpec[] = [];
  const held = params.history.filter((s) => s.statut === 'publiee');

  const byGroup = new Map<string, Session[]>();
  for (const s of held) byGroup.set(s.groupeId, [...(byGroup.get(s.groupeId) || []), s]);

  for (const [groupId, sessions] of byGroup) {
    const group = groupById.get(groupId);
    if (!group) continue;
    sessions.sort((a, b) => a.jour.localeCompare(b.jour));
    const counted = sessions.filter((s) => s.type !== 'CM');
    const focusModule = [...new Set(counted.map((s) => s.moduleId))].sort()[0];
    const focusSessions = counted.filter((s) => s.moduleId === focusModule);
    const forced = new Map<string, { count: number; profile: 'alerte' | 'preavis' | 'justifie' | 'refuse' }>();
    const pick = (index: number, count: number, profile: 'alerte' | 'preavis' | 'justifie' | 'refuse') => {
      const student = group.etudiants[index];
      if (student && !params.protectedStudentIds.has(student.id)) forced.set(student.id, { count: Math.min(count, focusSessions.length), profile });
    };
    // RG-12 : préavis à la 5e absence (seuil atteint), alerte à la 6e (seuil dépassé).
    pick(7, 6, 'alerte');
    pick(12, 5, 'preavis');
    pick(15, 2, 'justifie');
    pick(20, 1, 'refuse');

    const randomCount = new Map<string, number>();
    for (const session of sessions) {
      const focusIndex = focusSessions.indexOf(session);
      for (const student of group.etudiants) {
        let absent = false;
        const special = forced.get(student.id);
        if (special && focusIndex >= 0) {
          absent = focusIndex < special.count;
        } else if (!params.protectedStudentIds.has(student.id)) {
          const key = `${student.id}:${session.moduleId}`;
          const p = session.type === 'CM' ? 0.07 : 0.045;
          if ((randomCount.get(key) || 0) < 2 && rand(`${student.id}:${session.id}`) < p) {
            absent = true;
            randomCount.set(key, (randomCount.get(key) || 0) + 1);
          }
        }
        const presence: Presence = {
          id: `${session.id}_${student.id}`,
          seanceId: session.id,
          etudiantId: student.id,
          etudiantNom: student.nom,
          statut: absent ? 'absent' : 'present',
          mode: rand(`mode:${session.id}`) < 0.6 ? 'qr' : 'web',
          validation: 'validee',
          horodatage: new Date(`${session.jour}T${session.creneau.debut}:00`).toISOString(),
          moduleId: session.moduleId,
          groupeId: session.groupeId,
          enseignantId: session.enseignantId,
          departement: session.departement,
          faculte: session.faculte,
        };
        presences.push(presence);
        if (absent && special && focusIndex >= 0) {
          const reason = JUSTIF_REASONS[hashString(presence.id) % JUSTIF_REASONS.length];
          if (special.profile === 'justifie') justifs.push({ presence, session, statut: 'accepte', motif: reason });
          if (special.profile === 'refuse') justifs.push({ presence, session, statut: 'refuse', motif: 'Justificatif illisible ou hors délai.' });
          if (special.profile === 'alerte' && focusIndex === 0) justifs.push({ presence, session, statut: 'en_attente', motif: '' });
        }
      }
    }
  }
  return { presences, justifs };
}

// ---------------------------------------------------------------------------
// Absences des enseignants (historique)
// ---------------------------------------------------------------------------

export interface TeacherAbsenceSeed {
  enseignant_id: string;
  enseignant_nom: string;
  seance_id: string | null;
  date_debut: string;
  date_fin: string;
  origine: 'declaree' | 'detectee';
  statut: 'presumee' | 'declaree' | 'regularisee' | 'justifiee' | 'injustifiee';
  motif: string;
  decision_motif: string;
  decided: boolean;
  action: 'aucune' | 'remplacement' | 'rattrapage';
  remplacant_id: string | null;
  remplacant_nom: string | null;
  seances_ids: string[];
  departement: string;
  faculte: string;
}

/**
 * Applique quelques absences d'enseignants à l'historique : séance annulée (sans appel),
 * ou confiée à un remplaçant libre sur le créneau. Retourne les lignes à insérer.
 */
export function planTeacherAbsences(params: {
  history: Session[];
  allSessions: Session[];
  teachers: UserProfile[];
}): TeacherAbsenceSeed[] {
  const { history, allSessions, teachers } = params;
  const rows: TeacherAbsenceSeed[] = [];
  const isBusy = (teacherId: string, s: Session) =>
    allSessions.some((o) => o.id !== s.id && o.enseignantId === teacherId && o.jour === s.jour && overlap(o.creneau, s.creneau));

  const scenarios: {
    teacherId: string;
    week: number;
    origine: 'declaree' | 'detectee';
    statut: TeacherAbsenceSeed['statut'];
    motif: string;
    decision: string;
    action: TeacherAbsenceSeed['action'];
  }[] = [
    { teacherId: 'ENS-10', week: 6, origine: 'declaree', statut: 'justifiee', motif: 'Congé de maladie (3 jours).', decision: 'Certificat médical reçu.', action: 'rattrapage' },
    { teacherId: 'ENS-12', week: 4, origine: 'detectee', statut: 'injustifiee', motif: '', decision: 'Aucun motif communiqué dans les délais.', action: 'aucune' },
    { teacherId: 'ENS-09', week: 3, origine: 'declaree', statut: 'justifiee', motif: 'Participation à un séminaire national.', decision: 'Ordre de mission visé.', action: 'remplacement' },
    { teacherId: 'ENS-14', week: 5, origine: 'declaree', statut: 'justifiee', motif: 'Jury de soutenance à Constantine.', decision: 'Mission validée.', action: 'remplacement' },
    { teacherId: 'ENS-15', week: 2, origine: 'detectee', statut: 'regularisee', motif: 'Panne de véhicule, arrivée après la séance.', decision: '', action: 'aucune' },
    { teacherId: 'ENS-ENG3', week: 1, origine: 'detectee', statut: 'presumee', motif: '', decision: '', action: 'aucune' },
  ];

  for (const sc of scenarios) {
    const session = history.find((s) => s.enseignantId === sc.teacherId && s.id.endsWith(`-${sc.week}`) && s.type !== 'CM');
    if (!session) continue;
    let remplacant: UserProfile | undefined;
    if (sc.action === 'remplacement') {
      remplacant = teachers.find((t) => t.departement === session.departement && t.id !== sc.teacherId && !isBusy(t.id, session));
    }
    const original = { id: session.enseignantId, nom: session.enseignantNom };
    if (remplacant) {
      session.enseignantId = remplacant.id;
      session.enseignantNom = remplacant.nom;
    } else {
      // AE-04 : séance annulée, visible comme telle par les étudiants.
      session.statut = 'annulee';
      session.appelClosAt = undefined;
      session.enseignantAbsent = sc.statut === 'presumee' || sc.statut === 'regularisee' ? 'presume' : 'confirme';
    }
    rows.push({
      enseignant_id: original.id,
      enseignant_nom: original.nom,
      seance_id: session.id,
      date_debut: session.jour,
      date_fin: session.jour,
      origine: sc.origine,
      statut: sc.statut,
      motif: sc.motif,
      decision_motif: sc.decision,
      decided: sc.statut === 'justifiee' || sc.statut === 'injustifiee',
      action: remplacant ? 'remplacement' : sc.action === 'remplacement' ? 'aucune' : sc.action,
      remplacant_id: remplacant?.id || null,
      remplacant_nom: remplacant?.nom || null,
      seances_ids: [session.id],
      departement: session.departement,
      faculte: session.faculte,
    });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// EMD de fin de semestre
// ---------------------------------------------------------------------------

export interface EmdSeed {
  module_id: string;
  module_intitule: string;
  semestre: string;
  section_key: string;
  section_label: string;
  groupe_ids: string[];
  jour: string;
  heure_debut: string;
  heure_fin: string;
  salles: string[];
  surveillants: string[];
  surveillants_noms: string[];
  effectif: number;
  capacite: number;
  statut: 'brouillon' | 'publiee';
  departement: string;
  faculte: string;
}

const EXAM_SLOTS: TimeSlot[] = [
  { debut: '08:30', fin: '10:00' },
  { debut: '10:30', fin: '12:00' },
  { debut: '13:30', fin: '15:00' },
];

/** Un EMD par module et par section, une épreuve par jour et par section, salles et surveillants sans conflit. */
export function planEmds(params: {
  groups: Group[];
  modules: Module[];
  rooms: Room[];
  teachers: UserProfile[];
  semestre: string;
  addDaysIso: (iso: string, days: number) => string;
}): EmdSeed[] {
  const exam = CALENDAR_PERIODS.find((p) => p.type === 'examens')!;
  const days: string[] = [];
  for (let d = exam.debut; d <= exam.fin; d = params.addDaysIso(d, 1)) {
    if (weekdayOf(d) <= 4) days.push(d);
  }
  const sections = new Map<string, Group[]>();
  for (const g of params.groups) sections.set(sectionKeyOf(g), [...(sections.get(sectionKeyOf(g)) || []), g]);
  const amphis = params.rooms.filter((r) => r.code.startsWith('AMPHI') && r.statut !== 'maintenance').sort((a, b) => a.capacite - b.capacite);
  const usedRooms = new Set<string>();
  const usedSectionDays = new Set<string>();
  const usedTeachers = new Set<string>();
  const load = new Map<string, number>();
  const rows: EmdSeed[] = [];
  let sectionIndex = 0;

  for (const [key, groups] of sections) {
    const first = groups[0];
    const mods = params.modules
      .filter((m) => m.departement === first.departement && m.niveau === first.niveau && m.specialite === first.specialite)
      .sort((a, b) => a.id.localeCompare(b.id));
    const effectif = groups.reduce((sum, g) => sum + g.etudiants.length, 0);
    const deptTeachers = params.teachers.filter((t) => t.departement === first.departement);
    mods.forEach((m, i) => {
      for (let attempt = 0; attempt < days.length * EXAM_SLOTS.length; attempt += 1) {
        const day = days[(i * 2 + sectionIndex + attempt) % days.length];
        // Une seule épreuve par jour et par section.
        if (usedSectionDays.has(`${key}|${day}`)) continue;
        const slot = EXAM_SLOTS[(sectionIndex + Math.floor(attempt / days.length)) % EXAM_SLOTS.length];
        const slotKey = `${day}|${slot.debut}`;
        const room = amphis.find((r) => r.capacite >= effectif && !usedRooms.has(`${slotKey}|${r.code}`));
        if (!room) continue;
        const needed = room.capacite >= 60 ? 2 : 1;
        const free = deptTeachers
          .filter((t) => !usedTeachers.has(`${slotKey}|${t.id}`))
          .sort((a, b) => (load.get(a.id) || 0) - (load.get(b.id) || 0) || a.id.localeCompare(b.id))
          .slice(0, needed);
        if (free.length < needed) continue;
        usedRooms.add(`${slotKey}|${room.code}`);
        usedSectionDays.add(`${key}|${day}`);
        free.forEach((t) => {
          usedTeachers.add(`${slotKey}|${t.id}`);
          load.set(t.id, (load.get(t.id) || 0) + 1);
        });
        rows.push({
          module_id: m.id,
          module_intitule: m.intitule,
          semestre: params.semestre,
          section_key: key,
          section_label: sectionLabelOf(first),
          groupe_ids: groups.map((g) => g.id),
          jour: day,
          heure_debut: slot.debut,
          heure_fin: slot.fin,
          salles: [room.code],
          surveillants: free.map((t) => t.id),
          surveillants_noms: free.map((t) => t.nom),
          effectif,
          capacite: room.capacite,
          statut: first.departement === DEPT_MATH ? 'brouillon' : 'publiee',
          departement: first.departement,
          faculte: first.faculte,
        });
        break;
      }
    });
    sectionIndex += 1;
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Étudiants endettés : choix d'un groupe compatible
// ---------------------------------------------------------------------------

/** Premier groupe dont les séances du module ne chevauchent pas l'EDT du groupe d'origine (semaine type). */
export function compatibleDebtGroup(params: {
  moduleId: string;
  homeGroupId: string;
  week: Session[];
  groups: Group[];
}): string | null {
  const { moduleId, homeGroupId, week, groups } = params;
  const sectionOf = new Map(groups.map((g) => [g.id, sectionKeyOf(g)]));
  const attends = (gid: string, s: Session) =>
    s.groupeId === gid || (s.type === 'CM' && sectionOf.get(s.groupeId) === sectionOf.get(gid));
  const home = week.filter((s) => attends(homeGroupId, s));
  const module = week.filter((s) => s.moduleId === moduleId);
  const candidates = [...new Set(module.filter((s) => s.type !== 'CM').map((s) => s.groupeId))].sort();
  for (const gid of candidates) {
    const sessions = module.filter((s) => attends(gid, s));
    const clash = sessions.some((s) => home.some((h) => h.jour === s.jour && overlap(h.creneau, s.creneau)));
    if (sessions.length && !clash) return gid;
  }
  return null;
}
