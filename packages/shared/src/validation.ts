// Input validation — used at every server boundary (backend skill #26).
import type { BusinessType, ListingType } from './types';

export function isValidPhone(phone: string): boolean {
  // International format only: optional '+', 7-15 digits, no leading zero
  // (rejects local formats like 08012345678 — must be +2348012345678).
  return /^\+?[1-9][0-9]{6,14}$/.test(phone);
}

/**
 * Turn the ways Nigerians type a number into the format isValidPhone accepts:
 * strips spaces, dashes, dots and brackets, then "0801..." and "234801..."
 * become "+234801...". Anything else is returned stripped, for the server to judge.
 */
export function normaliseNgPhone(raw: string): string {
  const p = String(raw ?? '').replace(/[\s\-.()]/g, '');
  if (/^0\d{10}$/.test(p)) return `+234${p.slice(1)}`;
  if (/^234\d{10}$/.test(p)) return `+${p}`;
  return p;
}

/** Most hashtags a listing keeps. */
export const MAX_HASHTAGS = 8;

/**
 * One hashtag in the form we store and link to: lowercase letters and digits
 * only ("#Ankara Bags" -> "ankarabags"), 2-30 characters. Returns '' when
 * nothing usable is left.
 */
export function normaliseHashtag(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const t = raw
    .normalize('NFKD')
    .replace(/\p{M}/gu, '') // drop accents (é -> e)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 30);
  return t.length >= 2 ? t : '';
}

/** Clean, de-duplicate and cap a list of hashtags from the browser or the AI. */
export function parseHashtags(input: unknown, max = MAX_HASHTAGS): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  for (const raw of input) {
    const t = normaliseHashtag(raw);
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length >= 2 && slug.length <= 80;
}

export function sanitizeText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLength);
}

export function parsePriceKobo(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || !Number.isInteger(n) || n < 0 || n > 1_000_000_000) {
    return null;
  }
  return n;
}

export function isBusinessType(v: unknown): v is BusinessType {
  return v === 'product' || v === 'service' || v === 'hybrid';
}

export function isListingType(v: unknown): v is ListingType {
  return v === 'product' || v === 'service' || v === 'digital' || v === 'course';
}

export function isStars(v: unknown): v is 1 | 2 | 3 | 4 | 5 {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5;
}

export interface CartLineInput {
  listingId: string;
  quantity: number;
}

/**
 * Merge duplicate cart lines by listingId (summing quantities, preserving
 * first-seen order). Consumers assume one line per listing — create-order and
 * POS both match DB rows against the id list, which used to break when the
 * same item appeared twice in a cart ("unknown_listing" on a valid cart).
 * Merged quantity per listing is capped at the same 999 max as a single line.
 */
export function coalesceCartLines(lines: CartLineInput[]): CartLineInput[] {
  const merged = new Map<string, CartLineInput>();
  for (const line of lines) {
    const existing = merged.get(line.listingId);
    if (existing) {
      existing.quantity = Math.min(999, existing.quantity + line.quantity);
    } else {
      merged.set(line.listingId, { listingId: line.listingId, quantity: line.quantity });
    }
  }
  return [...merged.values()];
}

export function parseCartLines(value: unknown): CartLineInput[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 50) return null;
  const lines: CartLineInput[] = [];
  for (const item of value) {
    if (
      typeof item !== 'object' || item === null ||
      typeof (item as Record<string, unknown>).listingId !== 'string' ||
      typeof (item as Record<string, unknown>).quantity !== 'number' ||
      !Number.isInteger((item as Record<string, unknown>).quantity) ||
      ((item as Record<string, unknown>).quantity as number) < 1 ||
      ((item as Record<string, unknown>).quantity as number) > 999
    ) {
      return null;
    }
    lines.push({
      listingId: (item as Record<string, unknown>).listingId as string,
      quantity: (item as Record<string, unknown>).quantity as number,
    });
  }
  return coalesceCartLines(lines);
}
