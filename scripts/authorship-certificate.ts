/**
 * Certificat de paternité du code source (empreinte SHA-256).
 *
 * Calcule l'empreinte SHA-256 de chaque fichier du projet (fichiers suivis par git + fichiers
 * non ignorés), puis une empreinte globale du manifeste. Toute modification d'un seul octet
 * du code change l'empreinte globale : le certificat prouve l'état exact du projet à sa date.
 *
 * Usage :
 *   npx tsx scripts/authorship-certificate.ts            # génère le certificat
 *   npx tsx scripts/authorship-certificate.ts --verify   # vérifie le code actuel contre le manifeste
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { encodeBuildSeed } from '../shared/buildInfo.js';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'authorship');
const MANIFEST = path.join(OUT_DIR, 'manifest.sha256');
const CERT_MD = path.join(OUT_DIR, 'CERTIFICATE.md');
const CERT_HTML = path.join(OUT_DIR, 'certificate.html');
/** Copie encodée du certificat, embarquée dans l'application (exclue de l'empreinte, qu'elle contient). */
const EMBED_REL = 'shared/buildMeta.ts';

const PROJECT = 'R2 Pédagogie — Plateforme de gestion pédagogique (PUI · UBMA)';
const AUTHORS = ['Mebarki Rostoum', 'Messabhia Lokmane', 'Lamraoui Abdelbasset'];

const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');

function git(args: string[]): string {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
}

function projectFiles(): string[] {
  const tracked = git(['ls-files']).split('\n');
  const untracked = git(['ls-files', '--others', '--exclude-standard']).split('\n');
  return [...new Set([...tracked, ...untracked])]
    .filter(Boolean)
    .map((f) => f.replace(/\\/g, '/'))
    .filter((f) => !f.startsWith('docs/authorship/') && f !== EMBED_REL)
    .filter((f) => fs.existsSync(path.join(ROOT, f)) && fs.statSync(path.join(ROOT, f)).isFile())
    .sort();
}

/** Normalise les fins de ligne des fichiers texte pour que l'empreinte ne dépende pas de Windows/Linux. */
function fileHash(rel: string): string {
  const raw = fs.readFileSync(path.join(ROOT, rel));
  const isText = !raw.subarray(0, 8000).includes(0);
  return sha256(isText ? Buffer.from(raw.toString('utf8').replace(/\r\n/g, '\n'), 'utf8') : raw);
}

function buildManifest(): { lines: string[]; root: string; count: number } {
  const files = projectFiles();
  const lines = files.map((f) => `${fileHash(f)}  ${f}`);
  return { lines, root: sha256(lines.join('\n') + '\n'), count: files.length };
}

function verify() {
  if (!fs.existsSync(MANIFEST)) {
    console.error('Aucun manifeste : lancez d’abord la génération.');
    process.exit(1);
  }
  const expected = fs.readFileSync(MANIFEST, 'utf8').replace(/\r\n/g, '\n').trimEnd().split('\n');
  const expectedRoot = sha256(expected.join('\n') + '\n');
  const current = new Map(buildManifest().lines.map((l) => [l.slice(66), l.slice(0, 64)]));
  let changed = 0;
  for (const line of expected) {
    const file = line.slice(66);
    const hash = line.slice(0, 64);
    if (current.get(file) !== hash) {
      changed += 1;
      console.log(`${current.has(file) ? 'modifié ' : 'supprimé'}  ${file}`);
    }
    current.delete(file);
  }
  for (const file of current.keys()) {
    changed += 1;
    console.log(`ajouté    ${file}`);
  }
  console.log(`\nEmpreinte globale du certificat : ${expectedRoot}`);
  console.log(changed ? `${changed} fichier(s) diffèrent du certificat.` : 'Le code actuel correspond exactement au certificat.');
  process.exit(changed ? 2 : 0);
}

