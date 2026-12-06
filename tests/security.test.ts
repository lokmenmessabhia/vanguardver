import assert from 'node:assert/strict';
import test from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import { buildContentSecurityPolicy, createOriginChecker, createRateLimiter, rateLimitKey, securityHeaders } from '../server/security.js';

function fakeRes() {
  const headers = new Map<string, string>();
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    setHeader(name: string, value: string) {
      headers.set(name.toLowerCase(), value);
    },
    removeHeader(name: string) {
      headers.delete(name.toLowerCase());
    },
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: unknown) {
      res.body = body;
      return res;
    },
  };
  return { res: res as unknown as Response & { statusCode: number; body: unknown }, headers };
}

const req = (over: Partial<Request> = {}) => ({ headers: {}, ip: '10.0.0.1', secure: false, ...over }) as Request;

test('sécurité : en-têtes CSP, anti-clickjacking et nosniff posés sur chaque réponse', () => {
  const { res, headers } = fakeRes();
  let called = false;
  securityHeaders({ hsts: true })(req(), res, (() => (called = true)) as NextFunction);
  assert.ok(called);
  assert.equal(headers.get('x-frame-options'), 'DENY');
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  assert.match(headers.get('content-security-policy') || '', /frame-ancestors 'none'/);
  assert.equal(headers.has('strict-transport-security'), false, 'pas de HSTS en HTTP');
  const https = fakeRes();
  securityHeaders({ hsts: true })(req({ headers: { 'x-forwarded-proto': 'https' } }), https.res, (() => undefined) as NextFunction);
  assert.ok(https.headers.has('strict-transport-security'));
});

test('sécurité : la CSP n’autorise aucun script externe et ouvre Supabase en connexion', () => {
  const csp = buildContentSecurityPolicy(['https://abc.supabase.co', 'wss://abc.supabase.co']);
  assert.match(csp, /script-src 'self'(;|$)/);
  assert.match(csp, /connect-src 'self' https:\/\/abc\.supabase\.co wss:\/\/abc\.supabase\.co/);
  assert.match(csp, /object-src 'none'/);
});

test('sécurité : au-delà du quota, réponse 429 avec Retry-After, puis remise à zéro après la fenêtre', () => {
  let t = 0;
  const limiter = createRateLimiter({ windowMs: 1000, max: 3, now: () => t });
  const call = (r: Request) => {
    const { res, headers } = fakeRes();
    let passed = false;
    limiter(r, res, (() => (passed = true)) as NextFunction);
    return { passed, status: res.statusCode, headers };
  };
  const a = req({ ip: '10.0.0.1' });
  assert.ok(call(a).passed && call(a).passed && call(a).passed);
  const blocked = call(a);
  assert.equal(blocked.passed, false);
  assert.equal(blocked.status, 429);
  assert.ok(blocked.headers.has('retry-after'));
  assert.ok(call(req({ ip: '10.0.0.2' })).passed, 'une autre adresse a son propre quota');
  t = 1001;
  assert.ok(call(a).passed, 'nouvelle fenêtre');
});

test('sécurité : un utilisateur connecté est compté sur son jeton, pas sur l’IP partagée de l’amphi', () => {
  const tokenA = { headers: { authorization: 'Bearer ' + 'a'.repeat(40) }, ip: '10.0.0.9' } as Request;
  const tokenB = { headers: { authorization: 'Bearer ' + 'b'.repeat(40) }, ip: '10.0.0.9' } as Request;
  assert.notEqual(rateLimitKey(tokenA), rateLimitKey(tokenB));
  assert.ok(!rateLimitKey(tokenA).includes('aaaa'), 'le jeton n’est jamais gardé en clair');
  assert.equal(rateLimitKey({ headers: {}, ip: '10.0.0.9' } as Request), 'ip:10.0.0.9');
});

test('sécurité : CORS refuse un site inconnu même quand APP_ORIGIN est vide', () => {
  const check = createOriginChecker({ allowed: [], publicUrl: 'https://pui.univ-annaba.dz/app' });
  assert.equal(check('https://evil.example'), false);
  assert.equal(check('https://pui.univ-annaba.dz'), true);
  assert.equal(check('http://192.168.1.20:5173'), true);
  assert.equal(check('http://localhost:5173'), true);
  assert.equal(check('https://pui.example.org', 'pui.example.org'), true, 'le site lui-même');
  assert.equal(check(undefined), true, 'requête sans origine (même site ou hors navigateur)');
  assert.equal(check('not a url'), false);
  const prod = createOriginChecker({ allowed: ['https://pui.univ-annaba.dz'], allowLan: false });
  assert.equal(prod('http://192.168.1.20:5173'), false);
  assert.equal(prod('https://pui.univ-annaba.dz/'), true);
});
