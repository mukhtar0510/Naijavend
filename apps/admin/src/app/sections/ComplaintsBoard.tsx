'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Bug, Mail, MessageSquare, RefreshCw, Send, ThumbsDown } from 'lucide-react';

type Reply = {
  id: string;
  author: 'admin' | 'reporter';
  author_email: string | null;
  body: string;
  created_at: string;
};

type Complaint = {
  id: string;
  created_at: string;
  type: 'complaint' | 'dispute' | 'bug';
  title: string;
  message: string;
  reporter_role: 'buyer' | 'seller' | 'visitor';
  reporter_email: string | null;
  reporter_phone: string | null;
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'in_progress' | 'resolved';
  admin_note: string;
  complaint_replies?: Reply[];
};

const TYPE_META: Record<string, { label: string; icon: typeof Bug }> = {
  dispute: { label: 'Dispute', icon: AlertTriangle },
  bug: { label: 'Bug', icon: Bug },
  complaint: { label: 'Complaint', icon: ThumbsDown },
};

const ROLE_LABEL: Record<string, string> = {
  buyer: 'Buyer',
  seller: 'Seller',
  visitor: 'Visitor',
};

const TYPE_TABS = [
  { key: 'all', label: 'All types' },
  { key: 'complaint', label: 'Complaints' },
  { key: 'dispute', label: 'Disputes' },
  { key: 'bug', label: 'Bugs' },
];

const STATUS_TABS = [
  { key: 'all', label: 'All status' },
  { key: 'open', label: 'Open' },
  { key: 'in_progress', label: 'In progress' },
  { key: 'resolved', label: 'Resolved' },
];

