'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Bug, Mail, MessageSquare, RefreshCw, Send, ThumbsDown, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

type Complaint = {
  id: string;
  created_at: string;
  type: 'dispute' | 'bug' | 'complaint';
  title: string;
  message: string;
  reporter_email: string | null;
  reporter_phone: string | null;
  status: 'open' | 'in_progress' | 'resolved';
  priority: 'low' | 'medium' | 'high' | 'critical';
};

const TYPE_META: Record<string, { label: string; icon: any; color: string }> = {
  dispute: { label: 'Dispute', icon: AlertTriangle, color: 'text-amber-500' },
  bug: { label: 'Bug', icon: Bug, color: 'text-red-500' },
  complaint: { label: 'Complaint', icon: ThumbsDown, color: 'text-purple-500' },
};

const PRIORITY_TONE: Record<string, string> = {
  low: 'secondary',
  medium: 'warning',
  high: 'danger',
  critical: 'danger',
};

const STATUS_TONE: Record<string, string> = {
  open: 'warning',
  in_progress: 'secondary',
  resolved: 'success',
};

export function ComplaintsBoard() {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'dispute' | 'bug' | 'complaint'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'in_progress' | 'resolved'>('all');

  // New complaint form
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formType, setFormType] = useState<'dispute' | 'bug' | 'complaint'>('complaint');
  const [formTitle, setFormTitle] = useState('');
  const [formMessage, setFormMessage] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formPriority, setFormPriority] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filter !== 'all') params.set('type', filter);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      const res = await fetch(`/api/admin/complaints?${params}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not load complaints.');
      setComplaints(body.complaints ?? []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [filter, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submitComplaint(e: React.FormEvent) {
    e.preventDefault();
    if (!formTitle.trim() || !formMessage.trim()) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/complaints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: formType,
          title: formTitle.trim(),
          message: formMessage.trim(),
          reporter_email: formEmail.trim() || null,
          reporter_phone: formPhone.trim() || null,
          priority: formPriority,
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
      setSubmitting(false);
    }
  }

  async function updateStatus(id: string, status: 'open' | 'in_progress' | 'resolved') {
    try {
      const res = await fetch('/api/admin/complaints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not update status.');
      setNotice(`Complaint marked ${status}.`);
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section aria-label="Complaints and bugs" className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <span className="admin-eyebrow">Support</span>
          <h2 className="text-2xl font-bold tracking-tight mt-1">Complaints & Bugs</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Disputes, bugs, and complaints from buyers, sellers, and staff. Everything here is forwarded to kwaravend@gmail.com.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="icon" onClick={() => void load()} aria-label="Refresh" title="Refresh">
            <RefreshCw className="h-4 w-4" />
          </Button>
          <Button onClick={() => setShowForm(!showForm)}>
            <MessageSquare className="h-4 w-4 mr-2" />
            {showForm ? 'Cancel' : 'New complaint'}
          </Button>
        </div>
      </div>

      {/* Email notice */}
      <Card className="p-4 bg-blue-50/50 dark:bg-blue-950/20 border-blue-200/50 dark:border-blue-800/30">
        <div className="flex items-center gap-3">
          <Mail className="h-5 w-5 text-blue-500 flex-shrink-0" />
          <div>
            <p className="text-sm font-medium text-blue-700 dark:text-blue-300">Email notifications enabled</p>
            <p className="text-xs text-blue-600/80 dark:text-blue-400/80">
              Every new complaint is automatically emailed to <strong>kwaravend@gmail.com</strong>. Status updates are also logged in the admin audit trail.
            </p>
          </div>
        </div>
      </Card>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      {/* New complaint form */}
      {showForm && (
        <Card className="p-6 space-y-4">
          <h3 className="font-semibold text-lg">Submit a new complaint</h3>
          <form onSubmit={submitComplaint} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Type</label>
                <div className="flex gap-2">
                  {(['dispute', 'bug', 'complaint'] as const).map((t) => {
                    const meta = TYPE_META[t];
                    const Icon = meta.icon;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setFormType(t)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                          formType === t
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border/50 hover:border-border'
                        }`}
                      >
                        <Icon className={`h-3.5 w-3.5 ${meta.color}`} />
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Priority</label>
                <div className="flex gap-2">
                  {(['low', 'medium', 'high', 'critical'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setFormPriority(p)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium capitalize transition-colors ${
                        formPriority === p
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border/50 hover:border-border'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Title</label>
              <Input
                placeholder="Brief summary of the issue"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                required
              />
            </div>

            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Description</label>
              <textarea
                className="w-full rounded-lg border border-border/50 bg-background px-3 py-2 text-sm min-h-[120px] resize-y focus:outline-none focus:ring-2 focus:ring-primary/50"
                placeholder="Describe the issue in detail..."
                value={formMessage}
                onChange={(e) => setFormMessage(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Reporter email (optional)</label>
                <Input
                  type="email"
                  placeholder="user@example.com"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Reporter phone (optional)</label>
                <Input
                  type="tel"
                  placeholder="+234..."
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting || !formTitle.trim() || !formMessage.trim()}>
                {submitting ? (
                  <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Send className="h-4 w-4 mr-2" />
                )}
                {submitting ? 'Submitting...' : 'Submit & Email'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 bg-muted/50 rounded-lg p-1">
          {(['all', 'dispute', 'bug', 'complaint'] as const).map((t) => {
            const meta = t === 'all' ? null : TYPE_META[t];
            const Icon = meta?.icon;
            return (
              <button
                key={t}
                onClick={() => setFilter(t)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  filter === t ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {Icon && <Icon className={`h-3.5 w-3.5 ${meta.color}`} />}
                {t === 'all' ? 'All types' : meta?.label}
              </button>
            );
          })}
        </div>
        <div className="flex gap-1 bg-muted/50 rounded-lg p-1">
          {(['all', 'open', 'in_progress', 'resolved'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                statusFilter === s ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {s === 'all' ? 'All status' : s.replace('_', ' ')}
            </button>
          ))}
        </div>
        <span className="ml-auto text-xs font-medium text-muted-foreground">{complaints.length} shown</span>
      </div>

      {loading && complaints.length === 0 ? (
        <Card className="p-12 text-center text-sm text-muted-foreground">
          <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 opacity-50" />
          Loading complaints…
        </Card>
      ) : complaints.length === 0 ? (
        <Card className="p-12 text-center text-sm text-muted-foreground">
          <MessageSquare className="h-8 w-8 mx-auto mb-2 opacity-40" />
          No complaints match your filters.
        </Card>
      ) : (
        <div className="space-y-3">
          {complaints.map((c) => {
            const meta = TYPE_META[c.type];
            const Icon = meta.icon;
            return (
              <Card key={c.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Icon className={`h-5 w-5 flex-shrink-0 ${meta.color}`} />
                    <div className="min-w-0">
                      <h4 className="font-semibold text-sm truncate">{c.title}</h4>
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        <Badge variant={PRIORITY_TONE[c.priority] as any}>{c.priority}</Badge>
                        <Badge variant={STATUS_TONE[c.status] as any}>{c.status.replace('_', ' ')}</Badge>
                        <span className="text-xs text-muted-foreground">
                          {new Date(c.created_at).toLocaleString('en-NG', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-1 flex-shrink-0">
                    {c.status === 'open' && (
                      <Button size="sm" variant="outline" onClick={() => updateStatus(c.id, 'in_progress')}>
                        <Zap className="h-3 w-3 mr-1" />
                        Start
                      </Button>
                    )}
                    {c.status !== 'resolved' && (
                      <Button size="sm" variant="outline" onClick={() => updateStatus(c.id, 'resolved')}>
                        Resolve
                      </Button>
                    )}
                  </div>
                </div>
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">{c.message}</p>
                {(c.reporter_email || c.reporter_phone) && (
                  <div className="text-xs text-muted-foreground flex gap-3">
                    {c.reporter_email && <span>📧 {c.reporter_email}</span>}
                    {c.reporter_phone && <span>📱 {c.reporter_phone}</span>}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
