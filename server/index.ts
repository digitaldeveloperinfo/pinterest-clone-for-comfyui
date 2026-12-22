import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { parseEncryptionKey } from './crypto.ts';
import { VaultDatabase } from './db.ts';
import { EncryptedS3Storage, loadS3Config } from './s3.ts';
import {
  SESSION_COOKIE_NAME,
  createSessionCookieValue,
  detectSafeImageMime,
  isAllowedImageMime,
  isRequestAuthorized,
  safeTokenMatch,
  sanitizeIncomingPin,
} from './security.ts';
import type { AppState, ComfyMetadata, Pin } from '../src/types.ts';

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST?.trim() || '127.0.0.1';
const BACKUP_RETENTION_COUNT = Math.max(
  1,
  Math.min(20, Number(process.env.BACKUP_RETENTION_COUNT || 5))
);
const BACKUP_INTERVAL_HOURS = Math.max(
  1,
  Number(process.env.BACKUP_INTERVAL_HOURS || 24)
);
const VAULT_API_TOKEN = process.env.VAULT_API_TOKEN?.trim() || '';
// Default false: original PNG bytes stored in media/ already contain full ComfyUI workflow & prompt metadata
const UPLOAD_RAW_WORKFLOWS = process.env.UPLOAD_RAW_WORKFLOWS === 'true';

const s3Config = loadS3Config();
let storage: EncryptedS3Storage | null = null;

if (s3Config) {
  const encKey = parseEncryptionKey(process.env.ENCRYPTION_KEY);
  storage = new EncryptedS3Storage(s3Config, encKey);
  console.log(
    `[PinVault] Backblaze B2 S3 connected (bucket=${s3Config.bucket}, prefix=${s3Config.prefix || '/'}, encryption=AES-256-GCM)`
  );
} else {
  console.warn(
    '[PinVault] S3 credentials incomplete — running SQLite only until S3_* and ENCRYPTION_KEY are set in .env'
  );
}

const vaultDb = new VaultDatabase();
let lastBackupAt: string | null = null;
let lastBackedUpRevision: number | null = null;
let backupInProgress = false;

const EMPTY_FALLBACK_STATE: AppState = {
  pins: [],
  boards: [],
  categories: [
    'Portrait',
    'Anime',
    'Architecture',
    'Interior Design',
    'Fashion',
    'Landscape',
    'Photography',
    'Concept Art',
    'Character',
    'Food',
    'Product',
    'Other',
  ],
  profile: {
    name: 'My Prompt Vault',
    username: 'localvault',
    bio: 'Self-hosted ComfyUI & Visual Prompt Vault backed by Backblaze B2 (AES-256-GCM encrypted) + SQLite.',
    avatarInitials: 'PV',
    avatarBg: '#111111',
    followers: 0,
    following: 0,
  },
  followingIds: [],
  hiddenPinIds: [],
  recentSearches: [],
  notifications: [],
  messageThreads: [],
  settings: {
    gridDensity: 'comfortable',
    showPinCaptions: true,
    showTypeBadges: true,
  },
};

function parseDataUrl(dataUrl: string): { buffer: Buffer; mimeType: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return {
    mimeType: match[1] || 'application/octet-stream',
    buffer: Buffer.from(match[2], 'base64'),
  };
}

function safeExtFromMime(mimeType: string): string {
  if (mimeType.includes('png')) return 'png';
  if (mimeType.includes('jpeg') || mimeType.includes('jpg')) return 'jpg';
  if (mimeType.includes('webp')) return 'webp';
  if (mimeType.includes('gif')) return 'gif';
  if (mimeType.includes('json')) return 'json';
  if (mimeType.includes('text')) return 'txt';
  return 'bin';
}

