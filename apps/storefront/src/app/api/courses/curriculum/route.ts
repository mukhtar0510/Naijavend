// Course curriculum for the seller who owns the listing.
//
// One endpoint, small operations — the editor sends `op` and only the fields
// that op needs. Everything is read and written through the seller's own
// Supabase client, so the RLS policies on course_sections/course_lessons decide
// ownership; the explicit listing/store checks below are the friendly errors.
import { NextRequest } from 'next/server';
import { getSellerClient, getOwnStore } from '@/lib/auth';
import { apiError, apiOk, internalError } from '@/lib/api';
import { rateLimit, clientIp } from '@/lib/ratelimit';
import { revalidateStore } from '@/lib/revalidate';

const UUID = /^[0-9a-f-]{36}$/i;
const KINDS = new Set(['video', 'text', 'link', 'file']);

type Row = Record<string, unknown>;

function cleanTitle(v: unknown): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 160) : '';
}

function cleanKind(v: unknown): 'video' | 'text' | 'link' | 'file' {
  return typeof v === 'string' && KINDS.has(v) ? (v as 'video' | 'text' | 'link' | 'file') : 'text';
}

function cleanContent(kind: string, v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const text = v.trim().slice(0, 20000);
  if (!text) return null;
  if (kind === 'video' || kind === 'link') {
    // Only https URLs (YouTube, Vimeo, a CDN, our own storage).
    return /^https:\/\/[^\s]+$/i.test(text) ? text.slice(0, 2000) : null;
  }
  return text;
}

export async function GET(req: NextRequest) {
  const sb = await getSellerClient();
  if (!sb) return apiError(401, 'unauthenticated', 'Sign in first.');

  const listingId = req.nextUrl.searchParams.get('listingId') ?? '';
  if (!UUID.test(listingId)) return apiError(400, 'invalid_listing', 'Invalid listing.');

  try {
    const { data: sections, error } = await sb
      .from('course_sections')
      .select('id, title, position, course_lessons(id, title, kind, content, duration_minutes, position, is_preview)')
      .eq('listing_id', listingId)
      .order('position', { ascending: true });
    if (error) return apiError(404, 'not_a_course', 'That listing has no curriculum yet.');
    const rows = (sections ?? []) as unknown as Array<Row & { course_lessons: Row[] }>;
    return apiOk({
      sections: rows.map((s) => ({
        id: s.id,
        title: s.title,
        position: s.position,
        lessons: [...(s.course_lessons ?? [])].sort(
          (a, b) => Number(a.position ?? 0) - Number(b.position ?? 0),
        ),
      })),
    });
  } catch (err) {
    return internalError('course-curriculum-get', err);
  }
}

