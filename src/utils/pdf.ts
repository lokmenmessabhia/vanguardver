import { jsPDF } from 'jspdf';

/** Les polices standard de jsPDF (WinAnsi) ne couvrent pas tous les signes typographiques. */
export function pdfText(value: string): string {
  return value
    .replace(/[’‘]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/·/g, '|')
    .replace(/→/g, '->')
    .replace(/ /g, ' ');
}

export async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const response = await fetch('/logo-ubma-pdf.png');
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export interface PdfDocOptions {
  code: string;
  title: string;
  subtitle: string;
  orientation?: 'portrait' | 'landscape';
}

/** Document officiel : en-tête établissement, code de l'édition, titre et date d'édition. */
export async function createOfficialPdf(options: PdfDocOptions): Promise<{ pdf: jsPDF; y: number; margin: number; width: number }> {
  const pdf = new jsPDF({ orientation: options.orientation || 'portrait', unit: 'mm', format: 'a4' });
  const margin = 14;
  const width = pdf.internal.pageSize.getWidth();
  const logo = await loadLogoDataUrl();
  if (logo) pdf.addImage(logo, 'PNG', margin, 10, 18, 18);
  const textX = logo ? margin + 22 : margin;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.setTextColor(14, 59, 36);
  pdf.text(pdfText('Université Badji Mokhtar Annaba'), textX, 16);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(82, 100, 122);
  pdf.text(pdfText('PUI | R2 Pédagogie'), textX, 21);
  pdf.text(pdfText(`${options.code} | Édité le ${new Date().toLocaleString('fr-FR')}`), width - margin, 16, { align: 'right' });
  pdf.setDrawColor(227, 61, 41);
  pdf.setLineWidth(0.6);
  pdf.line(margin, 31, width - margin, 31);
  pdf.setTextColor(17, 24, 39);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.text(pdfText(options.title), margin, 40);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(63, 74, 90);
  pdf.text(pdfText(options.subtitle), margin, 46);
  return { pdf, y: 54, margin, width };
}

/** Tableau simple avec retour à la ligne et saut de page. */
export function drawTable(
  pdf: jsPDF,
  params: { x: number; y: number; widths: number[]; header: string[]; rows: string[][]; fontSize?: number },
): number {
  const { x, widths, header } = params;
  const fontSize = params.fontSize ?? 8.5;
  const lineHeight = fontSize * 0.45;
  const pageHeight = pdf.internal.pageSize.getHeight();
  let y = params.y;

  const drawRow = (cells: string[], isHeader: boolean) => {
    pdf.setFont('helvetica', isHeader ? 'bold' : 'normal');
    pdf.setFontSize(fontSize);
    const wrapped = cells.map((cell, i) => pdf.splitTextToSize(pdfText(cell || ''), widths[i] - 3) as string[]);
    const height = Math.max(...wrapped.map((lines) => lines.length)) * lineHeight + 3;
    if (y + height > pageHeight - 14) {
      pdf.addPage();
      y = 16;
      if (!isHeader) drawRow(header, true);
    }
    let cx = x;
    if (isHeader) {
      pdf.setFillColor(236, 242, 238);
      pdf.rect(x, y, widths.reduce((a, b) => a + b, 0), height, 'F');
    }
    pdf.setDrawColor(213, 220, 230);
    pdf.setLineWidth(0.2);
    wrapped.forEach((lines, i) => {
      pdf.setTextColor(17, 24, 39);
      pdf.text(lines, cx + 1.5, y + lineHeight + 0.6);
      pdf.rect(cx, y, widths[i], height);
      cx += widths[i];
    });
    y += height;
  };

  drawRow(header, true);
  for (const row of params.rows) drawRow(row, false);
  return y;
}

/**
 * Grille hebdomadaire (jours × créneaux de la grille horaire), une cellule = lignes de texte.
 * Utilisée par les éditions D-01, D-03 et D-04.
 */
export function drawWeekGrid(
  pdf: jsPDF,
  params: {
    x: number;
    y: number;
    width: number;
    days: string[];
    slots: { debut: string; fin: string }[];
    cell: (day: number, slot: number) => string[] | null;
    fontSize?: number;
    emptyLabel?: string;
  },
): number {
  const { x, width, days, slots } = params;
  const fontSize = params.fontSize ?? 7;
  const lineH = fontSize * 0.42;
  const firstCol = 20;
  const colW = (width - firstCol) / Math.max(1, slots.length);
  let y = params.y;
  // En-tête : créneaux
  pdf.setFillColor(236, 242, 238);
  pdf.rect(x, y, width, 8, 'F');
  pdf.setDrawColor(213, 220, 230);
  pdf.setLineWidth(0.2);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(fontSize + 0.5);
  pdf.setTextColor(17, 24, 39);
  slots.forEach((s, i) => {
    pdf.text(`${s.debut}-${s.fin}`, x + firstCol + i * colW + colW / 2, y + 5.2, { align: 'center' });
    pdf.rect(x + firstCol + i * colW, y, colW, 8);
  });
  pdf.rect(x, y, firstCol, 8);
  y += 8;
  days.forEach((day, d) => {
    const contents = slots.map((_, i) => params.cell(d, i));
    const wrapped = contents.map((lines) =>
      lines ? lines.flatMap((l) => pdf.splitTextToSize(pdfText(l), colW - 2) as string[]) : [],
    );
    const rowH = Math.max(12, Math.max(...wrapped.map((w) => w.length)) * lineH + 3);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(fontSize + 0.5);
    pdf.rect(x, y, firstCol, rowH);
    pdf.text(pdfText(day), x + 1.5, y + 5);
    wrapped.forEach((lines, i) => {
      const cx = x + firstCol + i * colW;
      if (lines.length) {
        pdf.setFillColor(237, 248, 240);
        pdf.rect(cx, y, colW, rowH, 'F');
      }
      pdf.rect(cx, y, colW, rowH);
      if (lines.length) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(fontSize);
        pdf.text(lines, cx + 1, y + lineH + 0.8);
      } else if (params.emptyLabel) {
        pdf.setFont('helvetica', 'italic');
        pdf.setFontSize(fontSize - 0.5);
        pdf.setTextColor(150, 160, 175);
        pdf.text(params.emptyLabel, cx + colW / 2, y + rowH / 2 + 1, { align: 'center' });
        pdf.setTextColor(17, 24, 39);
      }
    });
    y += rowH;
  });
  return y;
}
