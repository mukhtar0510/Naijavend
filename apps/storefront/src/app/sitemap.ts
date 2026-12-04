import type { MetadataRoute } from 'next';
import { supabaseAnon } from '@/lib/supabase';
import { siteUrl } from '@/lib/site';
import { FEATURES } from '@/lib/flags';

export const revalidate = 3600; // ISR — fresh sitemap hourly

// PostgREST one-to-one embeds return objects, one-to-many arrays — normalise both.
function one<T>(v: T | T[] | null | undefined): T | null {
  if (v == null) return null;
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();

  // Every URL here must be indexable: 200, no noindex, and self-canonical.
  // /search is deliberately absent (it is noindex — internal search results).
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/discover`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${base}/home`, changeFrequency: 'daily', priority: 0.8 },
    { url: `${base}/products`, changeFrequency: 'daily', priority: 0.8 },
    ...(FEATURES.rankings
      ? [{ url: `${base}/rankings`, changeFrequency: 'daily' as const, priority: 0.8 }]
      : []),
    { url: `${base}/map`, changeFrequency: 'daily', priority: 0.7 },
    { url: `${base}/tags`, changeFrequency: 'daily', priority: 0.6 },
    { url: `${base}/pricing`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${base}/about`, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${base}/faq`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/support`, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${base}/legal`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${base}/legal/privacy`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${base}/legal/terms`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${base}/legal/cookies`, changeFrequency: 'yearly', priority: 0.3 },
  ];

  const sb = supabaseAnon();
  let storeRoutes: MetadataRoute.Sitemap = [];
  let listingRoutes: MetadataRoute.Sitemap = [];

  try {
    const { data: stores, error } = await sb
      .from('stores')
      .select('slug, updated_at')
      .eq('is_example', false) // sample data is never indexed
      .order('created_at', { ascending: false })
      .limit(5000);
    if (error) throw error;
    storeRoutes = (stores ?? []).map((s) => ({
      url: `${base}/s/${s.slug}`,
      lastModified: s.updated_at ? new Date(s.updated_at as string) : undefined,
      changeFrequency: 'weekly',
      priority: 0.7,
    }));
  } catch (err) {
    // Sitemap must never hard-fail the deployment; static routes alone are still valid.
    console.error('[sitemap] failed to list stores:', err);
  }

  try {
    // Product / service pages are what shoppers search for. Only listings of
    // real (non-example) stores, matching each page's own canonical URL.
    const { data: listings, error } = await sb
      .from('listings')
      .select('id, updated_at, stores!inner(slug, is_example)')
      .eq('stores.is_example', false)
      .order('updated_at', { ascending: false })
      .limit(40000);
    if (error) throw error;
    type Row = { id: string; updated_at: string | null; stores: { slug: string } | { slug: string }[] | null };
    listingRoutes = ((listings ?? []) as Row[]).flatMap((l) => {
      const store = one(l.stores);
      if (!store?.slug) return [];
      return [{
        url: `${base}/s/${store.slug}/listing/${l.id}`,
        lastModified: l.updated_at ? new Date(l.updated_at) : undefined,
        changeFrequency: 'weekly' as const,
        priority: 0.6,
      }];
    });
  } catch (err) {
    console.error('[sitemap] failed to list listings:', err);
  }

  return [...staticRoutes, ...storeRoutes, ...listingRoutes];
}
