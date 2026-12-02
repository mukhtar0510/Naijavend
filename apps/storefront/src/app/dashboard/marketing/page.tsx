import { redirect } from 'next/navigation';
import { getSellerClient, getOwnStore } from '@/lib/auth';
import { redirectStaffToPos } from '@/lib/staff';
import { MarketingClient, type Segment } from './MarketingClient';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Marketing' };

interface OrderRow {
  customer_name: string | null;
  customer_phone: string | null;
  total_kobo: number | null;
  status: string;
  created_at: string;
}

const DAY = 24 * 60 * 60 * 1000;

// Segments are derived from the store's own paid orders (never from other
// stores' customers), and campaigns are sent by the seller from their own
// WhatsApp — no address book leaves the platform, and every number here has
// already bought from this store.
export default async function MarketingPage() {
  const sb = await getSellerClient();
  if (!sb) redirect('/dashboard/signin');
  await redirectStaffToPos(sb);
  const store = await getOwnStore<{ id: string; name: string; slug: string }>(sb, 'id, name, slug');
  if (!store) redirect('/dashboard/onboarding');
  const storeId = (store as { id: string }).id;

  const { data: orderRows } = await sb
    .from('orders')
    .select('customer_name, customer_phone, total_kobo, status, created_at')
    .eq('store_id', storeId)
    .in('status', ['paid', 'fulfilled'])
    .order('created_at', { ascending: false })
    .limit(2000);

  const orders = (orderRows ?? []) as unknown as OrderRow[];
  const now = Date.now();

  // One row per phone number.
  const buyers = new Map<string, { phone: string; name: string; orders: number; spent: number; last: string; first: string }>();
  for (const o of orders) {
    const phone = (o.customer_phone ?? '').trim();
    if (!phone) continue;
    const existing = buyers.get(phone);
    if (existing) {
      existing.orders += 1;
      existing.spent += o.total_kobo ?? 0;
      if (o.created_at > existing.last) existing.last = o.created_at;
      if (o.created_at < existing.first) existing.first = o.created_at;
    } else {
      buyers.set(phone, {
        phone,
        name: o.customer_name ?? 'Customer',
        orders: 1,
        spent: o.total_kobo ?? 0,
        last: o.created_at,
        first: o.created_at,
      });
    }
  }

  const people = [...buyers.values()];
  const segments: Segment[] = [
    {
      id: 'repeat',
      label: 'Repeat buyers',
      description: 'Ordered from you two or more times — your best people to bring back.',
      people: people.filter((p) => p.orders >= 2),
    },
    {
      id: 'new',
      label: 'New customers',
      description: 'First order in the last 30 days. A thank-you now builds the habit.',
      people: people.filter((p) => now - new Date(p.first).getTime() <= 30 * DAY),
    },
    {
      id: 'lapsed',
      label: 'Lapsed customers',
      description: 'Nothing from them in 60 days. A reminder with a discount code travels well.',
      people: people.filter((p) => now - new Date(p.last).getTime() > 60 * DAY),
    },
    {
      id: 'high',
      label: 'High spenders',
      description: 'Lifetime spend of ₦100,000 or more. Offer wholesale or a bundle.',
      people: people.filter((p) => p.spent >= 100_000_00),
    },
    {
      id: 'all',
      label: 'Everyone who has bought',
      description: 'Every customer with a paid order, newest first.',
      people,
    },
  ].filter((s) => s.people.length > 0);

  return (
    <main>
      <h1>Marketing</h1>
      <p className="muted">
        Your customers, grouped by how they buy, with a message ready to send from your own WhatsApp. Only people who
        have actually bought from {(store as { name: string }).name} appear here.
      </p>
      {segments.length === 0 ? (
        <div className="empty-state">No paid orders yet — segments fill up as customers buy.</div>
      ) : (
        <MarketingClient storeName={(store as { name: string }).name} storeSlug={(store as { slug: string }).slug} segments={segments} />
      )}
    </main>
  );
}
