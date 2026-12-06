import { randomUUID } from 'node:crypto';
import type { NotificationType } from '../../shared/types.js';
import { supabase } from '../supabase.js';
import { sendPushToUser } from './push.js';
import { activeDelegateIds } from './delegations.js';

export interface NotificationInput {
  type: NotificationType;
  titre: string;
  message: string;
  lien?: string;
}

export async function notifyUser(
  uid: string,
  input: NotificationInput,
  deterministicId?: string,
): Promise<void> {
  if (deterministicId) {
    const { data: existing } = await supabase
      .from('notifications')
      .select('id')
      .eq('user_id', uid)
      .eq('dedup_key', deterministicId)
      .maybeSingle();
    if (existing) return;

    await supabase.from('notifications').upsert(
      {
        id: `${uid}_${deterministicId}`,
        user_id: uid,
        dedup_key: deterministicId,
        type: input.type,
        titre: input.titre,
        message: input.message,
        lien: input.lien || null,
        read_at: null,
        created_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,dedup_key', ignoreDuplicates: true },
    );
    pushInBackground(uid, input, `${uid}_${deterministicId}`);
    return;
  }

  const id = randomUUID();
  await supabase.from('notifications').insert({
    id,
    user_id: uid,
    dedup_key: null,
    type: input.type,
    titre: input.titre,
    message: input.message,
    lien: input.lien || null,
    read_at: null,
    created_at: new Date().toISOString(),
  });
  pushInBackground(uid, input, id);
}

/** Notification du navigateur, sans jamais retarder ni faire échouer l'action métier. */
function pushInBackground(uid: string, input: NotificationInput, id: string): void {
  void sendPushToUser(uid, { id, titre: input.titre, message: input.message, lien: input.lien, type: input.type }).catch(() => undefined);
}

export async function notifyN1Department(
  departement: string,
  input: NotificationInput,
  deterministicPrefix?: string,
): Promise<void> {
  const { data: users } = await supabase
    .from('users')
    .select('id')
    .eq('profil', 'N1')
    .eq('departement', departement);

  // L'adjoint en vigueur reçoit aussi les alertes du chef de département.
  const recipients = [...new Set([...(users || []).map((row) => String(row.id)), ...(await activeDelegateIds(departement))])];
  if (!recipients.length) return;

  await Promise.all(
    recipients.map((id) =>
      notifyUser(
        id,
        input,
        deterministicPrefix ? `${deterministicPrefix}_${id}` : undefined,
      ),
    ),
  );
}

export async function notifyN2Faculty(
  faculte: string,
  input: NotificationInput,
  deterministicPrefix?: string,
): Promise<void> {
  const { data: users } = await supabase
    .from('users')
    .select('id')
    .eq('profil', 'N2')
    .eq('faculte', faculte);

  if (!users?.length) return;

  await Promise.all(
    users.map((row) =>
      notifyUser(
        String(row.id),
        input,
        deterministicPrefix ? `${deterministicPrefix}_${row.id}` : undefined,
      ),
    ),
  );
}
