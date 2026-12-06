import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { readBuildInfo } from '../shared/buildInfo.js';
import swaggerUi from 'swagger-ui-express';
import { openapi } from './openapi.js';
import apiRouter from './routes/api.js';
import { createOriginChecker, createRateLimiter, rateLimitKey, securityHeaders } from './security.js';

/**
 * Application Express (API + site compilé), sans démarrage du serveur :
 * utilisée par server/index.ts (serveur Node, Docker) et par api/index.ts (fonction Vercel).
 */
const app = express();

// Identifiant de build (provenance du code) sur chaque réponse.
const buildId = readBuildInfo()?.i;
app.use((_req, res, next) => {
  if (buildId) res.setHeader('X-Build-Id', buildId);
  next();
});

const configuredOrigins = (process.env.APP_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

// Derrière un proxy (Docker, Nginx) : TRUST_PROXY=1 pour lire la vraie adresse IP du client.
if (process.env.TRUST_PROXY) {
  const value = process.env.TRUST_PROXY;
  app.set('trust proxy', /^\d+$/.test(value) ? Number(value) : value === 'true' ? true : value);
}
app.disable('x-powered-by');

// En-têtes de sécurité : CSP, anti-clickjacking, nosniff, HSTS derrière HTTPS.
app.use(securityHeaders({ hsts: true }));

// CORS : le site lui-même, APP_ORIGIN, APP_PUBLIC_URL et le réseau local (APP_ALLOW_LAN=false pour le couper).
const isAllowedOrigin = createOriginChecker({
  allowed: configuredOrigins,
  publicUrl: process.env.APP_PUBLIC_URL,
  allowLan: process.env.APP_ALLOW_LAN !== 'false',
});
app.use(
  cors((req, callback) => {
    const origin = req.header('origin');
    callback(null, { origin: isAllowedOrigin(origin, req.headers.host), credentials: true });
  }),
);

// Limitation des requêtes : par utilisateur connecté (empreinte du jeton), sinon par adresse IP.
const minutes = (n: number) => n * 60_000;
app.use('/api', createRateLimiter({ windowMs: minutes(5), max: Number(process.env.RATE_LIMIT_MAX || 1000) }));
const writeLimiter = createRateLimiter({
  windowMs: minutes(5),
  max: Number(process.env.RATE_LIMIT_WRITE_MAX || 300),
  key: (req) => 'w:' + rateLimitKey(req),
});
app.use('/api', (req, res, next) => (req.method === 'GET' || req.method === 'OPTIONS' ? next() : writeLimiter(req, res, next)));
app.use(
  '/api/qr/scan',
  createRateLimiter({
    windowMs: minutes(1),
    max: 15,
    key: (req) => 'qr:' + rateLimitKey(req),
    message: 'Trop de scans en peu de temps. Réessayez dans une minute.',
  }),
);
app.use(express.json({ limit: '2mb' }));

app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapi, { customSiteTitle: 'API R2 Pédagogie' }));
app.get('/api/openapi.json', (_req, res) => res.json(openapi));
// Tâches planifiées déclenchées de l'extérieur (Vercel Cron ou service de ping) : sur Vercel,
// les minuteries de server/index.ts n'existent pas. Protégé par CRON_SECRET.
app.get('/api/cron/tick', async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    res.status(401).json({ error: 'Accès réservé à la tâche planifiée.' });
    return;
  }
  const [{ detectPresumedAbsences, sendMonthlyTeacherAbsenceReports }, { autoRemindCampaigns }, { previousMonth }] = await Promise.all([
    import('./services/teacherAbsences.js'),
    import('./services/voeuxDept.js'),
    import('./teacherAbsenceReport.js'),
  ]);
  const settle = async (task: () => Promise<number>) => {
    try {
      return await task();
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  };
  res.json({
    absencesDetectees: await settle(() => detectPresumedAbsences()),
    synthesesMensuelles: await settle(() => sendMonthlyTeacherAbsenceReports(previousMonth(new Date()))),
    relancesVoeux: await settle(() => autoRemindCampaigns()),
  });
});
app.use('/api', apiRouter);

app.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    const status =
      typeof error === 'object' && error !== null && 'status' in error
        ? Number((error as { status: number }).status)
        : 500;
    const message =
      error instanceof Error ? error.message : 'Erreur serveur inattendue.';
    const details =
      typeof error === 'object' && error !== null && 'details' in error
        ? (error as { details?: unknown }).details
        : undefined;
    if (status >= 500) console.error(error);
    res.status(status).json({ error: message, ...(details ? { details } : {}) });
  },
);

const dist = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(dist, 'index.html'));
  });
}

export default app;
