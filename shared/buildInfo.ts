import { BUILD_SEED } from './buildMeta.js';

/** Métadonnées de build (identifiant de version, provenance). Décodées à la demande. */
export interface BuildInfo {
  p: string;
  a: string[];
  r: string;
  i: string;
  d: string;
  c: string;
}

const K = [118, 97, 110, 103, 117, 97, 114, 100];

export function encodeBuildSeed(text: string): number[] {
  return [...new TextEncoder().encode(text)].map((b, i) => b ^ K[i % K.length] ^ ((i * 31) & 255));
}

let cached: BuildInfo | null | undefined;

export function readBuildInfo(): BuildInfo | null {
  if (cached !== undefined) return cached;
  try {
    const bytes = Uint8Array.from(BUILD_SEED, (b, i) => b ^ K[i % K.length] ^ ((i * 31) & 255));
    cached = BUILD_SEED.length ? (JSON.parse(new TextDecoder().decode(bytes)) as BuildInfo) : null;
  } catch {
    cached = null;
  }
  return cached;
}
