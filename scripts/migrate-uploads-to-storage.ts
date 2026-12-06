import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  bucketForObjectPath,
  ensureStorageBuckets,
  uploadObject,
} from '../server/storage.js';

const LOCAL_ROOT = path.resolve(process.cwd(), 'server/uploads');

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.txt': 'text/plain',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.mp4': 'video/mp4',
};

async function walk(directory: string): Promise<string[]> {
  let entries;
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch {
    return [];
  }
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walk(fullPath)));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }
  return files;
}

async function main(): Promise<void> {
  if (!process.env.SUPABASE_URL && !process.env.VITE_SUPABASE_URL) {
    throw new Error('SUPABASE_URL doit être défini pour migrer les fichiers.');
  }

  await ensureStorageBuckets();
  const files = await walk(LOCAL_ROOT);
  let uploaded = 0;
  let skipped = 0;

  for (const absolutePath of files) {
    const objectPath = path.relative(LOCAL_ROOT, absolutePath).split(path.sep).join('/');
    if (!objectPath.startsWith('resources/') && !objectPath.startsWith('justifications/')) {
      skipped += 1;
      continue;
    }
    const bucket = bucketForObjectPath(objectPath);
    const contentType = MIME_BY_EXT[path.extname(absolutePath).toLowerCase()] || 'application/octet-stream';
    const buffer = await fs.readFile(absolutePath);
    await uploadObject(bucket, objectPath, buffer, contentType);
    console.log(`✓ ${bucket}/${objectPath}`);
    uploaded += 1;
  }

  console.log(
    `Migration terminée : ${uploaded} fichier(s) envoyé(s) vers Supabase Storage` +
      (skipped ? `, ${skipped} ignoré(s).` : '.'),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
