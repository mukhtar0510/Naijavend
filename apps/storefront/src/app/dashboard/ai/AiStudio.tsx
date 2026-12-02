'use client';

// AI Studio — chat-app layout with two modes: business chat and social-post
// drafting. One message thread, a sticky composer, starter chips and a clear
// mode switch. Image generation intentionally lives outside the studio: the
// design and onboarding flows already generate brand imagery, and the extra
// generator made the panel cramped on phones.
// Stateless: the last 10 messages ride along on every chat call.

import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Copy,
  Megaphone,
  MessageCircle,
  RotateCcw,
  Sparkles,
} from 'lucide-react';

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
  kind?: 'text' | 'post';
}

type Mode = 'chat' | 'social';
type Platform = 'whatsapp' | 'instagram' | 'facebook';

const STARTERS = [
  'How do I get more orders this week?',
  'What should I post on WhatsApp status today?',
  'How should I price my products?',
];

const PLATFORMS: { id: Platform; label: string }[] = [
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'facebook', label: 'Facebook' },
];

async function callApi(url: string, body: unknown): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(
      (json as { error?: { message?: string } })?.error?.message || 'Something went wrong. Try again.',
    );
  }
  return json as Record<string, unknown>;
}

export function AiStudio({ storeName }: { storeName: string }) {
  const [mode, setMode] = useState<Mode>('chat');
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [platform, setPlatform] = useState<Platform>('whatsapp');
  const [copied, setCopied] = useState(false);
  const [provider, setProvider] = useState<string | null>(null);

  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Latest generated caption, for the Copy button on post bubbles. A ref (not
  // state) because the same draft is already rendered in the thread.
  const latestPostRef = useRef('');

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);

  function switchMode(next: Mode) {
    setMode(next);
    setError('');
    inputRef.current?.focus();
  }

  // --- Chat -------------------------------------------------------------
  async function sendChat(text: string, history: ChatMsg[] = messages) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    const next: ChatMsg[] = [...history, { role: 'user', content: trimmed }];
    setMessages(next);
    setInput('');
    setBusy(true);
    setError('');
    try {
      const json = await callApi('/api/ai/assistant', {
        messages: next.filter((m) => m.kind !== 'post').slice(-10),
      });
      setProvider(typeof json.provider === 'string' ? json.provider : null);
      setMessages([...next, { role: 'assistant', content: String(json.reply ?? '') }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  // --- Social post ------------------------------------------------------
  async function generatePost() {
    const topic = input.trim();
    if (topic.length < 3 || busy) return;
    const next: ChatMsg[] = [...messages, { role: 'user', content: topic }];
    setMessages(next);
    setInput('');
    setBusy(true);
    setError('');
    try {
      const json = await callApi('/api/ai/social-post', { topic, platform });
      setProvider(typeof json.provider === 'string' ? json.provider : null);
      const draft = String(json.post ?? '');
      latestPostRef.current = draft;
      setMessages([...next, { role: 'assistant', content: draft, kind: 'post' }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  function submit() {
    if (busy) return;
    if (mode === 'social') void generatePost();
    else void sendChat(input);
  }

  async function copyPost() {
    const post = latestPostRef.current;
    if (!post) return;
    try {
      await navigator.clipboard.writeText(post);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable (permissions/insecure context) — the text is
      // selectable in the bubble anyway.
    }
  }

  function resetThread() {
    setMessages([]);
    setError('');
    setProvider(null);
    latestPostRef.current = '';
    setInput('');
    inputRef.current?.focus();
  }

  const empty = messages.length === 0;
  const canSend = mode === 'social' ? input.trim().length >= 3 : input.trim().length > 0;

  return (
    <main className="ai-app ai-studio">
      <header className="ai-studio-head">
        <div className="ai-studio-id">
          <span className="ai-studio-glyph" aria-hidden><Sparkles size={19} /></span>
          <div>
            <h1 className="ai-studio-title">AI Studio</h1>
            <p className="ai-studio-sub">Grounded in {storeName} · last 30 days</p>
          </div>
        </div>
        <div className="ai-studio-head-actions">
          {provider && (
            <span
              className={`ai-provider-badge${provider === 'gemini' ? ' is-live' : ''}`}
              title={provider === 'gemini' ? 'Answers drafted by Gemini' : 'Basic offline drafts — add GEMINI_API_KEY to unlock full AI'}
            >
              {provider === 'gemini' ? 'Gemini' : 'Basic mode'}
            </span>
          )}
          <button
            type="button"
            className="ai-studio-reset"
            onClick={resetThread}
            disabled={empty && !error}
            title="Start a new conversation"
          >
            <RotateCcw size={14} aria-hidden /> New chat
          </button>
        </div>
      </header>

      <div className="ai-studio-mode" role="group" aria-label="AI Studio mode">
        <button
          type="button"
          className={`ai-studio-mode-btn${mode === 'chat' ? ' is-active' : ''}`}
          aria-pressed={mode === 'chat'}
          onClick={() => switchMode('chat')}
        >
          <MessageCircle size={15} aria-hidden /> Chat
        </button>
        <button
          type="button"
          className={`ai-studio-mode-btn${mode === 'social' ? ' is-active' : ''}`}
          aria-pressed={mode === 'social'}
          onClick={() => switchMode('social')}
        >
          <Megaphone size={15} aria-hidden /> Social post
        </button>
      </div>

      <div className="ai-app-thread ai-studio-thread" ref={threadRef} aria-live="polite">
        {empty && (
          <div className="ai-studio-empty">
            <div className="ai-studio-empty-glyph" aria-hidden><Sparkles size={26} /></div>
            <h2>{mode === 'social' ? 'Draft a post that sounds like you' : 'Ask anything about your store'}</h2>
            <p className="muted">
              {mode === 'social'
                ? 'Describe what you want to announce — a new arrival, a discount, a restock — and pick a platform below.'
                : 'Orders, pricing, promotions, what to post — answers use your store and the last 30 days of activity.'}
            </p>
            <div className="ai-app-starters">
              {STARTERS.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="ai-chip"
                  onClick={() => (mode === 'social' ? setInput(s) : void sendChat(s))}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <div
            key={i}
            className={`ai-bubble ${m.role === 'user' ? 'ai-bubble-user' : 'ai-bubble-bot'} ${m.kind === 'post' ? 'ai-bubble-post' : ''}`}
          >
            <div className="ai-bubble-text">{m.content}</div>
            {m.kind === 'post' && (
              <button type="button" className="ai-bubble-copy" onClick={copyPost}>
                <Copy size={13} aria-hidden /> {copied ? 'Copied' : 'Copy caption'}
              </button>
            )}
          </div>
        ))}

        {busy && <div className="ai-bubble ai-bubble-bot ai-bubble-typing">Thinking…</div>}
        {error && <div className="alert alert-error" style={{ marginBottom: 10 }}>{error}</div>}
      </div>

      {mode === 'social' && (
        <div className="ai-studio-platforms">
          <span className="ai-studio-platform-label">Draft for</span>
          {PLATFORMS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`ai-chip${platform === p.id ? ' ai-chip-active' : ''}`}
              aria-pressed={platform === p.id}
              onClick={() => setPlatform(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}

      <form
        className="ai-app-composer ai-studio-composer"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <textarea
          ref={inputRef}
          className="ai-app-input"
          value={input}
          rows={1}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={
            mode === 'social'
              ? 'What is the post about? e.g. New Ankara gowns just landed'
              : 'Ask about orders, pricing, promotions…'
          }
          maxLength={500}
          aria-label={mode === 'social' ? 'Describe the social post' : 'Ask the assistant'}
        />
        <button
          type="submit"
          className="btn btn-primary ai-app-send ai-studio-send"
          disabled={busy || !canSend}
          aria-label={mode === 'social' ? 'Draft post' : 'Send message'}
        >
          <ArrowUp size={17} aria-hidden />
        </button>
      </form>
    </main>
  );
}
