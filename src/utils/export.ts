import type { Session } from '../../shared/types';

function toIcsDateTime(jour: string, hm: string): string {
  const datePart = jour.replace(/-/g, '');
  const timePart = hm.replace(/:/g, '').slice(0, 4).padEnd(4, '0');
  return `${datePart}T${timePart}00`;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function downloadTimetableIcs(sessions: Session[], filename = 'emploi-du-temps.ics'): void {
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//PUI//R2 Pedagogie//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const s of sessions) {
    if (s.statut === 'annulee') continue;
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${s.id}@r2-pedagogie.pui`);
    lines.push(`DTSTAMP:${nowStamp}`);
    lines.push(`DTSTART:${toIcsDateTime(s.jour, s.creneau.debut)}`);
    lines.push(`DTEND:${toIcsDateTime(s.jour, s.creneau.fin)}`);
    lines.push(
      `SUMMARY:${escapeIcsText(`${s.moduleIntitule} (${s.type}) - ${s.groupeLibelle}${s.statut === 'rattrapage' ? ' [Rattrapage]' : ''}`)}`,
    );
    lines.push(`LOCATION:${escapeIcsText(s.salleLibelle)}`);
    lines.push(
      `DESCRIPTION:${escapeIcsText(`Enseignant : ${s.enseignantNom}\\nStatut : ${s.statut}\\nSemestre : ${s.semestre}`)}`,
    );
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
