// Upload a private file for one course lesson (workbook, PDF, audio).
// Same bucket and limits as digital product files; the learner route hands out
// short-lived signed URLs only to enrolled buyers.
import { NextRequest } from 'next/server';
import { getSellerClient, getOwnStore } from '@/lib/auth';
import { supabaseService } from '@/lib/supabase';
import { apiError, apiOk, internalError } from '@/lib/api';
import { rateLimit, clientIp } from '@/lib/ratelimit';

const ALLOWED_EXT = new Set(['pdf', 'epub', 'mobi', 'zip', 'txt', 'md', 'csv', 'doc', 'docx', 'mp3', 'wav', 'mp4']);
const BUCKET = 'digital-goods';
const MAX_BYTES = 50 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const rl = rateLimit(`course-file:${clientIp(req)}`, 10, 60_000);
  if (!rl.allowed) {
    return apiError(429, 'rate_limited', `Too many uploads. Try again in ${rl.retryAfterSeconds}s.`);
  }

  const sb = await getSellerClient();
  if (!sb) return apiError(401, 'unauthenticated', 'Sign in first.');
  const store = await getOwnStore<{ id: string }>(sb, 'id');
  if (!store) return apiError(404, 'no_store', 'Create your store first.');
  const storeId = (store as { id: string }).id;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return apiError(400, 'invalid_form', 'Send the file as multipart/form-data.');
  }
  const lessonId = String(form.get('lessonId') ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(lessonId)) return apiError(400, 'invalid_lesson', 'Invalid lesson.');
  const file = form.get('file');
  if (!(file instanceof File)) return apiError(422, 'no_file', 'Attach a file.');
  if (file.size === 0) return apiError(422, 'empty_file', 'That file is empty.');
  if (file.size > MAX_BYTES) return apiError(413, 'too_large', 'Files up to 50 MB, please.');

  const ext = (file.name.split('.').pop() ?? '').toLowerCase();
  if (!ALLOWED_EXT.has(ext)) {
    return apiError(422, 'bad_type', `Allowed types: ${Array.from(ALLOWED_EXT).join(', ')}.`);
  }

  const { data: lesson } = await sb
    .from('course_lessons')
    .select('id')
    .eq('id', lessonId)
    .eq('store_id', storeId)
    .maybeSingle();
  if (!lesson) return apiError(404, 'lesson_not_found', 'Lesson not found in your store.');

  const path = `courses/${storeId}/${lessonId}-${Date.now()}.${ext}`;
  const { error: upErr } = await supabaseService()
    .storage.from(BUCKET)
    .upload(path, new Uint8Array(await file.arrayBuffer()), {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
      cacheControl: 'private',
    });
  if (upErr) return internalError('course-file-storage', upErr);

  const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120) || `file.${ext}`;
  const { error: updErr } = await sb
    .from('course_lessons')
    .update({ kind: 'file', file_path: path, content: safeName })
    .eq('id', lessonId)
    .eq('store_id', storeId);
  if (updErr) return internalError('course-file-attach', updErr);

  return apiOk({ path, fileName: safeName }, 201);
}
