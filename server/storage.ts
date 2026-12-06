import { supabase } from './supabase.js';
import { HttpError } from './utils.js';
import { JUSTIFICATION_MAX_BYTES, JUSTIFICATION_MIME_TYPES } from '../shared/justification.js';
import {
  JUSTIFICATIONS_BUCKET,
  RESOURCES_BUCKET,
  normalizeObjectPath,
} from './storagePaths.js';

export {
  JUSTIFICATIONS_BUCKET,
  RESOURCES_BUCKET,
  bucketForObjectPath,
} from './storagePaths.js';

export const SIGNED_URL_TTL_SECONDS = Number(
  process.env.SUPABASE_SIGNED_URL_TTL_SECONDS || 120,
);

const RESOURCES_MAX_SIZE = 25 * 1024 * 1024;
const JUSTIFICATIONS_MAX_SIZE = JUSTIFICATION_MAX_BYTES;

const RESOURCES_MIME_TYPES = [
  'application/pdf',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'video/mp4',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
];

const JUSTIFICATIONS_MIME_TYPES = JUSTIFICATION_MIME_TYPES;

async function ensureBucket(
  name: string,
  fileSizeLimit: number,
  allowedMimeTypes: string[],
): Promise<void> {
  const { data } = await supabase.storage.getBucket(name);
  if (data) {
    const { error } = await supabase.storage.updateBucket(name, {
      public: false,
      fileSizeLimit,
      allowedMimeTypes,
    });
    if (error) {
      throw new HttpError(
        500,
        `Mise à jour du bucket Supabase Storage « ${name} » impossible : ${error.message}`,
      );
    }
    return;
  }

  const { error } = await supabase.storage.createBucket(name, {
    public: false,
    fileSizeLimit,
    allowedMimeTypes,
  });
  if (error && !/already exists|duplicate/i.test(error.message)) {
    throw new HttpError(
      500,
      `Bucket Supabase Storage « ${name} » introuvable et création impossible : ${error.message}`,
    );
  }
}

export async function ensureStorageBuckets(): Promise<void> {
  await Promise.all([
    ensureBucket(RESOURCES_BUCKET, RESOURCES_MAX_SIZE, RESOURCES_MIME_TYPES),
    ensureBucket(JUSTIFICATIONS_BUCKET, JUSTIFICATIONS_MAX_SIZE, JUSTIFICATIONS_MIME_TYPES),
  ]);
}

export async function uploadObject(
  bucket: string,
  objectPath: string,
  buffer: Buffer,
  contentType: string,
): Promise<void> {
  const path = normalizeObjectPath(objectPath);
  const { error } = await supabase.storage.from(bucket).upload(path, buffer, {
    contentType,
    upsert: true,
  });
  if (error) {
    throw new HttpError(
      502,
      `Échec de l’envoi du fichier vers Supabase Storage : ${error.message}`,
    );
  }
}

export async function removeObject(bucket: string, objectPath: string): Promise<void> {
  const path = normalizeObjectPath(objectPath);
  const { error } = await supabase.storage.from(bucket).remove([path]);
  if (error) {
    console.warn(
      `[storage] Suppression de ${bucket}/${path} impossible : ${error.message}`,
    );
  }
}

export async function createSignedUrl(
  bucket: string,
  objectPath: string,
  downloadName?: string,
): Promise<string> {
  const path = normalizeObjectPath(objectPath);
  const options = downloadName ? { download: downloadName } : undefined;
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS, options);
  if (error || !data?.signedUrl) {
    throw new HttpError(
      404,
      `Fichier introuvable dans Supabase Storage : ${error?.message || 'objet absent'}`,
    );
  }
  return data.signedUrl;
}

async function listObjectPaths(bucket: string, prefix = ''): Promise<string[]> {
  const { data, error } = await supabase.storage.from(bucket).list(prefix, { limit: 1000 });
  if (error) {
    throw new HttpError(500, `Lecture du bucket ${bucket} échouée : ${error.message}`);
  }

  const paths: string[] = [];
  for (const item of data || []) {
    const itemPath = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.id === null) {
      paths.push(...(await listObjectPaths(bucket, itemPath)));
    } else {
      paths.push(itemPath);
    }
  }
  return paths;
}

export async function emptyBucket(bucket: string): Promise<void> {
  const paths = await listObjectPaths(bucket);
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await supabase.storage
      .from(bucket)
      .remove(paths.slice(i, i + 100));
    if (error) {
      throw new HttpError(500, `Nettoyage du bucket ${bucket} échoué : ${error.message}`);
    }
  }
}
