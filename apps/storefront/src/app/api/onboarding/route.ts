// Onboarding: AI-assisted store creation (blueprint screen 1).
// The dummy AI drafts name/description/category server-side; the seller edits before
// this endpoint is called with their final values. Every AI call is logged to ai_usage_log.
import { NextRequest } from 'next/server';
import { getSellerClient } from '@/lib/auth';
import { apiError, apiOk, internalError } from '@/lib/api';
import { sanitizeText, isBusinessType, isValidSlug, detectStoreSignals, isStoreFont, isStoreLayout } from '@idevtenancy/shared';
import { recordFlag } from '@/lib/moderation';
import { aiComplete } from '@idevtenancy/ai';
import { rateLimit, clientIp } from '@/lib/ratelimit';
import { recordEvent } from '@/lib/events';

const HEX = /^#[0-9a-fA-F]{6}$/;
const HERO_STYLES = new Set(['gradient', 'image', 'solid']);
const BUTTON_SHAPES = new Set(['pill', 'rounded', 'square']);

const hexOrNone = (v: unknown): string | undefined =>
  typeof v === 'string' && HEX.test(v) ? v.toUpperCase() : undefined;

/** Optional logo: only files that landed in our own public store-media bucket. */
function logoOrNone(v: unknown): string | undefined {
  if (typeof v !== 'string' || v.length > 500) return undefined;
  try {
    const url = new URL(v.trim());
    if (url.protocol !== 'https:') return undefined;
    if (!url.pathname.includes('/store-media/')) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

export async function POST(req: NextRequest) {
  const sb = await getSellerClient();
  if (!sb) return apiError(401, 'unauthenticated', 'Sign in first.');

  // AI calls here cost money when any useAi* flag is set — throttle like the
  // dedicated AI routes.
  const rl = rateLimit(`onboarding:${clientIp(req)}`, 10, 60_000);
  if (!rl.allowed) {
    return apiError(429, 'rate_limited', `Too many attempts. Try again in ${rl.retryAfterSeconds}s.`);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, 'invalid_json', 'Request body must be JSON.');
  }
  const b = body as Record<string, unknown>;

  const businessDescription = sanitizeText(b.businessDescription, 600);
  const name = sanitizeText(b.name, 120);
  const slugInput = sanitizeText(b.slug, 80).toLowerCase();
  const businessType = b.businessType;
  const isDropshipper = b.isDropshipper === true;
  const category = sanitizeText(b.category, 40);
  const description = sanitizeText(b.description, 2000);
  // Brand from the logo (optional): the seller's step-2 theme. Every field is
  // validated individually so a bad one never blocks the store.
  const logoUrl = logoOrNone(b.logoUrl);
  const themeIn = b.theme && typeof b.theme === 'object' ? (b.theme as Record<string, unknown>) : {};
  const theme: Record<string, string> = {};
  const accentColor = hexOrNone(themeIn.accent_color);
  const accentSoft = hexOrNone(themeIn.accent_soft);
  const accentText = hexOrNone(themeIn.accent_text);
  const backgroundColor = hexOrNone(themeIn.background_color);
  const fontHeading = typeof themeIn.font_heading === 'string' && isStoreFont(themeIn.font_heading) ? themeIn.font_heading : undefined;
  const fontBody = typeof themeIn.font_body === 'string' && isStoreFont(themeIn.font_body) ? themeIn.font_body : undefined;
  const layout = typeof themeIn.layout === 'string' && isStoreLayout(themeIn.layout) ? themeIn.layout : undefined;
  const heroStyle = typeof themeIn.hero_style === 'string' && HERO_STYLES.has(themeIn.hero_style) ? themeIn.hero_style : undefined;
  const buttonShape = typeof themeIn.button_shape === 'string' && BUTTON_SHAPES.has(themeIn.button_shape) ? themeIn.button_shape : undefined;
  if (accentColor) theme.accent_color = accentColor;
  if (accentSoft) theme.accent_soft = accentSoft;
  if (accentText) theme.accent_text = accentText;
  if (backgroundColor) theme.background_color = backgroundColor;
  if (fontHeading) theme.font_heading = fontHeading;
  if (fontBody) theme.font_body = fontBody;
  if (layout) theme.layout = layout;
  if (heroStyle) theme.hero_style = heroStyle;
  if (buttonShape) theme.button_shape = buttonShape;
  const useAiName = b.useAiName === true;
  const useAiDescription = b.useAiDescription === true;
  const useAiCategory = b.useAiCategory === true;

  if (businessDescription.length < 10) {
    return apiError(400, 'missing_description', 'Describe your business in at least 10 characters so the AI can draft your store.');
  }
  if (!isBusinessType(businessType)) {
    return apiError(422, 'invalid_type', 'Choose product, service, or hybrid.');
  }
  if (!isValidSlug(slugInput)) {
    return apiError(422, 'invalid_slug', 'Store link can use lowercase letters, numbers, and hyphens only.');
  }
  if (!useAiName && name.length < 2) return apiError(422, 'invalid_name', 'Store name needs at least 2 characters.');
  if (!useAiDescription && description.length < 10) {
    return apiError(422, 'invalid_description', 'Write a store description (at least 10 characters) or use the AI draft.');
  }

  try {
    const { data: authData } = await sb.auth.getUser();
    const userId = authData.user?.id;
    if (!userId) return apiError(401, 'unauthenticated', 'Sign in first.');

    const { data: existing } = await sb.from('stores').select('id').eq('owner_id', userId).maybeSingle();
    if (existing) return apiError(409, 'store_exists', 'You already have a store. Manage it from the dashboard.');

    // AI draft server-side for whichever fields the seller delegated.
    let finalName = name;
    let finalDescription = description;
    let finalCategory = category;
    let tokensUsed = 0;
    let aiUsed = false;

    if (useAiName || useAiDescription || useAiCategory) {
      const result = await aiComplete({ feature: 'store_setup', input: businessDescription });
      tokensUsed = result.tokensUsed;
      aiUsed = true;
      const draft = result.draft as { name: string; description: string; category: string };
      if (useAiName) finalName = draft.name;
      if (useAiDescription) finalDescription = draft.description;
      if (useAiCategory) finalCategory = draft.category;
    }

    const slug = slugInput || finalName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'store';

    const { data: store, error } = await sb
      .from('stores')
      .insert({
        owner_id: userId,
        name: finalName,
        slug,
        business_type: businessType,
        category: finalCategory || 'general',
        description: finalDescription,
        ai_generated_description: useAiDescription,
        is_dropshipper: isDropshipper,
      })
      .select('id, slug')
      .single();
    if (error) {
      if (String(error.message).includes('duplicate key')) {
        return apiError(409, 'slug_taken', 'That store link is taken — pick another.');
      }
      throw error;
    }

    // Start the store looking like the seller's brand. The theme row exists as
    // soon as the store does, so this is an update. Branding is a bonus: a
    // failure here must never undo a store that was created successfully.
    if (logoUrl || Object.keys(theme).length > 0) {
      const { error: themeError } = await sb
        .from('store_themes')
        .upsert({ store_id: store.id, ...(logoUrl ? { logo_url: logoUrl } : {}), ...theme });
      if (themeError) console.warn('[onboarding] theme save failed:', themeError.message);
    }

    // Fake-store screen (offline): ROI promises and "official Kwaravend partner"
    // claims are what reported scam stores actually say. Flag for review — the
    // store still exists and can be cleaned up; nothing is auto-removed.
    const signals = detectStoreSignals([finalName, businessDescription, finalDescription].join(' '));
    if (signals.length > 0) {
      await recordFlag(sb, {
        storeId: store.id,
        kind: 'store',
        refId: store.id,
        labels: signals,
        excerpt: finalDescription,
      });
    }

    if (aiUsed) {
      // user_id is REQUIRED by the ai_usage_owner_insert policy — without it
      // RLS silently drops the row.
      const { data: userData } = await sb.auth.getUser();
      await sb.from('ai_usage_log').insert({
        store_id: store.id,
        feature: 'store_setup',
        tokens_used: tokensUsed,
        user_id: userData.user?.id ?? null,
      });
    }

    await recordEvent('store_created', store.id);
    return apiOk({ storeId: store.id, slug: store.slug }, 201);
  } catch (err) {
    return internalError('onboarding', err);
  }
}
