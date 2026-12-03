'use client';

import { useState } from 'react';
import { AlertTriangle, Bug, CheckCircle2, LifeBuoy, Send, ThumbsDown } from 'lucide-react';

type Role = 'buyer' | 'seller' | 'visitor';
type Type = 'complaint' | 'dispute' | 'bug';

const ROLES: Array<{ value: Role; label: string }> = [
  { value: 'buyer', label: 'I am a buyer' },
  { value: 'seller', label: 'I am a seller' },
  { value: 'visitor', label: 'Just visiting' },
];

const TYPES: Array<{ value: Type; label: string; hint: string; icon: typeof Bug }> = [
  { value: 'complaint', label: 'Complaint', hint: 'A product or seller issue', icon: ThumbsDown },
  { value: 'dispute', label: 'Dispute', hint: 'An order or payment problem', icon: AlertTriangle },
  { value: 'bug', label: 'Bug', hint: 'Something on the site is broken', icon: Bug },
];

const PRIORITIES: Array<{ value: string; label: string }> = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'critical', label: 'Critical' },
];

export function ComplaintsForm() {
  const [role, setRole] = useState<Role>('buyer');
  const [type, setType] = useState<Type>('complaint');
  const [priority, setPriority] = useState('medium');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (title.trim().length < 3) return setError('Add a short title (at least 3 characters).');
    if (message.trim().length < 5) return setError('Tell us what happened (at least 5 characters).');

    setBusy(true);
    try {
      const res = await fetch('/api/complaints', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ role, type, priority, title: title.trim(), message: message.trim(), email: email.trim(), phone: phone.trim() }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setError(json.error?.message ?? 'Could not send your message. Try again.');
        return;
      }
      setDone(true);
      setTitle('');
      setMessage('');
    } catch {
      setError('Network error — try again.');
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="complaint-sent">
        <span className="complaint-sent-ico" aria-hidden>
          <CheckCircle2 size={26} />
        </span>
        <h3>Message received</h3>
        <p>
          Thank you — the Kwaravend team has your report. We email every complaint to{' '}
          <strong>kwaravend@gmail.com</strong> and review it from the admin console. If we need more detail, we will
          reach you on the contact you left.
        </p>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setDone(false)}>
          Send another
        </button>
      </div>
    );
  }

  return (
    <form className="complaint-form" onSubmit={submit}>
      <fieldset className="complaint-field">
        <legend>Who are you?</legend>
        <div className="complaint-chips">
          {ROLES.map((r) => (
            <button
              key={r.value}
              type="button"
              className={`complaint-chip${role === r.value ? ' is-on' : ''}`}
              onClick={() => setRole(r.value)}
              aria-pressed={role === r.value}
            >
              {r.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="complaint-field">
        <legend>What is this about?</legend>
        <div className="complaint-types">
          {TYPES.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.value}
                type="button"
                className={`complaint-type${type === t.value ? ' is-on' : ''}`}
                onClick={() => setType(t.value)}
                aria-pressed={type === t.value}
              >
                <Icon size={17} aria-hidden />
                <span>
                  <strong>{t.label}</strong>
                  <small>{t.hint}</small>
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="complaint-field">
        <legend>How urgent is it?</legend>
        <div className="complaint-chips">
          {PRIORITIES.map((p) => (
            <button
              key={p.value}
              type="button"
              className={`complaint-chip${priority === p.value ? ' is-on' : ''}`}
              onClick={() => setPriority(p.value)}
              aria-pressed={priority === p.value}
            >
              {p.label}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="complaint-label" htmlFor="complaint-title">
        Title
      </label>
      <input
        id="complaint-title"
        className="complaint-input"
        placeholder="One line — what went wrong?"
        maxLength={160}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        required
      />

      <label className="complaint-label" htmlFor="complaint-message">
        Details
      </label>
      <textarea
        id="complaint-message"
        className="complaint-input complaint-textarea"
        placeholder="Order number (if any), what happened, and what you would like us to do."
        rows={5}
        maxLength={4000}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        required
      />

      <div className="complaint-pair">
        <div>
          <label className="complaint-label" htmlFor="complaint-email">
            Email <span className="complaint-optional">(optional)</span>
          </label>
          <input
            id="complaint-email"
            type="email"
            className="complaint-input"
            placeholder="you@example.com"
            maxLength={160}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div>
          <label className="complaint-label" htmlFor="complaint-phone">
            Phone <span className="complaint-optional">(optional)</span>
          </label>
          <input
            id="complaint-phone"
            type="tel"
            className="complaint-input"
            placeholder="+234…"
            maxLength={20}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="complaint-actions">
        <span className="complaint-note">
          <LifeBuoy size={14} aria-hidden /> Goes straight to the Kwaravend team.
        </span>
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
          {busy ? 'Sending…' : <><Send size={14} aria-hidden /> Send report</>}
        </button>
      </div>
    </form>
  );
}
