import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { supabaseServiceOptional } from '@/lib/supabase';
import { CoursePlayer } from './CoursePlayer';

export const dynamic = 'force-dynamic';

const TOKEN = /^[a-f0-9]{64}$/i;

export const metadata: Metadata = { title: 'Your course' };

export default async function LearnPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN.test(token)) notFound();

  // Best-effort title for the tab / screen readers. The player itself loads the
  // course through the API so progress updates do not re-render the page.
  let title = 'Your course';
  let storeSlug = '';
  const sb = supabaseServiceOptional();
  if (sb) {
    const { data } = await sb
      .from('course_enrollments')
      .select('revoked_at, listings(title, stores(slug))')
      .eq('access_token', token)
      .maybeSingle();
    const row = data as unknown as {
      revoked_at: string | null;
      listings: { title: string; stores: { slug: string } | null } | null;
    } | null;
    if (!row || row.revoked_at) notFound();
    title = row.listings?.title ?? title;
    storeSlug = row.listings?.stores?.slug ?? '';
  }

  return (
    <main className="container" style={{ padding: '28px 20px 60px' }}>
      <p className="muted" style={{ margin: '0 0 10px', fontSize: 13.5 }}>
        {storeSlug ? <Link href={`/s/${storeSlug}`}>← Back to the store</Link> : <Link href="/home">← Marketplace</Link>}
      </p>
      <h1 style={{ marginTop: 0 }}>{title}</h1>
      <CoursePlayer token={token} />
    </main>
  );
}
