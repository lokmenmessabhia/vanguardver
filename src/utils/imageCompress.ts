/**
 * Compression d'image côté navigateur avant envoi (canvas → JPEG), sans dépendance.
 * Les PDF et autres fichiers sont renvoyés tels quels.
 */

export interface CompressOptions {
  /** Plus grand côté de l'image, en pixels. */
  maxDimension?: number;
  /** Taille visée ; la qualité JPEG baisse jusqu'à l'atteindre. */
  targetBytes?: number;
  /** Qualité JPEG de départ et plancher. */
  initialQuality?: number;
  minQuality?: number;
}

export interface CompressResult {
  file: File;
  compressed: boolean;
  originalSize: number;
}

/** Dimensions réduites en gardant les proportions ; jamais agrandies. */
export function scaledDimensions(width: number, height: number, maxDimension: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxDimension || longest === 0) return { width, height };
  const ratio = maxDimension / longest;
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
}

/** Nom du fichier compressé : même base, extension .jpg. */
export function jpegFilename(name: string): string {
  const base = name.replace(/\.[^./\\]+$/, '') || 'image';
  return `${base}.jpg`;
}

export function isCompressibleImage(file: File): boolean {
  return file.type === 'image/jpeg' || file.type === 'image/png';
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

export async function compressImage(file: File, options: CompressOptions = {}): Promise<CompressResult> {
  const { maxDimension = 1600, targetBytes = 900 * 1024, initialQuality = 0.82, minQuality = 0.45 } = options;
  const unchanged: CompressResult = { file, compressed: false, originalSize: file.size };
  if (!isCompressibleImage(file) || typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
    return unchanged;
  }

  let bitmap: ImageBitmap;
  try {
    // « from-image » applique l'orientation EXIF des photos de téléphone.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return unchanged;
  }

  try {
    const { width, height } = scaledDimensions(bitmap.width, bitmap.height, maxDimension);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return unchanged;
    // Fond blanc : la transparence d'un PNG deviendrait noire en JPEG.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, width, height);

    let quality = initialQuality;
    let blob = await canvasToBlob(canvas, quality);
    while (blob && blob.size > targetBytes && quality > minQuality) {
      quality = Math.max(minQuality, quality - 0.1);
      blob = await canvasToBlob(canvas, quality);
    }
    if (!blob || blob.size >= file.size) return unchanged;

    const output = new File([blob], jpegFilename(file.name), { type: 'image/jpeg', lastModified: Date.now() });
    return { file: output, compressed: true, originalSize: file.size };
  } finally {
    bitmap.close();
  }
}

const UNITS: Record<'fr' | 'en' | 'ar', [string, string]> = {
  fr: ['Ko', 'Mo'],
  en: ['KB', 'MB'],
  ar: ['ك.ب', 'م.ب'],
};

export function formatBytes(bytes: number, lang: 'fr' | 'en' | 'ar' = 'fr'): string {
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const [kb, mb] = UNITS[lang];
  const megabytes = bytes / (1024 * 1024);
  if (megabytes >= 1) return `${megabytes.toLocaleString(locale, { maximumFractionDigits: 1 })} ${mb}`;
  return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString(locale)} ${kb}`;
}
