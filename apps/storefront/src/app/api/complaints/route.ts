// Public complaints / bugs / disputes — users and sellers tell Kwaravend what
// is wrong. Writes to `complaints` (service role; RLS has no public policies)
// and emails the support inbox. Rate-limited per IP so the queue can't be
// flooded. Order-specific disputes use /api/disputes instead.
import { NextRequest } from 'next/server';
import { BRAND } from '@idevtenancy/shared';
import { apiError, apiOk, internalError } from '@/lib/api';
import { rateLimit, clientIp } from '@/lib/ratelimit';
import { sanitizeText } from '@idevtenancy/shared';
import { sanitizeMultiline } from '@/lib/text';
import { supabaseService } from '@/lib/supabase';
import { sendEmail } from '@/lib/email';

const TYPES = new Set(['complaint', 'dispute', 'bug']);
const ROLES = new Set(['buyer', 'seller', 'visitor']);
const PRIORITIES = new Set(['low', 'medium', 'high', 'critical']);

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const ROLE_LABEL: Record<string, string> = {
  buyer: 'Buyer',
  seller: 'Seller',
  visitor: 'Visitor',
};

export async function POST(req: NextRequest) {
  const rl = rateLimit(`complaint:${clientIp(req)}`, 4, 600_000);
  if (!rl.allowed) {
    return apiError(429, 'rate_limited', `You can send another message in ${Math.ceil(rl.retryAfterSeconds / 60)} minute(s).`);
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return apiError(400, 'invalid_json', 'Request body must be JSON.');
  }

  const type = sanitizeText(body.type, 20);
  const role = sanitizeText(body.role, 20) || 'visitor';
  const title = sanitizeText(body.title, 160);
  const message = sanitizeMultiline(body.message, 4000);
  const email = sanitizeText(body.email, 160);
  const phone = sanitizeText(body.phone, 20);
  const priority = sanitizeText(body.priority, 20) || 'medium';

  if (!TYPES.has(type)) return apiError(422, 'invalid_type', 'Pick what this is about.');
  if (!ROLES.has(role)) return apiError(422, 'invalid_role', 'Tell us whether you are a buyer, seller or visitor.');
  if (title.length < 3) return apiError(422, 'title_too_short', 'Add a short title (at least 3 characters).');
  if (message.length < 5) return apiError(422, 'message_too_short', 'Tell us what happened (at least 5 characters).');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return apiError(422, 'invalid_email', 'That email address does not look right.');
  }

  const finalPriority = PRIORITIES.has(priority) ? priority : 'medium';

  try {
    const svc = supabaseService();
    const { data, error } = await svc
      .from('complaints')
      .insert({
        type,
        title,
        message,
        reporter_role: role,
        reporter_email: email || null,
        reporter_phone: phone || null,
        priority: finalPriority,
      })
      .select('id, created_at')
      .single();
    if (error) throw error;

    // Best-effort notification — never blocks storing the complaint.
    void sendEmail({
      to: BRAND.supportEmail,
      subject: `[${type.toUpperCase()}] ${title}`,
      text: [
        `A new ${type} was submitted on ${BRAND.name}.`,
        '',
        `From: ${ROLE_LABEL[role]}${email ? ` <${email}>` : ''}${phone ? ` · ${phone}` : ''}`,
        `Priority: ${finalPriority}`,
        '',
        message,
        '',
        `Review it in the admin console: ${process.env.NEXT_PUBLIC_ADMIN_URL ?? ''}/`,
      ].join('\n'),
      html: `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#0a0f1a">
        <p>A new <strong>${esc(type)}</strong> was submitted on ${esc(BRAND.name)}.</p>
        <p><strong>From:</strong> ${esc(ROLE_LABEL[role])}${email ? ` &lt;${esc(email)}&gt;` : ''}${phone ? ` · ${esc(phone)}` : ''}<br/>
        <strong>Priority:</strong> ${esc(finalPriority)}</p>
        <blockquote style="margin:12px 0;padding:10px 14px;border-left:3px solid #1456e0;background:#f5f6f9;white-space:pre-wrap">${esc(message)}</blockquote>
        <p style="color:#4b5568;font-size:12px">Review it in the admin console.</p>
      </div>`,
    });

    return apiOk({ complaint: data }, 201);
  } catch (err) {
    return internalError('complaints/create', err);
  }
}
