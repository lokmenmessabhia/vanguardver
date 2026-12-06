import type {
  Group,
  Module,
  Presence,
  Resource,
  ResourceVersion,
  Room,
  Session,
  StudentRef,
  UserProfile,
} from '../shared/types.js';
import { supabase } from './supabase.js';
import { assignAffectation, proposeAffectation, validateAffectation } from './services/voeuxDept.js';
import {
  CALENDAR_PERIODS,
  GRID_NORMALE,
  GRID_RAMADAN,
  buildBulkCatalog,
  buildHistoryAttendance,
  buildHistorySessions,
  bulkNeeds,
  compatibleDebtGroup,
  isSeedBlocked,
  planBulkSeries,
  planEmds,
  planTeacherAbsences,
  seedSlotFor,
  studentName,
  type EmdSeed,
  type JustifSpec,
  type PlannedSeries,
  type TeacherAbsenceSeed,
} from './seedBulk.js';
import {
  JUSTIFICATIONS_BUCKET,
  RESOURCES_BUCKET,
  emptyBucket,
  ensureStorageBuckets,
  uploadObject,
} from './storage.js';

const SEMESTER = '2026-S1';
/** --dry-run : construit tout le jeu de données et le vérifie, sans rien écrire dans Supabase. */
const DRY = process.argv.includes('--dry-run');
const dryRows: Record<string, Record<string, unknown>[]> = {};
async function maybeUpload(bucket: string, path: string, body: Buffer, mime: string): Promise<void> {
  if (!DRY) await uploadObject(bucket, path, body, mime);
}
const DEMO_PASSWORD = 'Demo123!';
const DEPT_INFO = 'Département Informatique';
const DEPT_MATH = 'Département Mathématiques';
const DEPT_GENIE = 'Département d\'Ingénieurs';
const FACULTY = 'Faculté des Sciences';

function isoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function hm(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function sundayOf(date: Date): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  copy.setDate(copy.getDate() - copy.getDay());
  return copy;
}

function activeStudyWeekSunday(date: Date): Date {
  const sun = sundayOf(date);
  const day = date.getDay();
  return day === 5 || day === 6 ? addDays(sun, 7) : sun;
}

async function loadAuthUsersByEmail(): Promise<Map<string, string>> {
  const byEmail = new Map<string, string>();
  if (DRY) return byEmail;
  const { data, error } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) throw error;
  for (const user of data.users) {
    if (user.email) byEmail.set(user.email.toLowerCase(), user.id);
  }
  return byEmail;
}

async function ensureAuthUser(
  existingByEmail: Map<string, string>,
  email: string,
  displayName: string,
  claims: Record<string, unknown>,
): Promise<{ uid: string }> {
  if (DRY) return { uid: `DRY-${email}` };
  const existingId = existingByEmail.get(email.toLowerCase());
  if (existingId) {
    const { data, error } = await supabase.auth.admin.updateUserById(existingId, {
      password: DEMO_PASSWORD,
      email_confirm: true,
      user_metadata: { display_name: displayName },
      app_metadata: claims,
    });
    if (error) throw error;
    return { uid: data.user.id };
  }

  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { display_name: displayName },
    app_metadata: claims,
  });
  if (error) throw error;
  existingByEmail.set(email.toLowerCase(), data.user.id);
  return { uid: data.user.id };
}

async function clearData(): Promise<void> {
  await ensureStorageBuckets();
  await Promise.all([
    emptyBucket(RESOURCES_BUCKET),
    emptyBucket(JUSTIFICATIONS_BUCKET),
  ]);
  // Tables des extensions (migrations 0012 à 0017) : ignorées si la migration n'est pas appliquée.
  const optionalTables: { name: string; col: string }[] = [
    { name: 'delegations', col: 'id' },
    { name: 'affectations', col: 'id' },
    { name: 'voeux', col: 'id' },
    { name: 'campagnes_voeux', col: 'id' },
    { name: 'emds', col: 'id' },
    { name: 'absences_enseignants', col: 'id' },
    { name: 'inscriptions_dettes', col: 'id' },
    { name: 'salles_attributions', col: 'salle_code' },
    { name: 'grilles_horaires', col: 'departement' },
    { name: 'ponderations', col: 'departement' },
    { name: 'charges_reference', col: 'departement' },
    { name: 'calendrier_periodes', col: 'id' },
  ];
  for (const { name, col } of optionalTables) {
    const { error } = await supabase.from(name).delete().not(col, 'is', null);
    if (error && !/does not exist|Could not find the table/i.test(error.message)) {
      throw new Error(`Suppression ${name} échouée : ${error.message}`);
    }
  }
  const tables: { name: string; col: string }[] = [
    { name: 'audit_logs', col: 'id' },
    { name: 'justificatifs', col: 'id' },
    { name: 'presences', col: 'id' },
    { name: 'ressource_versions', col: 'resource_id' },
    { name: 'ressources', col: 'id' },
    { name: 'seances', col: 'id' },
    { name: 'notifications', col: 'id' },
    { name: 'groupe_etudiants', col: 'groupe_id' },
    { name: 'groupes', col: 'id' },
    { name: 'modules', col: 'id' },
    { name: 'salles', col: 'code' },
    { name: 'users', col: 'id' },
  ];
  for (const { name, col } of tables) {
    const { error } = await supabase.from(name).delete().not(col, 'is', null);
    if (error) throw new Error(`Suppression ${name} échouée : ${error.message}`);
  }
}

async function upsertInChunks<T extends object>(
  table: string,
  rows: T[],
  onConflict: string,
): Promise<void> {
  if (DRY) {
    dryRows[table] = [...(dryRows[table] || []), ...(rows as Record<string, unknown>[])];
    return;
  }
  for (let i = 0; i < rows.length; i += 400) {
    const batch = rows.slice(i, i + 400) as Record<string, unknown>[];
    const { error } = await supabase.from(table).upsert(batch, { onConflict });
    if (error) throw new Error(`Upsert ${table} échoué : ${error.message}`);
  }
}

