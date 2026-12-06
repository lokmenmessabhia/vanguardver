import ExcelJS from 'exceljs';
import type { AuthUser } from '../auth.js';
import type { PresenceStatus } from '../../shared/types.js';
import { HttpError } from '../utils.js';
import { getRoster, saveAttendance } from './attendance.js';

/**
 * Feuille d'appel Excel : Prénom | Nom | Présence (oui / non).
 * Une 4e colonne masquée porte l'identifiant de l'étudiant pour un rapprochement fiable à l'import ;
 * sans elle (fichier recopié), on rapproche par prénom + nom.
 */

function splitName(full: string): { prenom: string; nom: string } {
  const clean = full.replace(/\s*\(dette\)\s*$/i, '').trim();
  const parts = clean.split(/\s+/);
  return { prenom: parts[0] || '', nom: parts.slice(1).join(' ') };
}

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim()
    .toLowerCase();
}

function parsePresence(value: string): PresenceStatus | null {
  const v = normalize(value);
  if (['oui', 'yes', 'o', 'y', '1', 'present', 'p', 'vrai', 'true', 'x'].includes(v)) return 'present';
  if (['non', 'no', 'n', '0', 'absent', 'a', 'faux', 'false'].includes(v)) return 'absent';
  return null;
}

function cellText(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if ('text' in v && typeof v.text === 'string') return v.text;
    if ('result' in v) return String(v.result ?? '');
    if ('richText' in v) return v.richText.map((r) => r.text).join('');
  }
  return String(v);
}

export async function buildAttendanceSheet(sessionId: string, actor: AuthUser): Promise<{ buffer: Buffer; filename: string }> {
  const { session, students } = await getRoster(sessionId, actor);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'PUI · R2 Pédagogie';
  wb.created = new Date();
  const ws = wb.addWorksheet('Appel', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [
    { header: 'Prénom', key: 'prenom', width: 22 },
    { header: 'Nom', key: 'nom', width: 26 },
    { header: 'Présence (oui/non)', key: 'presence', width: 20 },
    { header: 'ID', key: 'id', width: 30, hidden: true },
  ];
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E3B24' } };
  for (const student of students) {
    const { prenom, nom } = splitName(student.nom);
    const current = student.presence?.statut;
    ws.addRow({ prenom, nom, presence: current === 'absent' ? 'non' : current === 'present' ? 'oui' : '', id: student.id });
  }
  const last = students.length + 1;
  for (let r = 2; r <= last; r += 1) {
    ws.getCell(`C${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"oui,non"'],
      showErrorMessage: true,
      errorTitle: 'Valeur invalide',
      error: 'Saisissez « oui » ou « non ».',
    };
  }
  ws.protect('', { selectLockedCells: true, selectUnlockedCells: true, formatColumns: true });
  for (let r = 2; r <= last; r += 1) ws.getCell(`C${r}`).protection = { locked: false };

  const info = wb.addWorksheet('Séance');
  info.columns = [{ width: 18 }, { width: 48 }];
  info.addRows([
    ['Module', session.moduleIntitule],
    ['Type', session.type],
    ['Groupe', session.groupeLibelle],
    ['Date', session.jour],
    ['Horaire', `${session.creneau.debut}–${session.creneau.fin}`],
    ['Salle', session.salleCode],
    ['Enseignant', session.enseignantNom],
    ['Séance', session.id],
    [],
    ['Mode d’emploi', 'Indiquez « oui » (présent) ou « non » (absent) dans la colonne C, puis importez ce fichier depuis la page d’appel.'],
  ]);
  info.getColumn(1).font = { bold: true };

  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  const safe = `${session.moduleIntitule}-${session.groupeLibelle}-${session.jour}`.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/gi, '-');
  return { buffer, filename: `appel-${safe}.xlsx` };
}

/** Lecture pure du classeur (testée) : lignes reconnues et lignes ignorées avec leur raison. */
export async function parseAttendanceWorkbook(
  file: Buffer,
  students: { id: string; nom: string }[],
): Promise<{ records: { etudiantId: string; statut: PresenceStatus }[]; ignored: { ligne: number; raison: string }[] }> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(file as unknown as ExcelJS.Buffer);
  } catch {
    throw new HttpError(422, 'Fichier illisible : importez la feuille Excel (.xlsx) téléchargée depuis la page d’appel.');
  }
  const ws = wb.worksheets[0];
  if (!ws) throw new HttpError(422, 'Le fichier ne contient aucune feuille.');

  // Repère les colonnes par leur titre (l'ordre peut avoir été modifié).
  const header = ws.getRow(1);
  const cols: Record<'prenom' | 'nom' | 'presence' | 'id', number> = { prenom: 0, nom: 0, presence: 0, id: 0 };
  header.eachCell((cell, col) => {
    const t = normalize(cellText(cell));
    if (t.startsWith('prenom') || t.startsWith('first')) cols.prenom = col;
    else if (t.startsWith('nom') || t.startsWith('last')) cols.nom = col;
    else if (t.startsWith('presence') || t.startsWith('present')) cols.presence = col;
    else if (t === 'id') cols.id = col;
  });
  if (!cols.presence || (!cols.id && !(cols.prenom && cols.nom))) {
    throw new HttpError(422, 'Colonnes attendues : Prénom, Nom, Présence (oui/non).');
  }

  const byId = new Map(students.map((s) => [s.id, s]));
  const byName = new Map(students.map((s) => {
    const { prenom, nom } = splitName(s.nom);
    return [normalize(`${prenom} ${nom}`), s];
  }));
  const records: { etudiantId: string; statut: PresenceStatus }[] = [];
  const seen = new Set<string>();
  const ignored: { ligne: number; raison: string }[] = [];

  ws.eachRow((row, ligne) => {
    if (ligne === 1) return;
    const prenom = cols.prenom ? cellText(row.getCell(cols.prenom)) : '';
    const nom = cols.nom ? cellText(row.getCell(cols.nom)) : '';
    const id = cols.id ? cellText(row.getCell(cols.id)).trim() : '';
    const presenceRaw = cellText(row.getCell(cols.presence));
    if (!prenom && !nom && !id && !presenceRaw) return;
    const full = `${prenom} ${nom}`.trim();
    const student = (id && byId.get(id)) || byName.get(normalize(full));
    if (!student) {
      ignored.push({ ligne, raison: full ? `« ${full} » n’est pas inscrit à cette séance` : 'étudiant non reconnu' });
      return;
    }
    const statut = parsePresence(presenceRaw);
    if (!statut) {
      ignored.push({ ligne, raison: `présence « ${presenceRaw || 'vide'} » non reconnue (oui / non)` });
      return;
    }
    if (seen.has(student.id)) {
      ignored.push({ ligne, raison: `${student.nom} apparaît deux fois` });
      return;
    }
    seen.add(student.id);
    records.push({ etudiantId: student.id, statut });
  });
  return { records, ignored };
}

export async function importAttendanceSheet(
  sessionId: string,
  file: Buffer,
  actor: AuthUser,
): Promise<{ saved: number; ignored: { ligne: number; raison: string }[] }> {
  const { students } = await getRoster(sessionId, actor);
  const { records, ignored } = await parseAttendanceWorkbook(file, students);
  if (!records.length) throw new HttpError(422, 'Aucune ligne exploitable dans le fichier.', { ignored });
  const result = await saveAttendance(sessionId, records, actor);
  return { saved: result.saved, ignored };
}
