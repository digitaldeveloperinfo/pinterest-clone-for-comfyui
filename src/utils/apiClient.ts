import type { AppState, Pin } from '../types';

export interface ServerHealth {
  ok: boolean;
  mode: 's3-sqlite' | 'sqlite-only';
  encryption: 'aes-256-gcm' | 'none';
  bucket: string | null;
  retentionCount: number;
  backupIntervalHours: number;
  dbSizeBytes: number;
  lastBackupAt: string | null;
  authRequired: boolean;
}

export interface BackupEntry {
  key: string;
  sizeBytes: number;
  lastModified: string;
}

const TOKEN_STORAGE_KEY = 'pinvault_api_token';

export function getSavedApiToken(): string {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setSavedApiToken(token: string): void {
  try {
    if (token.trim()) window.localStorage.setItem(TOKEN_STORAGE_KEY, token.trim());
    else window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function authHeaders(): Record<string, string> {
  const token = getSavedApiToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function checkServerHealth(): Promise<ServerHealth | null> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1800);
    const res = await fetch('/api/health', { signal: controller.signal });
    window.clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as ServerHealth;
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

export async function fetchServerState(): Promise<AppState | null> {
  const res = await fetchServerStateResult();
  return res.ok ? res.state : null;
}

export async function fetchServerStateResult(): Promise<
  { ok: true; state: AppState } | { ok: false; status: number }
> {
  try {
    const res = await fetch('/api/state', {
      headers: authHeaders(),
      credentials: 'same-origin',
    });
    if (!res.ok) return { ok: false, status: res.status };
    const state = (await res.json()) as AppState;
    return { ok: true, state };
  } catch {
    return { ok: false, status: 0 };
  }
}

export async function loginWithVaultToken(token: string): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ token: token.trim() }),
    });
    if (!res.ok) return false;
    setSavedApiToken(token.trim());
    return true;
  } catch {
    return false;
  }
}

export type SaveServerStateResult =
  | { ok: true; pins?: Pin[]; revision?: number; dbSizeBytes?: number }
  | { ok: false; conflict: true; revision: number; serverState: AppState }
  | { ok: false; conflict: false };

export async function saveServerState(
  state: AppState
): Promise<SaveServerStateResult> {
  try {
    const res = await fetch('/api/state', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(),
      },
      credentials: 'same-origin',
      body: JSON.stringify(state),
    });
    if (res.status === 409) {
      const body = (await res.json()) as { revision?: number; serverState?: AppState };
      if (body?.serverState) {
        return {
          ok: false,
          conflict: true,
          revision: body.revision ?? 0,
          serverState: body.serverState,
        };
      }
      return { ok: false, conflict: false };
    }
    if (!res.ok) return { ok: false, conflict: false };
    const data = (await res.json()) as {
      ok: boolean;
      pins?: Pin[];
      revision?: number;
      dbSizeBytes?: number;
    };
    return { ok: true, pins: data.pins, revision: data.revision, dbSizeBytes: data.dbSizeBytes };
  } catch {
    return { ok: false, conflict: false };
  }
}

export async function cleanupOrphanUploadedKeys(keys: string[]): Promise<void> {
  if (!keys.length) return;
  try {
    await fetch('/api/media/cleanup', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(),
      },
      credentials: 'same-origin',
      body: JSON.stringify({ keys }),
    });
  } catch {
    // non-fatal cleanup attempt
  }
}

