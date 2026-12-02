// Platform orders — every store's orders, filterable, for support and finance.
import { NextRequest } from 'next/server';
import { requireAdminActor } from '@/lib/admin';
import { apiError, apiOk, internalError } from '@/lib/api';

const STATUSES = new Set(['pending', 'paid', 'fulfilled', 'cancelled']);

export async function GET(req: NextRequest) {
  const actor = await requireAdminActor();
  if ('error' in actor) return apiError(actor.status, 'forbidden', actor.error);

  const status = req.nextUrl.searchParams.get('status') ?? '';
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 80);

  try {
    let query = actor.svc
      .from('orders')
      .select(
        'id, order_code, created_at, status, payment_status, payment_method, delivery_method, delivery_zone, total_kobo, customer_name, customer_phone, stores(name, slug), order_items(quantity, unit_price_kobo, listings(title))',
        { count: 'exact' },
      )
      .order('created_at', { ascending: false })
      .limit(100);

    if (STATUSES.has(status)) query = query.eq('status', status);
    if (q) {
      const safe = q.replace(/[%,()]/g, '');
      query = query.or(`order_code.ilike.%${safe}%,customer_phone.ilike.%${safe}%,customer_name.ilike.%${safe}%`);
    }

    const { data, error, count } = await query;
    if (error) return apiError(500, 'query_failed', error.message);

    const rows = (data ?? []) as unknown as Array<Record<string, unknown> & { order_items: Array<{ quantity: number; unit_price_kobo: number; listings: { title: string } | null }> }>;
    const orders = rows.map(({ order_items, ...rest }) => ({
      ...rest,
      items: (order_items ?? []).map((i) => ({ title: i.listings?.title ?? 'Item', quantity: i.quantity, unitPriceKobo: i.unit_price_kobo })),
    }));
    return apiOk({ orders, count: count ?? orders.length });
  } catch (err) {
    return internalError('admin-orders', err);
  }
}
