'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';

type Order = {
  id: string;
  order_code: string | null;
  created_at: string;
  status: string;
  payment_status: string | null;
  total_kobo: number;
  customer_name: string;
  customer_phone: string;
  stores: { name: string; slug: string } | null;
  items: Array<{ title: string; quantity: number; unitPriceKobo: number }>;
};

const STATUS_TABS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'paid', label: 'Paid' },
  { key: 'fulfilled', label: 'Fulfilled' },
  { key: 'cancelled', label: 'Cancelled' },
];

const money = (kobo: number) => `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;

function when(iso: string) {
  return new Date(iso).toLocaleString('en-NG', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function OrdersBoard() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [count, setCount] = useState(0);
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (status !== 'all') params.set('status', status);
      if (q.trim()) params.set('q', q.trim());
      const res = await fetch(`/api/admin/orders?${params}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not load orders.');
      setOrders(body.orders ?? []);
      setCount(body.count ?? 0);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [status, q]);

  useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const totalGmv = orders.reduce((sum, o) => sum + (o.total_kobo || 0), 0);
  const paidCount = orders.filter((o) => o.status === 'paid' || o.status === 'fulfilled').length;
  const pendingCount = orders.filter((o) => o.status === 'pending').length;

  return (
    <section aria-label="Platform orders">
      <div className="admin-section-head">
        <div>
          <span className="admin-eyebrow">Operations</span>
          <h2>Orders</h2>
          <p className="admin-section-sub">
            Every order across the marketplace, newest first. Totals include the delivery fee and discount.
          </p>
        </div>
        <button
          type="button"
          className="admin-icon-btn"
          onClick={() => void load()}
          aria-label="Refresh orders"
          title="Refresh"
        >
          <RefreshCw size={17} />
        </button>
      </div>

      <div className="kv-stats">
        <div className="kv-stat">
          <span>Total orders</span>
          <strong>{count.toLocaleString()}</strong>
          <em>matching this view</em>
        </div>
        <div className="kv-stat is-paid">
          <span>Paid</span>
          <strong>{paidCount.toLocaleString()}</strong>
          <em>paid or fulfilled</em>
        </div>
        <div className="kv-stat">
          <span>Pending</span>
          <strong>{pendingCount.toLocaleString()}</strong>
          <em>awaiting payment</em>
        </div>
        <div className="kv-stat">
          <span>GMV shown</span>
          <strong>{money(totalGmv)}</strong>
          <em>these {orders.length} rows</em>
        </div>
      </div>

      <div className="kv-toolbar" style={{ marginTop: 16 }}>
        <div className="kv-tabs" role="tablist" aria-label="Order status">
          {STATUS_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={status === t.key}
              className={`kv-tab${status === t.key ? ' is-on' : ''}`}
              onClick={() => setStatus(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <input
          type="search"
          className="kv-search"
          placeholder="Order code, phone or name"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search orders"
        />
        <span className="kv-count">{count.toLocaleString()} shown</span>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading && orders.length === 0 ? (
        <div className="kv-panel kv-empty">Loading orders…</div>
      ) : orders.length === 0 ? (
        <div className="kv-panel kv-empty">
          <strong>No orders match that filter.</strong>
          <span>The latest orders appear here the moment a buyer checks out.</span>
        </div>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Store</th>
                <th>Buyer</th>
                <th>Items</th>
                <th className="is-num">Total</th>
                <th>Status</th>
                <th>Placed</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td>
                    <span className="kv-strong" style={{ fontFamily: 'var(--ac-font-mono, monospace)' }}>
                      {o.order_code ?? o.id.slice(0, 8)}
                    </span>
                  </td>
                  <td>
                    <a
                      className="kv-strong"
                      style={{ color: 'var(--kv-blue)' }}
                      href={`${process.env.NEXT_PUBLIC_MARKETPLACE_URL || 'https://kwaravend.ng'}/s/${o.stores?.slug ?? ''}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {o.stores?.name ?? 'Store'}
                    </a>
                  </td>
                  <td>
                    <span className="kv-strong">{o.customer_name}</span>
                    <span className="kv-sub" style={{ fontFamily: 'var(--ac-font-mono, monospace)' }}>
                      {o.customer_phone}
                    </span>
                  </td>
                  <td>
                    {o.items.slice(0, 2).map((i, idx) => (
                      <span key={idx} className="kv-sub">
                        {i.quantity}× {i.title}
                      </span>
                    ))}
                    {o.items.length > 2 && <span className="kv-sub">+{o.items.length - 2} more</span>}
                    {o.items.length === 0 && <span className="kv-sub">—</span>}
                  </td>
                  <td className="is-num">
                    <span className="kv-strong">{money(o.total_kobo)}</span>
                  </td>
                  <td>
                    <span className={`kv-pill is-${o.status}`}>{o.status}</span>
                    {o.payment_status && o.payment_status !== o.status && (
                      <span className="kv-sub">{o.payment_status}</span>
                    )}
                  </td>
                  <td>
                    <span className="kv-sub" style={{ marginTop: 0 }}>
                      {when(o.created_at)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {count > orders.length && (
        <p className="kv-note" style={{ justifyContent: 'center' }}>
          Showing the latest {orders.length} of {count.toLocaleString()} matching orders.
        </p>
      )}
    </section>
  );
}
