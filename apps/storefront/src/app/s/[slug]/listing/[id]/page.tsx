import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { supabaseAnon } from '@/lib/supabase';
import { formatNaira, buildWhatsAppLink, isValidPhone, listingHashtags } from '@idevtenancy/shared';
import { Stars } from '@/components/Stars';
import { WhatsAppButton } from '@/components/WhatsAppButton';
import { ListingGallery } from '@/components/ListingGallery';
import { TrackStoreView } from '@/components/TrackStoreView';
import { RecordProductView } from '@/components/RecordProductView';
import { siteUrl } from '@/lib/site';
import { StoreQrCode } from '@/components/StoreQrCode';
import { CopyLinkButton } from '@/components/CopyLinkButton';
import type { Listing, Store, StoreRatingStats, StoreTheme } from '@idevtenancy/shared';
import { alsoBought } from '@/lib/also-bought';
import { ProductCard, type ProductCardItem } from '@/components/ProductCard';
import { MapPin as IcMapPin, MessageCircle as IcMessageCircle } from 'lucide-react';

export const revalidate = 60; // ISR — static-fast, invalidated on seller writes via revalidatePath

// PostgREST one-to-one embeds return objects, one-to-many arrays — normalise both.
function one<T>(v: T | T[] | null | undefined): T | null {
  if (v == null) return null;
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

async function getListing(slug: string, listingId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(listingId)) return null;
  const sb = supabaseAnon();
  const { data: store } = await sb
    .from('stores')
    .select('*, store_rating_stats(review_count, avg_stars, overall_rank, category_rank), store_themes(*)')
    .eq('slug', slug)
    .maybeSingle();
  if (!store) return null;
  const { data: listing } = await sb
    .from('listings')
    .select('*')
    .eq('id', listingId)
    .eq('store_id', (store as Store).id)
    .maybeSingle();
  if (!listing) return null;

  // Course table of contents (titles only). Best-effort: before the courses
  // migration the view does not exist, and the page must still render.
  let curriculum: CurriculumRow[] = [];
  if ((listing as Listing).type === 'course') {
    const { data } = await sb
      .from('course_curriculum')
      .select('section_id, section_title, section_position, lesson_id, lesson_title, kind, duration_minutes, lesson_position, is_preview')
      .eq('listing_id', listingId);
    curriculum = (data ?? []) as CurriculumRow[];
  }

  return {
    store: store as Store & { store_rating_stats: StoreRatingStats[] | StoreRatingStats | null; store_themes: StoreTheme[] | StoreTheme | null },
    listing: listing as Listing,
    curriculum,
  };
}

interface CurriculumRow {
  section_id: string;
  section_title: string;
  section_position: number;
  lesson_id: string | null;
  lesson_title: string | null;
  kind: string | null;
  duration_minutes: number | null;
  lesson_position: number | null;
  is_preview: boolean | null;
}

export async function generateMetadata({ params }: { params: { slug: string; id: string } }): Promise<Metadata> {
  try {
    const data = await getListing(params.slug, params.id);
    if (!data) return { title: 'Not found' };
    const { store, listing } = data;
    const image = listing.image_urls?.[0];
    return {
      title: listing.title,
      description: listing.description || `${listing.title} at ${store.name}.`,
      alternates: { canonical: `${siteUrl()}/s/${store.slug}/listing/${listing.id}` },
      openGraph: {
        title: `${listing.title} — ${store.name}`,
        description: listing.description || undefined,
        url: `${siteUrl()}/s/${store.slug}/listing/${listing.id}`,
        images: image ? [image] : undefined,
        type: 'website',
      },
    };
  } catch {
    return {};
  }
}

function ProductJsonLd({ listing, store }: { listing: Listing; store: Store }) {
  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: listing.title,
    description: listing.description || undefined,
    image: listing.image_urls?.length ? listing.image_urls : undefined,
    brand: { '@type': 'Brand', name: store.name },
    offers: {
      '@type': 'Offer',
      priceCurrency: 'NGN',
      price: (listing.price_kobo / 100).toFixed(2),
      availability: listing.type !== 'product' || listing.stock !== 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: `${siteUrl()}/s/${store.slug}/listing/${listing.id}`,
    },
  };
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }}
    />
  );
}

