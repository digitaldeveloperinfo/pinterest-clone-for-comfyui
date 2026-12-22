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
