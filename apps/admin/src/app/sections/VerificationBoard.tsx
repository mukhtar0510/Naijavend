'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconRefresh, IconShield } from './icons';

type Store = {
  id: string;
  name: string;
  slug: string;
  category: string | null;
  business_type: string | null;
  verification_status: string | null;
  is_dropshipper: boolean | null;
  created_at: string;
};

export function VerificationBoard({ marketUrl }: { marketUrl: string }) {
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showVerified, setShowVerified] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/stores');
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not load stores.');
      setStores(body.stores ?? []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(id: string, next: 'verify' | 'unverify') {
    setBusy(id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/stores/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: next }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not update verification.');
      setStores((prev) =>
        prev.map((s) => (s.id === id ? { ...s, verification_status: next === 'verify' ? 'verified' : 'unverified' } : s)),
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const pending = stores.filter((s) => s.verification_status !== 'verified');
  const verified = stores.filter((s) => s.verification_status === 'verified');
  const list = showVerified ? verified : pending;

  return (
    <section aria-label="Seller verification">
      <div className="admin-section-head">
        <div>
          <span className="admin-eyebrow">Trust &amp; safety</span>
          <h2>Verification</h2>
          <p className="admin-section-sub">
            Verified stores show a badge on their shopfront and win buyer trust. Check the store and its listings before
            approving.
          </p>
        </div>
        <button type="button" className="admin-icon-btn" onClick={() => void load()} aria-label="Refresh stores" title="Refresh">
          <IconRefresh />
        </button>
      </div>

      <div className="kv-toolbar">
        <div className="kv-tabs" role="tablist" aria-label="Verification view">
          <button
            type="button"
            role="tab"
            aria-selected={!showVerified}
            className={`kv-tab${!showVerified ? ' is-on' : ''}`}
            onClick={() => setShowVerified(false)}
          >
            Awaiting review<span className="kv-tab-count">{pending.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={showVerified}
            className={`kv-tab${showVerified ? ' is-on' : ''}`}
            onClick={() => setShowVerified(true)}
          >
            Verified<span className="kv-tab-count">{verified.length}</span>
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="kv-panel kv-empty">Loading stores…</div>
      ) : list.length === 0 ? (
        <div className="kv-panel kv-empty">
          <strong>{showVerified ? 'No verified stores yet.' : 'Queue is clear.'}</strong>
          <span>{showVerified ? 'Approved stores will be listed here.' : 'New stores appear here as they open.'}</span>
        </div>
      ) : (
        <div className="admin-table-wrap kv-panel">
          <table className="admin-table kv-table">
            <thead>
              <tr>
                <th>Store</th>
                <th>Category</th>
                <th>Type</th>
                <th>Opened</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((s) => (
                <tr key={s.id}>
                  <td>
                    <span className="kv-strong kv-with-ico">
                      {s.verification_status === 'verified' && <IconShield />}
                      {s.name}
                    </span>
                    <a className="kv-sub" href={`${marketUrl}/s/${s.slug}`} target="_blank" rel="noreferrer">
                      /s/{s.slug}
                    </a>
                  </td>
                  <td>{s.category ?? '—'}</td>
                  <td>{s.is_dropshipper ? 'Dropshipper' : s.business_type ?? '—'}</td>
                  <td className="kv-sub">{new Date(s.created_at).toLocaleDateString('en-NG')}</td>
                  <td>
                    <div className="kv-actions kv-actions-end">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busy === s.id}
                        onClick={() => void toggle(s.id, showVerified ? 'unverify' : 'verify')}
                      >
                        {showVerified ? 'Remove badge' : 'Verify store'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
