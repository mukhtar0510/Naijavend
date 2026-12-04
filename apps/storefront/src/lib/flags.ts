// Feature flags — one place to switch product surfaces on and off without
// deleting code. Every flag defaults to OFF, so a production deploy never
// exposes a half-finished surface just because the code shipped.
//
// Enable locally by exporting NEXT_PUBLIC_FLAG_<NAME>=on (see .env.example).
// NEXT_PUBLIC_ prefix so client components and server components read the same
// value at build time.

function flag(name: string, fallback = false): boolean {
  const raw = process.env[`NEXT_PUBLIC_FLAG_${name}`];
  if (raw == null || raw === '') return fallback;
  return raw === 'on' || raw === '1' || raw === 'true';
}

export const FEATURES = {
  /**
   * Dropshipper workflow: the Settings section for the tag and supplier note,
   * plus the badge and "Shipping & suppliers" card on the store page.
   * ON by default since 4 Dec 2026: onboarding, search, Discover and the store
   * header already showed the tag, so sellers could set it but not edit it or
   * show their shipping note. Set NEXT_PUBLIC_FLAG_DROPSHIPPER=off to hide it.
   */
  dropshipperMode: flag('DROPSHIPPER', true),
  /**
   * Public rankings page and the weighted ranking chips on store pages.
   * ON by default: rankings now ship scoped to Kwara State, so the board is
   * useful from day one instead of waiting for a store-count threshold.
   * Set NEXT_PUBLIC_FLAG_RANKINGS=off to hide it again.
   */
  rankings: flag('RANKINGS', true),
  /** Advanced multi-branch tools (branch CRUD, per-branch hours/KPIs). */
  multiBranchTools: flag('MULTI_BRANCH'),
  /** Heavy storefront customisation (layout picker, section colours, fonts). */
  storefrontCustomisation: flag('STOREFRONT_CUSTOMISATION'),
  /**
   * Labelled example stores (is_example) on Discover, Home, Search and the map.
   * ON by default so the marketplace isn't empty before real sellers join;
   * set NEXT_PUBLIC_FLAG_EXAMPLE_STORES=off to hide every one of them at once.
   * Example stores never take orders either way (create-order rejects them).
   */
  exampleStores: flag('EXAMPLE_STORES', true),
  /**
   * Plan gating (BUILD.md T11): paid features (CRM, dispatch, deeper
   * analytics, discount codes, custom domain, priority support, Kwaravend
   * riders) need an active plan. ON since 23 Nov 2026, when the three plans
   * went on sale; set NEXT_PUBLIC_FLAG_PLAN_GATING=off to open everything.
   */
  planGating: flag('PLAN_GATING', true),
} as const;

/** Env variable names, for the owner's flag panel. */
export const FLAG_ENV: Record<FeatureKey, string> = {
  dropshipperMode: 'NEXT_PUBLIC_FLAG_DROPSHIPPER',
  rankings: 'NEXT_PUBLIC_FLAG_RANKINGS',
  multiBranchTools: 'NEXT_PUBLIC_FLAG_MULTI_BRANCH',
  storefrontCustomisation: 'NEXT_PUBLIC_FLAG_STOREFRONT_CUSTOMISATION',
  exampleStores: 'NEXT_PUBLIC_FLAG_EXAMPLE_STORES',
  planGating: 'NEXT_PUBLIC_FLAG_PLAN_GATING',
};

/** `is_example` values a public store list may include (for `.in('is_example', …)`). */
export const LISTED_EXAMPLE_VALUES: boolean[] = FEATURES.exampleStores ? [false, true] : [false];

export type FeatureKey = keyof typeof FEATURES;

export function isEnabled(key: FeatureKey): boolean {
  return FEATURES[key];
}

/**
 * Online payments are deliberately not built. No gateway, no wallet, no card
 * form. This constant exists so a check can fail loudly if someone adds one.
 */
export const ONLINE_PAYMENTS_ENABLED = false;
