/** Détection du type de fichier pour l'aperçu intégré et les icônes. */

export type PreviewKind = 'pdf' | 'image' | 'video' | 'text' | 'unsupported';

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  mp4: 'video/mp4',
  webm: 'video/webm',
  txt: 'text/plain',
  csv: 'text/csv',
  md: 'text/markdown',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

export function fileExtension(filename: string): string {
  const match = /\.([a-z0-9]+)$/i.exec(filename.trim());
  return match ? match[1].toLowerCase() : '';
}

export function mimeFromFilename(filename: string): string | undefined {
  return MIME_BY_EXT[fileExtension(filename)];
}

/** Le type déclaré prime s'il est précis ; sinon on se fie à l'extension. */
export function previewKind(filename: string, mimeType?: string): PreviewKind {
  const declared = (mimeType || '').toLowerCase();
  const mime = declared && declared !== 'application/octet-stream' ? declared : mimeFromFilename(filename) || '';
  if (mime === 'application/pdf') return 'pdf';
  if (/^image\/(png|jpe?g|gif|webp)$/.test(mime)) return 'image';
  if (/^video\/(mp4|webm)$/.test(mime)) return 'video';
  if (/^text\/(plain|csv|markdown)/.test(mime)) return 'text';
  return 'unsupported';
}

/** Type MIME à appliquer au blob pour que le navigateur sache l'afficher. */
export function previewMime(filename: string, mimeType?: string): string | undefined {
  const declared = (mimeType || '').toLowerCase();
  if (declared && declared !== 'application/octet-stream') {
    return declared.startsWith('text/') && !declared.includes('charset') ? `${declared};charset=utf-8` : declared;
  }
  const guessed = mimeFromFilename(filename);
  return guessed?.startsWith('text/') ? `${guessed};charset=utf-8` : guessed;
}
