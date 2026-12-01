// Seller notification inbox — mark-as-read for the signed-in store owner.
// Rows are written by create-order / create-booking (lib/sellerNotifications)
// and addressed to stores.owner_id; the alerts RLS policy already scopes reads
// and updates to auth.uid(), and the store_id filter keeps this to this store.
import { NextRequest } from 'next/server';
import { getSellerClient, getOwnStore } from '@/lib/auth';
import { apiError, apiOk, internalError } from '@/lib/api';
import { rateLimit, clientIp } from '@/lib/ratelimit';

/** GET — unread count for the nav badge. */
export async function GET() {
  const sb = await getSellerClient();
  if (!sb) return apiError(401, 'unauthenticated', 'Sign in to your seller dashboard first.');

  try {
    const store = await getOwnStore<{ id: string }>(sb, 'id');
    if (!store) return apiOk({ unread: 0 });

    const { count, error } = await sb
      .from('alerts')
      .select('id', { count: 'exact', head: true })
      .is('read_at', null)
      .eq('store_id', store.id);
    if (error) throw error;
    return apiOk({ unread: count ?? 0 });
  } catch (err) {
    return internalError('seller-notifications/count', err);
  }
}

/** POST { ids?: string[], all?: true } — mark this store's notifications read. */
export async function POST(req: NextRequest) {
  const rl = rateLimit(`seller-notifications:${clientIp(req)}`, 60, 60_000);
  if (!rl.allowed) return apiError(429, 'rate_limited', 'Too many requests — try again shortly.');

  const sb = await getSellerClient();
  if (!sb) return apiError(401, 'unauthenticated', 'Sign in to your seller dashboard first.');

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const b = (body ?? {}) as Record<string, unknown>;
  const all = b.all === true;
  const ids = Array.isArray(b.ids)
    ? b.ids.filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)).slice(0, 50)
    : [];
  if (!all && ids.length === 0) return apiError(400, 'no_targets', 'Nothing to mark as read.');

  try {
    const store = await getOwnStore<{ id: string }>(sb, 'id');
    if (!store) return apiError(404, 'no_store', 'No store is linked to this account.');

    let query = sb
      .from('alerts')
      .update({ read_at: new Date().toISOString() })
      .is('read_at', null)
      .eq('store_id', store.id);
    query = all ? query : query.in('id', ids);
    const { error } = await query;
    if (error) throw error;
    return apiOk({ ok: true });
  } catch (err) {
    return internalError('seller-notifications/read', err);
  }
}
