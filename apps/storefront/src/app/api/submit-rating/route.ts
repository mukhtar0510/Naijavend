// submit-rating — anti-fake-review validation (blueprint §4): the phone must match a real
// paid order or a booking with this store. One rating per phone per store (DB constraint).
import { NextRequest } from 'next/server';
import { supabaseService } from '@/lib/supabase';
import { apiError, apiOk, internalError } from '@/lib/api';
import { rateLimit, clientIp } from '@/lib/ratelimit';
import { sanitizeText, isValidPhone, isStars, assessReview, duplicateSimilarity } from '@idevtenancy/shared';
import { recordFlag } from '@/lib/moderation';

export async function POST(req: NextRequest) {
  const rl = rateLimit(`submit-rating:${clientIp(req)}`, 6, 60_000);
  if (!rl.allowed) {
    return apiError(429, 'rate_limited', `Too many attempts. Try again in ${rl.retryAfterSeconds}s.`);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, 'invalid_json', 'Request body must be JSON.');
  }

  const b = body as Record<string, unknown>;
  const slug = sanitizeText(b.slug, 80);
  const customerPhone = sanitizeText(b.customerPhone, 16);
  const reference = sanitizeText(b.reference, 60);
  const comment = sanitizeText(b.comment, 1000);
  const stars = b.stars;

  if (!slug) return apiError(400, 'missing_store', 'Store is required.');
  if (!isStars(stars)) return apiError(422, 'invalid_stars', 'Choose a rating from 1 to 5 stars.');
  if (!isValidPhone(customerPhone)) return apiError(422, 'invalid_phone', 'Enter the phone number you used for your order or booking.');

  try {
    const sb = supabaseService();

    const { data: store, error: storeErr } = await sb.from('stores').select('id').eq('slug', slug).maybeSingle();
    if (storeErr) throw storeErr;
    if (!store) return apiError(404, 'store_not_found', 'That store does not exist.');

    // Verify the customer transacted with this store.
    let orderId: string | null = null;
    let bookingId: string | null = null;

    if (reference) {
      const { data: order, error: orderErr } = await sb
        .from('orders')
        .select('id, customer_phone, store_id, status, payment_status')
        .eq('payment_reference', reference)
        .maybeSingle();
      if (orderErr) throw orderErr;
      if (!order || order.store_id !== store.id) {
        return apiError(422, 'invalid_reference', 'That order reference doesn\'t match this store.');
      }
      // A reference is not proof of purchase on its own: the order must have
      // been paid (or fulfilled) before it unlocks a verified review.
      if (!['paid', 'fulfilled'].includes(order.status) && order.payment_status !== 'paid') {
        return apiError(422, 'order_not_paid', 'That order has not been paid yet, so it cannot be reviewed.');
      }
      const refDigits = String(order.customer_phone).replace(/[^0-9]/g, '').replace(/^0/, '234');
      const typedDigits = customerPhone.replace(/[^0-9]/g, '').replace(/^0/, '234');
      if (refDigits !== typedDigits) {
        return apiError(422, 'phone_mismatch', 'That order was placed with a different phone number.');
      }
      orderId = order.id;
    } else {
      // Digit-normalised match: the customer may type 08012345678 while the
      // order stored +2348012345678 (same rule the reference path uses).
      const buyerDigits = customerPhone.replace(/[^0-9]/g, '').replace(/^0/, '234').replace(/^234234/, '234');
      const { data: paidOrders, error: orderErr } = await sb
        .from('orders')
        .select('id, customer_phone')
        .eq('store_id', store.id)
        .in('status', ['paid', 'fulfilled'])
        .limit(500);
      if (orderErr) throw orderErr;
      const order = (paidOrders ?? []).find(
        (o) => String(o.customer_phone).replace(/[^0-9]/g, '').replace(/^0/, '234') === buyerDigits
      );

      const { data: bookings, error: bookingErr } = await sb
        .from('bookings')
        .select('id, customer_phone, listing_id, listings!inner(store_id)')
        .eq('listings.store_id', store.id)
        .limit(500);
      if (bookingErr) throw bookingErr;
      const booking = (bookings ?? []).find(
        (bk) => String(bk.customer_phone).replace(/[^0-9]/g, '').replace(/^0/, '234') === buyerDigits
      );

      if (order) orderId = order.id;
      else if (booking) bookingId = booking.id;
      else {
        return apiError(
          422,
          'no_transaction',
          'We couldn\'t find an order or booking with this phone number for this store. Only customers can review.'
        );
      }
    }

    const { data: inserted, error: insertErr } = await sb.from('store_ratings').insert({
      store_id: store.id,
      customer_phone: customerPhone,
      order_id: orderId,
      booking_id: bookingId,
      stars,
      comment,
    }).select('id').maybeSingle();
    if (insertErr) {
      if (String(insertErr.message).includes('ratings_unique_per_customer')) {
        return apiError(409, 'already_reviewed', 'You\'ve already reviewed this store.');
      }
      throw insertErr;
    }

    // Content-shaped review checks (offline, packages/shared/fraud.ts): the
    // verified-purchase rule above already blocks fake *buyers* from reviewing,
    // and this catches ads, links, filler and copy-pastes. A match RECORDS a
    // flag for review — the review itself stays visible, it is not censored.
    const verdict = assessReview(comment, stars);
    if (verdict.flagged) {
      const { data: duplicate } = await sb
        .from('store_ratings')
        .select('id, comment')
        .eq('store_id', store.id)
        .neq('id', inserted?.id ?? '')
        .order('created_at', { ascending: false })
        .limit(200);
      const copy = (duplicate ?? []).find((r) => duplicateSimilarity(comment, String(r.comment)) >= 0.9);
      const labels = copy ? [...verdict.labels, 'near_duplicate_review'] : verdict.labels;
      await recordFlag(sb, {
        storeId: store.id,
        kind: 'review',
        refId: inserted?.id ?? null,
        labels,
        excerpt: comment,
      });
    }

    // Rankings refresh automatically via the DB trigger on store_ratings.

    return apiOk({ submitted: true }, 201);
  } catch (err) {
    return internalError('submit-rating', err);
  }
}
