// Listing update — authenticated seller, RLS scopes the update to their own
// store (listings_owner_all). Mirrors the create route's validation so edits
// can never put a listing into a state that creation would have rejected.
// Note: `type` is intentionally NOT editable after creation — products have
// orders, services have bookings; changing the type would orphan them.
import { NextRequest } from 'next/server';
import { getSellerClient, getOwnStore } from '@/lib/auth';
import { revalidateStore } from '@/lib/revalidate';
import { apiError, apiOk, internalError } from '@/lib/api';
import { sanitizeText, parsePriceKobo, STORE_CATEGORIES, parseHashtags, isDuplicateTitle, duplicateSimilarity, containment } from '@idevtenancy/shared';
import { recordFlag } from '@/lib/moderation';
import { isMissingColumn } from '@/lib/supabase';
import { recordEvent } from '@/lib/events';

export async function POST(req: NextRequest) {
  const sb = await getSellerClient();
  if (!sb) return apiError(401, 'unauthenticated', 'Sign in first.');

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, 'invalid_json', 'Request body must be JSON.');
  }
  const b = body as Record<string, unknown>;

  const listingId = typeof b.listingId === 'string' ? b.listingId : '';
  if (!/^[0-9a-f-]{36}$/i.test(listingId)) return apiError(400, 'invalid_listing', 'Invalid listing.');

  const title = sanitizeText(b.title, 160);
  const description = sanitizeText(b.description, 2000);
  const priceKobo = parsePriceKobo(b.priceKobo);

  const rawImages = Array.isArray(b.imageUrls) ? b.imageUrls : [];
  const imageUrls = [...new Set(
    rawImages.filter((u): u is string => typeof u === 'string' && /^https:\/\//.test(u) && u.length <= 500)
  )].slice(0, 5);

  let videoUrl: string | null = null;
  if (typeof b.videoUrl === 'string' && /^https:\/\//.test(b.videoUrl) && b.videoUrl.length <= 500) {
    const okVideo = /\.(mp4|webm|mov)(\?|$)/i.test(b.videoUrl) || b.videoUrl.includes('/store-media/');
    if (okVideo) videoUrl = b.videoUrl;
  }
  if (b.videoUrl === null) videoUrl = null;
  // Only touch video_url when the client sent the field: an edit that leaves
  // it out must not silently delete the listing's video.
  const videoPatch = 'videoUrl' in b ? { video_url: videoUrl } : {};

  // Empty strings mean "not provided" — Number('') is 0, which would
  // silently save stock 0 ("Sold out") or a 0 compare-at price.
  const toOptionalNumber = (v: unknown): unknown =>
    typeof v === 'string' && v.trim() === '' ? null : v;
  const compareRaw = toOptionalNumber(b.compareAtKobo);
  const compareKobo = compareRaw == null ? null : Math.round(Number(compareRaw));
  const stockRaw = toOptionalNumber(b.stock);
  const stock = stockRaw == null ? null : Math.round(Number(stockRaw));
  const wsQtyRaw = toOptionalNumber(b.wholesaleMinQty);
  const wsPriceRaw = toOptionalNumber(b.wholesalePriceKobo);
  const wholesaleMinQty = wsQtyRaw == null ? null : Math.round(Number(wsQtyRaw));
  const wholesalePriceKobo = wsPriceRaw == null ? null : Math.round(Number(wsPriceRaw));
  if ((wholesaleMinQty == null) !== (wholesalePriceKobo == null)) {
    return apiError(422, 'invalid_wholesale', 'Set both the wholesale minimum quantity and its price.');
  }
  if (wholesaleMinQty != null && (!Number.isFinite(wholesaleMinQty) || wholesaleMinQty < 2 || wholesaleMinQty > 100000)) {
    return apiError(422, 'invalid_wholesale_qty', 'Wholesale starts at 2 units or more.');
  }
  if (wholesalePriceKobo != null && (!Number.isFinite(wholesalePriceKobo) || wholesalePriceKobo <= 0)) {
    return apiError(422, 'invalid_wholesale_price', 'Enter the wholesale price per unit.');
  }

  if (title.length < 2) return apiError(422, 'invalid_title', 'Give the listing a title.');
  if (priceKobo === null) return apiError(422, 'invalid_price', 'Enter a valid price.');

  // Smart-search fields: omitted keys leave the stored values alone, an invalid
  // category never overwrites a valid one, and an empty array clears the tags.
  const rawCategory = typeof b.category === 'string' ? sanitizeText(b.category, 40).toLowerCase() : '';
  const searchPatch: { category?: string; tags?: string[] } = {};
  if (rawCategory && (STORE_CATEGORIES as readonly string[]).includes(rawCategory)) searchPatch.category = rawCategory;
  if (Array.isArray(b.tags)) {
    searchPatch.tags = parseHashtags(b.tags);
  }
  if (compareKobo !== null && (!Number.isFinite(compareKobo) || compareKobo < 0)) {
    return apiError(422, 'invalid_compare_at', 'Compare-at price must be a positive number.');
  }
  if (compareKobo !== null && compareKobo <= priceKobo) {
    return apiError(422, 'compare_not_higher', 'Compare-at price must be higher than the price to show a sale.');
  }
  if (stock !== null && (!Number.isFinite(stock) || stock < 0)) {
    return apiError(422, 'invalid_stock', 'Stock must be zero or more.');
  }

  try {
    const store = await getOwnStore<{ id: string; slug: string }>(sb, 'id, slug');
    if (!store) return apiError(403, 'not_your_store', 'You can only edit listings in your own store.');

    // The listing's type decides whether compare-at/stock apply (products only).
    // RLS + the .eq('store_id') below guarantee this read is own-store only.
    const { data: existing, error: fetchError } = await sb
      .from('listings')
      .select('id, type, title')
      .eq('id', listingId)
      .eq('store_id', store.id)
      .maybeSingle();
    if (fetchError) throw fetchError;
    if (!existing) return apiError(404, 'not_found', 'That listing could not be found in your store.');
    const isProduct = (existing as { type: string }).type === 'product';

    const { data: updated, error } = await sb
      .from('listings')
      .update({
        title,
        description,
        price_kobo: priceKobo,
        compare_at_kobo: isProduct ? compareKobo : null,
        stock: isProduct ? stock : null,
        wholesale_min_qty: isProduct ? wholesaleMinQty : null,
        wholesale_price_kobo: isProduct ? wholesalePriceKobo : null,
        ai_generated_description: b.aiDescription === true,
        image_urls: imageUrls,
        ...videoPatch,
        ...searchPatch,
        updated_at: new Date().toISOString(),
      })
      .eq('id', listingId)
      .eq('store_id', store.id) // belt-and-suspenders alongside RLS
      .select('id')
      .maybeSingle();
    let updateError = error;
    let saved = updated;

    if (isMissingColumn(updateError) && Object.keys(searchPatch).length > 0) {
      // Migration 20261017 not pushed yet: save the edit the seller already made
      // rather than throwing away their changes over a pending migration.
      const retry = await sb
        .from('listings')
        .update({
          title,
          description,
          price_kobo: priceKobo,
          compare_at_kobo: isProduct ? compareKobo : null,
          stock: isProduct ? stock : null,
          wholesale_min_qty: isProduct ? wholesaleMinQty : null,
          wholesale_price_kobo: isProduct ? wholesalePriceKobo : null,
          ai_generated_description: b.aiDescription === true,
          image_urls: imageUrls,
          ...videoPatch,
          updated_at: new Date().toISOString(),
        })
        .eq('id', listingId)
        .eq('store_id', store.id)
        .select('id')
        .maybeSingle();
      saved = retry.data;
      updateError = retry.error;
    }
    const errorOut = updateError;

    if (errorOut) throw errorOut;
    if (!saved) return apiError(404, 'not_found', 'That listing could not be found in your store.');

    // Renaming a listing onto one it already owns (id excluded) is a duplicate.
    const oldTitle = String((existing as { title?: string }).title ?? '');
    let duplicateOf: string | null = null;
    if (!isDuplicateTitle(title, [oldTitle])) {
      const { data: siblings } = await sb
        .from('listings')
        .select('title')
        .eq('store_id', store.id)
        .neq('id', listingId)
        .limit(500);
      const titles = (siblings ?? []).map((r) => String(r.title));
      duplicateOf = isDuplicateTitle(title, titles)
        ? titles.find((t) => duplicateSimilarity(title, t) >= 0.7 || containment(title, t) >= 0.8) ?? null
        : null;
      if (duplicateOf) {
        await recordFlag(sb, {
          storeId: store.id,
          kind: 'listing',
          refId: listingId,
          labels: ['duplicate_listing'],
          excerpt: `${title} ↔ ${duplicateOf}`,
        });
      }
    }

    revalidateStore(store.slug);
    if (stock !== null) await recordEvent('stock_updated', store.id);
    return apiOk({ updated: true, duplicateOf });
  } catch (err) {
    return internalError('listings-update', err);
  }
}
