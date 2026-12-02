import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCustomerSession } from '@/lib/auth';
import { supabaseServiceOptional } from '@/lib/supabase';
import { BookOpen, Download } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'My library' };

type CourseRow = {
  access_token: string;
  created_at: string;
  listings: { title: string; store_id: string; stores: { name: string; slug: string } | null } | null;
};

type DownloadRow = {
  download_token: string;
  token_used_at: string | null;
  created_at: string;
  listings: { title: string; digital_file_name: string | null; stores: { name: string; slug: string } | null } | null;
};

// Everything a buyer has bought that has no delivery: courses they can reopen
// and download links that have not been used yet. The paid orders live on the
// Orders tab; this is the "come back and use what I bought" shelf.
export default async function LibraryPage() {
  const session = await getCustomerSession();
  if (!session) redirect('/account/signin?next=/account/library');
  const uid = session.user.id;

  let courses: CourseRow[] = [];
  let downloads: DownloadRow[] = [];
  const sb = supabaseServiceOptional();
  if (sb) {
    try {
      const [{ data: courseRows }, { data: downloadRows }] = await Promise.all([
        sb
          .from('course_enrollments')
          .select('access_token, created_at, listings(title, store_id, stores(name, slug)), orders!inner(customer_id, status)')
          .eq('orders.customer_id', uid)
          .in('orders.status', ['paid', 'fulfilled'])
          .is('revoked_at', null)
          .order('created_at', { ascending: false }),
        sb
          .from('digital_deliveries')
          .select('download_token, token_used_at, created_at, listings(title, digital_file_name, stores(name, slug)), orders!inner(customer_id, status)')
          .eq('orders.customer_id', uid)
          .in('orders.status', ['paid', 'fulfilled'])
          .order('created_at', { ascending: false }),
      ]);
      courses = (courseRows ?? []) as unknown as CourseRow[];
      downloads = (downloadRows ?? []) as unknown as DownloadRow[];
    } catch {
      // Pre-migration deployment: show the empty shelf rather than a 500.
    }
  }

  // Guest orders (placed with just a phone number) are matched by the buyer's
  // email on the customer record; nothing to show is a valid answer here.

  return (
    <main style={{ display: 'grid', gap: 26 }}>
      <div>
        <h1 style={{ marginBottom: 4 }}>My library</h1>
        <p className="muted" style={{ margin: 0 }}>
          Courses you have bought and downloads that are still waiting for you.
        </p>
      </div>

      <section>
        <h2 style={{ fontSize: 19 }}>
          <BookOpen className="ico-inline" size={18} aria-hidden /> Courses
        </h2>
        {courses.length === 0 ? (
          <div className="empty-state">
            No courses yet. <Link href="/home">Find something to learn</Link>.
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            {courses.map((c) => (
              <div key={c.access_token} className="card" style={{ display: 'flex', gap: 12, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
                <div>
                  <strong>{c.listings?.title ?? 'Course'}</strong>
                  <p className="muted" style={{ margin: '4px 0 0', fontSize: 13.5 }}>
                    {c.listings?.stores?.name ?? 'Store'} · purchased {new Date(c.created_at).toLocaleDateString('en-NG')}
                  </p>
                </div>
                <Link className="btn btn-primary btn-sm" href={`/learn/${c.access_token}`}>
                  Continue learning
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 style={{ fontSize: 19 }}>
          <Download className="ico-inline" size={18} aria-hidden /> Digital downloads
        </h2>
        {downloads.length === 0 ? (
          <div className="empty-state">
            No downloads yet. <Link href="/home">Browse digital products</Link>.
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            {downloads.map((d) => (
              <div key={d.download_token} className="card" style={{ display: 'flex', gap: 12, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
                <div>
                  <strong>{d.listings?.title ?? 'Download'}</strong>
                  <p className="muted" style={{ margin: '4px 0 0', fontSize: 13.5 }}>
                    {d.listings?.digital_file_name ?? 'File'} · {d.listings?.stores?.name ?? 'Store'}
                  </p>
                </div>
                {d.token_used_at ? (
                  <span className="muted" style={{ fontSize: 13 }}>Already downloaded — ask the seller for a fresh link</span>
                ) : (
                  <a className="btn btn-primary btn-sm" href={`/api/digital/download/${d.download_token}`} download>
                    Download
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="hint" style={{ margin: 0 }}>
        Downloads are one-time links by design. Courses stay available on this device and any other, forever.
      </p>
    </main>
  );
}
