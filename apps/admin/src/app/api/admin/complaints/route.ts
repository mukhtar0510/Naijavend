// Complaints & bugs queue — platform-wide reports from buyers, sellers and
// visitors (order-specific issues live in /api/admin/disputes). Admins can
// create an entry, move it through open -> in_progress -> resolved, and add a
// note. Every change is audited; new entries are emailed to the owner inbox.
import { NextRequest } from 'next/server';
import { audit, requireAdminActor } from '@/lib/admin';
import { apiError, apiOk, internalError } from '@/lib/api';

const OWNER_INBOX = 'kwaravend@gmail.com';
const TYPES = new Set(['complaint', 'dispute', 'bug']);
const ROLES = new Set(['buyer', 'seller', 'visitor']);
const PRIORITIES = new Set(['low', 'medium', 'high', 'critical']);
const STATUSES = new Set(['open', 'in_progress', 'resolved']);

function clean(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}

async function notifyOwner(input: {
  type: string;
  title: string;
  message: string;
  role: string;
  email: string;
  phone: string;
  priority: string;
}): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) return; // silent no-op until Resend is configured
  const esc = (s: string) =>
    s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [OWNER_INBOX],
        subject: `[${input.type.toUpperCase()}] ${input.title}`,
        text: [
          `New ${input.type} filed in the Kwaravend admin console.`,
          '',
          `From: ${input.role}${input.email ? ` <${input.email}>` : ''}${input.phone ? ` · ${input.phone}` : ''}`,
          `Priority: ${input.priority}`,
          '',
          input.message,
        ].join('\n'),
        html: `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#0a0f1a">
          <p>New <strong>${esc(input.type)}</strong> filed in the Kwaravend admin console.</p>
          <p><strong>From:</strong> ${esc(input.role)}${input.email ? ` &lt;${esc(input.email)}&gt;` : ''}${input.phone ? ` · ${esc(input.phone)}` : ''}<br/>
          <strong>Priority:</strong> ${esc(input.priority)}</p>
          <blockquote style="margin:12px 0;padding:10px 14px;border-left:3px solid #1456e0;background:#f5f6f9;white-space:pre-wrap">${esc(input.message)}</blockquote>
        </div>`,
      }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    // Notification failures never block recording the complaint.
  }
}

// Email the reporter that an admin replied (only when they left an address).
async function notifyReporter(input: {
  to: string;
  title: string;
  body: string;
  adminEmail: string;
}): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from || !input.to) return;
  const esc = (s: string) =>
    s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: `Re: ${input.title} — Kwaravend support`,
        text: [
          `Kwaravend support replied to your report "${input.title}".`,
          '',
          input.body,
          '',
          'Reply to this email if you need anything else.',
        ].join('\n'),
        html: `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#0a0f1a">
          <p>Kwaravend support replied to your report <strong>${esc(input.title)}</strong>.</p>
          <blockquote style="margin:12px 0;padding:10px 14px;border-left:3px solid #1456e0;background:#f5f6f9;white-space:pre-wrap">${esc(input.body)}</blockquote>
          <p style="color:#4b5568;font-size:12px">Reply to this email if you need anything else.</p>
        </div>`,
      }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    // Reply delivery failures never block the reply itself.
  }
}

export async function GET(req: NextRequest) {
  const actor = await requireAdminActor();
  if ('error' in actor) return apiError(actor.status, 'forbidden', actor.error);

  const type = req.nextUrl.searchParams.get('type') ?? '';
  const status = req.nextUrl.searchParams.get('status') ?? '';

  try {
    let query = actor.svc
      .from('complaints')
      .select(
        'id, type, title, message, reporter_role, reporter_email, reporter_phone, priority, status, admin_note, created_at, updated_at, complaint_replies ( id, author, author_email, body, created_at )',
      )
      .order('created_at', { ascending: false })
      .order('created_at', { referencedTable: 'complaint_replies', ascending: true })
      .limit(200);
    if (TYPES.has(type)) query = query.eq('type', type);
    if (STATUSES.has(status)) query = query.eq('status', status);

    const [{ data, error }, ...counts] = await Promise.all([
      query,
      ...['open', 'in_progress', 'resolved'].map((s) =>
        actor.svc.from('complaints').select('id', { count: 'exact', head: true }).eq('status', s),
      ),
      ...['complaint', 'dispute', 'bug'].map((t) =>
        actor.svc.from('complaints').select('id', { count: 'exact', head: true }).eq('type', t),
      ),
    ]);
    if (error) return apiError(500, 'query_failed', error.message);

    return apiOk({
      complaints: data ?? [],
      counts: {
        open: counts[0]?.count ?? 0,
        in_progress: counts[1]?.count ?? 0,
        resolved: counts[2]?.count ?? 0,
      },
      typeCounts: {
        complaint: counts[3]?.count ?? 0,
        dispute: counts[4]?.count ?? 0,
        bug: counts[5]?.count ?? 0,
      },
    });
  } catch (err) {
    return internalError('admin-complaints', err);
  }
}

