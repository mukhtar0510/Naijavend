'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatNaira } from '@idevtenancy/shared';

export type ExpenseRow = {
  id: string;
  title: string;
  category: string;
  amount_kobo: number;
  spent_on: string;
  note: string | null;
};

const CATEGORIES = [
  { id: 'stock', label: 'Stock / goods' },
  { id: 'transport', label: 'Transport' },
  { id: 'rent', label: 'Rent' },
  { id: 'data', label: 'Data / airtime' },
  { id: 'salary', label: 'Salary' },
  { id: 'marketing', label: 'Marketing' },
  { id: 'other', label: 'Other' },
];

const today = () => new Date().toISOString().slice(0, 10);

export function ExpenseManager({ initial }: { initial: ExpenseRow[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<ExpenseRow[]>(initial);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('stock');
  const [amount, setAmount] = useState('');
  const [spentOn, setSpentOn] = useState(today());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, category, amountNaira: amount, spentOn, note }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not save that expense.');
      setRows((prev) => [
        { id: body.id as string, title, category, amount_kobo: Math.round(Number(amount) * 100), spent_on: spentOn, note: note || null },
        ...prev,
      ]);
      setTitle('');
      setAmount('');
      setNote('');
      setNotice('Expense saved.');
      router.refresh(); // recompute the profit cards on the server
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm('Delete this expense?')) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/expenses?id=${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? 'Could not delete that expense.');
      }
      setRows((prev) => prev.filter((r) => r.id !== id));
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}

      <form onSubmit={add} className="card" style={{ display: 'grid', gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Record an expense</h2>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div className="field" style={{ flex: '2 1 220px' }}>
            <label htmlFor="exp-title">What did you spend on?</label>
            <input id="exp-title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder="Cartons of detergent" required />
          </div>
          <div className="field" style={{ flex: '1 1 160px' }}>
            <label htmlFor="exp-cat">Category</label>
            <select id="exp-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div className="field" style={{ flex: '1 1 160px' }}>
            <label htmlFor="exp-amount">Amount (₦)</label>
            <input id="exp-amount" type="number" min={1} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="25000" required />
          </div>
          <div className="field" style={{ flex: '1 1 160px' }}>
            <label htmlFor="exp-date">Date</label>
            <input id="exp-date" type="date" value={spentOn} max={today()} onChange={(e) => setSpentOn(e.target.value)} required />
          </div>
        </div>
        <div className="field">
          <label htmlFor="exp-note">Note (optional)</label>
          <input id="exp-note" type="text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Bought from Challenge market" />
        </div>
        <button className="btn btn-primary" type="submit" disabled={busy || !title.trim() || !amount.trim()}>
          {busy ? 'Saving…' : 'Add expense'}
        </button>
      </form>

      <div>
        <h2 style={{ fontSize: 18 }}>Recorded expenses</h2>
        {rows.length === 0 ? (
          <div className="empty-state">Nothing recorded yet. Add stock, transport or rent above and profit starts making sense.</div>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            {rows.map((r) => (
              <div key={r.id} className="card" style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', padding: 14 }}>
                <div>
                  <strong>{r.title}</strong>
                  <p className="muted" style={{ margin: '3px 0 0', fontSize: 13.5 }}>
                    {CATEGORIES.find((c) => c.id === r.category)?.label ?? 'Other'} · {new Date(r.spent_on).toLocaleDateString('en-NG')}
                    {r.note ? ` · ${r.note}` : ''}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <strong className="mono">{formatNaira(r.amount_kobo)}</strong>
                  <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void remove(r.id)}>
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
