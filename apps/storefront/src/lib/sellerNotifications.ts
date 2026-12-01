// Seller notifications. A seller should hear about a new order or booking
// without refreshing the dashboard. Rows land in public.alerts addressed to the
// store owner (customer_id = stores.owner_id); the dashboard only reads alerts
// whose store_id is the seller's own store, so the buyer and seller inboxes
// stay separate even though they share a table and its RLS.
//
// This is best-effort on purpose: a notification must never cost a buyer their
// order or a slot, so failures are logged and swallowed.

import type { SupabaseClient } from '@supabase/supabase-js';
import { supabaseServiceOptional } from '@/lib/supabase';

export type SellerAlertKind = 'order_update' | 'booking_update';

export type SellerAlertInput = {
  storeId: string;
  kind: SellerAlertKind;
  title: string;
  body: string;
  href: string;
  /** The signed-in buyer, if any. Self-orders do not notify the seller. */
  buyerUserId?: string | null;
};

// alerts enforces these limits in the database; clip here so an unusually long
// listing title can never make the insert fail.
function clip(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

export async function notifySeller(sb: SupabaseClient, alert: SellerAlertInput): Promise<void> {
  try {
    // public.alerts grants select/update/delete to authenticated and defines no
    // INSERT policy — inserts are service-role (or SECURITY DEFINER) only. A
    // buyer's own client therefore cannot write the seller's row; the previous
    // version passed that client in and every notification was refused with
    // "permission denied" and swallowed. Fall back to the caller's client only
    // when the service key is absent, so local dev still logs, not crashes.
    const db = supabaseServiceOptional() ?? sb;
    const { data: store, error: storeErr } = await db
      .from('stores')
      .select('owner_id')
      .eq('id', alert.storeId)
      .maybeSingle();
    if (storeErr) throw storeErr;

    const ownerId = (store as { owner_id?: string } | null)?.owner_id;
    if (!ownerId) return;
    if (alert.buyerUserId && alert.buyerUserId === ownerId) return;

    const { error } = await db.from('alerts').insert({
      customer_id: ownerId,
      kind: alert.kind,
      title: clip(alert.title, 140),
      body: clip(alert.body, 400),
      href: clip(alert.href, 300),
      store_id: alert.storeId,
    });
    if (error) throw error;
  } catch (err) {
    console.warn('[seller-notify] could not record alert:', (err as Error).message);
  }
}