export async function POST(req: NextRequest) {
  const actor = await requireAdminActor();
  if ('error' in actor) return apiError(actor.status, 'forbidden', actor.error);

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return apiError(400, 'invalid_json', 'Request body must be JSON.');
  }

  // Reply to an existing complaint.
  if (typeof body.id === 'string' && body.id && typeof body.reply === 'string') {
    const id = clean(body.id, 40);
    if (!/^[0-9a-f-]{36}$/i.test(id)) return apiError(400, 'invalid_id', 'Invalid complaint.');
    const reply = clean(body.reply, 4000);
    if (reply.length < 1) return apiError(422, 'reply_empty', 'Write a reply first.');

    try {
      const { data: complaint, error: findError } = await actor.svc
        .from('complaints')
        .select('id, title, reporter_email, status')
        .eq('id', id)
        .maybeSingle();
      if (findError) return apiError(500, 'query_failed', findError.message);
      if (!complaint) return apiError(404, 'not_found', 'Complaint not found.');

      const { data, error } = await actor.svc
        .from('complaint_replies')
        .insert({ complaint_id: id, author: 'admin', author_email: actor.email, body: reply })
        .select('id, author, author_email, body, created_at')
        .single();
      if (error) return apiError(500, 'reply_failed', error.message);

      await actor.svc.from('complaints').update({ updated_at: new Date().toISOString() }).eq('id', id);
      await audit(actor.email, 'complaint_replied', { userId: null }, { complaintId: id });

      const emailed = Boolean(complaint.reporter_email);
      if (complaint.reporter_email) {
        void notifyReporter({
          to: complaint.reporter_email,
          title: complaint.title,
          body: reply,
          adminEmail: actor.email,
        });
      }

      return apiOk({ reply: data, emailed }, 201);
    } catch (err) {
      return internalError('admin-complaints-reply', err);
    }
  }

  // Update an existing complaint's status / note.
  if (typeof body.id === 'string' && body.id) {
    const id = clean(body.id, 40);
    if (!/^[0-9a-f-]{36}$/i.test(id)) return apiError(400, 'invalid_id', 'Invalid complaint.');

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.status === 'string') {
      const status = clean(body.status, 20);
      if (!STATUSES.has(status)) return apiError(422, 'invalid_status', 'Unknown complaint status.');
      patch.status = status;
    }
    if (typeof body.admin_note === 'string') patch.admin_note = clean(body.admin_note, 2000);
    if (Object.keys(patch).length === 1) return apiError(422, 'nothing_to_update', 'No changes supplied.');

    try {
      const { error } = await actor.svc.from('complaints').update(patch).eq('id', id);
      if (error) return apiError(500, 'update_failed', error.message);
      await audit(actor.email, `complaint_${patch.status ?? 'note'}`, { userId: null }, { complaintId: id });
      return apiOk({ updated: true });
    } catch (err) {
      return internalError('admin-complaints-post', err);
    }
  }

  // Create a complaint from inside the console.
  const type = clean(body.type, 20) || 'complaint';
  const role = clean(body.reporter_role, 20) || 'visitor';
  const title = clean(body.title, 160);
  const message = clean(body.message, 4000);
  const email = clean(body.reporter_email, 160);
  const phone = clean(body.reporter_phone, 20);
  const priority = clean(body.priority, 20) || 'medium';

  if (!TYPES.has(type)) return apiError(422, 'invalid_type', 'Unknown complaint type.');
  if (!ROLES.has(role)) return apiError(422, 'invalid_role', 'Unknown reporter role.');
  if (title.length < 3) return apiError(422, 'title_too_short', 'Add a short title (at least 3 characters).');
  if (message.length < 5) return apiError(422, 'message_too_short', 'Add a little more detail.');

  try {
    const { data, error } = await actor.svc
      .from('complaints')
      .insert({
        type,
        title,
        message,
        reporter_role: role,
        reporter_email: email || null,
        reporter_phone: phone || null,
        priority: PRIORITIES.has(priority) ? priority : 'medium',
      })
      .select('id, created_at')
      .single();
    if (error) return apiError(500, 'insert_failed', error.message);

    await audit(actor.email, 'complaint_created', { userId: null }, { complaintId: data?.id, type });
    void notifyOwner({ type, title, message, role, email, phone, priority });
    return apiOk({ complaint: data }, 201);
  } catch (err) {
    return internalError('admin-complaints-create', err);
  }
}
