'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconRefresh } from './icons';

type Order = {
  id: string;
  order_code: string | null;
  created_at: string;
  status: string;
  payment_status: string | null;
  payment_method: string | null;
  total_kobo: number;
  customer_name: string;
  customer_phone: string;
  stores: { name: string; slug: string } | null;
  items: Array<{ title: string; quantity: number; unitPriceKobo: number }>;
};

const STATUS_TABS = [
  { key: '', label: 'All' },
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
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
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

  return (
    <section aria-label="Platform orders">
      <div className="admin-section-head">
        <div>
          <span className="admin-eyebrow">Operations</span>
          <h2>Orders</h2>
          <p className="admin-section-sub">
            Every order across the marketplace, newest first. Prices here are what the buyer was charged, delivery fee
            and discount included.
          </p>
        </div>
        <button type="button" className="admin-icon-btn" onClick={() => void load()} aria-label="Refresh orders" title="Refresh">
          <IconRefresh />
        </button>
      </div>

      <div className="kv-toolbar">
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
        <div className="kv-panel kv-empty">No orders match that filter yet.</div>
      ) : (
        <div className="admin-table-wrap kv-panel">
          <table className="admin-table kv-table">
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
                  <td className="mono">{o.order_code ?? o.id.slice(0, 8)}</td>
                  <td>
                    <a href={`${process.env.NEXT_PUBLIC_MARKETPLACE_URL || 'https://kwaravend.ng'}/s/${o.stores?.slug ?? ''}`} target="_blank" rel="noreferrer">
                      {o.stores?.name ?? 'Store'}
                    </a>
                  </td>
                  <td>
                    <span className="kv-strong">{o.customer_name}</span>
                    <span className="kv-sub mono">{o.customer_phone}</span>
                  </td>
                  <td>
                    {o.items.slice(0, 2).map((i, idx) => (
                      <span key={idx} className="kv-sub">
                        {i.quantity}× {i.title}
                      </span>
                    ))}
                    {o.items.length > 2 && <span className="kv-sub">+{o.items.length - 2} more</span>}
                  </td>
                  <td className="is-num mono">{money(o.total_kobo)}</td>
                  <td>
                    <span className={`kv-pill is-${o.status}`}>{o.status}</span>
                    {o.payment_status && o.payment_status !== o.status && (
                      <span className="kv-sub">{o.payment_status}</span>
                    )}
                  </td>
                  <td className="kv-sub">{when(o.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {count > orders.length && (
        <p className="kv-note">Showing the latest {orders.length} of {count.toLocaleString()} matching orders.</p>
      )}
    </section>
  );
}