export default async function ListingDetailPage({ params }: { params: { slug: string; id: string } }) {
  const data = await getListing(params.slug, params.id);
  if (!data) notFound();
  const { store, listing, curriculum } = data;

  const stats = one(store.store_rating_stats);
  const theme = one(store.store_themes);
  const brandLogo = theme?.logo_url ?? theme?.favicon_url ?? null;
  const banner = theme?.banner_url ?? null;
  const images = (listing.image_urls ?? []).filter((u) => typeof u === 'string' && /^https?:\/\//.test(u));

  const waSettingsRow = await supabaseAnon()
    .from('whatsapp_settings')
    .select('business_number')
    .eq('store_id', store.id)
    .maybeSingle();
  const waNumber = (waSettingsRow.data as { business_number: string } | null)?.business_number || store.whatsapp_number;

  const { items: recItems, source: recSource } = await alsoBought(store.id, listing.id, 6);
  const recommendations: ProductCardItem[] = recItems.map((r) => ({
    id: r.id,
    title: r.title,
    priceKobo: r.priceKobo,
    compareAtKobo: r.compareAtKobo,
    type: r.type,
    imageUrl: r.imageUrl,
    storeName: r.storeName,
    storeSlug: r.storeSlug,
  }));

  const isService = listing.type === 'service';
  const isDigital = listing.type === 'digital';
  const isCourse = listing.type === 'course';
  const wholesale = listing as unknown as { wholesale_min_qty?: number | null; wholesale_price_kobo?: number | null };
  const hasWholesale = wholesale.wholesale_min_qty != null && wholesale.wholesale_price_kobo != null;
  const bulkUnitKobo = hasWholesale ? wholesale.wholesale_price_kobo! : 0;
  // Table of contents, grouped by section in the order the view returned.
  const courseSections = curriculum.reduce<Array<{ id: string; title: string; lessons: CurriculumRow[] }>>((acc, row) => {
    let section = acc.find((s) => s.id === row.section_id);
    if (!section) {
      section = { id: row.section_id, title: row.section_title, lessons: [] };
      acc.push(section);
    }
    if (row.lesson_id) section.lessons.push(row);
    return acc;
  }, []).map((s) => ({ ...s, lessons: [...s.lessons].sort((a, b) => (a.lesson_position ?? 0) - (b.lesson_position ?? 0)) }));
  const courseLessonCount = courseSections.reduce((n, s) => n + s.lessons.length, 0);
  // Own hashtags, or automatic ones from the title and category.
  const hashtags = listingHashtags((listing as unknown as { tags?: unknown }).tags, listing.title, (listing as unknown as { category?: string | null }).category ?? store.category);
  const orderHref = `/s/${store.slug}/${isService ? 'book' : 'order'}/${listing.id}`;
  const onSale = listing.compare_at_kobo != null && listing.compare_at_kobo > listing.price_kobo;
  const soldOut = listing.stock === 0;
  const lowStock = !soldOut && listing.stock != null && listing.stock <= 3;
  const pctOff = onSale ? Math.round((1 - listing.price_kobo / (listing.compare_at_kobo as number)) * 100) : 0;

  return (
    <main>
      <TrackStoreView storeId={store.id} listingId={listing.id} />
      <RecordProductView
        id={listing.id}
        title={listing.title}
        priceKobo={listing.price_kobo}
        type={listing.type}
        imageUrl={images[0] ?? null}
        storeName={store.name}
        storeSlug={store.slug}
        compareAtKobo={listing.compare_at_kobo ?? null}
        stock={listing.stock ?? null}
      />
      <ProductJsonLd listing={listing} store={store} />

      <div
        className={`page-hero${theme?.hero_style === 'image' && banner ? ' hero-image' : ''}`}
        style={theme?.hero_style === 'image' && banner ? { backgroundImage: `url('${banner}')` } : undefined}
      >
        <div className="container" style={{ padding: '18px 20px 26px' }}>
          <nav aria-label="Breadcrumb" className="muted" style={{ fontSize: 13.5, marginBottom: 14 }}>
            <Link href={`/s/${store.slug}`}>← Back to {store.name}</Link>
          </nav>
          <span className="badge badge-blue">
            {isCourse ? 'Online course' : isDigital ? 'Digital download' : isService ? 'Service' : 'Product'}
          </span>
        </div>
      </div>

      <div className="container" style={{ padding: '30px 20px 20px' }}>
        <div className="listing-detail">
          {/* Gallery */}
          <div>
            <ListingGallery images={images} videoUrl={listing.video_url ?? null} title={listing.title} />
          </div>

          {/* Details */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="card" style={{ padding: 24 }}>
              <h1 style={{ fontSize: 27, marginBottom: 8 }}>{listing.title}</h1>
              <div className="price" style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', margin: '0 0 6px' }}>
                <span style={{ fontSize: 24 }}>{formatNaira(listing.price_kobo)}</span>
                {onSale && <span className="listing-compare">{formatNaira(listing.compare_at_kobo as number)}</span>}
                {onSale && <span className="product-badge badge-sale">Sale · {pctOff}% off</span>}
              </div>
              {hasWholesale && (
                <p style={{ margin: '0 0 10px' }}>
                  <span className="badge badge-gold">
                    Wholesale: {formatNaira(bulkUnitKobo)} each from {wholesale.wholesale_min_qty} units
                  </span>
                </p>
              )}
              {!isService && (soldOut || lowStock) && (
                <p style={{ margin: '0 0 10px' }}>
                  <span className={`product-badge ${soldOut ? 'badge-soldout' : 'badge-lowstock'}`}>
                    {soldOut ? 'Sold out' : `Only ${listing.stock} left`}
                  </span>
                </p>
              )}
              {listing.description && <p style={{ fontSize: 15.5 }}>{listing.description}</p>}
              {hashtags.length > 0 && (
                <p style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '0 0 8px' }} aria-label="Hashtags">
                  {hashtags.map((t) => (
                    <Link key={t} href={`/tags/${t}`} className="badge" style={{ fontSize: 12.5 }}>
                      #{t}
                    </Link>
                  ))}
                </p>
              )}

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 18 }}>
                {isCourse && !soldOut && (
                  <span className="badge" style={{ alignSelf: 'center' }}>
                    {courseLessonCount} lesson{courseLessonCount === 1 ? '' : 's'} · lifetime access
                  </span>
                )}
                {store.is_example ? (
                  <button className="btn btn-outline btn-lg" disabled style={{ opacity: 0.7, cursor: 'not-allowed' }}>
                    Example store — sample data only
                  </button>
                ) : !isService && soldOut ? (
                  <button className="btn btn-primary btn-lg" disabled style={{ opacity: 0.55, cursor: 'not-allowed' }}>
                    Sold out
                  </button>
                ) : (
                  <Link className="btn btn-primary btn-lg" href={orderHref}>
                    {isCourse ? 'Enrol in this course' : isDigital ? 'Buy & get download' : isService ? 'Book appointment' : 'Order now'}
                  </Link>
                )}
                {isValidPhone(waNumber ?? '') && (
                  <WhatsAppButton
                    businessNumber={waNumber!}
                    storeName={store.name}
                    listingTitle={listing.title}
                    priceNaira={listing.price_kobo / 100}
                    label="Ask on WhatsApp"
                    className="btn btn-whatsapp btn-lg"
                  />
                )}
                <Link className="btn btn-outline btn-lg" href={`/s/${store.slug}/chat`}>
                  <IcMessageCircle className="ico-inline" aria-hidden /> Chat with us
                </Link>
              </div>

              {/* Share this product — QR + social + copy, same kit as the store home */}
              <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px dashed var(--border)' }}>
                <p className="hint" style={{ margin: '0 0 10px' }}>Share this product:</p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <StoreQrCode
                    url={`${siteUrl()}/s/${store.slug}/listing/${listing.id}`}
                    storeName={store.name}
                    productName={listing.title}
                    tagline="Scan to view product"
                    accent={theme?.accent_color ?? null}
                    logoUrl={brandLogo}
                    variant="sharebar"
                  />
                  <CopyLinkButton url={`${siteUrl()}/s/${store.slug}/listing/${listing.id}`} label="Copy product link" />
                </div>
              </div>
            </div>

            {/* Course table of contents — titles only, content unlocks after payment */}
            {isCourse && (
              <div className="card">
                <h2 style={{ fontSize: 18 }}>Course curriculum</h2>
                {courseSections.length === 0 ? (
                  <p className="muted" style={{ margin: 0 }}>
                    The seller is still adding lessons. Message them for the outline.
                  </p>
                ) : (
                  <div style={{ display: 'grid', gap: 14 }}>
                    {courseSections.map((section, sIdx) => (
                      <div key={section.id}>
                        <p style={{ margin: '0 0 6px', fontWeight: 700 }}>
                          {sIdx + 1}. {section.title}
                        </p>
                        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 6 }}>
                          {section.lessons.length === 0 ? (
                            <li className="muted" style={{ fontSize: 14 }}>No lessons yet.</li>
                          ) : (
                            section.lessons.map((lesson) => (
                              <li
                                key={lesson.lesson_id}
                                style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap', fontSize: 14.5 }}
                              >
                                <span aria-hidden style={{ color: 'var(--muted)' }}>•</span>
                                <span style={{ flex: '1 1 180px' }}>{lesson.lesson_title}</span>
                                {lesson.duration_minutes ? (
                                  <span className="muted" style={{ fontSize: 13 }}>{lesson.duration_minutes} min</span>
                                ) : null}
                                {lesson.is_preview ? (
                                  <span className="badge badge-blue" style={{ fontSize: 11.5 }}>Free preview</span>
                                ) : (
                                  <span className="muted" style={{ fontSize: 12.5 }}>After purchase</span>
                                )}
                              </li>
                            ))
                          )}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* About this item */}
            <div className="card">
              <h2 style={{ fontSize: 18 }}>
                {isCourse ? 'About this course' : isService ? 'About this service' : 'About this item'}
              </h2>
              {listing.description ? (
                <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }}>
                  {listing.description
                    .split(/(?<=[.!?])\s+/)
                    .filter((s) => s.trim().length > 2)
                    .slice(0, 5)
                    .map((sentence, i) => (
                      <li key={i}>{sentence.trim()}</li>
                    ))}
                </ul>
              ) : (
                <p className="muted" style={{ margin: 0 }}>
                  The seller hasn&apos;t added details yet — message them and ask anything.
                </p>
              )}
              <p className="hint" style={{ marginTop: 12, marginBottom: 0 }}>
                {isCourse
                  ? 'Instant access: pay here, and your lessons unlock as soon as the seller confirms payment. Your course link never expires, and you can pick up from the last lesson on any device.'
                  : isDigital
                  ? `Instant delivery: pay here, and a one-time download link is issued the moment your order is confirmed. Your file${listing.digital_file_name ? ` (${listing.digital_file_name.replace(/</g, '&lt;')})` : ''} arrives immediately — no shipping, no waiting.`
                  : isService
                  ? 'How booking works: pick a time → the seller confirms → any deposit is arranged before your appointment.'
                  : 'Payments are arranged with the seller — order here, confirm on WhatsApp, pick-up or delivery.'}
              </p>
            </div>

            {/* Order-history recommendations — what else buyers of THIS item
                picked up from the same store. Falls back to the newest
                catalogue neighbours when there is not a co-purchase yet. */}
            {recommendations.length > 0 && (
              <div className="card">
                <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
                  <h2 style={{ fontSize: 18, margin: 0 }}>
                    {recSource === 'orders' ? 'People who bought this also bought' : 'More from ' + store.name}
                  </h2>
                  <span className="badge" style={{ fontSize: 11.5 }}>
                    {recSource === 'orders' ? 'From buyer orders' : 'You may also like'}
                  </span>
                </div>
                <div className="product-row" style={{ marginTop: 14 }}>
                  {recommendations.map((item) => (
                    <ProductCard key={item.id} item={item} />
                  ))}
                </div>
              </div>
            )}

            {/* Store card */}
            <div className="card card-elevated" style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
              {brandLogo ? (
                // eslint-disable-next-line @next/next/no-img-element -- seller-supplied remote URL
                <img
                  src={brandLogo}
                  alt={`${store.name} logo`}
                  style={{ width: 52, height: 52, borderRadius: 'var(--radius-md)', objectFit: 'cover', border: '1px solid var(--border)' }}
                />
              ) : (
                <div
                  style={{
                    width: 52, height: 52, borderRadius: 'var(--radius-md)',
                    display: 'grid', placeItems: 'center',
                    background: 'var(--blue-tint)', color: 'var(--blue)',
                    fontFamily: 'var(--font-heading)', fontSize: 22, fontWeight: 800,
                  }}
                >
                  {store.name.charAt(0)}
                </div>
              )}
              <div style={{ flex: 1 }}>
                <strong style={{ fontFamily: 'var(--font-heading)' }}>{store.name}</strong>
                {stats && stats.review_count > 0 && (
                  <div style={{ marginTop: 2 }}>
                    <Stars value={Number(stats.avg_stars)} />{' '}
                    <span className="muted" style={{ fontSize: 13.5 }}>
                      {stats.review_count} review{stats.review_count === 1 ? '' : 's'}
                      {stats.overall_rank ? ` · #${stats.overall_rank} on Kwaravend` : ''}
                    </span>
                  </div>
                )}
                {store.address && <p className="muted" style={{ fontSize: 13.5, margin: '4px 0 0' }}><IcMapPin className="ico-inline" aria-hidden /> {store.address}</p>}
              </div>
              <Link className="btn btn-outline btn-sm" href={`/s/${store.slug}`}>
                Visit store
              </Link>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
