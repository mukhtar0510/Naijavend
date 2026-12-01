'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Bell, Calendar, Receipt } from 'lucide-react';

export interface SellerNotificationItem {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string;
  read: boolean;
  when: string;
}

const KIND_ICON: Record<string, React.ReactNode> = {
  order_update: <Receipt size={18} aria-hidden />,
  booking_update: <Calendar size={18} aria-hidden />,
};

// Opening a notification marks it read (POST /api/seller/notifications) and
// follows its link; "Mark all read" clears the badge. Rows are store-scoped on
// the server, so the ids sent here can only touch this seller's own alerts.
export function NotificationsList({ initial }: { initial: SellerNotificationItem[] }) {
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState(false);

  const unread = items.filter((i) => !i.read).length;

  async function markRead(ids: string[] | 'all') {
    try {
      await fetch('/api/seller/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ids === 'all' ? { all: true } : { ids }),
      });
      // Tell the nav badge in the layout to re-read its unread count.
      window.dispatchEvent(new Event('seller-notifications-changed'));
    } catch {
      // Best effort — the badge refreshes on the next load anyway.
    }
  }

  function open(id: string) {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, read: true } : i)));
    void markRead([id]);
  }

  async function markAll() {
    setBusy(true);
    setItems((prev) => prev.map((i) => ({ ...i, read: true })));
    await markRead('all');
    setBusy(false);
  }

  if (items.length === 0) {
    return (
      <div className="empty-state">
        <h3>No notifications yet</h3>
        <p className="muted" style={{ fontSize: 13.5 }}>
          A new order or booking request will appear here the moment it comes in.
        </p>
        <div style={{ marginTop: 12, display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link href="/dashboard/orders" className="btn btn-outline btn-sm">Orders →</Link>
          <Link href="/dashboard/bookings" className="btn btn-outline btn-sm">Bookings →</Link>
        </div>
      </div>
    );
  }

  return (
    <>
      {unread > 0 && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
          <button className="btn btn-outline btn-sm" type="button" onClick={markAll} disabled={busy}>
            {busy ? 'Marking…' : `Mark all ${unread} as read`}
          </button>
        </div>
      )}
      <div className="alerts-list" role="list">
        {items.map((a) => (
          <Link
            key={a.id}
            href={a.href || '/dashboard'}
            role="listitem"
            className={`alert-row${a.read ? '' : ' is-unread'}`}
            onClick={() => open(a.id)}
          >
            <span className="alert-row-ico" aria-hidden>{KIND_ICON[a.kind] ?? <Bell size={18} aria-hidden />}</span>
            <span style={{ minWidth: 0, flex: 1 }}>
              <span className="alert-row-title">{a.title}</span>
              {a.body && <span className="alert-row-body">{a.body}</span>}
              <span className="alert-row-time muted">{a.when}</span>
            </span>
            {!a.read && <span className="alert-row-dot" aria-label="unread" />}
          </Link>
        ))}
      </div>
    </>
  );
}
