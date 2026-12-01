import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getSellerClient, getOwnStore } from '@/lib/auth';
import { redirectStaffToPos } from '@/lib/staff';
import { NotificationsList } from './NotificationsList';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Notifications — Kwaravend' };

interface AlertRow {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string;
  read_at: string | null;
  created_at: string;
}

// Seller inbox: new orders and booking requests for this store. Rows are
// written by create-order / create-booking (lib/sellerNotifications) and
// addressed to stores.owner_id, so RLS already scopes them to the signed-in
// owner; the store_id filter keeps this page to the store they are managing.
export default async function SellerNotificationsPage() {
  const sb = await getSellerClient();
  if (!sb) redirect('/dashboard/signin'); // layout redirect races this page — guard here too
  await redirectStaffToPos(sb); // notifications belong to the owner account

  const store = await getOwnStore<{ id: string; name: string }>(sb, 'id, name');
  if (!store) {
    return (
      <main>
        <h1>Notifications</h1>
        <p className="muted">Create your store first — orders and bookings will show up here.</p>
      </main>
    );
  }

  const { data, error } = await sb
    .from('alerts')
    .select('id, kind, title, body, href, read_at, created_at')
    .eq('store_id', store.id)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    console.error('[seller-notifications] load failed:', error);
    return (
      <main>
        <h1>Notifications</h1>
        <div className="alert alert-error">Could not load your notifications. Try again shortly.</div>
      </main>
    );
  }

  const rows = (data ?? []) as AlertRow[];
  const when = (iso: string) =>
    new Date(iso).toLocaleString('en-NG', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Africa/Lagos',
    });

  const items = rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    title: r.title,
    body: r.body,
    href: r.href,
    read: Boolean(r.read_at),
    when: when(r.created_at),
  }));
  const unread = items.filter((i) => !i.read).length;

  return (
    <main>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
        <h1>Notifications</h1>
        <span className="muted" style={{ fontSize: 13.5 }}>{unread > 0 ? `${unread} unread` : 'All caught up'}</span>
      </div>
      <p className="muted" style={{ marginTop: -4, marginBottom: 16 }}>
        New orders and booking requests for {store.name}. Opening one marks it read.
      </p>
      <NotificationsList initial={items} />
    </main>
  );
}