function generate() {
  const { lines, root, count } = buildManifest();
  const issuedAt = new Date();
  const iso = issuedAt.toISOString();
  let commit = '';
  let firstCommit = '';
  let dirty = false;
  try {
    commit = git(['rev-parse', 'HEAD']);
    firstCommit = git(['log', '--reverse', '--format=%H %ad', '--date=iso-strict']).split('\n')[0];
    dirty = git(['status', '--porcelain']).split('\n').some((l) => l && !l.includes('docs/authorship/') && !l.includes(EMBED_REL));
  } catch {
    /* dépôt git indisponible : le certificat reste valable par ses empreintes */
  }
  const certId = sha256(`${root}|${AUTHORS.join('|')}|${iso}`);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(MANIFEST, lines.join('\n') + '\n');

  const md = `# Certificat de paternité du code source

**Projet :** ${PROJECT}

**Auteurs :**
${AUTHORS.map((a) => `- ${a}`).join('\n')}

| Élément | Valeur |
|---|---|
| Date de génération (UTC) | ${iso} |
| Fichiers couverts | ${count} |
| Empreinte globale SHA-256 du code | \`${root}\` |
| Identifiant du certificat (SHA-256) | \`${certId}\` |
| Dernier commit git | \`${commit || '—'}\`${dirty ? ' (plus des modifications non validées, incluses dans l’empreinte)' : ''} |
| Premier commit git | \`${firstCommit || '—'}\` |

## Déclaration

Les personnes nommées ci-dessus déclarent être les auteurs du code source, de la conception et de
la documentation de ce projet, réalisés dans le cadre du hackathon. L’empreinte globale ci-dessus
identifie de façon unique l’état exact du code à la date indiquée : la modification d’un seul octet
d’un seul fichier produit une empreinte différente.

## Vérification

1. \`docs/authorship/manifest.sha256\` contient l’empreinte SHA-256 de chaque fichier
   (fins de ligne normalisées en LF).
2. L’empreinte globale est le SHA-256 de ce manifeste.
3. Pour comparer le code actuel au certificat :

\`\`\`bash
npx tsx scripts/authorship-certificate.ts --verify
\`\`\`

Pour une preuve d’antériorité opposable, déposez l’empreinte globale auprès d’un tiers daté
(horodatage OpenTimestamps, courriel à soi-même, dépôt git distant ou constat).
`;
  fs.writeFileSync(CERT_MD, md);

  const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>Certificat de paternité — R2 Pédagogie</title>
<style>
  @page { size: A4 landscape; margin: 14mm; }
  body { font-family: Georgia, 'Times New Roman', serif; color: #1f2933; margin: 0; }
  .frame { border: 3px double #0f5132; border-radius: 8px; padding: 32px 48px; text-align: center; }
  h1 { font-size: 30px; letter-spacing: 2px; margin: 8px 0 4px; color: #0f5132; }
  .sub { font-size: 14px; color: #52606d; margin-bottom: 24px; }
  .project { font-size: 18px; font-style: italic; margin: 8px 0 20px; }
  .authors { font-size: 24px; font-weight: bold; line-height: 1.6; margin: 12px 0 24px; }
  .hash { font-family: Consolas, 'Courier New', monospace; font-size: 12px; word-break: break-all;
          background: #f5f7fa; border-radius: 8px; padding: 8px 12px; margin: 4px auto; max-width: 760px; }
  .label { font-size: 12px; color: #52606d; margin-top: 12px; text-transform: uppercase; letter-spacing: 1px; }
  .meta { font-size: 12px; color: #52606d; margin-top: 18px; }
</style></head>
<body><div class="frame">
  <div class="sub">Université Badji Mokhtar Annaba — Hackathon PUI · R2 Pédagogie</div>
  <h1>CERTIFICAT DE PATERNITÉ</h1>
  <div class="sub">du code source et de la conception</div>
  <div>Le présent certificat atteste que le projet</div>
  <div class="project">${PROJECT}</div>
  <div>a été conçu et développé par</div>
  <div class="authors">${AUTHORS.join('<br>')}</div>
  <div class="label">Empreinte globale SHA-256 du code (${count} fichiers)</div>
  <div class="hash">${root}</div>
  <div class="label">Identifiant du certificat</div>
  <div class="hash">${certId}</div>
  <div class="meta">Généré le ${iso} (UTC)${commit ? ` · commit ${commit.slice(0, 12)}` : ''} ·
    vérification : <code>npx tsx scripts/authorship-certificate.ts --verify</code></div>
</div></body></html>
`;
  fs.writeFileSync(CERT_HTML, html);

  const payload = JSON.stringify({ p: PROJECT, a: AUTHORS, r: root, i: certId, d: iso, c: commit });
  const seed = encodeBuildSeed(payload);
  const rows: string[] = [];
  for (let i = 0; i < seed.length; i += 24) rows.push('  ' + seed.slice(i, i + 24).join(', ') + ',');
  fs.writeFileSync(
    path.join(ROOT, EMBED_REL),
    `// Fichier généré par scripts/authorship-certificate.ts — ne pas modifier.\nexport const BUILD_SEED: number[] = [\n${rows.join('\n')}\n];\n`,
  );

  console.log(`Certificat généré dans docs/authorship/ (${count} fichiers)`);
  console.log(`Empreinte globale : ${root}`);
  console.log(`Identifiant       : ${certId}`);
}

if (process.argv.includes('--verify')) verify();
else generate();
