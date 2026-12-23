import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSessionCookieValue,
  detectSafeImageMime,
  safeTokenMatch,
  sanitizeExternalHttpUrl,
  sanitizeIncomingPin,
  sanitizePinMediaUrl,
  verifySessionCookieValue,
} from './security.ts';
import type { Pin } from '../src/types.ts';

test('detectSafeImageMime accepts PNG/JPEG/WebP/GIF and rejects SVG/HTML scripts', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const gif = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00', 'binary');
  const webp = Buffer.from('RIFF\x00\x00\x00\x00WEBP', 'ascii');
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'utf-8');
  const html = Buffer.from('<!doctype html><script>alert(1)</script>', 'utf-8');

  assert.equal(detectSafeImageMime(png), 'image/png');
  assert.equal(detectSafeImageMime(jpg), 'image/jpeg');
  assert.equal(detectSafeImageMime(gif), 'image/gif');
  assert.equal(detectSafeImageMime(webp), 'image/webp');
  assert.equal(detectSafeImageMime(svg), null);
  assert.equal(detectSafeImageMime(html), null);
});

test('safeTokenMatch validates exact tokens cleanly and rejects empty/wrong tokens', () => {
  assert.equal(safeTokenMatch('secret-vault-123', 'secret-vault-123'), true);
  assert.equal(safeTokenMatch('secret-vault-124', 'secret-vault-123'), false);
  assert.equal(safeTokenMatch('short', 'secret-vault-123'), false);
  assert.equal(safeTokenMatch('', 'secret-vault-123'), false);
});

test('HMAC session cookie verifies valid tokens and rejects expired or tampered cookies', () => {
  const now = 1_700_000_000_000;
  const cookie = createSessionCookieValue('my-strong-token', now);
  assert.equal(verifySessionCookieValue(cookie, 'my-strong-token', now + 1000), true);
  assert.equal(verifySessionCookieValue(cookie, 'wrong-token', now + 1000), false);
  assert.equal(verifySessionCookieValue(cookie, 'my-strong-token', now + 8 * 86400_000), false);

  const tampered = cookie.slice(0, -1) + (cookie.endsWith('0') ? '1' : '0');
  assert.equal(verifySessionCookieValue(tampered, 'my-strong-token', now + 1000), false);
});

test('URL sanitization strips javascript: and unsafe data:text/html URIs from pins', () => {
  assert.equal(sanitizeExternalHttpUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeExternalHttpUrl('data:text/html,<script>1</script>'), undefined);
  assert.equal(sanitizeExternalHttpUrl('https://www.pixiv.net/artworks/123'), 'https://www.pixiv.net/artworks/123');

  assert.equal(sanitizePinMediaUrl('data:image/svg+xml;base64,PHN2Zz4='), undefined);
  assert.equal(sanitizePinMediaUrl('data:image/png;base64,iVBORw0='), 'data:image/png;base64,iVBORw0=');
  assert.equal(sanitizePinMediaUrl('/api/media?key=media%2Fabc.png.enc'), '/api/media?key=media%2Fabc.png.enc');

  const dirtyPin: Pin = {
    id: 'p1',
    type: 'reference',
    rating: 'bad_value' as unknown as Pin['rating'],
    title: 'Test',
    description: '',
    category: 'Anime',
    sourceUrl: 'javascript:alert(document.cookie)',
    imageUrl: 'javascript:alert(1)',
    thumbnailUrl: 'data:text/html;base64,PHNjcmlwdD4=',
    galleryUrls: ['/api/media?key=media%2Fok.png.enc', 'javascript:evil()'],
    aspectRatio: 1,
    creator: {
      id: 'c1',
      name: 'Me',
      username: 'me',
      avatarBg: '#111',
      avatarInitials: 'M',
      followers: 0,
    },
    tags: [],
    likes: 0,
    comments: [],
    createdAt: '2026-01-01T00:00:00Z',
  };

  const clean = sanitizeIncomingPin(dirtyPin);
  assert.equal(clean.rating, undefined);
  assert.equal(clean.sourceUrl, undefined);
  assert.equal(clean.imageUrl, undefined);
  assert.equal(clean.thumbnailUrl, undefined);
  assert.deepEqual(clean.galleryUrls, ['/api/media?key=media%2Fok.png.enc']);
  assert.equal(sanitizeIncomingPin({ ...dirtyPin, rating: 'nsfw' }).rating, 'nsfw');
  assert.equal(sanitizeIncomingPin({ ...dirtyPin, rating: 'sfw' }).rating, 'sfw');
});
