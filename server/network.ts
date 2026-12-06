import os from 'node:os';

const VIRTUAL_INTERFACE =
  /(virtual|vmware|vbox|virtualbox|hyper-?v|vethernet|wsl|docker|podman|tailscale|zerotier|vpn|tap|tun|loopback)/i;

/** Vrai pour localhost, la loopback ou une adresse « écoute toutes interfaces ». */
export function isLocalHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return (
    host === 'localhost' ||
    host === 'localhost.localdomain' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    /^127\./.test(host)
  );
}

function addressRank(address: string): number {
  if (address.startsWith('192.168.')) return 0;
  if (address.startsWith('10.')) return 1;
  const match172 = /^172\.(\d+)\./.exec(address);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return 2;
  }
  if (address.startsWith('169.254.')) return 9;
  return 5;
}

/** Toutes les IPv4 non internes, triées de la plus probable à la moins probable. */
export function getLanIpv4Addresses(): string[] {
  const candidates: { address: string; iface: string }[] = [];
  for (const [iface, entries] of Object.entries(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      if (entry.address.startsWith('127.') || entry.address.startsWith('169.254.')) continue;
      candidates.push({ address: entry.address, iface });
    }
  }
  return candidates
    .sort((a, b) => {
      const virtualA = VIRTUAL_INTERFACE.test(a.iface) ? 1 : 0;
      const virtualB = VIRTUAL_INTERFACE.test(b.iface) ? 1 : 0;
      if (virtualA !== virtualB) return virtualA - virtualB;
      const rankA = addressRank(a.address);
      const rankB = addressRank(b.address);
      if (rankA !== rankB) return rankA - rankB;
      return a.iface.localeCompare(b.iface);
    })
    .map((candidate) => candidate.address);
}

/** Meilleure IPv4 LAN à encoder dans le QR (ou null si aucune). */
export function getPreferredLanIpv4(): string | null {
  return getLanIpv4Addresses()[0] || null;
}

function trimUrl(value?: string): string {
  return (value || '').trim().replace(/\/+$/, '');
}

function urlParts(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/**
 * Construit l’URL publique du frontend encodée dans le QR.
 * - Une `APP_PUBLIC_URL` non locale (domaine, IP publique) est prioritaire.
 * - Sinon, on garde l’origine de la requête si elle est déjà non locale.
 * - Sinon, on remplace localhost par l’IPv4 LAN détectée en conservant le port.
 */
export function buildPublicBaseUrl(options: {
  configured?: string;
  requestOrigin?: string;
  lanIp?: string | null;
  defaultPort?: string;
}): string {
  const configured = trimUrl(options.configured);
  const origin = trimUrl(options.requestOrigin);
  const defaultPort = (options.defaultPort || '5173').replace(/^:/, '');
  const configuredUrl = configured ? urlParts(configured) : null;

  if (configured && configuredUrl && !isLocalHostname(configuredUrl.hostname)) {
    return configured;
  }

  if (origin) {
    const originUrl = urlParts(origin);
    if (originUrl && !isLocalHostname(originUrl.hostname)) {
      return origin;
    }
  }

  if (options.lanIp) {
    const sourceUrl = configuredUrl || (origin ? urlParts(origin) : null);
    const port = sourceUrl?.port || defaultPort;
    return `http://${options.lanIp}${port ? `:${port}` : ''}`;
  }

  return configured || origin || `http://localhost:${defaultPort}`;
}
