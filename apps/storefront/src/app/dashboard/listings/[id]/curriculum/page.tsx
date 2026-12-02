import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getSellerClient, getOwnStore } from '@/lib/auth';
import { redirectStaffToPos } from '@/lib/staff';
import { CurriculumEditor } from './CurriculumEditor';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Course curriculum' };

export default async function CurriculumPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await getSellerClient();
  if (!sb) redirect('/dashboard/signin');
  await redirectStaffToPos(sb);
  const store = await getOwnStore<{ id: string; slug: string }>(sb, 'id, slug');
  if (!store) redirect('/dashboard/onboarding');
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const { data: listing } = await sb
    .from('listings')
    .select('id, title, type')
    .eq('id', id)
    .eq('store_id', (store as { id: string }).id)
    .maybeSingle();
  if (!listing) notFound();
  if (listing.type !== 'course') {
    return (
      <main>
        <h1>Curriculum</h1>
        <p className="muted">
          “{listing.title}” is a {listing.type} listing. Only courses have a curriculum — change its type in the
          listing editor first.
        </p>
        <Link href="/dashboard/listings" className="btn btn-outline">Back to listings</Link>
      </main>
    );
  }

  return (
    <main>
      <p className="muted" style={{ marginBottom: 4 }}>
        <Link href="/dashboard/listings">← Listings</Link>
      </p>
      <h1>Curriculum</h1>
      <p className="muted">
        Build {listing.title} out of sections and lessons. Buyers see the table of contents on the store page; the
        lesson content unlocks after payment.
      </p>
      <CurriculumEditor listingId={listing.id} listingTitle={listing.title} />
    </main>
  );
}
