// Store expenses — money the seller spent (stock, transport, rent…). Used by the
// profit report on /dashboard/expenses. RLS limits every row to the signed-in
// store owner, and the store id is always taken from their own store.
import { NextRequest } from 'next/server';
import { getSellerClient, getOwnStore } from '@/lib/auth';
import { apiError, apiOk, internalError } from '@/lib/api';
import { rateLimit, clientIp } from '@/lib/ratelimit';
import { sanitizeText } from '@idevtenancy/shared';

const CATEGORIES = new Set(['stock', 'transport', 'rent', 'data', 'salary', 'marketing', 'other']);

export async function POST(req: NextRequest) {
  const rl = rateLimit(`expenses:${clientIp(req)}`, 30, 60_000);
  if (!rl.allowed) return apiError(429, 'rate_limited', `Slow down. Try again in ${rl.retryAfterSeconds}s.`);

  const sb = await getSellerClient();
  if (!sb) return apiError(401, 'unauthenticated', 'Sign in first.');
  const store = await getOwnStore<{ id: string }>(sb, 'id');
  if (!store) return apiError(404, 'no_store', 'Create your store first.');

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return apiError(400, 'invalid_json', 'Request body must be JSON.');
  }

  const title = sanitizeText(body.title, 160);
  if (title.length < 1) return apiError(422, 'invalid_title', 'What did you spend on?');

  const category = typeof body.category === 'string' && CATEGORIES.has(body.category) ? body.category : 'other';
  const amountKobo = Math.round(Number(body.amountNaira) * 100);
  if (!Number.isFinite(amountKobo) || amountKobo <= 0 || amountKobo > 100000000000) {
    return apiError(422, 'invalid_amount', 'Enter the amount you spent.');
  }

  const spentOnRaw = typeof body.spentOn === 'string' ? body.spentOn : '';
  const spentOn = /^\d{4}-\d{2}-\d{2}$/.test(spentOnRaw) ? spentOnRaw : new Date().toISOString().slice(0, 10);
  const note = sanitizeText(body.note, 500) || null;

  try {
    const { data, error } = await sb
      .from('store_expenses')
      .insert({ store_id: (store as { id: string }).id, title, category, amount_kobo: amountKobo, spent_on: spentOn, note })
      .select('id')
      .maybeSingle();
    if (error) return internalError('expenses-create', error);
    return apiOk({ id: data?.id ?? null }, 201);
  } catch (err) {
    return internalError('expenses-post', err);
  }
}

export async function DELETE(req: NextRequest) {
  const sb = await getSellerClient();
  if (!sb) return apiError(401, 'unauthenticated', 'Sign in first.');
  const id = req.nextUrl.searchParams.get('id') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return apiError(400, 'invalid_id', 'Invalid expense.');

  try {
    const { error } = await sb.from('store_expenses').delete().eq('id', id);
    if (error) return internalError('expenses-delete', error);
    return apiOk({ deleted: true });
  } catch (err) {
    return internalError('expenses-delete-outer', err);
  }
}