function sha256Hex(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function makeMediaUrl(key: string): string {
  const base = `/api/media?key=${encodeURIComponent(key)}`;
  return base;
}

async function offloadStringIfNeeded(
  value: string | undefined,
  existingKey: string | undefined,
  suffix: string
): Promise<{ inline?: string; key?: string }> {
  if (!storage || !value) {
    return { inline: value, key: existingKey };
  }
  // Keep small strings inline only if under 2KB; offload all larger raw JSONs to B2 encrypted
  if (value.length < 2048 && !existingKey) {
    return { inline: value, key: undefined };
  }
  const buf = Buffer.from(value, 'utf-8');
  const hash = sha256Hex(buf);
  const key = `workflows/${hash}-${suffix}.enc`;

  // Content-addressable deduplication: skip uploading if identical workflow JSON already exists in B2
  const alreadyExists = await storage.exists(key).catch(() => false);
  if (alreadyExists) {
    return { inline: undefined, key };
  }

  await storage.uploadEncrypted(key, buf, 'application/json;charset=utf-8');
  return { inline: undefined, key };
}

async function offloadComfyRaw(comfy?: ComfyMetadata): Promise<ComfyMetadata | undefined> {
  if (!comfy) return comfy;
  const next: ComfyMetadata = { ...comfy };

  // By default, do NOT upload duplicate raw JSON to B2 workflows/ or bloat SQLite —
  // the untouched original PNG stored in media/ already embeds full ComfyUI metadata!
  if (!UPLOAD_RAW_WORKFLOWS) {
    next.rawPromptJson = undefined;
    next.rawWorkflowJson = undefined;
    next.rawParametersText = undefined;
    return next;
  }

  if (!storage) return next;

  if (next.rawPromptJson) {
    const res = await offloadStringIfNeeded(next.rawPromptJson, next.rawPromptKey, 'prompt');
    next.rawPromptJson = res.inline;
    next.rawPromptKey = res.key;
  }
  if (next.rawWorkflowJson) {
    const res = await offloadStringIfNeeded(next.rawWorkflowJson, next.rawWorkflowKey, 'workflow');
    next.rawWorkflowJson = res.inline;
    next.rawWorkflowKey = res.key;
  }
  if (next.rawParametersText) {
    const res = await offloadStringIfNeeded(
      next.rawParametersText,
      next.rawParametersKey,
      'params'
    );
    next.rawParametersText = res.inline;
    next.rawParametersKey = res.key;
  }
  return next;
}

async function offloadImageIfDataUrl(
  url?: string,
  folder: 'media' | 'thumbs' = 'media'
): Promise<string | undefined> {
  if (!url || !storage || !url.startsWith('data:')) return url;
  const parsed = parseDataUrl(url);
  if (!parsed) return undefined;
  const verifiedMime = detectSafeImageMime(parsed.buffer);
  if (!verifiedMime) {
    throw new Error('Blocked unsafe or unsupported image payload.');
  }
  const ext = safeExtFromMime(verifiedMime);
  const hash = sha256Hex(parsed.buffer);
  const key = `${folder}/${hash}.${ext}.enc`;

  const alreadyExists = await storage.exists(key).catch(() => false);
  if (!alreadyExists) {
    await storage.uploadEncrypted(key, parsed.buffer, verifiedMime);
  }
  return makeMediaUrl(key);
}

async function offloadPinLargeAssets(pin: Pin): Promise<Pin> {
  if (!storage) return pin;
  const next: Pin = { ...pin };

  if (next.galleryUrls && next.galleryUrls.length > 0) {
    const updatedGallery: string[] = [];
    for (const u of next.galleryUrls) {
      const offloaded = await offloadImageIfDataUrl(u, 'media');
      updatedGallery.push(offloaded || u);
    }
    next.galleryUrls = updatedGallery;
    next.imageUrl = updatedGallery[0];
  } else {
    next.imageUrl = await offloadImageIfDataUrl(next.imageUrl, 'media');
  }

  if (next.galleryThumbUrls && next.galleryThumbUrls.length > 0) {
    const updatedThumbs: string[] = [];
    for (const t of next.galleryThumbUrls) {
      const offloaded = await offloadImageIfDataUrl(t, 'thumbs');
      if (offloaded) updatedThumbs.push(offloaded);
    }
    next.galleryThumbUrls = updatedThumbs.length > 0 ? updatedThumbs : undefined;
    next.thumbnailUrl = updatedThumbs[0] || (await offloadImageIfDataUrl(next.thumbnailUrl, 'thumbs'));
  } else if (next.thumbnailUrl) {
    next.thumbnailUrl = await offloadImageIfDataUrl(next.thumbnailUrl, 'thumbs');
  }

  next.comfy = await offloadComfyRaw(next.comfy);

  if (next.galleryMeta && next.galleryMeta.length > 0) {
    const updatedMeta = [];
    for (const m of next.galleryMeta) {
      updatedMeta.push({
        ...m,
        comfy: await offloadComfyRaw(m.comfy),
      });
    }
    next.galleryMeta = updatedMeta;
  }

  return next;
}

function collectPinObjectKeys(pin?: Pin): string[] {
  if (!pin) return [];
  const keys = new Set<string>();
  const pullMediaKey = (url?: string) => {
    if (!url || !url.startsWith('/api/media?')) return;
    try {
      const parsed = new URL(url, 'http://localhost');
      const k = parsed.searchParams.get('key');
      if (k) keys.add(k);
    } catch {
      // ignore
    }
  };

  pullMediaKey(pin.imageUrl);
  pullMediaKey(pin.thumbnailUrl);
  for (const u of pin.galleryUrls || []) pullMediaKey(u);
  for (const u of pin.galleryThumbUrls || []) pullMediaKey(u);
  if (pin.comfy?.rawPromptKey) keys.add(pin.comfy.rawPromptKey);
  if (pin.comfy?.rawWorkflowKey) keys.add(pin.comfy.rawWorkflowKey);
  if (pin.comfy?.rawParametersKey) keys.add(pin.comfy.rawParametersKey);
  for (const m of pin.galleryMeta || []) {
    if (m.comfy?.rawPromptKey) keys.add(m.comfy.rawPromptKey);
    if (m.comfy?.rawWorkflowKey) keys.add(m.comfy.rawWorkflowKey);
    if (m.comfy?.rawParametersKey) keys.add(m.comfy.rawParametersKey);
  }
  return Array.from(keys);
}

async function runScheduledBackup(reason: string): Promise<void> {
  if (!storage || backupInProgress) return;
  const currentRev = vaultDb.getRevision();
  // Skip redundant scheduled uploads if vault state hasn't changed since last backup
  if (reason === 'schedule' && lastBackupAt && lastBackedUpRevision === currentRev) {
    return;
  }
  backupInProgress = true;
  try {
    const result = await vaultDb.backupToS3(storage, BACKUP_RETENTION_COUNT);
    lastBackupAt = result.timestamp;
    lastBackedUpRevision = vaultDb.getRevision();
    console.log(
      `[Backup:${reason}] Uploaded ${result.key} (${result.sizeBytes} bytes, encrypted). Pruned ${result.deletedKeys.length} old backup(s).`
    );
  } catch (err) {
    console.error(`[Backup:${reason}] Failed:`, err);
  } finally {
    backupInProgress = false;
  }
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Global security headers on all responses
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

app.use(express.json({ limit: '60mb' }));

// Optional constant-time token + HttpOnly cookie auth middleware when VAULT_API_TOKEN is set
function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (isRequestAuthorized(req, VAULT_API_TOKEN)) {
    next();
    return;
  }
  res.status(401).json({ error: 'Unauthorized' });
}

app.post('/api/auth/login', (req, res) => {
  if (!VAULT_API_TOKEN) {
    res.json({ ok: true, authRequired: false });
    return;
  }
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!safeTokenMatch(token, VAULT_API_TOKEN)) {
    res.status(401).json({ error: 'Invalid API token' });
    return;
  }
  const cookieVal = createSessionCookieValue(VAULT_API_TOKEN);
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(SESSION_COOKIE_NAME, cookieVal, {
    httpOnly: true,
    sameSite: 'strict',
    secure: isHttps,
    path: '/api',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  res.json({ ok: true, authRequired: true });
});

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/api' });
  res.json({ ok: true });
});

