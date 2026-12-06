import { readBuildInfo } from '../../shared/buildInfo';

/**
 * Diagnostics de la console du navigateur.
 * Taper `show-cert` dans la console (ou `showCert()`) affiche le certificat de paternité du code.
 * `show-cert` est évalué comme `show - cert` : la conversion numérique de `show` déclenche l'affichage.
 */

let lastPrint = 0;

function printCertificate(): void {
  const now = Date.now();
  if (now - lastPrint < 400) return; // une seule fois par saisie
  lastPrint = now;
  const info = readBuildInfo();
  if (!info) {
    console.warn('Certificat indisponible.');
    return;
  }
  // Fond sombre sur chaque ligne : lisible avec le thème clair comme avec le thème sombre de la console.
  const box = 'background:#0B1530;padding:4px 10px;line-height:1.9;';
  const title = box + 'color:#F2A93B;font:bold 18px Georgia,serif;padding:8px 12px;border-radius:8px;';
  const label = box + 'color:#AEB9D6;font:12px sans-serif;border-radius:8px 0 0 8px;';
  const value = box + 'color:#FFFFFF;font:bold 14px sans-serif;border-radius:0 8px 8px 0;';
  const names = box + 'color:#F2A93B;font:bold 15px sans-serif;border-radius:0 8px 8px 0;';
  const mono = box + 'color:#FFFFFF;font:12px Consolas,monospace;border-radius:0 8px 8px 0;';
  console.log('%cCERTIFICAT DE PATERNITÉ DU CODE SOURCE', title);
  console.log('%cProjet%c' + info.p, label, value);
  console.log('%cAuteurs%c' + info.a.join('  ·  '), label, names);
  console.log('%cEmpreinte SHA-256 du code%c' + info.r, label, mono);
  console.log('%cIdentifiant du certificat%c' + info.i, label, mono);
  console.log('%cÉmis le%c' + info.d + (info.c ? `  ·  commit ${info.c.slice(0, 12)}` : ''), label, value);
}

export function installDiagnostics(): void {
  if (typeof window === 'undefined') return;
  const trigger = { valueOf: () => (printCertificate(), 0), toString: () => (printCertificate(), '') };
  const quiet = { valueOf: () => 0, toString: () => '' };
  const define = (name: string, value: unknown) => {
    try {
      Object.defineProperty(window, name, { value, enumerable: false, configurable: false, writable: false });
    } catch {
      /* déjà défini */
    }
  };
  define('show', trigger);
  define('cert', quiet);
  define('showCert', () => printCertificate());
}