async function main(): Promise<void> {
  console.log(
    DRY
      ? 'Seed en mode --dry-run : construction et vérification du jeu de données, aucune écriture.'
      : `Seed Supabase PostgreSQL/Auth sur ${process.env.SUPABASE_URL}…`,
  );
  if (process.argv.includes('--reset') && !DRY) {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_PROD_SEED !== 'true') {
      console.error(
        'Refus de réinitialiser en production. ' +
          'Utilise ALLOW_PROD_SEED=true uniquement sur un projet dédié à la démo.',
      );
      process.exit(1);
    }
    console.log('Suppression des données de démo…');
    await clearData();
  }

  const existingUsers = await loadAuthUsersByEmail();

  const demoStudentA = await ensureAuthUser(existingUsers, 'etudiant.a@demo.local', 'Amine Benali', {
    role: 'A1',
    departement: DEPT_INFO,
    faculte: FACULTY,
    groupeIds: ['G1'],
    moduleIds: ['M1', 'M2', 'M3', 'M6', 'M8', 'M9'],
  });
  const demoStudentB = await ensureAuthUser(existingUsers, 'etudiant.b@demo.local', 'Sara Khelifi', {
    role: 'A1',
    departement: DEPT_INFO,
    faculte: FACULTY,
    groupeIds: ['G1'],
    moduleIds: ['M1', 'M2', 'M3', 'M6', 'M8', 'M9'],
  });
  const demoStudentOther = await ensureAuthUser(existingUsers, 'etudiant.autre@demo.local', 'Yacine Boudiaf', {
    role: 'A1',
    departement: DEPT_INFO,
    faculte: FACULTY,
    groupeIds: ['G2'],
    moduleIds: ['M2', 'M3', 'M5', 'M6', 'M7', 'M8', 'M9'],
  });
  const demoTeacher = await ensureAuthUser(existingUsers, 'enseignant@demo.local', 'Dr. Karim Haddad', {
    role: 'A2',
    departement: DEPT_INFO,
    faculte: FACULTY,
    moduleIds: ['M1', 'M2'],
  });
  const demoTeacher2 = await ensureAuthUser(existingUsers, 'enseignant2@demo.local', 'Dr. Leila Mansouri', {
    role: 'A2',
    departement: DEPT_INFO,
    faculte: FACULTY,
    moduleIds: ['M2', 'M3', 'M5'],
  });
  const demoN1 = await ensureAuthUser(existingUsers, 'n1@demo.local', 'Samir Boukhalfa', {
    role: 'N1',
    departement: DEPT_INFO,
    faculte: FACULTY,
  });
  const demoN1Math = await ensureAuthUser(existingUsers, 'n1.math@demo.local', 'Pr. Kamel Djebbar', {
    role: 'N1',
    departement: DEPT_MATH,
    faculte: FACULTY,
  });
  const demoN1Genie = await ensureAuthUser(existingUsers, 'n1.genie@demo.local', 'Dr. Nadia Rezig', {
    role: 'N1',
    departement: DEPT_GENIE,
    faculte: FACULTY,
  });
  const demoN2 = await ensureAuthUser(existingUsers, 'doyen@demo.local', 'Doyenne Amina Cherif', {
    role: 'N2',
    departement: DEPT_INFO,
    faculte: FACULTY,
  });
  const demoAts = await ensureAuthUser(existingUsers, 'ats@demo.local', 'Nadia ATS', {
    role: 'A3',
    departement: DEPT_INFO,
    faculte: FACULTY,
  });
  const demoN3 = await ensureAuthUser(existingUsers, 'rectorat@demo.local', 'Rectorat', {
    role: 'N3',
    departement: DEPT_INFO,
    faculte: FACULTY,
  });

  const studentA: StudentRef = { id: demoStudentA.uid, nom: 'Amine Benali' };
  const studentB: StudentRef = { id: demoStudentB.uid, nom: 'Sara Khelifi' };
  const studentOther: StudentRef = { id: demoStudentOther.uid, nom: 'Yacine Boudiaf' };

  const group1Students: StudentRef[] = [
    studentA,
    studentB,
    ...Array.from({ length: 28 }, (_, index) => ({
      id: `ETU-G1-${String(index + 3).padStart(2, '0')}`,
      nom: studentName(`ETU-G1-${String(index + 3).padStart(2, '0')}`),
    })),
  ];
  const group2Students: StudentRef[] = [
    studentOther,
    ...Array.from({ length: 29 }, (_, index) => ({
      id: `ETU-G2-${String(index + 2).padStart(2, '0')}`,
      nom: studentName(`ETU-G2-${String(index + 2).padStart(2, '0')}`),
    })),
  ];
  const group3Students: StudentRef[] = Array.from({ length: 30 }, (_, index) => ({
    id: `ETU-G3-${String(index + 1).padStart(2, '0')}`,
    nom: studentName(`ETU-G3-${String(index + 1).padStart(2, '0')}`),
  }));
  const group4Students: StudentRef[] = Array.from({ length: 28 }, (_, index) => ({
    id: `ETU-G4-${String(index + 1).padStart(2, '0')}`,
    nom: studentName(`ETU-G4-${String(index + 1).padStart(2, '0')}`),
  }));

  // L2 Informatique : module M7 que Yacine Boudiaf (L3 G2) doit repasser en dette (RG-21).
  const groupL2G1Students: StudentRef[] = Array.from({ length: 28 }, (_, index) => ({
    id: `ETU-L2G1-${String(index + 1).padStart(2, '0')}`,
    nom: studentName(`ETU-L2G1-${String(index + 1).padStart(2, '0')}`),
  }));
  const groupL2G2Students: StudentRef[] = Array.from({ length: 27 }, (_, index) => ({
    id: `ETU-L2G2-${String(index + 1).padStart(2, '0')}`,
    nom: studentName(`ETU-L2G2-${String(index + 1).padStart(2, '0')}`),
  }));

  const groupEng1Students: StudentRef[] = Array.from({ length: 30 }, (_, index) => ({
    id: `ETU-ENG1-${String(index + 1).padStart(2, '0')}`,
    nom: studentName(`ETU-ENG1-${String(index + 1).padStart(2, '0')}`),
  }));
  const groupEng2Students: StudentRef[] = Array.from({ length: 30 }, (_, index) => ({
    id: `ETU-ENG2-${String(index + 1).padStart(2, '0')}`,
    nom: studentName(`ETU-ENG2-${String(index + 1).padStart(2, '0')}`),
  }));

  const groups: Group[] = [
    {
      id: 'G1',
      libelle: 'L3 Informatique — Sec. A · G1',
      specialite: 'Informatique',
      niveau: 'L3',
      section: 'A',
      etudiants: group1Students,
      departement: DEPT_INFO,
      faculte: FACULTY,
    },
    {
      id: 'G2',
      libelle: 'L3 Informatique — Sec. A · G2',
      specialite: 'Informatique',
      niveau: 'L3',
      section: 'A',
      etudiants: group2Students,
      departement: DEPT_INFO,
      faculte: FACULTY,
    },
    {
      id: 'G4',
      libelle: 'L3 Informatique — Sec. B · G1',
      specialite: 'Informatique',
      niveau: 'L3',
      section: 'B',
      etudiants: group4Students,
      departement: DEPT_INFO,
      faculte: FACULTY,
    },
    {
      id: 'G3',
      libelle: 'M1 Mathématiques — Sec. A · G1',
      specialite: 'Mathématiques',
      niveau: 'M1',
      section: 'A',
      etudiants: group3Students,
      departement: DEPT_MATH,
      faculte: FACULTY,
    },
    {
      id: 'G5',
      libelle: 'L2 Informatique — Sec. A · G1',
      specialite: 'Informatique',
      niveau: 'L2',
      section: 'A',
      etudiants: groupL2G1Students,
      departement: DEPT_INFO,
      faculte: FACULTY,
    },
    {
      id: 'G6',
      libelle: 'L2 Informatique — Sec. A · G2',
      specialite: 'Informatique',
      niveau: 'L2',
      section: 'A',
      etudiants: groupL2G2Students,
      departement: DEPT_INFO,
      faculte: FACULTY,
    },
    {
      id: 'ENG1',
      libelle: 'Ingénieurs — Sec. A · G1',
      specialite: 'Génie',
      niveau: 'Ingénieur',
      section: 'A',
      etudiants: groupEng1Students,
      departement: DEPT_GENIE,
      faculte: FACULTY,
    },
    {
      id: 'ENG2',
      libelle: 'Ingénieurs — Sec. A · G2',
      specialite: 'Génie',
      niveau: 'Ingénieur',
      section: 'A',
      etudiants: groupEng2Students,
      departement: DEPT_GENIE,
      faculte: FACULTY,
    },
  ];

  const modules: Module[] = [
    {
      id: 'M1',
      intitule: 'Algorithmique avancée',
      niveau: 'L3',
      volumes: { cm: 20, td: 20, tp: 10 },
      seuilAbsence: 0.3,
      seuilAbsences: 5,
      absencesComptees: true,
      compterAbsencesCm: false,
      departement: DEPT_INFO,
      faculte: FACULTY,
      specialite: 'Informatique',
    },
    {
      id: 'M2',
      intitule: 'Bases de données',
      niveau: 'L3',
      volumes: { cm: 18, td: 18, tp: 12 },
      seuilAbsence: 0.25,
      seuilAbsences: 5,
      absencesComptees: true,
      compterAbsencesCm: false,
      departement: DEPT_INFO,
      faculte: FACULTY,
      specialite: 'Informatique',
    },
    {
      id: 'M3',
      intitule: 'Réseaux',
      niveau: 'L3',
      volumes: { cm: 16, td: 16, tp: 16 },
      seuilAbsence: 0.25,
      seuilAbsences: 5,
      absencesComptees: true,
      compterAbsencesCm: false,
      departement: DEPT_INFO,
      faculte: FACULTY,
      specialite: 'Informatique',
    },
    {
      id: 'M4',
      intitule: 'Analyse fonctionnelle',
      niveau: 'M1',
      volumes: { cm: 24, td: 24, tp: 0 },
      seuilAbsence: 0.2,
      seuilAbsences: 5,
      absencesComptees: true,
      compterAbsencesCm: false,
      departement: DEPT_MATH,
      faculte: FACULTY,
      specialite: 'Mathématiques',
    },
    {
      id: 'M5',
      intitule: 'Probabilités',
      niveau: 'M1',
      volumes: { cm: 20, td: 20, tp: 0 },
      seuilAbsence: 0.2,
      seuilAbsences: 5,
      absencesComptees: true,
      compterAbsencesCm: false,
      departement: DEPT_MATH,
      faculte: FACULTY,
      specialite: 'Mathématiques',
    },
    {
      id: 'M6',
      intitule: 'Anglais scientifique',
      niveau: 'L3',
      volumes: { cm: 0, td: 30, tp: 0 },
      seuilAbsence: 0.2,
      seuilAbsences: 5,
      absencesComptees: true,
      compterAbsencesCm: false,
      departement: DEPT_INFO,
      faculte: FACULTY,
      specialite: 'Informatique',
    },
    {
      id: 'ENG-M1',
      intitule: 'Systèmes Distribués',
      niveau: 'Ingénieur',
      volumes: { cm: 24, td: 24, tp: 12 },
      seuilAbsence: 0.25,
      seuilAbsences: 5,
      absencesComptees: true,
      compterAbsencesCm: false,
      departement: DEPT_GENIE,
      faculte: FACULTY,
      specialite: 'Génie',
    },
    {
      id: 'ENG-M2',
      intitule: 'Architecture Logicielles',
      niveau: 'Ingénieur',
      volumes: { cm: 20, td: 20, tp: 10 },
      seuilAbsence: 0.25,
      seuilAbsences: 5,
      absencesComptees: true,
      compterAbsencesCm: false,
      departement: DEPT_GENIE,
      faculte: FACULTY,
      specialite: 'Génie',
    },
  ];

  modules.push({
    id: 'M7',
    intitule: 'Structures de données',
    niveau: 'L2',
    volumes: { cm: 21, td: 21, tp: 0 },
    seuilAbsence: 0.25,
    seuilAbsences: 5,
    absencesComptees: true,
    compterAbsencesCm: false,
    departement: DEPT_INFO,
    faculte: FACULTY,
    specialite: 'Informatique',
  });
  const moduleM7 = modules[modules.length - 1];
  const groupL2G1 = groups.find((g) => g.id === 'G5')!;
  const groupL2G2 = groups.find((g) => g.id === 'G6')!;

  const rooms: Room[] = [
    { code: 'A101', type: 'td', batiment: 'Bâtiment A', capacite: 40, equipements: ['Vidéoprojecteur'], statut: 'disponible' },
    { code: 'A102', type: 'td', batiment: 'Bâtiment A', capacite: 40, equipements: ['Vidéoprojecteur'], statut: 'disponible' },
    { code: 'B201', type: 'td', batiment: 'Bâtiment B', capacite: 35, equipements: ['Vidéoprojecteur', 'Tableau'], statut: 'disponible' },
    { code: 'B202', type: 'td', batiment: 'Bâtiment B', capacite: 35, equipements: ['Tableau'], statut: 'disponible' },
    { code: 'C301', type: 'td', batiment: 'Bâtiment C', capacite: 30, equipements: ['Tableau'], statut: 'disponible' },
    { code: 'C302', type: 'td', batiment: 'Bâtiment C', capacite: 30, equipements: ['Tableau'], statut: 'disponible' },
    { code: 'LAB-1', type: 'labo', batiment: 'Bâtiment informatique', capacite: 30, equipements: ['Postes', 'Réseau'], statut: 'disponible' },
    { code: 'LAB-2', type: 'labo', batiment: 'Bâtiment informatique', capacite: 30, equipements: ['Postes', 'Réseau'], statut: 'disponible' },
    { code: 'AMPHI-1', type: 'amphi', batiment: 'Bâtiment central', capacite: 120, equipements: ['Vidéoprojecteur', 'Sono'], statut: 'disponible' },
    { code: 'AMPHI-2', type: 'amphi', batiment: 'Bâtiment central', capacite: 100, equipements: ['Vidéoprojecteur', 'Sono'], statut: 'disponible' },
    { code: 'AMPHI-3', type: 'amphi', batiment: 'Bâtiment central', capacite: 80, equipements: ['Vidéoprojecteur'], statut: 'disponible' },
    { code: 'ENG-LAB-1', type: 'labo', batiment: 'Bâtiment ingénierie', capacite: 30, equipements: ['Postes', 'Réseau', 'Logiciels CAO'], statut: 'disponible' },
    { code: 'ENG-LAB-2', type: 'labo', batiment: 'Bâtiment ingénierie', capacite: 30, equipements: ['Postes', 'Réseau'], statut: 'disponible' },
    { code: 'D101', type: 'td', batiment: 'Bâtiment ingénierie', capacite: 40, equipements: ['Vidéoprojecteur', 'Tableau'], statut: 'disponible' },
    { code: 'D102', type: 'td', batiment: 'Bâtiment ingénierie', capacite: 40, equipements: ['Vidéoprojecteur', 'Tableau'], statut: 'disponible' },
    { code: 'MAINT-1', type: 'td', batiment: 'Bâtiment A', capacite: 30, equipements: [], statut: 'maintenance' },
  ];

  // Jeu de données étendu : groupes, modules, salles et enseignants supplémentaires.
  const bulk = buildBulkCatalog();
  groups.push(...bulk.groups);
  modules.push(...bulk.modules);
  rooms.push(...bulk.rooms);

  const teacherDocs: UserProfile[] = [
    { id: demoTeacher.uid, nom: 'Dr. Karim Haddad', profil: 'A2', departement: DEPT_INFO, faculte: FACULTY, grade: 'MCA' },
    { id: demoTeacher2.uid, nom: 'Dr. Leila Mansouri', profil: 'A2', departement: DEPT_INFO, faculte: FACULTY, grade: 'MCB' },
    { id: 'ENS-03', nom: 'Pr. Mourad Saidi', profil: 'A2', departement: DEPT_MATH, faculte: FACULTY, grade: 'Professeur' },
    { id: 'ENS-04', nom: 'Dr. Hana Zerrouki', profil: 'A2', departement: DEPT_MATH, faculte: FACULTY, grade: 'MCA' },
    { id: 'ENS-05', nom: 'Mme Salima Kaci', profil: 'A2', departement: DEPT_INFO, faculte: FACULTY, grade: 'MAA' },
    { id: 'ENS-06', nom: 'M. Nabil Ait Ali', profil: 'A2', departement: DEPT_INFO, faculte: FACULTY, grade: 'MAB' },
    { id: 'ENS-07', nom: 'Dr. Farid Benkhelifa', profil: 'A2', departement: DEPT_INFO, faculte: FACULTY, grade: 'Professeur' },
    { id: 'ENS-08', nom: 'Mme Inès Rahmani', profil: 'A2', departement: DEPT_MATH, faculte: FACULTY, grade: 'MAA' },
    { id: 'ENS-ENG1', nom: 'Dr. Tarek Boudjellal', profil: 'A2', departement: DEPT_GENIE, faculte: FACULTY, grade: 'MCB' },
    { id: 'ENS-ENG2', nom: 'Pr. Rym Meziane', profil: 'A2', departement: DEPT_GENIE, faculte: FACULTY, grade: 'Professeur' },
    ...bulk.teachers,
  ];

  const userDocs: UserProfile[] = [
    { id: demoStudentA.uid, nom: 'Amine Benali', profil: 'A1', departement: DEPT_INFO, faculte: FACULTY },
    { id: demoStudentB.uid, nom: 'Sara Khelifi', profil: 'A1', departement: DEPT_INFO, faculte: FACULTY },
    { id: demoStudentOther.uid, nom: 'Yacine Boudiaf', profil: 'A1', departement: DEPT_INFO, faculte: FACULTY },
    { id: demoN1.uid, nom: 'Samir Boukhalfa', profil: 'N1', departement: DEPT_INFO, faculte: FACULTY },
    { id: demoN1Math.uid, nom: 'Pr. Kamel Djebbar', profil: 'N1', departement: DEPT_MATH, faculte: FACULTY },
    { id: demoN1Genie.uid, nom: 'Dr. Nadia Rezig', profil: 'N1', departement: DEPT_GENIE, faculte: FACULTY },
    { id: demoN2.uid, nom: 'Doyenne Amina Cherif', profil: 'N2', departement: DEPT_INFO, faculte: FACULTY },
    { id: demoAts.uid, nom: 'Nadia ATS', profil: 'A3', departement: DEPT_INFO, faculte: FACULTY },
    { id: demoN3.uid, nom: 'Rectorat', profil: 'N3', departement: DEPT_INFO, faculte: FACULTY },
    ...teacherDocs,
  ];

  // E-mails : comptes de démo = adresse de connexion ; autres enseignants = adresse institutionnelle fictive.
  const loginEmail = new Map<string, string>([
    [demoStudentA.uid, 'etudiant.a@demo.local'],
    [demoStudentB.uid, 'etudiant.b@demo.local'],
    [demoStudentOther.uid, 'etudiant.autre@demo.local'],
    [demoTeacher.uid, 'enseignant@demo.local'],
    [demoTeacher2.uid, 'enseignant2@demo.local'],
    [demoN1.uid, 'n1@demo.local'],
    [demoN1Math.uid, 'n1.math@demo.local'],
    [demoN1Genie.uid, 'n1.genie@demo.local'],
    [demoN2.uid, 'doyen@demo.local'],
    [demoAts.uid, 'ats@demo.local'],
    [demoN3.uid, 'rectorat@demo.local'],
  ]);
  const institutional = (nom: string) =>
    `${nom.replace(/^(Dr\.|Pr\.|M\.|Mme)\s+/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '')}@univ-annaba.dz`;
  for (const u of userDocs) u.email = loginEmail.get(u.id) || institutional(u.nom);
  await upsertInChunks('users', userDocs, 'id');

  await upsertInChunks(
    'groupes',
    groups.map(({ etudiants: _etudiants, ...rest }) => rest),
    'id',
  );

  const memberRows = groups.flatMap((group) =>
    group.etudiants.map((student, index) => ({
      groupe_id: group.id,
      etudiant_id: student.id,
      etudiant_nom: student.nom,
      ordre: index,
    })),
  );
  await upsertInChunks('groupe_etudiants', memberRows, 'groupe_id,etudiant_id');

  await upsertInChunks(
    'modules',
    modules.map((m) => ({
      id: m.id,
      intitule: m.intitule,
      niveau: m.niveau,
      volume_cm: m.volumes.cm,
      volume_td: m.volumes.td,
      volume_tp: m.volumes.tp,
      seuil_absence: m.seuilAbsence,
      seuil_absences: m.seuilAbsences,
      absences_comptees: m.absencesComptees,
      compter_absences_cm: m.compterAbsencesCm,
      departement: m.departement,
      faculte: m.faculte,
      specialite: m.specialite,
    })),
    'id',
  );

  await upsertInChunks('salles', rooms, 'code');

  const today = new Date();
  const studySunday = activeStudyWeekSunday(today);
  const demoDay = today.getDay() <= 4 ? isoDate(today) : isoDate(studySunday);
  const now = new Date().toISOString();
  // Demo session is placed around the seed time so the QR window is immediately usable.
  const demoStart = new Date(Date.now() - 30 * 60_000);
  const demoEnd = new Date(Date.now() + 30 * 60_000);
  const demoDebut = hm(demoStart);
  const demoFin = hm(demoEnd);

  const baseSession = (
    id: string,
    module: Module,
    type: Session['type'],
    group: Group,
    teacherId: string,
    teacherName: string,
    roomCode: string,
    jour: string,
    debut: string,
    fin: string,
    statut: Session['statut'] = 'publiee',
    overrideGroupLabel?: string,
  ): Session => {
    const room = rooms.find((r) => r.code === roomCode)!;
    return {
      id,
      moduleId: module.id,
      type,
      groupeId: group.id,
      enseignantId: teacherId,
      salleCode: room.code,
      jour,
      creneau: { debut, fin },
      semestre: SEMESTER,
      statut,
      departement: module.departement,
      faculte: module.faculte,
      moduleIntitule: module.intitule,
      groupeLibelle: overrideGroupLabel || group.libelle,
      enseignantNom: teacherName,
      salleLibelle: `${room.code} — ${room.batiment}`,
      createdAt: now,
      publishedAt: statut === 'publiee' ? now : undefined,
    };
  };

  const weeklySeed = (
    seriesKey: string,
    module: Module,
    type: Session['type'],
    group: Group,
    teacherId: string,
    teacherName: string,
    roomCode: string,
    weekdayOffset: number,
    debut: string,
    fin: string,
    overrideGroupLabel?: string,
  ): Session[] =>
    // RG-20 : pas de séance un jour férié, en vacances ou en période d'examens ;
    // pendant le Ramadan, le créneau suit la grille Ramadan de même rang.
    Array.from({ length: 14 }, (_, weekIdx) => isoDate(addDays(studySunday, weekdayOffset + weekIdx * 7)))
      .map((jour, weekIdx) => ({ jour, weekIdx }))
      .filter(({ jour }) => !isSeedBlocked(jour))
      .map(({ jour, weekIdx }) => {
        const slot = seedSlotFor(jour, { debut, fin });
        return baseSession(
          `SEANCE-W-${seriesKey}-${String(weekIdx).padStart(2, '0')}`,
          module,
          type,
          group,
          teacherId,
          teacherName,
          roomCode,
          jour,
          slot.debut,
          slot.fin,
          'publiee',
          overrideGroupLabel,
        );
      });

  // Groupes désignés par leur identifiant (l'ordre du tableau évolue avec le jeu de données).
  const groupById = (id: string): Group => {
    const found = groups.find((g) => g.id === id);
    if (!found) throw new Error(`Groupe ${id} introuvable dans le seed.`);
    return found;
  };
  const sessions: Session[] = [
    ...weeklySeed('L3A-M1-CM', modules[0], 'CM', groupById('G1'), demoTeacher.uid, 'Dr. Karim Haddad', 'AMPHI-1', 0, '08:30', '10:00', 'L3 Informatique — Section A'),
    ...weeklySeed('L3A-M2-CM', modules[1], 'CM', groupById('G1'), demoTeacher2.uid, 'Dr. Leila Mansouri', 'AMPHI-1', 1, '08:30', '10:00', 'L3 Informatique — Section A'),
    ...weeklySeed('L3A-G1-TD', modules[0], 'TD', groupById('G1'), demoTeacher.uid, 'Dr. Karim Haddad', 'A101', 1, '10:15', '11:45'),
    ...weeklySeed('L3A-G2-TP', modules[1], 'TP', groupById('G2'), demoTeacher2.uid, 'Dr. Leila Mansouri', 'LAB-1', 1, '10:15', '11:45'),
    ...weeklySeed('L3A-G2-TD', modules[2], 'TD', groupById('G2'), demoTeacher2.uid, 'Dr. Leila Mansouri', 'B202', 2, '10:00', '11:30'),
    ...weeklySeed('L3B-M5-CM', modules[4], 'CM', groupById('G4'), 'ENS-04', 'Dr. Hana Zerrouki', 'AMPHI-3', 3, '14:00', '15:30', 'L3 Informatique — Section B'),
    ...weeklySeed('M1M-M4-CM', modules[3], 'CM', groupById('G3'), 'ENS-03', 'Pr. Mourad Saidi', 'AMPHI-1', 0, '10:30', '12:00', 'M1 Mathématiques — Section A'),
    ...weeklySeed('M1M-M5-TD', modules[4], 'TD', groupById('G3'), 'ENS-04', 'Dr. Hana Zerrouki', 'C301', 2, '08:30', '10:00'),
    // Ingénieurs S7 — Groupe 1 et Groupe 2 (EDT S7 2026-2027)
    ...weeklySeed('ENG-SD-CM', modules[6], 'CM', groupById('ENG1'), 'ENS-ENG1', 'Dr. Tarek Boudjellal', 'AMPHI-2', 0, '08:30', '10:00', 'Ingénieurs — Section A'),
    ...weeklySeed('ENG-AL-CM', modules[7], 'CM', groupById('ENG1'), 'ENS-ENG2', 'Pr. Rym Meziane', 'AMPHI-2', 1, '08:30', '10:00', 'Ingénieurs — Section A'),
    ...weeklySeed('ENG-G1-SD-TD', modules[6], 'TD', groupById('ENG1'), 'ENS-ENG1', 'Dr. Tarek Boudjellal', 'D101', 1, '10:15', '11:45'),
    ...weeklySeed('ENG-G1-AL-TP', modules[7], 'TP', groupById('ENG1'), 'ENS-ENG2', 'Pr. Rym Meziane', 'ENG-LAB-1', 2, '10:15', '11:45'),
    ...weeklySeed('ENG-G2-SD-TD', modules[6], 'TD', groupById('ENG2'), 'ENS-ENG1', 'Dr. Tarek Boudjellal', 'D102', 2, '08:30', '10:00'),
    ...weeklySeed('ENG-G2-AL-TP', modules[7], 'TP', groupById('ENG2'), 'ENS-ENG2', 'Pr. Rym Meziane', 'ENG-LAB-2', 3, '10:15', '11:45'),
    ...weeklySeed('L2A-M7-CM', moduleM7, 'CM', groupL2G1, 'ENS-07', 'Dr. Farid Benkhelifa', 'AMPHI-1', 4, '08:30', '10:00', 'L2 Informatique — Section A'),
    ...weeklySeed('L2A-G5-M7-TD', moduleM7, 'TD', groupL2G1, 'ENS-05', 'Mme Salima Kaci', 'B201', 1, '10:15', '11:45'),
    ...weeklySeed('L2A-G6-M7-TD', moduleM7, 'TD', groupL2G2, 'ENS-05', 'Mme Salima Kaci', 'C301', 3, '14:00', '15:30'),
    baseSession(
      'SEANCE-DEMO-M1',
      modules[0],
      'TD',
      groupById('G1'),
      demoTeacher.uid,
      'Dr. Karim Haddad',
      'A101',
      demoDay,
      demoDebut,
      demoFin,
    ),
    // RG-14 : séance commencée il y a 20 min sans appel → absence présumée détectée par le serveur.
    baseSession(
      'SEANCE-DEMO-AE',
      modules[2],
      'TD',
      groupById('G2'),
      demoTeacher2.uid,
      'Dr. Leila Mansouri',
      'C302',
      demoDay,
      hm(new Date(Date.now() - 20 * 60_000)),
      hm(new Date(Date.now() + 70 * 60_000)),
    ),
  ];

  for (let i = 1; i <= 15; i += 1) {
    const day = isoDate(addDays(studySunday, -7 * i));
    sessions.push(
      baseSession(
        `SEANCE-PASSEE-M1-${String(i).padStart(2, '0')}`,
        modules[0],
        'TD',
        groupById('G1'),
        demoTeacher.uid,
        'Dr. Karim Haddad',
        'A101',
        day,
        '09:00',
        '10:30',
      ),
    );
  }

  // --- Jeu de données étendu : séries planifiées sans conflit ------------------------------
  const weekStartIso = isoDate(studySunday);
  const weekEndIso = isoDate(addDays(studySunday, 6));
  const occupancy = sessions.filter(
    (s) =>
      (s.jour >= weekStartIso && s.jour <= weekEndIso) ||
      s.id === 'SEANCE-PASSEE-M1-01' ||
      s.id.startsWith('SEANCE-DEMO-'),
  );
  const plannedSeries: PlannedSeries[] = planBulkSeries({
    existing: occupancy,
    groups,
    rooms,
    needs: bulkNeeds(),
    // Yacine (G2) doit pouvoir suivre M7 avec G6 (TD mercredi 14h) et le CM de jeudi 8h30.
    reserved: [
      { groupId: 'G2', weekday: 3, creneau: { debut: '14:00', fin: '15:30' } },
      { groupId: 'G2', weekday: 4, creneau: { debut: '08:30', fin: '10:00' } },
    ],
  });
  const teacherNameOf = new Map(teacherDocs.map((t) => [t.id, t.nom]));
  for (const plan of plannedSeries) {
    const module = modules.find((m) => m.id === plan.moduleId)!;
    const group = groups.find((g) => g.id === plan.groupId)!;
    sessions.push(
      ...weeklySeed(
        plan.key,
        module,
        plan.type,
        group,
        plan.teacherId,
        teacherNameOf.get(plan.teacherId) || plan.teacherId,
        plan.salleCode,
        plan.weekday,
        plan.creneau.debut,
        plan.creneau.fin,
        plan.groupLabel,
      ),
    );
  }

  // --- Historique : 8 semaines d'appels (hors M1, dont l'historique sert le scénario de seuil) -
  const historySessions = buildHistorySessions({
    weekly: sessions,
    addDaysIso: (iso, days) => isoDate(addDays(new Date(`${iso}T12:00:00`), days)),
    excludeModuleIds: new Set(['M1']),
  });
  const teacherAbsenceSeeds: TeacherAbsenceSeed[] = planTeacherAbsences({
    history: historySessions,
    allSessions: [...sessions, ...historySessions],
    teachers: teacherDocs,
  });
  sessions.push(...historySessions);
  const historyAttendance = buildHistoryAttendance({
    history: historySessions,
    groups,
    protectedStudentIds: new Set([studentA.id, studentB.id, studentOther.id, 'ETU-G1-03', 'ETU-G1-04']),
  });
  console.log(
    `[seed] ${plannedSeries.length} séries ajoutées, ${historySessions.length} séances d'historique, ` +
      `${historyAttendance.presences.length} présences, ${historyAttendance.justifs.length} justificatifs.`,
  );

  await upsertInChunks(
    'seances',
    sessions.map((s) => ({
      id: s.id,
      module_id: s.moduleId,
      type: s.type,
      groupe_id: s.groupeId,
      enseignant_id: s.enseignantId,
      salle_code: s.salleCode,
      jour: s.jour,
      heure_debut: s.creneau.debut,
      heure_fin: s.creneau.fin,
      semestre: s.semestre,
      statut: s.statut,
      departement: s.departement,
      faculte: s.faculte,
      module_intitule: s.moduleIntitule,
      groupe_libelle: s.groupeLibelle,
      enseignant_nom: s.enseignantNom,
      salle_libelle: s.salleLibelle,
      created_at: s.createdAt,
      published_at: s.publishedAt || null,
      appel_clos_at: s.appelClosAt || null,
      enseignant_absent: s.enseignantAbsent || null,
      appel_ouvert_at: s.appelClosAt ? new Date(`${s.jour}T${s.creneau.debut}:00`).toISOString() : null,
    })),
    'id',
  );

  // RG-14 : les séances du jour déjà commencées sont marquées « appel ouvert », sauf SEANCE-DEMO-AE
  // qui sert à montrer la détection d'absence enseignant (+15 min sans appel).
  const startedToday = sessions
    .filter((s) => s.jour === demoDay && s.id !== 'SEANCE-DEMO-AE')
    .filter((s) => new Date(`${s.jour}T${s.creneau.debut}:00`).getTime() <= Date.now())
    .map((s) => s.id);
  if (startedToday.length && !DRY) {
    const { error: openError } = await supabase
      .from('seances')
      .update({ appel_ouvert_at: now })
      .in('id', startedToday);
    if (openError) console.warn(`[seed] appel_ouvert_at ignoré (migration 0015 ?) : ${openError.message}`);
  }

  const pastSessions = sessions.filter((session) => session.id.startsWith('SEANCE-PASSEE-M1-'));
  const presences: Presence[] = [];
  pastSessions.forEach((session, sessionIndex) => {
    group1Students.forEach((student) => {
      // RG-12 (seuil = 5 absences injustifiées : préavis à la 5e, alerte à la 6e) :
      // - Sara Khelifi : 6 absences → en alerte (sort de la liste si son justificatif est accepté) ;
      // - ETU-G1-03 : 5 absences → une de plus à l'appel de démo déclenche l'alerte ;
      // - ETU-G1-04 : 4 absences → une de plus déclenche le préavis.
      const absencesByStudent: Record<string, number> = {
        [studentB.id]: 6,
        'ETU-G1-03': 5,
        'ETU-G1-04': 4,
      };
      const absent = sessionIndex < (absencesByStudent[student.id] || 0);
      presences.push({
        id: `${session.id}_${student.id}`,
        seanceId: session.id,
        etudiantId: student.id,
        etudiantNom: student.nom,
        statut: absent ? 'absent' : 'present',
        mode: 'web',
        validation: 'validee',
        horodatage: new Date(`${session.jour}T10:35:00`).toISOString(),
        moduleId: session.moduleId,
        groupeId: session.groupeId,
        enseignantId: session.enseignantId,
        departement: session.departement,
        faculte: session.faculte,
      });
    });
  });

  presences.push(...historyAttendance.presences);
  await upsertInChunks(
    'presences',
    presences.map((p) => ({
      id: p.id,
      seance_id: p.seanceId,
      etudiant_id: p.etudiantId,
      etudiant_nom: p.etudiantNom,
      statut: p.statut,
      mode: p.mode,
      validation: p.validation || null,
      horodatage: p.horodatage,
      module_id: p.moduleId,
      groupe_id: p.groupeId,
      enseignant_id: p.enseignantId,
      departement: p.departement,
      faculte: p.faculte,
    })),
    'id',
  );

  await seedHistoryJustifications(historyAttendance.justifs, {
    [DEPT_INFO]: demoN1.uid,
    [DEPT_MATH]: demoN1Math.uid,
    [DEPT_GENIE]: demoN1Genie.uid,
  });

  const algoContent =
    'Support de cours — Algorithmique avancée\nComplexité, récurrence, structures de données.\n';
  const bddContent =
    'TD Bases de données — Groupe G1\nExercices de modélisation et de requêtes SQL.\n';
  const algoPath = 'resources/M1/support-algo.txt';
  const bddPath = 'resources/M2/td-bdd-g1.txt';

  if (!DRY) await ensureStorageBuckets();
  await maybeUpload(
    RESOURCES_BUCKET,
    algoPath,
    Buffer.from(algoContent, 'utf8'),
    'text/plain',
  );
  await maybeUpload(
    RESOURCES_BUCKET,
    bddPath,
    Buffer.from(bddContent, 'utf8'),
    'text/plain',
  );
  const algoSize = Buffer.byteLength(algoContent, 'utf8');
  const bddSize = Buffer.byteLength(bddContent, 'utf8');

  const algoResource: Resource = {
    id: 'RESS-M1-BIB-1',
    moduleId: 'M1',
    intitule: 'Support de cours — Algorithmique',
    type: 'bibliographie',
    version: 1,
    fichier: algoPath,
    fichierNom: 'support-algo.txt',
    mime: 'text/plain',
    taille: algoSize,
    auteurId: demoTeacher.uid,
    auteurNom: 'Dr. Karim Haddad',
    date: now,
    audienceGroupeId: null,
    departement: DEPT_INFO,
    faculte: FACULTY,
    moduleIntitule: modules[0].intitule,
    currentVersion: 1,
    telechargements: 0,
  };
  const bddResource: Resource = {
    id: 'RESS-M2-TD-G1',
    moduleId: 'M2',
    intitule: 'TD Bases de données — G1',
    type: 'td',
    version: 1,
    fichier: bddPath,
    fichierNom: 'td-bdd-g1.txt',
    mime: 'text/plain',
    taille: bddSize,
    auteurId: demoTeacher2.uid,
    auteurNom: 'Dr. Leila Mansouri',
    date: now,
    audienceGroupeId: 'G1',
    departement: DEPT_INFO,
    faculte: FACULTY,
    moduleIntitule: modules[1].intitule,
    currentVersion: 1,
    telechargements: 0,
  };

  await upsertInChunks(
    'ressources',
    [algoResource, bddResource].map((r) => ({
      id: r.id,
      module_id: r.moduleId,
      intitule: r.intitule,
      type: r.type,
      version: r.version,
      current_version: r.currentVersion,
      fichier: r.fichier,
      fichier_nom: r.fichierNom,
      mime: r.mime,
      taille: r.taille,
      auteur_id: r.auteurId,
      auteur_nom: r.auteurNom,
      date: r.date,
      audience_groupe_id: r.audienceGroupeId,
      departement: r.departement,
      faculte: r.faculte,
      module_intitule: r.moduleIntitule,
      telechargements: r.telechargements,
    })),
    'id',
  );

  const versions: { resourceId: string; data: ResourceVersion }[] = [
    {
      resourceId: algoResource.id,
      data: {
        id: 'v1',
        version: 1,
        fichier: algoResource.fichier,
        fichierNom: algoResource.fichierNom,
        mime: algoResource.mime,
        taille: algoResource.taille,
        auteurId: algoResource.auteurId,
        auteurNom: algoResource.auteurNom,
        date: now,
        commentaire: 'Version initiale',
      },
    },
    {
      resourceId: bddResource.id,
      data: {
        id: 'v1',
        version: 1,
        fichier: bddResource.fichier,
        fichierNom: bddResource.fichierNom,
        mime: bddResource.mime,
        taille: bddResource.taille,
        auteurId: bddResource.auteurId,
        auteurNom: bddResource.auteurNom,
        date: now,
        commentaire: 'Version initiale',
      },
    },
  ];
  await upsertInChunks(
    'ressource_versions',
    versions.map(({ resourceId, data }) => ({
      id: data.id,
      resource_id: resourceId,
      version: data.version,
      fichier: data.fichier,
      fichier_nom: data.fichierNom,
      mime: data.mime,
      taille: data.taille,
      auteur_id: data.auteurId,
      auteur_nom: data.auteurNom,
      date: data.date,
      commentaire: data.commentaire || null,
    })),
    'resource_id,id',
  );

  const notificationRows = userDocs.map((user) => ({
    id: `${user.id}_bienvenue`,
    user_id: user.id,
    dedup_key: 'bienvenue',
    type: 'systeme',
    titre: 'Bienvenue sur R2 Pédagogie',
    message: 'Votre espace pédagogique est prêt. Consultez votre emploi du temps et vos ressources.',
    lien: '/emploi-du-temps',
    read_at: null,
    created_at: now,
  }));
  await upsertInChunks('notifications', notificationRows, 'user_id,dedup_key');

  await seedExtensions({
    teacherIds: {
      haddad: demoTeacher.uid,
      mansouri: demoTeacher2.uid,
    },
    n1Id: demoN1.uid,
    n1ByDept: { [DEPT_INFO]: demoN1.uid, [DEPT_MATH]: demoN1Math.uid, [DEPT_GENIE]: demoN1Genie.uid },
    yacine: studentOther,
    groups,
    modules,
    rooms,
    teachers: teacherDocs,
    week: sessions.filter((s) => s.jour >= weekStartIso && s.jour <= weekEndIso && s.id.startsWith('SEANCE-W-')),
    teacherAbsences: teacherAbsenceSeeds,
    futureSessions: sessions.filter((s) => s.id.startsWith('SEANCE-W-')),
  });

  // Délégation de démonstration (migration 0020) : le chef du département Informatique délègue
  // l'emploi du temps, les EMD et les absences à Dr. Leila Mansouri, son adjointe pédagogique.
  if (!DRY) {
    await supabase.from('delegations').delete().eq('id', 'DELEG-DEMO-INFO');
    const { error: delegError } = await supabase.from('delegations').insert({
      id: 'DELEG-DEMO-INFO',
      departement: DEPT_INFO,
      faculte: FACULTY,
      delegant_id: demoN1.uid,
      delegataire_id: demoTeacher2.uid,
      perimetres: ['edt', 'emd', 'absences', 'enseignants'],
      date_debut: new Date().toISOString().slice(0, 10),
      date_fin: null,
      motif: 'Adjointe chargée de la pédagogie',
      statut: 'active',
    });
    if (delegError) console.warn(`Délégation de démo ignorée (migration 0020 appliquée ?) : ${delegError.message}`);
  }

  console.log('Seed terminé.');
  console.log('Comptes de démo (mot de passe : Demo123!) :');
  console.log('  etudiant.a@demo.local      A1 — G1');
  console.log('  etudiant.b@demo.local      A1 — G1 (au-dessus du seuil)');
  console.log('  etudiant.autre@demo.local  A1 — G2 (accès ressource M1 refusé)');
  console.log('  enseignant@demo.local      A2 — Dr. Karim Haddad');
  console.log('  enseignant2@demo.local     A2 — Dr. Leila Mansouri');
  console.log('  n1@demo.local              N1 — Samir Boukhalfa (Informatique)');
  console.log('  n1.math@demo.local         N1 — Pr. Kamel Djebbar (Mathématiques)');
  console.log('  n1.genie@demo.local        N1 — Dr. Nadia Rezig (Ingénieurs)');
  console.log('  doyen@demo.local           N2 — Doyenne Amina Cherif');
  console.log('  ats@demo.local             A3 — lecture EDT');
  console.log('  rectorat@demo.local        N3 — lecture globale');
}

