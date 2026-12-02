// Landmark delivery zones (owner request, 21 Nov 2026): sellers can deliver to
// campuses and big landmarks (Unilorin, KWASU, TAU, Kwara Mall…) at their own
// fee, and create discount codes that only work for one zone.
//
// Stored inside stores.delivery_options as
//   { …pickup/rider/courier…, zones: { [landmarkId]: { enabled, fee_kobo } } }
// Orders that use a zone have delivery_method = 'zone' and delivery_zone = id.
// Server-only rules (fee and zone-limited codes) are enforced in create-order.

import { LANDMARKS, type Landmark } from './landmarks';

export const ZONE_LANDMARKS: readonly Landmark[] = LANDMARKS.filter((l) => l.deliveryZone);
const ZONE_IDS = new Set(ZONE_LANDMARKS.map((l) => l.id));

export type ZoneMap = Record<string, { enabled: boolean; fee_kobo: number }>;

// Sellers may also draw their own zones ("Tanke", "GRA", "Airport road").
// Their ids are namespaced so they can never collide with a landmark id; the
// fee still lives in the same zones map, and the human label lives beside it in
// zone_labels.
export const CUSTOM_ZONE_RE = /^c_[a-z0-9]{2,20}$/;
export type CustomZone = { id: string; label: string; fee_kobo: number; enabled: boolean };

export function isZoneId(id: unknown): id is string {
  return typeof id === 'string' && (ZONE_IDS.has(id) || CUSTOM_ZONE_RE.test(id));
}

export function zoneLabel(id: string | null | undefined, deliveryOptions?: unknown): string {
  const l = ZONE_LANDMARKS.find((z) => z.id === id);
  if (l) return `${l.short ?? l.name}${l.place && l.place !== 'Ilorin' ? `, ${l.place}` : ''}`;
  const custom = customZonesOf(deliveryOptions).find((z) => z.id === id);
  return custom?.label ?? '';
}

/** Seller-drawn zones, in saved order, with their labels. */
export function customZonesOf(deliveryOptions: unknown): CustomZone[] {
  const rawLabels = (deliveryOptions as { zone_labels?: unknown } | null)?.zone_labels;
  if (!rawLabels || typeof rawLabels !== 'object') return [];
  const fees = zonesOf(deliveryOptions);
  const out: CustomZone[] = [];
  for (const [id, value] of Object.entries(rawLabels as Record<string, unknown>)) {
    if (!CUSTOM_ZONE_RE.test(id)) continue;
    const label = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
    if (!label) continue;
    out.push({ id, label, fee_kobo: fees[id]?.fee_kobo ?? 0, enabled: fees[id]?.enabled ?? false });
  }
  return out;
}

/** Read the zone map out of a store's delivery_options (tolerates legacy shapes). */
export function zonesOf(deliveryOptions: unknown): ZoneMap {
  const raw = (deliveryOptions as { zones?: unknown } | null)?.zones;
  if (!raw || typeof raw !== 'object') return {};
  const out: ZoneMap = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!isZoneId(id) || !v || typeof v !== 'object') continue;
    const o = v as Record<string, unknown>;
    const fee = Number(o.fee_kobo);
    out[id] = {
      enabled: o.enabled === true,
      fee_kobo: Number.isFinite(fee) ? Math.min(100_000_000, Math.max(0, Math.round(fee))) : 0,
    };
  }
  return out;
}

/** Enabled zones for buyers, in landmark order. */
export function enabledZones(deliveryOptions: unknown): Array<{ id: string; label: string; feeKobo: number }> {
  const z = zonesOf(deliveryOptions);
  const landmarkZones = ZONE_LANDMARKS.filter((l) => z[l.id]?.enabled).map((l) => ({
    id: l.id,
    label: zoneLabel(l.id),
    feeKobo: z[l.id].fee_kobo,
  }));
  const customZones = customZonesOf(deliveryOptions)
    .filter((c) => c.enabled)
    .map((c) => ({ id: c.id, label: c.label, feeKobo: c.fee_kobo }));
  return [...landmarkZones, ...customZones];
}
