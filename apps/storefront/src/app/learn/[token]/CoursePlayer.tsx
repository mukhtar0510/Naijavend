'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check } from 'lucide-react';

type Lesson = {
  id: string;
  title: string;
  kind: 'video' | 'text' | 'link' | 'file';
  content: string | null;
  fileUrl: string | null;
  durationMinutes: number | null;
  completed: boolean;
};

type Section = { id: string; title: string; lessons: Lesson[] };

type Payload = {
  course: { title: string; description: string | null; imageUrl: string | null; storeName: string; storeSlug: string };
  sections: Section[];
  completedCount: number;
  lessonCount: number;
};

function embed(url: string): { mode: 'iframe' | 'video' | 'link'; src: string } {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/i);
  if (yt) return { mode: 'iframe', src: `https://www.youtube.com/embed/${yt[1]}` };
  const vimeo = url.match(/vimeo\.com\/(\d+)/i);
  if (vimeo) return { mode: 'iframe', src: `https://player.vimeo.com/video/${vimeo[1]}` };
  if (/\.(mp4|webm|mov)(\?|$)/i.test(url)) return { mode: 'video', src: url };
  return { mode: 'link', src: url };
}

export function CoursePlayer({ token }: { token: string }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/learn/${token}`, { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not open this course.');
      const payload = body as Payload;
      setData(payload);
      const first = payload.sections.flatMap((s) => s.lessons).find((l) => !l.completed) ?? payload.sections[0]?.lessons[0];
      setActiveId((current) => current ?? first?.id ?? null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const lessons = useMemo(() => (data ? data.sections.flatMap((s) => s.lessons) : []), [data]);
  const active = lessons.find((l) => l.id === activeId) ?? lessons[0] ?? null;
  const activeIndex = active ? lessons.findIndex((l) => l.id === active.id) : -1;
  const done = lessons.filter((l) => l.completed).length;
  const pct = lessons.length ? Math.round((done / lessons.length) * 100) : 0;

  async function toggle(lesson: Lesson) {
    if (!data) return;
    setSaving(true);
    const completed = !lesson.completed;
    setData({
      ...data,
      sections: data.sections.map((s) => ({
        ...s,
        lessons: s.lessons.map((l) => (l.id === lesson.id ? { ...l, completed } : l)),
      })),
    });
    try {
      const res = await fetch(`/api/learn/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lessonId: lesson.id, completed }),
      });
      if (!res.ok) throw new Error('Could not save your progress.');
    } catch (err) {
      setError((err as Error).message);
      await load(); // put the tick back where the server has it
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="muted">Opening your course…</p>;
  if (error && !data) return <div className="alert alert-error">{error}</div>;
  if (!data || lessons.length === 0) {
    return <div className="empty-state">This course has no lessons yet — message the seller.</div>;
  }

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <div className="card" style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 220px' }}>
          <strong>
            {done} of {lessons.length} lessons complete
          </strong>
          <div
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            style={{ height: 8, borderRadius: 999, background: 'var(--elevated-2)', marginTop: 8, overflow: 'hidden' }}
          >
            <div style={{ width: `${pct}%`, height: '100%', background: 'var(--blue)', transition: 'width .2s ease' }} />
          </div>
        </div>
        <span className="muted" style={{ fontSize: 13 }}>{data.course.storeName}</span>
      </div>

      <div style={{ display: 'grid', gap: 20, gridTemplateColumns: 'minmax(0, 1fr)' }}>
        <div style={{ display: 'grid', gap: 20 }} className="learn-layout">
          <aside className="card" style={{ alignSelf: 'start', display: 'grid', gap: 14 }}>
            {data.sections.map((section, si) => (
              <div key={section.id}>
                <p style={{ margin: '0 0 6px', fontWeight: 700, fontSize: 14 }}>
                  {si + 1}. {section.title}
                </p>
                <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 4 }}>
                  {section.lessons.map((lesson) => {
                    const isActive = active?.id === lesson.id;
                    return (
                      <li key={lesson.id}>
                        <button
                          type="button"
                          onClick={() => setActiveId(lesson.id)}
                          className={`learn-lesson${isActive ? ' is-active' : ''}`}
                          style={{
                            display: 'flex',
                            gap: 8,
                            alignItems: 'baseline',
                            width: '100%',
                            textAlign: 'left',
                            padding: '8px 10px',
                            borderRadius: 8,
                            border: `1px solid ${isActive ? 'var(--blue)' : 'transparent'}`,
                            background: isActive ? 'var(--blue-tint, rgba(20,86,224,.08))' : 'transparent',
                            cursor: 'pointer',
                            fontSize: 14,
                            color: 'inherit',
                          }}
                        >
                          <span aria-hidden style={{ color: lesson.completed ? 'var(--blue)' : 'var(--muted)', display: 'inline-flex' }}>
                            {lesson.completed ? <Check size={14} /> : '•'}
                          </span>
                          <span style={{ flex: 1 }}>{lesson.title}</span>
                          {lesson.durationMinutes ? (
                            <span className="muted" style={{ fontSize: 12 }}>{lesson.durationMinutes}m</span>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </aside>

          <section className="card" style={{ display: 'grid', gap: 14 }}>
            {active && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <h2 style={{ margin: 0, fontSize: 20 }}>{active.title}</h2>
                  <span className="badge badge-blue">
                    {active.kind === 'video' ? 'Video' : active.kind === 'file' ? 'File' : active.kind === 'link' ? 'Link' : 'Reading'}
                  </span>
                </div>

                {active.kind === 'video' && active.content ? (
                  (() => {
                    const e = embed(active.content);
                    if (e.mode === 'iframe') {
                      return (
                        <div style={{ position: 'relative', paddingTop: '56.25%', borderRadius: 10, overflow: 'hidden' }}>
                          <iframe
                            src={e.src}
                            title={active.title}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
                          />
                        </div>
                      );
                    }
                    if (e.mode === 'video') {
                      // eslint-disable-next-line jsx-a11y/media-has-caption -- seller-supplied lesson video
                      return <video src={e.src} controls style={{ width: '100%', borderRadius: 10 }} />;
                    }
                    return (
                      <a className="btn btn-primary" href={e.src} target="_blank" rel="noopener noreferrer">
                        Watch this lesson
                      </a>
                    );
                  })()
                ) : null}

                {active.kind === 'text' && active.content ? (
                  <div style={{ display: 'grid', gap: 10, fontSize: 15.5, lineHeight: 1.65 }}>
                    {active.content.split(/\n{2,}/).map((para, i) => (
                      <p key={i} style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{para}</p>
                    ))}
                  </div>
                ) : null}

                {active.kind === 'link' && active.content ? (
                  <a className="btn btn-primary" href={active.content} target="_blank" rel="noopener noreferrer">
                    Open the resource
                  </a>
                ) : null}

                {active.kind === 'file' ? (
                  active.fileUrl ? (
                    <a className="btn btn-primary" href={active.fileUrl} target="_blank" rel="noopener noreferrer">
                      Download {active.content ?? 'lesson file'}
                    </a>
                  ) : (
                    <p className="muted">The seller is re-uploading this file. Try again later.</p>
                  )
                ) : null}

                {!active.content && active.kind !== 'file' && (
                  <p className="muted" style={{ margin: 0 }}>This lesson has no content yet.</p>
                )}

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', borderTop: '1px dashed var(--border)', paddingTop: 14 }}>
                  <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                    <input type="checkbox" checked={active.completed} disabled={saving} onChange={() => void toggle(active)} />
                    Mark as complete
                  </label>
                  <span style={{ flex: 1 }} />
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={activeIndex <= 0}
                    onClick={() => setActiveId(lessons[activeIndex - 1]?.id ?? null)}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={activeIndex < 0 || activeIndex >= lessons.length - 1}
                    onClick={() => setActiveId(lessons[activeIndex + 1]?.id ?? null)}
                  >
                    Next lesson
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