/** Justificatifs de l'historique : un fichier de démonstration partagé, décisions signées par le N1. */
async function seedHistoryJustifications(specs: JustifSpec[], n1ByDept: Record<string, string>): Promise<void> {
  if (!specs.length) return;
  const fichier = 'justifications/seed/certificat-demo.pdf';
  const pdf = Buffer.from(
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
      '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
    'utf8',
  );
  await maybeUpload(JUSTIFICATIONS_BUCKET, fichier, pdf, 'application/pdf');
  const rows = specs.map(({ presence, session, statut, motif }) => {
    const submitted = new Date(new Date(`${session.jour}T18:00:00`).getTime() + 86_400_000);
    return {
      id: `JUST-${presence.id}`,
      presence_id: presence.id,
      seance_id: session.id,
      etudiant_id: presence.etudiantId,
      etudiant_nom: presence.etudiantNom,
      module_id: session.moduleId,
      module_intitule: session.moduleIntitule,
      fichier,
      fichier_nom: 'certificat.pdf',
      statut,
      motif,
      validateur_id: statut === 'en_attente' ? null : n1ByDept[session.departement] || null,
      submitted_at: submitted.toISOString(),
      decided_at: statut === 'en_attente' ? null : new Date(submitted.getTime() + 2 * 86_400_000).toISOString(),
      departement: session.departement,
      faculte: session.faculte,
      enseignant_id: session.enseignantId,
      seance_date: session.jour,
    };
  });
  await upsertInChunks('justificatifs', rows, 'id');
}