// Memory-only multer (zero temp files on VPS disk!)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 40 * 1024 * 1024 },
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    mode: storage ? 's3-sqlite' : 'sqlite-only',
    encryption: storage ? 'aes-256-gcm' : 'none',
    bucket: s3Config?.bucket || null,
    retentionCount: BACKUP_RETENTION_COUNT,
    backupIntervalHours: BACKUP_INTERVAL_HOURS,
    dbSizeBytes: vaultDb.getDatabaseSizeBytes(),
    lastBackupAt,
    authRequired: Boolean(VAULT_API_TOKEN),
  });
});

app.get('/api/state', requireAuth, (_req, res) => {
  try {
    const state = vaultDb.loadState(EMPTY_FALLBACK_STATE);
    res.json(state);
  } catch (err) {
    console.error('[GET /api/state]', err);
    res.status(500).json({ error: 'Failed to load vault state' });
  }
});

app.put('/api/state', requireAuth, async (req, res) => {
  try {
    const incoming = req.body as AppState;
    if (!incoming || !Array.isArray(incoming.pins) || !Array.isArray(incoming.boards)) {
      res.status(400).json({ error: 'Invalid vault state payload' });
      return;
    }

    const previousState = vaultDb.loadState(EMPTY_FALLBACK_STATE);
    const expectedRevision =
      typeof incoming.revision === 'number' && Number.isFinite(incoming.revision)
        ? incoming.revision
        : undefined;

    if (
      expectedRevision !== undefined &&
      expectedRevision !== (previousState.revision ?? 0)
    ) {
      res.status(409).json({
        error: 'Vault state conflict: newer changes exist on server.',
        revision: previousState.revision ?? 0,
        serverState: previousState,
      });
      return;
    }

    // Sanitize URLs and offload any base64 images & raw ComfyUI workflow JSON blobs to encrypted Backblaze B2
    const cleanedPins: Pin[] = [];
    for (const pin of incoming.pins) {
      cleanedPins.push(await offloadPinLargeAssets(sanitizeIncomingPin(pin)));
    }

    const nextState: AppState = {
      ...EMPTY_FALLBACK_STATE,
      ...incoming,
      pins: cleanedPins,
    };

    const saveRes = vaultDb.saveState(nextState, expectedRevision);
    if (!saveRes.ok) {
      const latestState = vaultDb.loadState(EMPTY_FALLBACK_STATE);
      res.status(409).json({
        error: 'Vault state conflict: newer changes exist on server.',
        revision: latestState.revision ?? 0,
        serverState: latestState,
      });
      return;
    }

    // Clean up deleted objects from B2 so the bucket doesn't accumulate orphan files
    if (storage) {
      const nextKeys = new Set(cleanedPins.flatMap((p) => collectPinObjectKeys(p)));
      const prevKeys = new Set(previousState.pins.flatMap((p) => collectPinObjectKeys(p)));
      for (const oldKey of prevKeys) {
        if (!nextKeys.has(oldKey)) {
          storage.delete(oldKey).catch((err) => {
            console.warn(`[S3 cleanup] Failed to delete orphan ${oldKey}:`, err);
          });
        }
      }
    }

    res.json({
      ok: true,
      revision: saveRes.revision,
      pins: cleanedPins,
      dbSizeBytes: vaultDb.getDatabaseSizeBytes(),
    });
  } catch (err) {
    console.error('[PUT /api/state]', err);
    res.status(500).json({ error: 'Failed to save vault state' });
  }
});

