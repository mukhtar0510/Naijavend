// Listing creation — authenticated seller, RLS scopes insert to their own store.
import { NextRequest } from 'next/server';
import { getSellerClient, getOwnStore } from '@/lib/auth';
import { revalidateStore } from '@/lib/revalidate';
import { apiError, apiOk, internalError } from '@/lib/api';
import { sanitizeText, parsePriceKobo, isListingType, STORE_CATEGORIES, parseHashtags, isDuplicateTitle, duplicateSimilarity, containment } from '@idevtenancy/shared';
import { recordFlag } from '@/lib/moderation';
import { isMissingColumn } from '@/lib/supabase';
import { recordEvent } from '@/lib/events';
import { effectivePlan } from '@/lib/plans';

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
  const storeId = sanitizeText(b.storeId, 40);
  const type = b.type;
  const title = sanitizeText(b.title, 160);
  const description = sanitizeText(b.description, 2000);
  const priceKobo = parsePriceKobo(b.priceKobo);

  // Listing photos: 0–5 https URLs (uploaded to the store-media bucket first).
  const rawImages = Array.isArray(b.imageUrls) ? b.imageUrls : [];
  const imageUrls = [...new Set(
    rawImages.filter((u): u is string => typeof u === 'string' && /^https:\/\//.test(u) && u.length <= 500)
  )].slice(0, 5);

  // Optional product video: exactly one https URL (must be video-like or store-media).
  let videoUrl: string | null = null;
  if (typeof b.videoUrl === 'string' && /^https:\/\//.test(b.videoUrl) && b.videoUrl.length <= 500) {
    const okVideo = /\.(mp4|webm|mov)(\?|$)/i.test(b.videoUrl) || b.videoUrl.includes('/store-media/');
    if (okVideo) videoUrl = b.videoUrl;
  }

  // Optional sale price + stock (products only). Validated here, stored in kobo.
  // Empty strings mean "not provided" — Number('') is 0, which would silently
  // save stock 0 ("Sold out") or a 0 compare-at price.
  const toOptionalNumber = (v: unknown): unknown =>
    typeof v === 'string' && v.trim() === '' ? null : v;
  const compareRaw = toOptionalNumber(b.compareAtKobo);
  const compareKobo = compareRaw == null ? null : Math.round(Number(compareRaw));
  const stockRaw = toOptionalNumber(b.stock);
  const stock = stockRaw == null ? null : Math.round(Number(stockRaw));

  // Wholesale/B2B terms (products only): a bulk price that applies once the
  // buyer orders at least the minimum quantity. Both or neither.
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

  if (!/^[0-9a-f-]{36}$/i.test(storeId)) return apiError(400, 'invalid_store', 'Invalid store.');
  if (!isListingType(type)) return apiError(422, 'invalid_type', 'Type must be product, service, digital or course.');
  if (title.length < 2) return apiError(422, 'invalid_title', 'Give the listing a title.');

  // Smart-search fields (migration 20261017): a product-level category and up
  // to 6 buyer-facing search tags. Both are whitelisted/length-capped here —
  // a model-written tag never reaches the DB unchecked.
  const rawCategory = sanitizeText(b.category, 40).toLowerCase();
  const category = (STORE_CATEGORIES as readonly string[]).includes(rawCategory) ? rawCategory : 'general';
  const tagList = parseHashtags(b.tags);
  if (priceKobo === null) return apiError(422, 'invalid_price', 'Enter a valid price.');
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
    // Ownership check (RLS also enforces this — belt and suspenders).
    const store = await getOwnStore<{ id: string; slug: string; plan: string | null; plan_expires_at?: string | null }>(sb, '*');
    if (!store || store.id !== storeId) return apiError(403, 'not_your_store', 'You can only add listings to your own store.');
    // Plan limit (the number shown on /pricing for each plan).
    const plan = effectivePlan(store);
    if (plan.limits.listings != null) {
      const { count: listingTotal } = await sb.from('listings').select('id', { count: 'exact', head: true }).eq('store_id', storeId);
      if ((listingTotal ?? 0) >= plan.limits.listings) {
        return apiError(403, 'plan_limit', `Your ${plan.name} plan allows ${plan.limits.listings} listings. Upgrade in Plan to add more.`);
      }
    }

    // Duplicate-listing screen — a seller pasting the same item twice makes
    // the search results and their own catalogue worse. FLAG it (and carry on):
    // the seller may deliberately have a colour/size variant.
    const { data: existingRows } = await sb.from('listings').select('id, title').eq('store_id', storeId).limit(500);
    const existing = (existingRows ?? []).map((r) => String(r.title));
    const duplicateMatch = isDuplicateTitle(title, existing)
      ? existing.find(
          (t) => duplicateSimilarity(title, t) >= 0.7 || containment(title, t) >= 0.8,
        ) ?? null
      : null;

    const insertPayload: Record<string, unknown> = {
      store_id: storeId,
      type,
      title,
      description,
      price_kobo: priceKobo,
      compare_at_kobo: type === 'product' ? compareKobo : null,
      stock: type === 'product' ? stock : null,
      wholesale_min_qty: type === 'product' ? wholesaleMinQty : null,
      wholesale_price_kobo: type === 'product' ? wholesalePriceKobo : null,
      is_bookable: type === 'service',
      // Digital listings start empty; the file is attached via /api/listings/digital-upload.
      ...(type === 'digital' ? { digital_file_path: null, digital_file_name: null, digital_file_size: null } : {}),
      ai_generated_description: b.aiDescription === true,
      category,
      tags: tagList,
      image_urls: imageUrls,
      video_url: videoUrl,
    };
    let { data: created, error } = await sb.from('listings').insert(insertPayload).select('id').maybeSingle();
    if (isMissingColumn(error)) {
      // Migration 20261017 has not been pushed yet — losing search tags is bad;
      // refusing to create a listing at all would be far worse.
      delete insertPayload.category;
      delete insertPayload.tags;
      ({ data: created, error } = await sb.from('listings').insert(insertPayload).select('id').maybeSingle());
    }
    if (error) throw error;

    if (duplicateMatch) {
      await recordFlag(sb, {
        storeId,
        kind: 'listing',
        refId: created?.id ?? null,
        labels: ['duplicate_listing'],
        excerpt: `${title} ↔ ${duplicateMatch}`,
      });
    }

    // New listing — refresh the store page, catalogue and marketplace caches now.
    revalidateStore(store.slug);

    await recordEvent('product_added', storeId);
    // "Published" = the store reaches 3 products (BUILD.md T10 definition).
    if ((existingRows?.length ?? 0) + 1 === 3) await recordEvent('store_published', storeId);
    return apiOk({ created: true, duplicateOf: duplicateMatch }, 201);
  } catch (err) {
    return internalError('listings-create', err);
  }
}