export async function POST(req: NextRequest) {
  const rl = rateLimit(`course-curriculum:${clientIp(req)}`, 60, 60_000);
  if (!rl.allowed) {
    return apiError(429, 'rate_limited', `Slow down. Try again in ${rl.retryAfterSeconds}s.`);
  }

  const sb = await getSellerClient();
  if (!sb) return apiError(401, 'unauthenticated', 'Sign in first.');
  const store = await getOwnStore<{ id: string; slug: string }>(sb, 'id, slug');
  if (!store) return apiError(404, 'no_store', 'Create your store first.');
  const storeId = (store as { id: string }).id;

  let body: Row;
  try {
    body = (await req.json()) as Row;
  } catch {
    return apiError(400, 'invalid_json', 'Request body must be JSON.');
  }

  const op = String(body.op ?? '');

  async function ownsListing(listingId: unknown): Promise<boolean> {
    if (typeof listingId !== 'string' || !UUID.test(listingId)) return false;
    const { data } = await sb!
      .from('listings')
      .select('id, type')
      .eq('id', listingId)
      .eq('store_id', storeId)
      .eq('type', 'course')
      .maybeSingle();
    return Boolean(data);
  }

  try {
    if (op === 'section.create') {
      if (!(await ownsListing(body.listingId))) {
        return apiError(404, 'listing_not_found', 'Save the course first, then add its curriculum.');
      }
      const title = cleanTitle(body.title);
      if (!title) return apiError(422, 'invalid_title', 'Give the section a name.');
      const { count } = await sb
        .from('course_sections')
        .select('id', { count: 'exact', head: true })
        .eq('listing_id', body.listingId as string);
      const { data, error } = await sb
        .from('course_sections')
        .insert({ listing_id: body.listingId, store_id: storeId, title, position: count ?? 0 })
        .select('id, title, position')
        .single();
      if (error) return internalError('course-section-create', error);
      return apiOk({ section: data }, 201);
    }

    if (op === 'section.update' || op === 'section.delete') {
      const id = String(body.sectionId ?? '');
      if (!UUID.test(id)) return apiError(400, 'invalid_section', 'Invalid section.');
      if (op === 'section.delete') {
        const { error } = await sb.from('course_sections').delete().eq('id', id).eq('store_id', storeId);
        if (error) return internalError('course-section-delete', error);
        return apiOk({ deleted: true });
      }
      const title = cleanTitle(body.title);
      if (!title) return apiError(422, 'invalid_title', 'Give the section a name.');
      const { error } = await sb.from('course_sections').update({ title }).eq('id', id).eq('store_id', storeId);
      if (error) return internalError('course-section-update', error);
      return apiOk({ updated: true });
    }

    if (op === 'lesson.create') {
      const sectionId = String(body.sectionId ?? '');
      if (!UUID.test(sectionId)) return apiError(400, 'invalid_section', 'Invalid section.');
      const { data: section } = await sb
        .from('course_sections')
        .select('id, listing_id')
        .eq('id', sectionId)
        .eq('store_id', storeId)
        .maybeSingle();
      if (!section) return apiError(404, 'section_not_found', 'Section not found.');

      const title = cleanTitle(body.title);
      if (!title) return apiError(422, 'invalid_title', 'Give the lesson a title.');
      const kind = cleanKind(body.kind);
      const content = cleanContent(kind, body.content);
      if ((kind === 'video' || kind === 'link') && !content) {
        return apiError(422, 'invalid_content', 'Add an https link for this lesson.');
      }
      if (kind === 'text' && !content) {
        return apiError(422, 'invalid_content', 'Write the lesson body.');
      }
      const duration = Number(body.durationMinutes);
      const { count } = await sb
        .from('course_lessons')
        .select('id', { count: 'exact', head: true })
        .eq('section_id', sectionId);
      const { data, error } = await sb
        .from('course_lessons')
        .insert({
          section_id: sectionId,
          listing_id: section.listing_id,
          store_id: storeId,
          title,
          kind,
          content,
          duration_minutes: Number.isFinite(duration) && duration > 0 ? Math.min(10000, Math.round(duration)) : null,
          position: count ?? 0,
          is_preview: body.isPreview === true,
        })
        .select('id, title, kind, content, duration_minutes, position, is_preview')
        .single();
      if (error) return internalError('course-lesson-create', error);
      return apiOk({ lesson: data }, 201);
    }

    if (op === 'lesson.update') {
      const id = String(body.lessonId ?? '');
      if (!UUID.test(id)) return apiError(400, 'invalid_lesson', 'Invalid lesson.');
      const patch: Row = {};
      if (body.title !== undefined) {
        const title = cleanTitle(body.title);
        if (!title) return apiError(422, 'invalid_title', 'Give the lesson a title.');
        patch.title = title;
      }
      if (body.kind !== undefined) patch.kind = cleanKind(body.kind);
      if (body.content !== undefined) {
        patch.content = cleanContent(String(patch.kind ?? body.kind ?? 'text'), body.content);
      }
      if (body.durationMinutes !== undefined) {
        const d = Number(body.durationMinutes);
        patch.duration_minutes = Number.isFinite(d) && d > 0 ? Math.min(10000, Math.round(d)) : null;
      }
      if (body.isPreview !== undefined) patch.is_preview = body.isPreview === true;
      if (Object.keys(patch).length === 0) return apiError(422, 'nothing_to_update', 'Nothing to update.');
      const { error } = await sb.from('course_lessons').update(patch).eq('id', id).eq('store_id', storeId);
      if (error) return internalError('course-lesson-update', error);
      return apiOk({ updated: true });
    }

    if (op === 'lesson.delete') {
      const id = String(body.lessonId ?? '');
      if (!UUID.test(id)) return apiError(400, 'invalid_lesson', 'Invalid lesson.');
      const { error } = await sb.from('course_lessons').delete().eq('id', id).eq('store_id', storeId);
      if (error) return internalError('course-lesson-delete', error);
      return apiOk({ deleted: true });
    }

    if (op === 'lesson.attachFile') {
      const id = String(body.lessonId ?? '');
      const path = String(body.path ?? '');
      if (!UUID.test(id) || !path.startsWith('courses/')) {
        return apiError(422, 'invalid_file', 'Upload the file first.');
      }
      const { error } = await sb
        .from('course_lessons')
        .update({ kind: 'file', file_path: path, content: null })
        .eq('id', id)
        .eq('store_id', storeId);
      if (error) return internalError('course-lesson-file', error);
      return apiOk({ updated: true });
    }

    return apiError(400, 'unknown_op', 'Unknown operation.');
  } catch (err) {
    return internalError('course-curriculum-post', err);
  } finally {
    revalidateStore((store as { slug: string }).slug);
  }
}
