// Learner access to a purchased course. The access token is permanent (like a
// Selar course link) and only ever leaves the server for the buyer who has it.
// Lesson bodies are read with the service role because course_lessons has no
// anon policy; files are handed out as short-lived signed URLs.
import { NextRequest } from 'next/server';
import { supabaseService } from '@/lib/supabase';
import { apiError, apiOk, internalError } from '@/lib/api';
import { rateLimit, clientIp } from '@/lib/ratelimit';

const TOKEN = /^[a-f0-9]{64}$/i;
const BUCKET = 'digital-goods';

type Enrollment = {
  id: string;
  listing_id: string;
  revoked_at: string | null;
  listings:
    | { title: string; description: string | null; image_urls: string[] | null; store_id: string; stores: { name: string; slug: string } | null }
    | null;
};

async function loadEnrollment(token: string) {
  const sb = supabaseService();
  const { data } = await sb
    .from('course_enrollments')
    .select('id, listing_id, revoked_at, listings(title, description, image_urls, store_id, stores(name, slug))')
    .eq('access_token', token)
    .maybeSingle();
  return (data as unknown as Enrollment | null) ?? null;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const rl = rateLimit(`learn:${clientIp(req)}`, 60, 60_000);
  if (!rl.allowed) return apiError(429, 'rate_limited', 'Slow down a moment.');

  const { token } = await params;
  if (!TOKEN.test(token)) return apiError(404, 'not_found', 'That course link is not valid.');

  try {
    const enrollment = await loadEnrollment(token);
    if (!enrollment || enrollment.revoked_at) {
      return apiError(404, 'not_found', 'That course link is not valid.');
    }
    const listing = enrollment.listings;
    if (!listing) return apiError(404, 'not_found', 'That course is no longer available.');

    const sb = supabaseService();
    const [{ data: sections }, { data: lessons }, { data: progress }] = await Promise.all([
      sb
        .from('course_sections')
        .select('id, title, position')
        .eq('listing_id', enrollment.listing_id)
        .order('position', { ascending: true }),
      sb
        .from('course_lessons')
        .select('id, section_id, title, kind, content, file_path, duration_minutes, position')
        .eq('listing_id', enrollment.listing_id)
        .order('position', { ascending: true }),
      sb.from('course_lesson_progress').select('lesson_id').eq('enrollment_id', enrollment.id),
    ]);

    // Private files: one signed URL per file lesson, valid for an hour.
    const fileUrls: Record<string, string | null> = {};
    for (const lesson of (lessons ?? []) as Array<{ id: string; kind: string; file_path: string | null }>) {
      if (lesson.kind === 'file' && lesson.file_path) {
        const { data: signed } = await sb.storage.from(BUCKET).createSignedUrl(lesson.file_path, 3600);
        fileUrls[lesson.id] = signed?.signedUrl ?? null;
      }
    }

    const done = new Set(((progress ?? []) as Array<{ lesson_id: string }>).map((p) => p.lesson_id));

    return apiOk({
      course: {
        title: listing.title,
        description: listing.description,
        imageUrl: (listing.image_urls ?? []).find((u) => typeof u === 'string' && /^https?:\/\//.test(u)) ?? null,
        storeName: listing.stores?.name ?? 'Store',
        storeSlug: listing.stores?.slug ?? '',
      },
      sections: ((sections ?? []) as Array<{ id: string; title: string; position: number }>).map((s) => ({
        id: s.id,
        title: s.title,
        lessons: ((lessons ?? []) as Array<Record<string, unknown>>)
          .filter((l) => l.section_id === s.id)
          .map((l) => ({
            id: l.id as string,
            title: l.title as string,
            kind: l.kind as string,
            content: l.kind === 'file' ? null : (l.content as string | null),
            fileUrl: l.kind === 'file' ? (fileUrls[l.id as string] ?? null) : null,
            durationMinutes: (l.duration_minutes as number | null) ?? null,
            completed: done.has(l.id as string),
          })),
      })),
      completedCount: done.size,
      lessonCount: (lessons ?? []).length,
    });
  } catch (err) {
    return internalError('learn-get', err);
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const rl = rateLimit(`learn-progress:${clientIp(req)}`, 120, 60_000);
  if (!rl.allowed) return apiError(429, 'rate_limited', 'Slow down a moment.');

  const { token } = await params;
  if (!TOKEN.test(token)) return apiError(404, 'not_found', 'That course link is not valid.');

  let body: { lessonId?: unknown; completed?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return apiError(400, 'invalid_json', 'Request body must be JSON.');
  }
  const lessonId = typeof body.lessonId === 'string' ? body.lessonId : '';
  if (!/^[0-9a-f-]{36}$/i.test(lessonId)) return apiError(400, 'invalid_lesson', 'Invalid lesson.');

  try {
    const enrollment = await loadEnrollment(token);
    if (!enrollment || enrollment.revoked_at) {
      return apiError(404, 'not_found', 'That course link is not valid.');
    }
    const sb = supabaseService();

    // The lesson must belong to this course — the token alone is not enough.
    const { data: lesson } = await sb
      .from('course_lessons')
      .select('id')
      .eq('id', lessonId)
      .eq('listing_id', enrollment.listing_id)
      .maybeSingle();
    if (!lesson) return apiError(404, 'lesson_not_found', 'Lesson not found in this course.');

    if (body.completed === false) {
      await sb
        .from('course_lesson_progress')
        .delete()
        .eq('enrollment_id', enrollment.id)
        .eq('lesson_id', lessonId);
      return apiOk({ completed: false });
    }

    const { error } = await sb
      .from('course_lesson_progress')
      .upsert({ enrollment_id: enrollment.id, lesson_id: lessonId }, { onConflict: 'enrollment_id,lesson_id' });
    if (error) return internalError('learn-progress', error);
    return apiOk({ completed: true });
  } catch (err) {
    return internalError('learn-post', err);
  }
}