// In-memory SSE clients for real-time Server -> Backblaze B2 upload progress
const uploadProgressClients = new Map<string, Response>();

function emitUploadProgress(uploadId: string | undefined, payload: Record<string, unknown>) {
  if (!uploadId) return;
  const client = uploadProgressClients.get(uploadId);
  if (!client || client.writableEnded) return;
  client.write(`data: ${JSON.stringify(payload)}\n\n`);
  if (payload.phase === 'done' || payload.phase === 'error') {
    uploadProgressClients.delete(uploadId);
    client.end();
  }
}

app.get('/api/media/upload-progress/:uploadId', requireAuth, (req, res) => {
  const uploadId = String(req.params.uploadId || '').trim();
  if (!uploadId) {
    res.status(400).end();
    return;
  }
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  uploadProgressClients.set(uploadId, res);

  res.write(`data: ${JSON.stringify({ phase: 'connected' })}\n\n`);

  req.on('close', () => {
    uploadProgressClients.delete(uploadId);
  });
});

app.post('/api/media/upload', requireAuth, upload.array('files', 20), async (req, res) => {
  if (!storage) {
    res.status(503).json({ error: 'Backblaze B2 S3 storage is not configured.' });
    return;
  }
  const uploadId = typeof req.query.uploadId === 'string' ? req.query.uploadId.trim() : '';
  const folder = req.query.kind === 'thumb' ? 'thumbs' : 'media';
  try {
    const files = (req.files as Express.Multer.File[] | undefined) || [];
    const results = [];

    for (const file of files) {
      // Strictly verify raster image magic bytes to block SVG/HTML XSS or non-image uploads
      const verifiedMime = detectSafeImageMime(file.buffer);
      if (!verifiedMime) {
        res.status(400).json({
          error: 'Unsupported file format. Only PNG, JPEG, WebP, and GIF images are allowed.',
        });
        return;
      }
      const ext = safeExtFromMime(verifiedMime);
      const hash = sha256Hex(file.buffer);
      const key = `${folder}/${hash}.${ext}.enc`;

      // SHA-256 deduplication: skip re-uploading identical image bytes to Backblaze B2
      const alreadyExists = await storage.exists(key).catch(() => false);
      if (alreadyExists) {
        emitUploadProgress(uploadId, {
          phase: 'done',
          loaded: file.buffer.length,
          total: file.buffer.length,
          deduplicated: true,
        });
        results.push({
          key,
          url: makeMediaUrl(key),
          originalSizeBytes: file.buffer.length,
          encryptedSizeBytes: file.buffer.length + 32,
          mimeType: verifiedMime,
          deduplicated: true,
        });
        continue;
      }

      emitUploadProgress(uploadId, {
        phase: 'encrypting',
        loaded: 0,
        total: file.buffer.length,
      });

      let lastEmit = 0;
      const uploaded = await storage.uploadEncrypted(
        key,
        file.buffer,
        verifiedMime,
        (loaded, total) => {
          const now = Date.now();
          if (now - lastEmit >= 120 || loaded >= total) {
            lastEmit = now;
            emitUploadProgress(uploadId, {
              phase: 'b2-uploading',
              loaded,
              total,
            });
          }
        }
      );

      emitUploadProgress(uploadId, {
        phase: 'done',
        loaded: uploaded.encryptedSizeBytes,
        total: uploaded.encryptedSizeBytes,
      });

      results.push({
        key: uploaded.key,
        url: makeMediaUrl(uploaded.key),
        originalSizeBytes: uploaded.originalSizeBytes,
        encryptedSizeBytes: uploaded.encryptedSizeBytes,
        mimeType: verifiedMime,
        deduplicated: false,
      });
    }

    res.json({ files: results });
  } catch (err) {
    console.error('[POST /api/media/upload]', err);
    emitUploadProgress(uploadId, {
      phase: 'error',
      error: 'Backblaze B2 upload failed.',
    });
    res.status(500).json({ error: 'Failed to encrypt & upload file(s) to B2.' });
  }
});

