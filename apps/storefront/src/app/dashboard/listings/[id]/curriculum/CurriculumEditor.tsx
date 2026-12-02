'use client';

import { useCallback, useEffect, useState } from 'react';

type Lesson = {
  id: string;
  title: string;
  kind: 'video' | 'text' | 'link' | 'file';
  content: string | null;
  duration_minutes: number | null;
  is_preview: boolean;
};

type Section = { id: string; title: string; lessons: Lesson[] };

const KIND_LABEL: Record<Lesson['kind'], string> = {
  video: 'Video',
  text: 'Reading',
  link: 'Link',
  file: 'File',
};

const emptyDraft = { title: '', kind: 'video' as Lesson['kind'], content: '', duration: '', isPreview: false };

export function CurriculumEditor({ listingId, listingTitle }: { listingId: string; listingTitle: string }) {
  const [sections, setSections] = useState<Section[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sectionTitle, setSectionTitle] = useState('');
  const [openSection, setOpenSection] = useState<string | null>(null);
  const [draft, setDraft] = useState(emptyDraft);
  const [editingLesson, setEditingLesson] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/courses/curriculum?listingId=${listingId}`);
      const body = await res.json();
      if (res.ok) setSections(body.sections ?? []);
      else setError(body?.error?.message ?? 'Could not load the curriculum.');
    } catch {
      setError('Could not load the curriculum.');
    } finally {
      setLoading(false);
    }
  }, [listingId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function send(payload: Record<string, unknown>, success: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/courses/curriculum', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listingId, ...payload }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'That did not save.');
      setNotice(success);
      await load();
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addSection(e: React.FormEvent) {
    e.preventDefault();
    if (!sectionTitle.trim()) return;
    const ok = await send({ op: 'section.create', title: sectionTitle.trim() }, 'Section added.');
    if (ok) setSectionTitle('');
  }

  async function addLesson(e: React.FormEvent) {
    e.preventDefault();
    if (!openSection || !draft.title.trim()) return;
    const payload: Record<string, unknown> = {
      op: 'lesson.create',
      sectionId: openSection,
      title: draft.title.trim(),
      kind: draft.kind,
      content: draft.content,
      durationMinutes: draft.duration,
      isPreview: draft.isPreview,
    };
    const ok = await send(payload, editingLesson ? 'Lesson saved.' : 'Lesson added.');
    if (ok) {
      setDraft(emptyDraft);
      setEditingLesson(null);
      setOpenSection(null);
    }
  }

  async function startEdit(sectionId: string, lesson: Lesson) {
    setOpenSection(sectionId);
    setEditingLesson(lesson.id);
    setDraft({
      title: lesson.title,
      kind: lesson.kind,
      content: lesson.content ?? '',
      duration: lesson.duration_minutes ? String(lesson.duration_minutes) : '',
      isPreview: lesson.is_preview,
    });
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingLesson) return;
    const ok = await send(
      {
        op: 'lesson.update',
        lessonId: editingLesson,
        title: draft.title.trim(),
        kind: draft.kind,
        content: draft.content,
        durationMinutes: draft.duration,
        isPreview: draft.isPreview,
      },
      'Lesson saved.',
    );
    if (ok) {
      setDraft(emptyDraft);
      setEditingLesson(null);
      setOpenSection(null);
    }
  }

  async function removeLesson(lessonId: string) {
    if (!window.confirm('Remove this lesson?')) return;
    await send({ op: 'lesson.delete', lessonId }, 'Lesson removed.');
  }

  async function removeSection(sectionId: string) {
    if (!window.confirm('Remove this section and every lesson in it?')) return;
    await send({ op: 'section.delete', sectionId }, 'Section removed.');
  }

  async function uploadFile(lessonId: string, file: File | null) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('lessonId', lessonId);
      form.append('file', file);
      const res = await fetch('/api/courses/lesson-file', { method: 'POST', body: form });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not upload that file.');
      setNotice('File attached.');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const lessonCount = sections.reduce((n, s) => n + s.lessons.length, 0);

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}

      <div className="card">
        <strong>{listingTitle}</strong>
        <p className="muted" style={{ margin: '4px 0 0' }}>
          {sections.length} section{sections.length === 1 ? '' : 's'} · {lessonCount} lesson{lessonCount === 1 ? '' : 's'}
          {lessonCount === 0 && ' — a course needs at least one lesson before it can be sold.'}
        </p>
      </div>

      <form onSubmit={addSection} className="card" style={{ display: 'grid', gap: 10 }}>
        <label htmlFor="new-section">New section</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            id="new-section"
            type="text"
            value={sectionTitle}
            onChange={(e) => setSectionTitle(e.target.value)}
            placeholder="Getting started"
            maxLength={160}
            style={{ flex: '1 1 240px' }}
          />
          <button className="btn btn-primary btn-sm" type="submit" disabled={busy || !sectionTitle.trim()}>
            Add section
          </button>
        </div>
      </form>

      {loading ? (
        <p className="muted">Loading curriculum…</p>
      ) : sections.length === 0 ? (
        <div className="empty-state">No sections yet — add the first one above.</div>
      ) : (
        sections.map((section, si) => (
          <div className="card" key={section.id} style={{ display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <strong>
                {si + 1}. {section.title}
              </strong>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setOpenSection(section.id);
                  setEditingLesson(null);
                  setDraft(emptyDraft);
                }}
              >
                + Lesson
              </button>
            </div>

            {section.lessons.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>No lessons in this section yet.</p>
            ) : (
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 8 }}>
                {section.lessons.map((lesson) => (
                  <li
                    key={lesson.id}
                    style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}
                  >
                    <span className="badge badge-blue">{KIND_LABEL[lesson.kind]}</span>
                    <span style={{ flex: '1 1 180px' }}>{lesson.title}</span>
                    {lesson.duration_minutes ? <span className="muted">{lesson.duration_minutes} min</span> : null}
                    {lesson.is_preview && <span className="badge">Free preview</span>}
                    {lesson.kind === 'file' && (
                      <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}>
                        Replace file
                        <input
                          type="file"
                          hidden
                          onChange={(e) => void uploadFile(lesson.id, e.target.files?.[0] ?? null)}
                        />
                      </label>
                    )}
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => void startEdit(section.id, lesson)}>
                      Edit
                    </button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => void removeLesson(lesson.id)}>
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {openSection === section.id && (
              <form
                onSubmit={editingLesson ? saveEdit : addLesson}
                style={{ borderTop: '1px dashed var(--border)', paddingTop: 12, display: 'grid', gap: 10 }}
              >
                <div className="field">
                  <label htmlFor={`lt-${section.id}`}>Lesson title</label>
                  <input
                    id={`lt-${section.id}`}
                    type="text"
                    value={draft.title}
                    onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                    maxLength={160}
                    required
                  />
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <div className="field" style={{ flex: '1 1 160px' }}>
                    <label htmlFor={`lk-${section.id}`}>Type</label>
                    <select
                      id={`lk-${section.id}`}
                      value={draft.kind}
                      onChange={(e) => setDraft((d) => ({ ...d, kind: e.target.value as Lesson['kind'] }))}
                    >
                      <option value="video">Video (link)</option>
                      <option value="text">Reading</option>
                      <option value="link">Link</option>
                      <option value="file">File (PDF, audio…)</option>
                    </select>
                  </div>
                  <div className="field" style={{ flex: '0 0 120px' }}>
                    <label htmlFor={`ld-${section.id}`}>Minutes</label>
                    <input
                      id={`ld-${section.id}`}
                      type="number"
                      min={0}
                      max={10000}
                      value={draft.duration}
                      onChange={(e) => setDraft((d) => ({ ...d, duration: e.target.value }))}
                    />
                  </div>
                </div>
                {draft.kind === 'video' || draft.kind === 'link' ? (
                  <div className="field">
                    <label htmlFor={`lc-${section.id}`}>{draft.kind === 'video' ? 'Video URL' : 'Link'}</label>
                    <input
                      id={`lc-${section.id}`}
                      type="url"
                      value={draft.content}
                      onChange={(e) => setDraft((d) => ({ ...d, content: e.target.value }))}
                      placeholder="https://…"
                      required
                    />
                  </div>
                ) : draft.kind === 'text' ? (
                  <div className="field">
                    <label htmlFor={`lc-${section.id}`}>Lesson notes</label>
                    <textarea
                      id={`lc-${section.id}`}
                      rows={6}
                      value={draft.content}
                      onChange={(e) => setDraft((d) => ({ ...d, content: e.target.value }))}
                      required
                    />
                  </div>
                ) : (
                  <p className="muted" style={{ margin: 0 }}>
                    Attach the file from the lesson row after saving — PDF, audio, video or a zip up to 50 MB.
                  </p>
                )}
                <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    checked={draft.isPreview}
                    onChange={(e) => setDraft((d) => ({ ...d, isPreview: e.target.checked }))}
                  />
                  Free preview (buyers can open it before paying)
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-primary btn-sm" type="submit" disabled={busy || !draft.title.trim()}>
                    {editingLesson ? 'Save lesson' : 'Add lesson'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setOpenSection(null);
                      setEditingLesson(null);
                      setDraft(emptyDraft);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ justifySelf: 'start' }}
              onClick={() => void removeSection(section.id)}
            >
              Remove section
            </button>
          </div>
        ))
      )}
    </div>
  );
}
