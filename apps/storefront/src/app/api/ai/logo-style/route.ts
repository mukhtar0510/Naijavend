// AI styling from a seller's LOGO — the design studio sends a downscaled copy
// plus the palette the browser extracted, and the model reads the lettering to
// pick fonts, a layout and a button shape. The logo's own colours always win:
// a model guessing hexes from a JPEG would drift away from the brand.
import { NextRequest } from 'next/server';
import { getSellerClient, getOwnStore } from '@/lib/auth';
import { apiError, apiOk, internalError } from '@/lib/api';
import { sanitizeText } from '@idevtenancy/shared';
import { aiComplete } from '@idevtenancy/ai';
import { rateLimit, clientIp } from '@/lib/ratelimit';
import type { AiStyleDraft } from '@idevtenancy/shared';

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
/** 512px JPEG at quality 0.86 is ~60–200 KB; anything far bigger is not a logo. */
const MAX_BASE64_CHARS = 6 * 1024 * 1024;

function clamp(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function parseHex(hex: string): [number, number, number] | null {
  if (!HEX_RE.test(hex)) return null;
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((c) => clamp(c).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/** Blend toward white; `amount` 0 = unchanged, 1 = white. */
function tint(hex: string, amount: number): string {
  const rgb = parseHex(hex);
  if (!rgb) return '#FFFFFF';
  return toHex(
    rgb[0] + (255 - rgb[0]) * amount,
    rgb[1] + (255 - rgb[1]) * amount,
    rgb[2] + (255 - rgb[2]) * amount,
  );
}

function luminance(hex: string): number {
  const rgb = parseHex(hex);
  if (!rgb) return 1;
  return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
}

export async function POST(req: NextRequest) {
  const sb = await getSellerClient();
  if (!sb) return apiError(401, 'unauthenticated', 'Sign in first.');

  // Same budget as the sibling style routes: AI calls cost money.
  const rl = rateLimit(`ai-logo-style:${clientIp(req)}`, 8, 60_000);
  if (!rl.allowed) {
    return apiError(429, 'rate_limited', `Too many logo designs. Try again in ${rl.retryAfterSeconds}s.`);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, 'invalid_json', 'Request body must be JSON.');
  }
  const raw = body as Record<string, unknown>;

  const mimeType = typeof raw.mimeType === 'string' ? raw.mimeType : '';
  if (!IMAGE_TYPES.has(mimeType)) return apiError(422, 'bad_image_type', 'Upload a PNG, JPEG or WebP logo.');
  const base64 = typeof raw.imageBase64 === 'string' ? raw.imageBase64 : '';
  if (!base64 || base64.length > MAX_BASE64_CHARS) {
    return apiError(422, 'bad_image', 'That logo image is too large to analyse. Try a smaller file.');
  }

  const palette = (Array.isArray(raw.palette) ? raw.palette : [])
    .filter((c): c is string => typeof c === 'string' && HEX_RE.test(c))
    .slice(0, 6)
    .map((c) => c.toUpperCase());
  if (!palette.length) return apiError(422, 'no_palette', 'No colours could be read from that logo.');

  const brief = sanitizeText(raw.brief, 300);
  const category = sanitizeText(raw.category, 40) || 'general';
  const accent = palette[0]!;
  const dark = raw.dark === true || luminance(accent) < 0.2;

  try {
    const store = await getOwnStore<{ id: string; category: string }>(sb, 'id, category');
    if (!store) return apiError(404, 'no_store', 'Create your store first.');

    const result = await aiComplete({
      feature: 'style_store',
      input: [
        `Design a store theme that matches the attached logo. Its colours are ${palette.join(', ')}.`,
        brief ? `The seller wants it to feel: ${brief}.` : '',
        `Use the logo's lettering as the guide for font_heading and font_body, and keep background_color ${dark ? 'dark (#0B0C0E)' : 'near-white'}.`,
      ]
        .filter(Boolean)
        .join(' '),
      image: { mimeType, base64 },
    });

    const draft = result.draft as AiStyleDraft;
    // The browser read the real pixels, so its colours beat the model's guesses.
    const style: AiStyleDraft = {
      ...draft,
      accent_color: accent,
      accent_soft: tint(accent, 0.42),
      accent_text: luminance(accent) > 0.62 ? '#0B0C0E' : '#FFFFFF',
      background_color: dark ? '#0B0C0E' : tint(accent, 0.95),
    };

    const { data: userData } = await sb.auth.getUser();
    await sb.from('ai_usage_log').insert({
      store_id: store.id,
      feature: 'style_store',
      input: `logo:${palette.join(',')}${brief ? ` ${brief}` : ''}`,
      tokens_used: result.tokensUsed,
      provider: result.provider,
      user_id: userData.user?.id ?? null,
    });

    return apiOk({ style, palette, provider: result.provider });
  } catch (err) {
    return internalError('ai-logo-style', err);
  }
}
