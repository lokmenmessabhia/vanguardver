/**
 * Tâches lancées sans attendre la réponse (e-mails…). Sur un serveur Node classique elles se
 * terminent seules ; sur Vercel (fonction serverless), la fonction est gelée dès la réponse envoyée :
 * api/index.ts attend donc ces tâches avant de terminer la réponse.
 */
const pending = new Set<Promise<unknown>>();

export function runInBackground(task: Promise<unknown>): void {
  const tracked = task.catch(() => undefined).finally(() => pending.delete(tracked));
  pending.add(tracked);
}

/** Attend les tâches en cours (au plus `timeoutMs`). */
export async function flushBackground(timeoutMs = 8000): Promise<void> {
  if (!pending.size) return;
  await Promise.race([Promise.allSettled([...pending]), new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
}
