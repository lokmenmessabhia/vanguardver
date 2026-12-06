import type { IncomingMessage, ServerResponse } from 'node:http';
import app from '../server/app.js';
import { flushBackground } from '../server/background.js';

/**
 * Fonction Vercel : toute requête /api/* (réécrite par vercel.json) est traitée par l'application
 * Express. La réponse n'est terminée qu'après les tâches de fond (e-mails), sinon Vercel les gèlerait.
 */
export default function handler(req: IncomingMessage, res: ServerResponse) {
  const end = res.end.bind(res) as (...args: unknown[]) => ServerResponse;
  (res as unknown as { end: (...args: unknown[]) => ServerResponse }).end = (...args: unknown[]) => {
    void flushBackground().then(() => end(...args));
    return res;
  };
  return app(req as never, res as never);
}
