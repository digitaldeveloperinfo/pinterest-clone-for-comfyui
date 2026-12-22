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
  try {
    const res = await fetch('/api/state', { headers: authHeaders() });
    if (!res.ok) return null;
    return (await res.json()) as AppState;
  } catch {
    return null;
  }
}

export async function saveServerState(
  state: AppState
): Promise<{ ok: boolean; pins?: Pin[]; dbSizeBytes?: number } | null> {
  try {
    const res = await fetch('/api/state', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(),
      },
      body: JSON.stringify(state),
    });
    if (!res.ok) return null;
    return (await res.json()) as { ok: boolean; pins?: Pin[]; dbSizeBytes?: number };
  } catch {
    return null;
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
}

export interface UploadProgressEvent {
  loaded: number;
  total: number;
  phase: 'uploading' | 'encrypting';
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

/**
 * Uploads a single image file via multipart/form-data using XMLHttpRequest
 * so we get EXACT real-time byte-level upload progress (not fake animation).
 */
export function uploadMediaFileWithProgress(
  fileOrBlob: Blob,
  fileName: string,
  onProgress: (evt: UploadProgressEvent) => void
): Promise<UploadedMediaResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const formData = new FormData();
    formData.append('files', fileOrBlob, fileName);

    xhr.open('POST', '/api/media/upload', true);
    const token = getSavedApiToken();
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) {
        onProgress({
          loaded: e.loaded,
          total: e.total,
          phase: e.loaded >= e.total ? 'encrypting' : 'uploading',
        });
      }
    };

    xhr.upload.onload = () => {
      // Network transfer to VPS finished; server is now encrypting AES-256-GCM & pushing to B2
      onProgress({
        loaded: fileOrBlob.size,
        total: fileOrBlob.size,
        phase: 'encrypting',
      });
    };

    xhr.onload = () => {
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

    xhr.onerror = () => reject(new Error('Network error during upload.'));
    xhr.onabort = () => reject(new Error('Upload cancelled.'));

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