/**
 * Données des extensions (migrations 0012 à 0017) : paramètres de département, calendrier
 * universitaire, absences enseignants, EMD, campagnes de vœux, étudiants endettés.
 * Ignoré si les migrations ne sont pas appliquées.
 */
async function seedExtensions(ctx: {
  teacherIds: { haddad: string; mansouri: string };
  n1Id: string;
  n1ByDept: Record<string, string>;
  yacine: StudentRef;
  groups: Group[];
  modules: Module[];
  rooms: Room[];
  teachers: UserProfile[];
  week: Session[];
  teacherAbsences: TeacherAbsenceSeed[];
  futureSessions: Session[];
}): Promise<void> {
  if (DRY) {
    const emds = planEmds({
      groups: ctx.groups,
      modules: ctx.modules,
      rooms: ctx.rooms,
      teachers: ctx.teachers,
      semestre: SEMESTER,
      addDaysIso: (iso, days) => isoDate(addDays(new Date(`${iso}T12:00:00`), days)),
    });
    dryRows.emds = emds as unknown as Record<string, unknown>[];
    dryRows.absences_enseignants = ctx.teacherAbsences as unknown as Record<string, unknown>[];
    return;
  }
  const probe = await supabase.from('grilles_horaires').select('departement').limit(1);
  if (probe.error) {
    console.warn('[seed] Migrations 0012–0017 non appliquées : données des extensions ignorées.');
    return;
  }
  const departements = [DEPT_INFO, DEPT_MATH, DEPT_GENIE];

  // RG-02 : grille normale (avec pause) et grille Ramadan de même rang.
  await upsertInChunks(
    'grilles_horaires',
    departements.flatMap((departement) => [
      { departement, type: 'normale', creneaux: GRID_NORMALE, pause: { debut: '13:30', fin: '14:00' } },
      { departement, type: 'ramadan', creneaux: GRID_RAMADAN, pause: { debut: '11:50', fin: '12:10' } },
    ]),
    'departement,type',
  );

  // RG-15 / RG-18 : pondérations et charges de référence (valeurs de démonstration, modifiables par N1).
  await upsertInChunks(
    'ponderations',
    departements.flatMap((departement) => [
      { departement, type: 'CM', coefficient: 1 },
      { departement, type: 'TD', coefficient: 1 },
      { departement, type: 'TP', coefficient: 0.75 },
    ]),
    'departement,type',
  );
  const charges: [string, number][] = [
    ['Professeur', 6],
    ['MCA', 6],
    ['MCB', 9],
    ['MAA', 9],
    ['MAB', 9],
  ];
  await upsertInChunks(
    'charges_reference',
    departements.flatMap((departement) => charges.map(([grade, volume_hebdo]) => ({ departement, grade, volume_hebdo }))),
    'departement,grade',
  );

  // RG-19 : calendrier universitaire 2026-2027 (le seed est rejouable : on le remplace).
  await supabase.from('calendrier_periodes').delete().not('id', 'is', null);
  const { error: calError } = await supabase.from('calendrier_periodes').insert(
    CALENDAR_PERIODS.map((p) => ({
      annee: '2026-2027',
      type: p.type,
      libelle: p.libelle,
      date_debut: p.debut,
      date_fin: p.fin,
      semestre: p.semestre || null,
    })),
  );
  if (calError) throw new Error(`Calendrier : ${calError.message}`);

  // AE : absences des enseignants de l'historique + une déclaration à venir en attente de décision.
  const nextWeek = ctx.futureSessions.filter((s) => s.enseignantId === 'ENS-ENG4' && s.id.endsWith('-01'));
  const aeRows = ctx.teacherAbsences.map(({ decided, ...row }) => ({
    ...row,
    decideur_id: decided ? ctx.n1ByDept[row.departement] || null : null,
    decided_at: decided ? new Date(`${row.date_debut}T18:00:00`).toISOString() : null,
  }));
  if (nextWeek.length) {
    const days = nextWeek.map((s) => s.jour).sort();
    aeRows.push({
      enseignant_id: 'ENS-ENG4',
      enseignant_nom: 'Mme Dounia Kherbache',
      seance_id: null,
      date_debut: days[0],
      date_fin: days[days.length - 1],
      origine: 'declaree',
      statut: 'declaree',
      motif: 'Formation AWS à Alger (convocation jointe).',
      decision_motif: '',
      action: 'aucune',
      remplacant_id: null,
      remplacant_nom: null,
      seances_ids: nextWeek.map((s) => s.id),
      departement: DEPT_GENIE,
      faculte: FACULTY,
      decideur_id: null,
      decided_at: null,
    });
  }
  if (aeRows.length) {
    const { error } = await supabase.from('absences_enseignants').insert(aeRows);
    if (error) throw new Error(`Absences enseignants : ${error.message}`);
  }

  // E-09 / E-12 : EMD de fin de semestre (publiés pour Informatique et Ingénieurs, brouillons en Mathématiques).
  const emds: EmdSeed[] = planEmds({
    groups: ctx.groups,
    modules: ctx.modules,
    rooms: ctx.rooms,
    teachers: ctx.teachers,
    semestre: SEMESTER,
    addDaysIso: (iso, days) => isoDate(addDays(new Date(`${iso}T12:00:00`), days)),
  });
  const now = new Date().toISOString();
  const { error: emdError } = await supabase.from('emds').insert(
    emds.map((e) => ({ ...e, created_by: ctx.n1ByDept[e.departement] || null, published_at: e.statut === 'publiee' ? now : null })),
  );
  if (emdError) throw new Error(`EMD : ${emdError.message}`);

  // --- Vœux --------------------------------------------------------------------------------
  // Fiches générées à partir des enseignements réels de chaque enseignant (semaine type).
  const taughtBy = new Map<string, { moduleId: string; type: string; niveau: string }[]>();
  for (const s of ctx.week) {
    const mod = ctx.modules.find((m) => m.id === s.moduleId);
    if (!mod) continue;
    const list = taughtBy.get(s.enseignantId) || [];
    if (!list.some((x) => x.moduleId === s.moduleId && x.type === s.type)) list.push({ moduleId: s.moduleId, type: s.type, niveau: mod.niveau });
    taughtBy.set(s.enseignantId, list);
  }
  const deptOf = new Map(ctx.teachers.map((t) => [t.id, t.departement]));
  const voeuxRows = (
    campagneId: string,
    departement: string,
    options: { skipTeachers?: string[]; skipUnits?: string[]; extra?: Record<string, { moduleId: string; type: string; niveau: string }[]> } = {},
  ) => {
    const rows: Record<string, unknown>[] = [];
    for (const [teacherId, units] of taughtBy) {
      if (deptOf.get(teacherId) !== departement || options.skipTeachers?.includes(teacherId)) continue;
      let wishes = [...units, ...(options.extra?.[teacherId] || [])].filter((u) => !options.skipUnits?.includes(`${u.moduleId}:${u.type}`));
      // RG-17 : au moins 3 choix classés — on complète avec d'autres enseignements du département.
      if (wishes.length < 3) {
        const pool = [...taughtBy.entries()]
          .filter(([other]) => deptOf.get(other) === departement && other !== teacherId)
          .flatMap(([, list]) => list)
          .filter((u) => !wishes.some((w) => w.moduleId === u.moduleId && w.type === u.type));
        const unique = [...new Map(pool.map((u) => [`${u.moduleId}:${u.type}`, u])).values()].sort((a, b) => a.moduleId.localeCompare(b.moduleId));
        wishes = [...wishes, ...unique.slice(0, 3 - wishes.length)];
      }
      wishes.forEach((u, index) =>
        rows.push({
          campagne_id: campagneId,
          enseignant_id: teacherId,
          module_id: u.moduleId,
          niveau: u.niveau,
          type_cours: u.type,
          rang: Math.min(20, index + 1),
          creneau: [],
          contraintes: index === 0 && hashKey(teacherId) % 3 === 0 ? 'Pas de cours le jeudi après-midi.' : '',
          statut: 'soumis',
        }),
      );
    }
    return rows;
  };
  const resetCampaign = async (row: Record<string, unknown>) => {
    const { data, error } = await supabase.from('campagnes_voeux').upsert(row).select('id').single();
    if (error) throw new Error(`Campagne de vœux : ${error.message}`);
    await supabase.from('affectations').delete().eq('campagne_id', data.id);
    await supabase.from('voeux').delete().eq('campagne_id', data.id);
    return String(data.id);
  };
  const insertVoeux = async (rows: Record<string, unknown>[]) => {
    if (!rows.length) return;
    const { error } = await supabase.from('voeux').insert(rows);
    if (error) throw new Error(`Vœux : ${error.message}`);
  };

  // V-01 (scénario) : campagne ouverte en Informatique. M. Nabil Ait Ali n'a pas rempli sa fiche
  // (démonstration de la relance) ; ses enseignements sont demandés en vœu secondaire par des collègues,
  // ce qui crée une surcharge ; personne ne demande le CM d'Apprentissage automatique (vacataire).
  const infoCampaign = await resetCampaign({
    id: 'VOEUX-INFO-2026S2',
    module_id: null,
    departement: DEPT_INFO,
    semestre: '2026-S2',
    titre: 'Fiches de vœux — semestre 2',
    date_limite: isoDate(addDays(new Date(), 10)),
    ouvert_par: ctx.n1Id,
    statut: 'ouverte',
    affectation_statut: 'aucune',
    closed_at: null,
    relance_at: null,
    validated_at: null,
  });
  const aitAli = taughtBy.get('ENS-06') || [];
  await insertVoeux(
    voeuxRows(infoCampaign, DEPT_INFO, {
      skipTeachers: ['ENS-06'],
      skipUnits: ['M10:CM'],
      extra: { 'ENS-10': aitAli.filter((_, i) => i % 2 === 0), 'ENS-09': aitAli.filter((_, i) => i % 2 === 1) },
    }),
  );

  // Mathématiques : campagne ouverte, la moitié des fiches reçues.
  const mathCampaign = await resetCampaign({
    id: 'VOEUX-MATH-2026S2',
    module_id: null,
    departement: DEPT_MATH,
    semestre: '2026-S2',
    titre: 'Fiches de vœux — semestre 2',
    date_limite: isoDate(addDays(new Date(), 6)),
    ouvert_par: ctx.n1ByDept[DEPT_MATH],
    statut: 'ouverte',
    affectation_statut: 'aucune',
    closed_at: null,
    relance_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    validated_at: null,
  });
  await insertVoeux(voeuxRows(mathCampaign, DEPT_MATH, { skipTeachers: ['ENS-08', 'ENS-15'] }));

  // Ingénieurs : campagne clôturée, affectation proposée puis validée via les services métier
  // (mêmes règles que l'interface : rang des vœux, charge de référence, vacataire, notifications).
  const genieCampaign = await resetCampaign({
    id: 'VOEUX-GENIE-2026S2',
    module_id: null,
    departement: DEPT_GENIE,
    semestre: '2026-S2',
    titre: 'Fiches de vœux — semestre 2',
    date_limite: isoDate(addDays(new Date(), -5)),
    ouvert_par: ctx.n1ByDept[DEPT_GENIE],
    statut: 'closee',
    affectation_statut: 'aucune',
    closed_at: new Date(Date.now() - 4 * 86_400_000).toISOString(),
    relance_at: null,
    validated_at: null,
  });
  await insertVoeux(voeuxRows(genieCampaign, DEPT_GENIE, { skipUnits: ['ENG-M4:TP'] }));
  const genieActor = { uid: ctx.n1ByDept[DEPT_GENIE], role: 'N1' as const, departement: DEPT_GENIE, faculte: FACULTY, email: 'n1.genie@demo.local' };
  const proposal = await proposeAffectation(genieCampaign, genieActor);
  const vacataires = ['M. Lotfi Benaissa', 'Mme Sihem Ouchene', 'M. Adel Mokrani'];
  let v = 0;
  for (const unit of proposal.affectations.filter((a) => !a.enseignantId && !a.vacataire)) {
    await assignAffectation(unit.id, { vacataireNom: vacataires[v % vacataires.length] }, genieActor);
    v += 1;
  }
  await validateAffectation(genieCampaign, genieActor);

  // RG-21 : Yacine Boudiaf (L3 G2) doit repasser « Structures de données » (L2) ; il choisira son groupe.
  const debtRows: Record<string, unknown>[] = [
    {
      etudiant_id: ctx.yacine.id,
      etudiant_nom: ctx.yacine.nom,
      groupe_origine_id: 'G2',
      module_id: 'M7',
      module_intitule: 'Structures de données',
      statut: 'a_choisir',
      departement: DEPT_INFO,
      faculte: FACULTY,
      created_by: ctx.n1Id,
      groupe_dette_id: null,
      chosen_at: null,
    },
  ];
  // Autres endettés : groupe compatible déjà choisi quand il en existe un.
  const extraDebts: { groupId: string; index: number; moduleId: string }[] = [
    { groupId: 'G7', index: 3, moduleId: 'M12' },
    { groupId: 'G4', index: 5, moduleId: 'M13' },
    { groupId: 'G8', index: 2, moduleId: 'M9' },
    { groupId: 'G9', index: 6, moduleId: 'M8' },
  ];
  for (const d of extraDebts) {
    const group = ctx.groups.find((g) => g.id === d.groupId);
    const student = group?.etudiants[d.index];
    const mod = ctx.modules.find((m) => m.id === d.moduleId);
    if (!group || !student || !mod) continue;
    const chosen = d.groupId === 'G4' ? null : compatibleDebtGroup({ moduleId: d.moduleId, homeGroupId: d.groupId, week: ctx.week, groups: ctx.groups });
    debtRows.push({
      etudiant_id: student.id,
      etudiant_nom: student.nom,
      groupe_origine_id: group.id,
      module_id: mod.id,
      module_intitule: mod.intitule,
      statut: chosen ? 'inscrit' : 'a_choisir',
      departement: group.departement,
      faculte: group.faculte,
      created_by: ctx.n1ByDept[group.departement],
      groupe_dette_id: chosen,
      chosen_at: chosen ? new Date(Date.now() - 3 * 86_400_000).toISOString() : null,
    });
  }
  const { error: detteError } = await supabase.from('inscriptions_dettes').upsert(debtRows, { onConflict: 'etudiant_id,module_id' });
  if (detteError) throw new Error(`Dettes : ${detteError.message}`);

  console.log(
    `[seed] Extensions : ${aeRows.length} absences enseignants, ${emds.length} EMD, ` +
      `3 campagnes de vœux (Ingénieurs validée), ${debtRows.length} étudiants endettés.`,
  );
}

