import crypto from 'node:crypto';
import type { Request } from 'express';
import type { Pin } from '../src/types.ts';

export type SafeImageMime = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

const ALLOWED_IMAGE_MIMES = new Set<SafeImageMime>([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

/**
 * Verifies actual raster image magic bytes instead of trusting client-supplied MIME types or extensions.
 * Blocks SVG, HTML, scripts, and arbitrary executables from being uploaded or served as active content.
 */
export function detectSafeImageMime(buffer: Buffer): SafeImageMime | null {
  if (!buffer || buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // GIF: GIF87a / GIF89a
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) &&
    buffer[5] === 0x61
  ) {
    return 'image/gif';
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

export function isAllowedImageMime(mime?: string | null): mime is SafeImageMime {
  return Boolean(mime && ALLOWED_IMAGE_MIMES.has(mime as SafeImageMime));
}

/**
 * Constant-time token comparison via SHA-256 digests so lengths and characters do not leak timing info.
 */
export function safeTokenMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

export const SESSION_COOKIE_NAME = 'pinvault_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function deriveCookieSigningKey(apiToken: string): Buffer {
  return crypto
    .createHmac('sha256', apiToken)
    .update('pinvault-cookie-session-v1')
    .digest();
}

export function createSessionCookieValue(apiToken: string, nowMs = Date.now()): string {
  const exp = String(nowMs + SESSION_TTL_MS);
  const sig = crypto
    .createHmac('sha256', deriveCookieSigningKey(apiToken))
    .update(exp)
    .digest('hex');
  return `${exp}.${sig}`;
}

export function verifySessionCookieValue(
  cookieVal: string | undefined,
  apiToken: string,
  nowMs = Date.now()
): boolean {
  if (!cookieVal || !apiToken) return false;
  const dot = cookieVal.indexOf('.');
  if (dot <= 0) return false;
  const expStr = cookieVal.slice(0, dot);
  const sigHex = cookieVal.slice(dot + 1);
  if (!/^\d+$/.test(expStr) || !/^[0-9a-f]{64}$/i.test(sigHex)) return false;

  const expMs = Number(expStr);
  if (!Number.isFinite(expMs) || expMs <= nowMs) return false;

  const expectedHex = crypto
    .createHmac('sha256', deriveCookieSigningKey(apiToken))
    .update(expStr)
    .digest('hex');

  return crypto.timingSafeEqual(
    Buffer.from(sigHex.toLowerCase(), 'utf8'),
    Buffer.from(expectedHex.toLowerCase(), 'utf8')
  );
}

export function parseCookieHeader(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  const parts = header.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    if (k === name) {
      const rawVal = part.slice(eq + 1).trim();
      try {
        return decodeURIComponent(rawVal);
      } catch {
        return rawVal;
      }
    }
  }
  return undefined;
}

export function isRequestAuthorized(req: Request, expectedToken: string): boolean {
  if (!expectedToken) return true;
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (bearer && safeTokenMatch(bearer, expectedToken)) return true;

  const headerToken =
    typeof req.headers['x-vault-token'] === 'string' ? req.headers['x-vault-token'].trim() : '';
  if (headerToken && safeTokenMatch(headerToken, expectedToken)) return true;

  const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  if (queryToken && safeTokenMatch(queryToken, expectedToken)) return true;

  const cookieVal = parseCookieHeader(req.headers.cookie, SESSION_COOKIE_NAME);
  if (cookieVal && verifySessionCookieValue(cookieVal, expectedToken)) return true;

  return false;
}

export function sanitizeExternalHttpUrl(url?: string): string | undefined {
  const trimmed = url?.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function sanitizePinMediaUrl(url?: string): string | undefined {
  const trimmed = url?.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/api/media?') || trimmed.startsWith('/src/assets/')) {
    return trimmed;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) {
    return trimmed;
  }
  return sanitizeExternalHttpUrl(trimmed);
}

export function sanitizeIncomingPin(pin: Pin): Pin {
  return {
    ...pin,
    rating: pin.rating === 'nsfw' ? 'nsfw' : pin.rating === 'sfw' ? 'sfw' : undefined,
    sourceUrl: sanitizeExternalHttpUrl(pin.sourceUrl),
    imageUrl: sanitizePinMediaUrl(pin.imageUrl),
    thumbnailUrl: sanitizePinMediaUrl(pin.thumbnailUrl),
    galleryUrls: pin.galleryUrls
      ?.map((u) => sanitizePinMediaUrl(u))
      .filter((u): u is string => Boolean(u)),
    galleryThumbUrls: pin.galleryThumbUrls
      ?.map((u) => sanitizePinMediaUrl(u))
      .filter((u): u is string => Boolean(u)),
  };
}
