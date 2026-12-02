'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconDispute, IconRefresh } from './icons';

type Dispute = {
  id: string;
  reason: string;
  message: string;
  status: string;
  refund_kobo: number;
  reporter_phone: string;
  seller_note: string;
  created_at: string;
  stores: { name: string; slug: string } | null;
  orders: { order_code: string | null; total_kobo: number; customer_name: string } | null;
};

const REASON: Record<string, string> = {
  not_received: 'Not received',
  wrong_item: 'Wrong item',
  damaged: 'Damaged',
  defective: 'Defective',
  fake: 'Fake product',
  refund_request: 'Refund request',
  other: 'Other',
};

const money = (kobo: number) => `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;
const TABS = ['open', 'resolved', 'refunded', 'rejected'];

export function DisputesBoard() {
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [status, setStatus] = useState('open');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refundFor, setRefundFor] = useState<string | null>(null);
  const [refundAmount, setRefundAmount] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/disputes?status=${status}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not load disputes.');
      setDisputes(body.disputes ?? []);
      setCounts(body.counts ?? {});
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(id: string, next: string, refundKobo?: number) {
    setBusy(id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/disputes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status: next, refundKobo }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not update the dispute.');
      setNotice(`Dispute marked ${next}.`);
      setRefundFor(null);
      setRefundAmount('');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Disputes">
      <div className="admin-section-head">
        <div>
          <span className="admin-eyebrow">Support</span>
          <h2>Disputes</h2>
          <p className="admin-section-sub">
            Buyer complaints about an order. Open one, decide, record the outcome — the store and buyer both see the
            status immediately.
          </p>
        </div>
        <button type="button" className="admin-icon-btn" onClick={() => void load()} aria-label="Refresh disputes" title="Refresh">
          <IconRefresh />
        </button>
      </div>

      <div className="kv-toolbar">
        <div className="kv-tabs" role="tablist" aria-label="Dispute status">
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={status === t}
              className={`kv-tab${status === t ? ' is-on' : ''}`}
              onClick={() => setStatus(t)}
            >
              {t}
              {counts[t] ? <span className="kv-tab-count">{counts[t]}</span> : null}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      {loading && disputes.length === 0 ? (
        <div className="kv-panel kv-empty">Loading disputes…</div>
      ) : disputes.length === 0 ? (
        <div className="kv-panel kv-empty">
          <strong>Nothing in {status}.</strong>
          <span>Open disputes appear here the moment a buyer reports one.</span>
        </div>
      ) : (
        <div className="kv-list">
          {disputes.map((d) => (
            <article key={d.id} className="kv-panel kv-dispute">
              <header className="kv-dispute-head">
                <span className="kv-dispute-ico" aria-hidden>
                  <IconDispute />
                </span>
                <div style={{ minWidth: 0 }}>
                  <strong>{REASON[d.reason] ?? d.reason.replace(/_/g, ' ')}</strong>
                  <p className="kv-sub">
                    {d.orders?.order_code ?? 'order'} · {d.orders ? money(d.orders.total_kobo) : '—'} ·{' '}
                    {d.stores?.name ?? 'Store'}
                  </p>
                </div>
                <span className={`kv-pill is-${d.status}`}>{d.status}</span>
              </header>

              {d.message && <p className="kv-dispute-msg">{d.message}</p>}
              {d.seller_note && <p className="kv-note">Seller note: {d.seller_note}</p>}
              <p className="kv-note">
                Reported {new Date(d.created_at).toLocaleDateString('en-NG')} · {d.reporter_phone || 'no phone'}
                {d.refund_kobo > 0 ? ` · refunded ${money(d.refund_kobo)}` : ''}
              </p>

              {d.status === 'open' && (
                <div className="kv-actions">
                  <button type="button" className="btn btn-primary btn-sm" disabled={busy === d.id} onClick={() => void act(d.id, 'resolved')}>
                    Mark resolved
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={busy === d.id}
                    onClick={() => {
                      setRefundFor(refundFor === d.id ? null : d.id);
                      setRefundAmount(d.orders ? String(Math.round(d.orders.total_kobo / 100)) : '');
                    }}
                  >
                    Record refund
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" disabled={busy === d.id} onClick={() => void act(d.id, 'rejected')}>
                    Reject
                  </button>
                </div>
              )}

              {refundFor === d.id && (
                <div className="kv-refund">
                  <label htmlFor={`refund-${d.id}`}>Refund amount (₦)</label>
                  <input
                    id={`refund-${d.id}`}
                    type="number"
                    min={1}
                    step="0.01"
                    value={refundAmount}
                    onChange={(e) => setRefundAmount(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busy === d.id || !refundAmount}
                    onClick={() => void act(d.id, 'refunded', Math.round(Number(refundAmount) * 100))}
                  >
                    Confirm refund
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setRefundFor(null)}>
                    Cancel
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
