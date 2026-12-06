/**
 * E-14 : lecture d'un emploi du temps CSV (fonctions pures).
 * En-têtes reconnus (ordre libre, séparateur « ; » ou « , ») :
 *   module | matiere | module_id ; type ; groupe | groupe_id | section ; enseignant | enseignant_id ;
 *   salle | salle_code ; jour (AAAA-MM-JJ ou dimanche…jeudi) ; debut | heure_debut ; fin | heure_fin ;
 *   recurrence (hebdomadaire | quinzaine | ponctuelle, facultatif) ; semaines (facultatif) ;
 *   sous_groupe (A | B, TP seulement, facultatif)
 */

export interface CsvTimetableRow {
  ligne: number;
  module: string;
  type: string;
  groupe: string;
  enseignant: string;
  salle: string;
  jour: string;
  debut: string;
  fin: string;
  recurrence?: string;
  semaines?: number;
  /** E-11 : sous-groupe de TP (A ou B). */
  sousGroupe?: 'A' | 'B';
}

const ALIASES: Record<keyof Omit<CsvTimetableRow, 'ligne'>, string[]> = {
  module: ['module', 'matiere', 'module_id', 'code_module', 'intitule'],
  type: ['type', 'type_seance'],
  groupe: ['groupe', 'groupe_id', 'section', 'groupe_ou_section'],
  enseignant: ['enseignant', 'enseignant_id', 'enseignant_nom', 'professeur'],
  salle: ['salle', 'salle_code', 'local'],
  jour: ['jour', 'date'],
  debut: ['debut', 'heure_debut', 'de'],
  fin: ['fin', 'heure_fin', 'a'],
  recurrence: ['recurrence', 'repetition'],
  semaines: ['semaines', 'nb_semaines', 'weeks'],
  sousGroupe: ['sous_groupe', 'sousgroupe', 'demi_groupe'],
};

const normalizeHeader = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

/** Découpe une ligne CSV en tenant compte des guillemets. */
export function splitCsvLine(line: string, separator: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else current += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === separator) {
      cells.push(current.trim());
      current = '';
    } else current += ch;
  }
  cells.push(current.trim());
  return cells;
}

export function parseTimetableCsv(text: string): { rows: CsvTimetableRow[]; errors: { ligne: number; message: string }[] } {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const headerIndex = lines.findIndex((l) => l.trim() !== '');
  if (headerIndex < 0) return { rows: [], errors: [{ ligne: 1, message: 'Fichier vide.' }] };
  const headerLine = lines[headerIndex];
  const separator = (headerLine.match(/;/g) || []).length >= (headerLine.match(/,/g) || []).length ? ';' : ',';
  const headers = splitCsvLine(headerLine, separator).map(normalizeHeader);
  const column = (key: keyof typeof ALIASES) => headers.findIndex((h) => ALIASES[key].includes(h));
  const required: (keyof typeof ALIASES)[] = ['module', 'type', 'groupe', 'enseignant', 'salle', 'jour', 'debut', 'fin'];
  const missing = required.filter((k) => column(k) < 0);
  if (missing.length) {
    return { rows: [], errors: [{ ligne: headerIndex + 1, message: `Colonnes manquantes : ${missing.join(', ')}.` }] };
  }
  const rows: CsvTimetableRow[] = [];
  const errors: { ligne: number; message: string }[] = [];
  for (let i = headerIndex + 1; i < lines.length; i += 1) {
    if (!lines[i].trim()) continue;
    const cells = splitCsvLine(lines[i], separator);
    const get = (key: keyof typeof ALIASES) => {
      const idx = column(key);
      return idx >= 0 ? (cells[idx] || '').trim() : '';
    };
    const row: CsvTimetableRow = {
      ligne: i + 1,
      module: get('module'),
      type: get('type').toUpperCase(),
      groupe: get('groupe'),
      enseignant: get('enseignant'),
      salle: get('salle'),
      jour: get('jour'),
      debut: normalizeTime(get('debut')),
      fin: normalizeTime(get('fin')),
      recurrence: get('recurrence').toLowerCase() || undefined,
      semaines: Number(get('semaines')) || undefined,
      sousGroupe: (get('sousGroupe').replace(/^tp\s*/i, '').toUpperCase() || undefined) as CsvTimetableRow['sousGroupe'],
    };
    const empty = required.filter((k) => !String(row[k as keyof CsvTimetableRow] ?? '').trim());
    if (empty.length) errors.push({ ligne: row.ligne, message: `Champs vides : ${empty.join(', ')}.` });
    else if (!['CM', 'TD', 'TP'].includes(row.type)) errors.push({ ligne: row.ligne, message: `Type « ${row.type} » inconnu (CM, TD ou TP).` });
    else if (row.sousGroupe && !['A', 'B'].includes(row.sousGroupe)) errors.push({ ligne: row.ligne, message: `Sous-groupe « ${row.sousGroupe} » inconnu (A ou B).` });
    else if (row.sousGroupe && row.type !== 'TP') errors.push({ ligne: row.ligne, message: 'Les sous-groupes ne concernent que les TP.' });
    else if (!/^\d{2}:\d{2}$/.test(row.debut) || !/^\d{2}:\d{2}$/.test(row.fin)) errors.push({ ligne: row.ligne, message: 'Heure invalide (HH:MM).' });
    else rows.push(row);
  }
  return { rows, errors };
}

/** « 8h00 », « 8:00 », « 08.00 » → « 08:00 ». */
export function normalizeTime(value: string): string {
  const match = /^(\d{1,2})\s*[:hH.]\s*(\d{2})?$/.exec(value.trim());
  if (!match) return value.trim();
  return `${match[1].padStart(2, '0')}:${match[2] || '00'}`;
}

const WEEKDAYS: Record<string, number> = {
  dimanche: 0, lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6,
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
  dim: 0, lun: 1, mar: 2, mer: 3, jeu: 4, ven: 5, sam: 6,
};

/**
 * Date de la séance : une date AAAA-MM-JJ est gardée telle quelle (séance ponctuelle par défaut) ;
 * un jour de la semaine est placé dans la semaine qui commence le dimanche `weekStart` (séance hebdomadaire).
 */
export function resolveRowDate(jour: string, weekStart: string): { jour: string; weekly: boolean } | null {
  const value = jour.trim().toLowerCase();
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return { jour: value, weekly: false };
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (dmy) return { jour: `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`, weekly: false };
  const key = value.normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (!(key in WEEKDAYS)) return null;
  const base = new Date(`${weekStart}T12:00:00Z`);
  base.setUTCDate(base.getUTCDate() + WEEKDAYS[key]);
  return { jour: base.toISOString().slice(0, 10), weekly: true };
}