// Rollback helper: deletes freshly uploaded keys ONLY if no saved pin in SQLite references them
app.post('/api/media/cleanup', requireAuth, async (req, res) => {
  if (!storage) {
    res.json({ deleted: [] });
    return;
  }
  const keys = Array.isArray(req.body?.keys)
    ? req.body.keys.filter((k: unknown): k is string => typeof k === 'string')
    : [];
  const savedState = vaultDb.loadState(EMPTY_FALLBACK_STATE);
  const activeKeys = new Set(savedState.pins.flatMap((p) => collectPinObjectKeys(p)));
  const deleted: string[] = [];

  for (const key of keys) {
    if (
      !key ||
      (!key.startsWith('media/') && !key.startsWith('thumbs/')) ||
      key.includes('..') ||
      activeKeys.has(key)
    ) {
      continue;
    }
    try {
      await storage.delete(key);
      deleted.push(key);
    } catch {
      // ignore individual cleanup failures
    }
  }
  res.json({ deleted });
});

app.get('/api/media', requireAuth, async (req, res) => {
  if (!storage) {
    res.status(503).json({ error: 'S3 storage is not configured.' });
    return;
  }
  const key = typeof req.query.key === 'string' ? req.query.key : '';
  if (
    !key ||
    (!key.startsWith('media/') && !key.startsWith('thumbs/')) ||
    key.includes('..')
  ) {
    res.status(400).json({ error: 'Invalid media key.' });
    return;
  }
  try {
    const { buffer, contentType } = await storage.downloadDecrypted(key);
    const verifiedMime = detectSafeImageMime(buffer);
    const safeContentType =
      verifiedMime || (isAllowedImageMime(contentType) ? contentType : 'application/octet-stream');
    res.setHeader('Content-Type', safeContentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    if (!verifiedMime) {
      res.setHeader('Content-Disposition', 'attachment');
    }
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.send(buffer);
  } catch (err) {
    console.error('[GET /api/media]', key, err);
    res.status(404).json({ error: 'Media not found or failed to decrypt.' });
  }
});

app.get('/api/raw', requireAuth, async (req, res) => {
  if (!storage) {
    res.status(503).json({ error: 'S3 storage is not configured.' });
    return;
  }
  const key = typeof req.query.key === 'string' ? req.query.key : '';
  if (!key || !key.startsWith('workflows/') || key.includes('..')) {
    res.status(400).json({ error: 'Invalid workflow key.' });
    return;
  }
  try {
    const { buffer } = await storage.downloadDecrypted(key);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.send(buffer.toString('utf-8'));
  } catch (err) {
    console.error('[GET /api/raw]', key, err);
    res.status(404).json({ error: 'Workflow metadata not found.' });
  }
});

app.get('/api/backups', requireAuth, async (_req, res) => {
  if (!storage) {
    res.json({ backups: [], retentionCount: BACKUP_RETENTION_COUNT, lastBackupAt });
    return;
  }
  try {
    const backups = await storage.list('backups/');
    res.json({
      backups,
      retentionCount: BACKUP_RETENTION_COUNT,
      backupIntervalHours: BACKUP_INTERVAL_HOURS,
      lastBackupAt: backups[0]?.lastModified || lastBackupAt,
    });
  } catch (err) {
    console.error('[GET /api/backups]', err);
    res.status(500).json({ error: 'Failed to list backups in B2.' });
  }
});

app.post('/api/backups/run', requireAuth, async (_req, res) => {
  if (!storage) {
    res.status(503).json({ error: 'Backblaze B2 S3 storage is not configured.' });
    return;
  }
  if (backupInProgress) {
    res.status(409).json({ error: 'Backup is already running.' });
    return;
  }
  backupInProgress = true;
  try {
    const result = await vaultDb.backupToS3(storage, BACKUP_RETENTION_COUNT);
    lastBackupAt = result.timestamp;
    lastBackedUpRevision = vaultDb.getRevision();
    const backups = await storage.list('backups/');
    res.json({ ok: true, result, backups, retentionCount: BACKUP_RETENTION_COUNT });
  } catch (err) {
    console.error('[POST /api/backups/run]', err);
    res.status(500).json({ error: 'Backup failed.' });
  } finally {
    backupInProgress = false;
  }
});

// Return JSON 404 for unknown API endpoints instead of falling through to index.html
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Serve built Vite frontend in production
const distDir = path.resolve('./dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, HOST, () => {
  console.log(`[PinVault] Server listening on http://${HOST}:${PORT}`);
  if (storage) {
    const intervalMs = BACKUP_INTERVAL_HOURS * 60 * 60 * 1000;
    const timer = setInterval(() => {
      void runScheduledBackup('schedule');
    }, intervalMs);
    timer.unref();

    if (process.env.BACKUP_ON_START === 'true') {
      void runScheduledBackup('startup');
    }
  }
});