export async function fetchDecryptedRaw(key: string): Promise<string | null> {
  try {
    const res = await fetch(`/api/raw?key=${encodeURIComponent(key)}`, {
      headers: authHeaders(),
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

export async function fetchBackupsList(): Promise<{
  backups: BackupEntry[];
  retentionCount: number;
  lastBackupAt: string | null;
} | null> {
  try {
    const res = await fetch('/api/backups', { headers: authHeaders() });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export interface UploadedMediaResult {
  key: string;
  url: string;
  originalSizeBytes: number;
  encryptedSizeBytes: number;
  mimeType: string;
  deduplicated?: boolean;
}

export interface UploadProgressEvent {
  loaded: number;
  total: number;
  phase: 'uploading' | 'encrypting' | 'b2-uploading' | 'done';
  percent: number; // True end-to-end 0..100: 0-45% browser->server, 45-50% encrypt, 50-100% server->B2
}

// Instant in-memory preview cache (FIFO-bounded to max 12 entries so RAM cannot bloat unbounded)
const MAX_LOCAL_PREVIEW_CACHE = 12;
const localPreviewCache = new Map<string, string>();

export function rememberPreviewUrl(serverUrl: string, localDataUrl: string): void {
  if (!serverUrl || !localDataUrl) return;
  if (localPreviewCache.has(serverUrl)) {
    localPreviewCache.delete(serverUrl);
  } else if (localPreviewCache.size >= MAX_LOCAL_PREVIEW_CACHE) {
    const oldestKey = localPreviewCache.keys().next().value;
    if (oldestKey) localPreviewCache.delete(oldestKey);
  }
  localPreviewCache.set(serverUrl, localDataUrl);
}

export function resolveDisplayUrl(url?: string): string | undefined {
  if (!url) return undefined;
  return localPreviewCache.get(url) || url;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:([^;]+)/);
  const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
  const binary = atob(base64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function generateWebpThumbnailBlob(
  sourceDataUrl: string,
  maxWidth = 600,
  quality = 0.8
): Promise<Blob | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(null);
          return;
        }
        const scale = w > maxWidth ? maxWidth / w : 1;
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        canvas.toBlob(
          (blob) => resolve(blob),
          'image/webp',
          quality
        );
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = sourceDataUrl;
  });
}

/**
 * Uploads a single image file via multipart/form-data using XMLHttpRequest + Server-Sent Events
 * for TRUE end-to-end real-time byte progress:
 *   - 0% -> 45%   : Browser -> Express VPS (xhr.upload.onprogress)
 *   - 45% -> 50%  : Server AES-256-GCM encryption
 *   - 50% -> 100% : Express VPS -> Backblaze B2 (SSE stream bytes)
 */
export function uploadMediaFileWithProgress(
  fileOrBlob: Blob,
  fileName: string,
  onProgress: (evt: UploadProgressEvent) => void,
  kind: 'media' | 'thumb' = 'media'
): Promise<UploadedMediaResult> {
  return new Promise((resolve, reject) => {
    const uploadId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `up_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const token = getSavedApiToken();
    const sseUrl = `/api/media/upload-progress/${encodeURIComponent(uploadId)}`;

    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource(sseUrl);
      eventSource.onmessage = (msg) => {
        try {
          const data = JSON.parse(msg.data) as {
            phase?: string;
            loaded?: number;
            total?: number;
          };
          if (data.phase === 'encrypting') {
            onProgress({
              loaded: 0,
              total: fileOrBlob.size,
              phase: 'encrypting',
              percent: 48,
            });
          } else if (data.phase === 'b2-uploading' && data.total && data.total > 0) {
            const loaded = Math.min(data.loaded || 0, data.total);
            const b2Pct = Math.round(50 + (loaded / data.total) * 50);
            onProgress({
              loaded,
              total: data.total,
              phase: 'b2-uploading',
              percent: Math.min(99, b2Pct),
            });
          } else if (data.phase === 'done') {
            onProgress({
              loaded: fileOrBlob.size,
              total: fileOrBlob.size,
              phase: 'done',
              percent: 100,
            });
          }
        } catch {
          // ignore malformed SSE chunk
        }
      };
    } catch {
      // SSE optional fallback
    }

    const cleanup = () => {
      if (eventSource) {
        eventSource.close();
        eventSource = null;
      }
    };

    const xhr = new XMLHttpRequest();
    const formData = new FormData();
    formData.append('files', fileOrBlob, fileName);

    xhr.open(
      'POST',
      `/api/media/upload?uploadId=${encodeURIComponent(uploadId)}&kind=${kind}`,
      true
    );
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) {
        const netPct = Math.round((e.loaded / e.total) * 45);
        onProgress({
          loaded: e.loaded,
          total: e.total,
          phase: e.loaded >= e.total ? 'encrypting' : 'uploading',
          percent: Math.min(45, netPct),
        });
      }
    };

    xhr.upload.onload = () => {
      onProgress({
        loaded: fileOrBlob.size,
        total: fileOrBlob.size,
        phase: 'encrypting',
        percent: 46,
      });
    };

    xhr.onload = () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as { files?: UploadedMediaResult[] };
          const first = parsed.files?.[0];
          if (!first) {
            reject(new Error('Server returned empty upload response.'));
            return;
          }
          resolve(first);
        } catch {
          reject(new Error('Invalid JSON response from upload endpoint.'));
        }
      } else {
        let msg = `Upload failed (HTTP ${xhr.status})`;
        if (xhr.status === 413) {
          msg = 'File too large for proxy upload limit (HTTP 413).';
        } else {
          try {
            const body = JSON.parse(xhr.responseText) as { error?: string };
            if (body?.error) msg = body.error;
          } catch {
            // keep default msg
          }
        }
        reject(new Error(msg));
      }
    };

    xhr.onerror = () => {
      cleanup();
      reject(new Error('Network error during upload.'));
    };
    xhr.onabort = () => {
      cleanup();
      reject(new Error('Upload cancelled.'));
    };

    xhr.send(formData);
  });
}

export async function triggerServerBackup(): Promise<{
  ok: boolean;
  backups?: BackupEntry[];
  retentionCount?: number;
  error?: string;
}> {
  try {
    const res = await fetch('/api/backups/run', {
      method: 'POST',
      headers: authHeaders(),
    });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, error: data?.error || 'Backup failed.' };
    }
    return {
      ok: true,
      backups: data.backups || [],
      retentionCount: data.retentionCount,
    };
  } catch {
    return { ok: false, error: 'Could not reach server.' };
  }
}
