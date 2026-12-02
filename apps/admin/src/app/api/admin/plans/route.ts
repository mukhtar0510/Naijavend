// Subscriptions: who is on which plan, what is expiring, and the bank-transfer
// plan payments waiting for the owner to confirm the money arrived.
import { NextRequest } from 'next/server';
import { audit, requireAdminActor } from '@/lib/admin';
import { apiError, apiOk, internalError } from '@/lib/api';

const PLANS = ['free', 'growth', 'plus', 'pro'] as const;

function addMonths(from: Date, months: number): string {
  const d = new Date(from.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d.toISOString();
}

export async function GET() {
  const actor = await requireAdminActor();
  if ('error' in actor) return apiError(actor.status, 'forbidden', actor.error);

  try {
    const [{ data: stores, error: sErr }, { data: payments, error: pErr }] = await Promise.all([
      actor.svc.from('stores').select('id, name, slug, plan, plan_expires_at, created_at').order('created_at', { ascending: false }).limit(2000),
      actor.svc
        .from('plan_payments')
        .select('id, store_id, plan, months, amount_kobo, reference, status, method, proof_url, note, created_at, stores(name, slug)')
        .in('status', ['pending', 'awaiting_confirmation'])
        .order('created_at', { ascending: true })
        .limit(200),
    ]);
    if (sErr) return apiError(500, 'query_failed', sErr.message);
    if (pErr) return apiError(500, 'query_failed', pErr.message);

    const rows = (stores ?? []) as Array<{ plan: string | null; plan_expires_at: string | null }>;
    const now = Date.now();
    const week = now + 7 * 86400_000;
    const counts = Object.fromEntries(PLANS.map((p) => [p, 0])) as Record<string, number>;
    let expiringSoon = 0;
    let expiredPaid = 0;
    for (const s of rows) {
      const plan = (s.plan ?? 'free') as string;
      counts[plan] = (counts[plan] ?? 0) + 1;
      if (plan !== 'free' && s.plan_expires_at) {
        const t = new Date(s.plan_expires_at).getTime();
        if (t > now && t <= week) expiringSoon += 1;
        if (t <= now) expiredPaid += 1;
      }
    }

    return apiOk({
      counts,
      total: rows.length,
      expiringSoon,
      expiredPaid,
      payments: payments ?? [],
    });
  } catch (err) {
    return internalError('admin-plans', err);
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
  const action = typeof body.action === 'string' ? body.action : '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return apiError(400, 'invalid_id', 'Invalid purchase.');
  if (action !== 'confirm' && action !== 'reject') return apiError(422, 'invalid_action', 'Unknown action.');

  try {
    const { data: pay } = await actor.svc
      .from('plan_payments')
      .select('id, store_id, plan, months, status, reference, amount_kobo')
      .eq('id', id)
      .maybeSingle();
    if (!pay) return apiError(404, 'not_found', 'Purchase not found.');
    if (!['pending', 'awaiting_confirmation'].includes(pay.status)) {
      return apiError(409, 'closed', `That purchase is already ${pay.status}.`);
    }

    if (action === 'reject') {
      const note = typeof body.note === 'string' ? body.note.slice(0, 200) : 'Payment not received';
      const { error } = await actor.svc
        .from('plan_payments')
        .update({ status: 'rejected', note, confirmed_by: actor.email, confirmed_at: new Date().toISOString() })
        .eq('id', id);
      if (error) return apiError(500, 'update_failed', error.message);
      await audit(actor.email, 'plan_payment_rejected', undefined, { id, reference: pay.reference, note });
      return apiOk({ updated: true });
    }

    const { data: store } = await actor.svc
      .from('stores')
      .select('id, plan, plan_expires_at')
      .eq('id', pay.store_id)
      .maybeSingle();
    if (!store) return apiError(404, 'no_store', 'Store not found.');

    // Extend from the current expiry when it is still in the future, otherwise
    // start from today — never shorten a plan by paying early.
    const current = store.plan_expires_at ? new Date(store.plan_expires_at).getTime() : 0;
    const base = current > Date.now() ? new Date(current) : new Date();
    const expires = addMonths(base, Math.max(1, Number(pay.months) || 1));

    const { error: sErr } = await actor.svc
      .from('stores')
      .update({ plan: pay.plan, plan_expires_at: expires })
      .eq('id', pay.store_id);
    if (sErr) return apiError(500, 'update_failed', sErr.message);

    const { error: pErr } = await actor.svc
      .from('plan_payments')
      .update({ status: 'paid', confirmed_by: actor.email, confirmed_at: new Date().toISOString() })
      .eq('id', id);
    if (pErr) return apiError(500, 'update_failed', pErr.message);

    await audit(actor.email, 'plan_activated', undefined, {
      id,
      reference: pay.reference,
      storeId: pay.store_id,
      plan: pay.plan,
      months: pay.months,
      expires,
    });
    return apiOk({ updated: true, expires });
  } catch (err) {
    return internalError('admin-plans-post', err);
  }
}
