import { HttpError } from './utils.js';

export const RESOURCES_BUCKET = process.env.SUPABASE_BUCKET_RESOURCES || 'ressources';
export const JUSTIFICATIONS_BUCKET =
  process.env.SUPABASE_BUCKET_JUSTIFICATIONS || 'justifications';

/**
 * Normalise un chemin d’objet Storage : séparateurs POSIX, sans slash initial,
 * et refuse toute tentative de remontée de dossier.
 */
export function normalizeObjectPath(value: string): string {
  const normalized = value.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.split('/').some((part) => part === '..')) {
    throw new HttpError(400, 'Chemin de fichier invalide.');
  }
  return normalized;
}

/**
 * Les chemins stockés en base gardent leur préfixe historique (`resources/…`
 * ou `justifications/…`) et servent de clé dans le bucket correspondant.
 */
export function bucketForObjectPath(objectPath: string): string {
  const normalized = normalizeObjectPath(objectPath);
  if (normalized.startsWith('resources/')) return RESOURCES_BUCKET;
  if (normalized.startsWith('justifications/')) return JUSTIFICATIONS_BUCKET;
  throw new HttpError(400, 'Chemin de fichier invalide.');
}
