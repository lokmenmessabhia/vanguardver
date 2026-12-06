/**
 * Liste les textes d'interface sans traduction EN ou AR :
 * - textes passés à tr() et title/subtitle de PageHeader sans traduction ([en], [ar]) ;
 * - textes français écrits en dur dans le JSX ou dans des props (label, placeholder…) sans tr() ([dur]).
 * Usage : npx tsx scripts/i18n-missing.ts src/pages/MaPage.tsx [...]
 */
import { readFileSync } from 'node:fs';
import { translateText } from '../src/i18n';

const lines: string[] = [];
const seen = new Set<string>();

function report(file: string, tag: string, text: string) {
  const key = `${tag}|${text}`;
  if (seen.has(key)) return;
  seen.add(key);
  lines.push(`${tag.padEnd(6)} ${text}    (${file})`);
}

for (const file of process.argv.slice(2)) {
  const source = readFileSync(file, 'utf8');
  const translated = [/\btr\(\s*'([^'\n]*)'\s*\)/g, /\btr\(\s*"([^"\n]*)"\s*\)/g, /\b(?:title|subtitle)="([^"]+)"/g];
  for (const pattern of translated) {
    for (const match of source.matchAll(pattern)) {
      const text = match[1];
      // Une traduction anglaise identique au français est légitime (« Module », « Type »…).
      if (translateText(text, 'ar') === text) report(file, '[ar]', text);
      else if (translateText(text, 'en') === text && /[àâçéèêëîïôûùüÿœ’]/i.test(text)) report(file, '[en]', text);
    }
  }
  // Texte en dur entre balises JSX ou dans une prop textuelle, non passé à tr().
  const hardcoded = [
    />\s*([A-Za-zÀ-ÿ][^<>{}\n]*[a-zà-ÿ]{3,}[^<>{}\n]*?)\s*</g,
    /\b(?:label|placeholder|helperText|aria-label|alt|tooltip)="([^"]*[a-zà-ÿ]{3,}[^"]*)"/g,
  ];
  for (const pattern of hardcoded) {
    for (const match of source.matchAll(pattern)) {
      const text = match[1].trim();
      if (!/[a-zà-ÿ]/.test(text) || /^(?:PUI|UBMA|UNISOL|R2|ORCID|DOI|QR|PDF|CSV|ICS)\b/.test(text) && !/\s[a-z]/.test(text)) continue;
      if (/=>|&&|\|\||\(\)|;$/.test(text)) continue;
      report(file, '[dur]', text);
    }
  }
}
for (const line of lines) console.log(line);