function hashKey(value: string): number {
  let h = 0;
  for (let i = 0; i < value.length; i += 1) h = (h * 31 + value.charCodeAt(i)) >>> 0;
  return h;
}

/** Vérifications du --dry-run : aucun conflit dans l'EDT ni dans les EMD, données cohérentes. */
async function validateDryRun(): Promise<void> {
  const { evaluateSessionConflicts, getSectionKey } = await import('../shared/timetable.js');
  const { mapSession, mapGroup } = await import('./supabase.js');
  const groups = (dryRows.groupes || []).map((row) => mapGroup(row));
  const groupSectionMap = new Map(groups.map((g) => [g.id, { sectionKey: getSectionKey(g), sectionLabel: g.libelle }]));
  const sessions = (dryRows.seances || []).map((row) => mapSession(row)).filter((s) => s.statut !== 'annulee');
  const byDay = new Map<string, typeof sessions>();
  for (const s of sessions) byDay.set(s.jour, [...(byDay.get(s.jour) || []), s]);
  const conflicts: string[] = [];
  for (const [, list] of byDay) {
    list.forEach((s, i) => {
      const found = evaluateSessionConflicts({
        candidate: { type: s.type, groupeId: s.groupeId, enseignantId: s.enseignantId, salleCode: s.salleCode, jour: s.jour, creneau: s.creneau },
        existing: list.slice(i + 1),
        groupSectionMap,
      });
      for (const c of found) conflicts.push(`${s.id} ↔ ${c.seanceId} : ${c.type}`);
    });
  }
  const emds = (dryRows.emds || []) as unknown as EmdSeed[];
  const emdIssues: string[] = [];
  emds.forEach((a, i) => {
    if (a.capacite < a.effectif) emdIssues.push(`${a.module_id} ${a.section_label} : capacité ${a.capacite} < ${a.effectif}`);
    if (sessions.some((s) => s.jour === a.jour)) emdIssues.push(`${a.module_id} le ${a.jour} : cours le même jour (période d'examens)`);
    for (const b of emds.slice(i + 1)) {
      if (a.jour !== b.jour || a.heure_debut !== b.heure_debut) continue;
      if (a.section_key === b.section_key) emdIssues.push(`${a.module_id}/${b.module_id} : même section au même créneau`);
      if (a.salles.some((r) => b.salles.includes(r))) emdIssues.push(`${a.module_id}/${b.module_id} : même salle`);
      if (a.surveillants.some((t) => b.surveillants.includes(t))) emdIssues.push(`${a.module_id}/${b.module_id} : même surveillant`);
    }
  });
  const presences = dryRows.presences || [];
  const duplicates = presences.length - new Set(presences.map((p) => p.id)).size;
  console.log(`[dry-run] ${sessions.length} séances, ${presences.length} présences, ${(dryRows.justificatifs || []).length} justificatifs, ${emds.length} EMD, ${(dryRows.absences_enseignants || []).length} absences enseignants.`);
  console.log(`[dry-run] Conflits EDT : ${conflicts.length}${conflicts.length ? `\n  ${conflicts.slice(0, 15).join('\n  ')}` : ''}`);
  console.log(`[dry-run] Problèmes EMD : ${emdIssues.length}${emdIssues.length ? `\n  ${emdIssues.slice(0, 15).join('\n  ')}` : ''}`);
  console.log(`[dry-run] Présences en double : ${duplicates}`);
  // Scénario : Yacine (G2) doit trouver G6 compatible pour M7, et G5 incompatible.
  const weekStart = isoDate(activeStudyWeekSunday(new Date()));
  const weekEnd = isoDate(addDays(activeStudyWeekSunday(new Date()), 6));
  const week = sessions.filter((x) => x.jour >= weekStart && x.jour <= weekEnd && x.id.startsWith('SEANCE-W-'));
  const yacineGroup = compatibleDebtGroup({ moduleId: 'M7', homeGroupId: 'G2', week, groups });
  console.log(`[dry-run] Dette de Yacine (M7) : groupe compatible = ${yacineGroup || 'aucun'} (attendu G6)`);
  if (yacineGroup !== 'G6') process.exitCode = 1;

  // Répartition des seuils (absences injustifiées par étudiant et par module, hors CM).
  const accepted = new Set((dryRows.justificatifs || []).filter((j) => j.statut === 'accepte').map((j) => String(j.presence_id)));
  const held = new Set(sessions.filter((x) => x.type !== 'CM').map((x) => x.id));
  const counts = new Map<string, number>();
  for (const p of presences) {
    if (p.statut !== 'absent' || !held.has(String(p.seance_id)) || accepted.has(String(p.id))) continue;
    const key = `${p.etudiant_id}|${p.module_id}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const values = [...counts.values()];
  console.log(`[dry-run] Seuils (RG-12) : ${values.filter((n) => n > 5).length} en alerte (> 5), ${values.filter((n) => n === 5).length} au préavis (= 5).`);

  // RG-07 : capacité et type de salle de chaque série.
  const roomsByCode = new Map((dryRows.salles || []).map((r) => [String(r.code), r]));
  const sizeOf = new Map<string, number>();
  for (const m of dryRows.groupe_etudiants || []) sizeOf.set(String(m.groupe_id), (sizeOf.get(String(m.groupe_id)) || 0) + 1);
  const sectionGroups = new Map<string, string[]>();
  for (const g of groups) sectionGroups.set(getSectionKey(g), [...(sectionGroups.get(getSectionKey(g)) || []), g.id]);
  const rg07 = new Set<string>();
  for (const x of sessions.filter((s) => s.id.startsWith('SEANCE-W-'))) {
    const room = roomsByCode.get(x.salleCode);
    if (!room) continue;
    const g = groups.find((gr) => gr.id === x.groupeId);
    const ids = x.type === 'CM' && g ? sectionGroups.get(getSectionKey(g)) || [x.groupeId] : [x.groupeId];
    const size = ids.reduce((n, id) => n + (sizeOf.get(id) || 0), 0);
    const t = String(room.type);
    const okType = x.type === 'CM' ? t === 'amphi' || t === 'td' : x.type === 'TD' ? t === 'td' : t === 'tp' || t === 'labo';
    const series = x.id.replace(/-\d+$/, '');
    if (size > Number(room.capacite)) rg07.add(`${series} : ${size} étudiants pour ${room.code} (${room.capacite})`);
    if (!okType) rg07.add(`${series} : ${x.type} en ${t} (${room.code})`);
  }
  const rg07List = [...rg07].slice(0, 10).map((line) => `  ${line}`);
  console.log(`[dry-run] RG-07 capacité / type de salle : ${rg07.size}`);
  if (rg07List.length) console.log(rg07List.join('\n'));
  if (rg07.size) process.exitCode = 1;
  if (conflicts.length || emdIssues.length || duplicates) process.exitCode = 1;
}

main()
  .then(async () => {
    if (DRY) await validateDryRun();
  })
  .then(() => process.exit(process.exitCode || 0))
  .catch((error) => {
    console.error('Seed échoué :', error);
    process.exit(1);
  });
