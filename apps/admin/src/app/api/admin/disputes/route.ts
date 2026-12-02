// Buyer/seller disputes — the platform's support queue. Admins can move a
// dispute to resolved / refunded / rejected; every change is audited.
import { NextRequest } from 'next/server';
import { audit, requireAdminActor } from '@/lib/admin';
import { apiError, apiOk, internalError } from '@/lib/api';

const ACTIONS = new Set(['resolved', 'refunded', 'rejected', 'open']);

export async function GET(req: NextRequest) {
  const actor = await requireAdminActor();
  if ('error' in actor) return apiError(actor.status, 'forbidden', actor.error);

  const status = req.nextUrl.searchParams.get('status') ?? '';
  try {
    let query = actor.svc
      .from('disputes')
      .select(
        'id, reason, message, status, refund_kobo, reporter_phone, created_at, updated_at, seller_note, stores(name, slug), orders(order_code, total_kobo, customer_name)',
      )
      .order('created_at', { ascending: false })
      .limit(100);
    if (ACTIONS.has(status)) query = query.eq('status', status);

    const [{ data, error }, ...counts] = await Promise.all([
      query,
      ...['open', 'resolved', 'refunded', 'rejected'].map((s) =>
        actor.svc.from('disputes').select('id', { count: 'exact', head: true }).eq('status', s),
      ),
    ]);
    if (error) return apiError(500, 'query_failed', error.message);

    const statusCounts = {
      open: counts[0]?.count ?? 0,
      resolved: counts[1]?.count ?? 0,
      refunded: counts[2]?.count ?? 0,
      rejected: counts[3]?.count ?? 0,
    };
    return apiOk({ disputes: data ?? [], counts: statusCounts });
  } catch (err) {
    return internalError('admin-disputes', err);
  }
}

export async function POST(req: NextRequest) {
  const actor = await requireAdminActor();
  if ('error' in actor) return apiError(actor.status, 'forbidden', actor.error);

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return apiError(400, 'invalid_json', 'Request body must be JSON.');
  }

  const id = typeof body.id === 'string' ? body.id : '';
  const status = typeof body.status === 'string' ? body.status : '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return apiError(400, 'invalid_id', 'Invalid dispute.');
  if (!ACTIONS.has(status)) return apiError(422, 'invalid_status', 'Unknown dispute status.');

  try {
    const { data: existing } = await actor.svc
      .from('disputes')
      .select('id, order_id, store_id, refund_kobo')
      .eq('id', id)
      .maybeSingle();
    if (!existing) return apiError(404, 'not_found', 'Dispute not found.');

    const refundKobo = Number(body.refundKobo);
    const patch: Record<string, unknown> = { status, updated_at: new Date().toISOString() };
    if (status === 'refunded' && Number.isFinite(refundKobo) && refundKobo > 0) {
      patch.refund_kobo = Math.round(refundKobo);
    }
    if (status === 'open') patch.refund_kobo = 0;

    const { error } = await actor.svc.from('disputes').update(patch).eq('id', id);
    if (error) return apiError(500, 'update_failed', error.message);

    await audit(actor.email, `dispute_${status}`, { userId: null }, { disputeId: id, refundKobo: patch.refund_kobo ?? undefined });
    return apiOk({ updated: true, status });
  } catch (err) {
    return internalError('admin-disputes-post', err);
  }
}