export function ComplaintsBoard() {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [type, setType] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyingId, setReplyingId] = useState<string | null>(null);

  // New complaint form
  const [showForm, setShowForm] = useState(false);
  const [formType, setFormType] = useState<'complaint' | 'dispute' | 'bug'>('complaint');
  const [formPriority, setFormPriority] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [formRole, setFormRole] = useState<'buyer' | 'seller' | 'visitor'>('buyer');
  const [formTitle, setFormTitle] = useState('');
  const [formMessage, setFormMessage] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (type !== 'all') params.set('type', type);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      const res = await fetch(`/api/admin/complaints?${params}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not load complaints.');
      setComplaints(body.complaints ?? []);
      setCounts(body.counts ?? {});
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [type, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submitComplaint(e: React.FormEvent) {
    e.preventDefault();
    if (!formTitle.trim() || !formMessage.trim() || busy) return;
    setBusy('form');
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/complaints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: formType,
          priority: formPriority,
          reporter_role: formRole,
          title: formTitle.trim(),
          message: formMessage.trim(),
          reporter_email: formEmail.trim(),
          reporter_phone: formPhone.trim(),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not submit complaint.');
      setNotice('Complaint submitted and emailed to kwaravend@gmail.com.');
      setShowForm(false);
      setFormTitle('');
      setFormMessage('');
      setFormEmail('');
      setFormPhone('');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function sendReply(id: string) {
    const reply = (replyDrafts[id] ?? '').trim();
    if (!reply || replyingId) return;
    setReplyingId(id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/complaints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, reply }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not send reply.');
      setReplyDrafts((d) => ({ ...d, [id]: '' }));
      setNotice(body?.emailed ? 'Reply sent and emailed to the reporter.' : 'Reply added to the complaint.');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setReplyingId(null);
    }
  }

  async function updateStatus(id: string, status: 'open' | 'in_progress' | 'resolved') {
    setBusy(id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/complaints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not update status.');
      setNotice(`Complaint marked ${status.replace('_', ' ')}.`);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Complaints and bugs">
      <div className="admin-section-head">
        <div>
          <span className="admin-eyebrow">Trust &amp; support</span>
          <h2>Complaints &amp; bugs</h2>
          <p className="admin-section-sub">
            Disputes, bugs and complaints from buyers, sellers and visitors. New entries are emailed to{' '}
            kwaravend@gmail.com and every change is audited.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="admin-icon-btn"
            onClick={() => void load()}
            aria-label="Refresh complaints"
            title="Refresh"
          >
            <RefreshCw size={17} />
          </button>
          <button
            type="button"
            className={showForm ? 'btn btn-outline btn-sm' : 'btn btn-primary btn-sm'}
            onClick={() => setShowForm((v) => !v)}
          >
            {showForm ? 'Cancel' : 'New complaint'}
          </button>
        </div>
      </div>

      <div className="kv-notice">
        <Mail size={16} />
        <div>
          <strong>Email notifications enabled</strong>
          <small>
            Every new complaint is automatically emailed to kwaravend@gmail.com. Status updates are logged in the admin
            audit trail.
          </small>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      {showForm && (
        <div className="kv-panel" style={{ padding: 'clamp(16px, 3vw, 24px)', marginBottom: 16 }}>
          <h3 className="kv-h3" style={{ marginTop: 0 }}>
            Submit a new complaint
          </h3>
          <form className="kv-form" onSubmit={submitComplaint}>
            <div className="kv-form-pair">
              <div className="kv-field">
                <label>Type</label>
                <div className="kv-chips">
                  {(['complaint', 'dispute', 'bug'] as const).map((t) => {
                    const meta = TYPE_META[t];
                    const Icon = meta.icon;
                    return (
                      <button
                        key={t}
                        type="button"
                        className={`kv-chip${formType === t ? ' is-on' : ''}`}
                        onClick={() => setFormType(t)}
                        aria-pressed={formType === t}
                      >
                        <Icon size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="kv-field">
                <label>Priority</label>
                <div className="kv-chips">
                  {(['low', 'medium', 'high', 'critical'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      className={`kv-chip${formPriority === p ? ' is-on' : ''}`}
                      onClick={() => setFormPriority(p)}
                      aria-pressed={formPriority === p}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="kv-form-pair">
              <div className="kv-field">
                <label>Reported by</label>
                <div className="kv-chips">
                  {(['buyer', 'seller', 'visitor'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={`kv-chip${formRole === r ? ' is-on' : ''}`}
                      onClick={() => setFormRole(r)}
                      aria-pressed={formRole === r}
                    >
                      {ROLE_LABEL[r]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="kv-field">
                <label>Priority summary</label>
                <input
                  className="kv-input"
                  value={`${formType} · ${formPriority}`}
                  readOnly
                  aria-label="Selection summary"
                  tabIndex={-1}
                />
              </div>
            </div>

            <div className="kv-field">
              <label htmlFor="complaint-title">Title</label>
              <input
                id="complaint-title"
                className="kv-input"
                placeholder="Brief summary of the issue"
                maxLength={160}
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                required
              />
            </div>

            <div className="kv-field">
              <label htmlFor="complaint-message">Description</label>
              <textarea
                id="complaint-message"
                className="kv-textarea"
                placeholder="Describe the issue in detail — order number (if any), what happened, what you would like."
                maxLength={4000}
                value={formMessage}
                onChange={(e) => setFormMessage(e.target.value)}
                required
              />
            </div>

            <div className="kv-form-pair">
              <div className="kv-field">
                <label htmlFor="complaint-email">Reporter email (optional)</label>
                <input
                  id="complaint-email"
                  type="email"
                  className="kv-input"
                  placeholder="user@example.com"
                  maxLength={160}
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                />
              </div>
              <div className="kv-field">
                <label htmlFor="complaint-phone">Reporter phone (optional)</label>
                <input
                  id="complaint-phone"
                  type="tel"
                  className="kv-input"
                  placeholder="+234…"
                  maxLength={20}
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                />
              </div>
            </div>

            <div className="kv-actions kv-actions-end">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowForm(false)}>
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={busy === 'form' || !formTitle.trim() || !formMessage.trim()}
              >
                {busy === 'form' ? 'Submitting…' : 'Submit & email'}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="kv-toolbar">
        <div className="kv-tabs" role="tablist" aria-label="Complaint type">
          {TYPE_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={type === t.key}
              className={`kv-tab${type === t.key ? ' is-on' : ''}`}
              onClick={() => setType(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="kv-tabs" role="tablist" aria-label="Complaint status">
          {STATUS_TABS.map((s) => (
            <button
              key={s.key}
              type="button"
              role="tab"
              aria-selected={statusFilter === s.key}
              className={`kv-tab${statusFilter === s.key ? ' is-on' : ''}`}
              onClick={() => setStatusFilter(s.key)}
            >
              {s.label}
              {s.key !== 'all' && counts[s.key] ? <span className="kv-tab-count">{counts[s.key]}</span> : null}
            </button>
          ))}
        </div>
        <span className="kv-count">{complaints.length} shown</span>
      </div>

      {loading && complaints.length === 0 ? (
        <div className="kv-panel kv-empty">Loading complaints…</div>
      ) : complaints.length === 0 ? (
        <div className="kv-panel kv-empty">
          <strong>Nothing here yet.</strong>
          <span>Complaints sent from the marketplace or filed here appear in this queue.</span>
        </div>
      ) : (
        <div className="kv-list">
          {complaints.map((c) => {
            const meta = TYPE_META[c.type] ?? TYPE_META.complaint;
            const Icon = meta.icon;
            const replies = c.complaint_replies ?? [];
            return (
              <article key={c.id} className="kv-panel kv-complaint">
                <header className="kv-dispute-head">
                  <span className={`kv-dispute-ico is-${c.type}`} aria-hidden>
                    <Icon size={16} />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong>{c.title}</strong>
                    <p className="kv-sub">
                      {meta.label} · {ROLE_LABEL[c.reporter_role] ?? 'Visitor'} ·{' '}
                      {new Date(c.created_at).toLocaleString('en-NG', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                  <span className={`kv-pill is-${c.status}`}>{c.status.replace('_', ' ')}</span>
                </header>

                <div className="kv-complaint-meta">
                  <span className={`kv-pill is-${c.priority}`}>{c.priority} priority</span>
                  <span className="kv-pill is-refunded">{meta.label}</span>
                </div>

                <p className="kv-complaint-msg">{c.message}</p>

                {(c.reporter_email || c.reporter_phone) && (
                  <div className="kv-complaint-contact">
                    {c.reporter_email && <span>📧 {c.reporter_email}</span>}
                    {c.reporter_phone && <span>📱 {c.reporter_phone}</span>}
                  </div>
                )}

                {c.admin_note && <p className="kv-complaint-note">{c.admin_note}</p>}

                <div className="kv-thread">
                  <div className="kv-thread-head">
                    <MessageSquare size={14} />
                    <span>
                      {replies.length === 0
                        ? 'No replies yet'
                        : `${replies.length} repl${replies.length === 1 ? 'y' : 'ies'}`}
                    </span>
                  </div>

                  {replies.map((r) => (
                    <div key={r.id} className="kv-reply">
                      <div className="kv-reply-meta">
                        <strong>{r.author === 'admin' ? 'Kwaravend support' : 'Reporter'}</strong>
                        <time dateTime={r.created_at}>
                          {new Date(r.created_at).toLocaleString('en-NG', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </time>
                      </div>
                      <p>{r.body}</p>
                    </div>
                  ))}

                  <div className="kv-reply-form">
                    <textarea
                      className="kv-textarea"
                      rows={2}
                      placeholder={
                        c.reporter_email
                          ? `Reply to ${c.reporter_email} — it is emailed to them too`
                          : 'Reply to this complaint (no reporter email on file)'
                      }
                      maxLength={4000}
                      value={replyDrafts[c.id] ?? ''}
                      onChange={(e) => setReplyDrafts((d) => ({ ...d, [c.id]: e.target.value }))}
                      aria-label={`Reply to ${c.title}`}
                    />
                    <div className="kv-reply-actions">
                      <span className="kv-reply-hint">
                        {c.reporter_email ? 'Emailed to reporter' : 'Internal only'}
                      </span>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={replyingId === c.id || !(replyDrafts[c.id] ?? '').trim()}
                        onClick={() => void sendReply(c.id)}
                      >
                        <Send size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                        {replyingId === c.id ? 'Sending…' : 'Send reply'}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="kv-actions">
                  {c.status === 'open' && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={busy === c.id}
                      onClick={() => void updateStatus(c.id, 'in_progress')}
                    >
                      Start
                    </button>
                  )}
                  {c.status !== 'resolved' && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy === c.id}
                      onClick={() => void updateStatus(c.id, 'resolved')}
                    >
                      Resolve
                    </button>
                  )}
                  {c.status === 'resolved' && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={busy === c.id}
                      onClick={() => void updateStatus(c.id, 'open')}
                    >
                      Reopen
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
