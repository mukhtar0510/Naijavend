// Reads a seller's logo in the browser so the design studio can start from the
// brand they already have: the distinct colours, whether it is light-on-dark,
// and a small JPEG copy to send to the AI (the original can be many MB).

export interface LogoScan {
  /** Distinct brand colours, most representative first (e.g. "#C2410C"). */
  palette: string[];
  /** True when the logo is mostly light lettering on a dark plate. */
  dark: boolean;
  /** Downscaled copy for the AI request and the "what it sees" preview. */
  dataUrl: string;
  base64: string;
  mimeType: 'image/jpeg';
}

const MAX_EDGE = 512;

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/** Perceived brightness, 0 (black) to 1 (white). */
function luminance(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function saturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  if (max === 0) return 0;
  return (max - min) / max;
}

function distance(a: [number, number, number], b: [number, number, number]): number {
  return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
    } catch {
      // Fall through to the <img> path (older Safari, some HEIC cases).
    }
  }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('That image could not be read.'));
      img.src = url;
    });
  } finally {
    // The bitmap keeps its own copy; the blob URL is no longer needed.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export async function scanLogo(file: File): Promise<LogoScan> {
  const source = await loadBitmap(file);
  const width = 'width' in source ? source.width : 0;
  const height = 'height' in source ? source.height : 0;
  if (!width || !height) throw new Error('That image could not be read.');

  // Palette pass: 128px is plenty, and keeps the pixel loop cheap.
  const sample = document.createElement('canvas');
  const scale = Math.min(1, 128 / Math.max(width, height));
  sample.width = Math.max(1, Math.round(width * scale));
  sample.height = Math.max(1, Math.round(height * scale));
  const sctx = sample.getContext('2d', { willReadFrequently: true });
  if (!sctx) throw new Error('Your browser could not read the image.');
  // Transparent logos get a white plate so JPEG export is predictable.
  sctx.fillStyle = '#ffffff';
  sctx.fillRect(0, 0, sample.width, sample.height);
  sctx.drawImage(source as CanvasImageSource, 0, 0, sample.width, sample.height);
  const { data } = sctx.getImageData(0, 0, sample.width, sample.height);

  const buckets = new Map<number, { count: number; r: number; g: number; b: number; sat: number }>();
  let litPixels = 0;
  let litSum = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 125) continue;
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    litPixels += 1;
    litSum += luminance(r, g, b);
    // 16 levels per channel: enough to separate brand colours, coarse enough
    // that gradients and anti-aliased edges land in the same bucket.
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const entry = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0, sat: 0 };
    entry.count += 1;
    entry.r += r;
    entry.g += g;
    entry.b += b;
    entry.sat += saturation(r, g, b);
    buckets.set(key, entry);
  }

  const candidates = [...buckets.values()]
    .map((e) => ({
      rgb: [e.r / e.count, e.g / e.count, e.b / e.count] as [number, number, number],
      share: e.count / Math.max(1, litPixels),
      sat: e.sat / e.count,
    }))
    // White and near-black are usually the plate, not the brand.
    .filter((c) => luminance(...c.rgb) > 0.06 && luminance(...c.rgb) < 0.97)
    // Favour vivid, well-covered colours; a big white background must not win.
    .sort((a, b) => b.share * (0.45 + b.sat) - a.share * (0.45 + a.sat));

  const picked: Array<[number, number, number]> = [];
  for (const c of candidates) {
    if (picked.every((p) => distance(p, c.rgb) > 42)) picked.push(c.rgb);
    if (picked.length === 6) break;
  }
  // Quiet, near-monochrome logos still need a palette, so take the strongest
  // remaining buckets without the distance rule.
  if (picked.length < 3) {
    for (const c of candidates) {
      if (picked.length === 3) break;
      if (!picked.some((p) => distance(p, c.rgb) <= 8)) picked.push(c.rgb);
    }
  }
  if (!picked.length) picked.push([29, 78, 216]);

  const palette = picked.map((rgb) => toHex(...rgb));
  const dark = litPixels > 0 && litSum / litPixels < 0.45;

  // Small copy for the AI and the preview, letterboxed on white.
  const out = document.createElement('canvas');
  const outScale = Math.min(1, MAX_EDGE / Math.max(width, height));
  out.width = Math.max(1, Math.round(width * outScale));
  out.height = Math.max(1, Math.round(height * outScale));
  const octx = out.getContext('2d');
  if (!octx) throw new Error('Your browser could not read the image.');
  octx.fillStyle = '#ffffff';
  octx.fillRect(0, 0, out.width, out.height);
  octx.drawImage(source as CanvasImageSource, 0, 0, out.width, out.height);
  const dataUrl = out.toDataURL('image/jpeg', 0.86);

  return {
    palette,
    dark,
    dataUrl,
    mimeType: 'image/jpeg',
    base64: dataUrl.slice(dataUrl.indexOf(',') + 1),
  };
}
