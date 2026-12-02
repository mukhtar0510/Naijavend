'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconCard, IconRefresh } from './icons';

type Payment = {
  id: string;
  plan: string;
  months: number;
  amount_kobo: number;
  reference: string;
  status: string;
  method: string;
  proof_url: string | null;
  note: string;
  created_at: string;
  stores: { name: string; slug: string } | null;
};

type Payload = {
  counts: Record<string, number>;
  total: number;
  expiringSoon: number;
  expiredPaid: number;
  payments: Payment[];
};

const money = (kobo: number) => `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;
const PLAN_LABEL: Record<string, string> = { free: 'Free', growth: 'Growth', plus: 'Plus', pro: 'Pro' };

export function PlansBoard() {
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/plans');
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not load subscriptions.');
      setData(body);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(id: string, action: 'confirm' | 'reject') {
    setBusy(id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not update the plan.');
      setNotice(action === 'confirm' ? 'Plan activated.' : 'Payment rejected.');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Subscriptions">
      <div className="admin-section-head">
        <div>
          <span className="admin-eyebrow">Revenue</span>
          <h2>Subscriptions</h2>
          <p className="admin-section-sub">
            Plan mix across {data?.total.toLocaleString() ?? '—'} stores, what expires this week, and bank transfers
            waiting for confirmation.
          </p>
        </div>
        <button type="button" className="admin-icon-btn" onClick={() => void load()} aria-label="Refresh subscriptions" title="Refresh">
          <IconRefresh />
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      {loading && !data ? (
        <div className="kv-panel kv-empty">Loading subscriptions…</div>
      ) : data ? (
        <>
          <div className="kv-stats">
            {['free', 'growth', 'plus', 'pro'].map((p) => (
              <article key={p} className={`kv-stat${p !== 'free' ? ' is-paid' : ''}`}>
                <span>{PLAN_LABEL[p]}</span>
                <strong>{(data.counts[p] ?? 0).toLocaleString()}</strong>
                <em>stores</em>
              </article>
            ))}
            <article className="kv-stat">
              <span>Expiring in 7 days</span>
              <strong>{data.expiringSoon}</strong>
              <em>paid plans</em>
            </article>
            <article className="kv-stat is-alert">
              <span>Lapsed</span>
              <strong>{data.expiredPaid}</strong>
              <em>paid plans past expiry</em>
            </article>
          </div>

          <h3 className="kv-h3">Payments to confirm</h3>
          {data.payments.length === 0 ? (
            <div className="kv-panel kv-empty">No plan payments waiting. Sellers&apos; transfers appear here.</div>
          ) : (
            <div className="admin-table-wrap kv-panel">
              <table className="admin-table kv-table">
                <thead>
                  <tr>
                    <th>Store</th>
                    <th>Plan</th>
                    <th className="is-num">Amount</th>
                    <th>Reference</th>
                    <th>State</th>
                    <th>Proof</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.payments.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <span className="kv-strong">{p.stores?.name ?? 'Store'}</span>
                        <span className="kv-sub">{new Date(p.created_at).toLocaleDateString('en-NG')}</span>
                      </td>
                      <td>
                        {PLAN_LABEL[p.plan] ?? p.plan} · {p.months} mo
                      </td>
                      <td className="is-num mono">{money(p.amount_kobo)}</td>
                      <td className="mono kv-sub">{p.reference}</td>
                      <td>
                        <span className={`kv-pill is-${p.status === 'awaiting_confirmation' ? 'pending' : 'paid'}`}>
                          {p.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td>
                        {p.proof_url ? (
                          <a href={p.proof_url} target="_blank" rel="noreferrer">
                            View
                          </a>
                        ) : (
                          <span className="kv-sub">none</span>
                        )}
                      </td>
                      <td>
                        <div className="kv-actions kv-actions-end">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busy === p.id}
                            onClick={() => void act(p.id, 'confirm')}
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            disabled={busy === p.id}
                            onClick={() => void act(p.id, 'reject')}
                          >
                            Reject
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="kv-note">
            <IconCard /> Confirming extends the store from its current expiry when that is still in the future, so
            nobody loses days by paying early.
          </p>
        </>
      ) : null}
    </section>
  );
}
