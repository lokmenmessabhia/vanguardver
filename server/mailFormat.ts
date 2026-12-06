/**
 * Mise en forme HTML du bloc « détails » des e-mails (fonctions pures, sans dépendance serveur).
 * Le modèle EmailJS insère `{{{details}}}` tel quel : tout texte venant des données est échappé ici.
 */

export interface MailTableRow {
  cells: string[];
  /** « cancelled » : ligne barrée, statut en rouge (séance ou épreuve annulée). */
  tone?: 'cancelled';
}

export interface MailTable {
  columns: string[];
  rows: MailTableRow[];
  /** Index des colonnes à ne pas couyufyfjhpher (horaires, effectifs…). */
  nowrap?: number[];
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const FONT = 'font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.4;';
const TH = `${FONT}background:#0E3B24;color:#FFFFFF;font-weight:bold;text-align:left;padding:8px 10px;border:1px solid #0E3B24;`;
const TD = `${FONT}color:#111A14;padding:8px 10px;border:1px solid #D6DED8;vertical-align:top;`;

/** Tableau HTML compatible avec les clients de messagerie (styles en ligne, pas de CSS externe). */
export function renderMailTable(table: MailTable): string {
  const nowrap = new Set(table.nowrap || []);
  const last = table.columns.length - 1;
  const head = table.columns.map((c, i) => `<th style="${TH}${nowrap.has(i) ? 'white-space:nowrap;' : ''}">${escapeHtml(c)}</th>`).join('');
  const body = table.rows
    .map((row, r) => {
      const cancelled = row.tone === 'cancelled';
      const bg = cancelled ? '#FEF3F2' : r % 2 ? '#F5F7F5' : '#FFFFFF';
      const cells = table.columns
        .map((_, i) => {
          let style = `${TD}background:${bg};${nowrap.has(i) ? 'white-space:nowrap;' : ''}`;
          if (cancelled) style += i === last ? 'color:#B42318;font-weight:bold;' : 'color:#68756C;text-decoration:line-through;';
          return `<td style="${style}">${escapeHtml(row.cells[i] ?? '')}</td>`;
        })
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');
  return (
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" ` +
    `style="border-collapse:collapse;width:100%;margin:0;"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`
  );
}

/** Contenu de la variable `details` : le tableau s'il existe, sinon les lignes de texte échappées. */
export function renderMailDetails(details: string[] = [], table?: MailTable): string {
  if (table && table.rows.length) return renderMailTable(table);
  return details.map(escapeHtml).join('<br>');
}
