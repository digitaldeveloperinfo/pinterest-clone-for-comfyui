import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AppState, Board, Pin } from '../src/types.ts';
import type { EncryptedS3Storage } from './s3.ts';

export class VaultDatabase {
  public readonly dbPath: string;
  private db: DatabaseSync;

  constructor(dataDir?: string) {
    const dir = path.resolve(dataDir || process.env.DATA_DIR || './data');
    fs.mkdirSync(dir, { recursive: true });
    this.dbPath = path.join(dir, 'pinvault.db');
    this.db = new DatabaseSync(this.dbPath);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS kv (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS boards (
        id TEXT PRIMARY KEY,
        position INTEGER NOT NULL DEFAULT 0,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        is_secret INTEGER NOT NULL DEFAULT 0,
        pin_ids_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pins (
        id TEXT PRIMARY KEY,
        position INTEGER NOT NULL DEFAULT 0,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL,
        image_url TEXT,
        thumbnail_url TEXT,
        gallery_urls_json TEXT,
        gallery_thumb_urls_json TEXT,
        artwork_variant TEXT,
        artwork_accent TEXT,
        aspect_ratio REAL NOT NULL DEFAULT 0.75,
        positive_prompt TEXT,
        negative_prompt TEXT,
        comfy_json TEXT,
        reference_json TEXT,
        file_info_json TEXT,
        gallery_file_info_json TEXT,
        gallery_meta_json TEXT,
        creator_json TEXT NOT NULL,
        source_domain TEXT,
        source_url TEXT,
        tags_json TEXT NOT NULL DEFAULT '[]',
        likes INTEGER NOT NULL DEFAULT 0,
        is_liked INTEGER NOT NULL DEFAULT 0,
        comments_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        is_user_created INTEGER NOT NULL DEFAULT 1,
        rating TEXT
      );
    `);

    // Safe migration for existing SQLite databases created before thumbnail / rating support
    const cols = this.db.prepare('PRAGMA table_info(pins)').all() as Array<{ name: string }>;
    const colNames = new Set(cols.map((c) => c.name));
    if (!colNames.has('thumbnail_url')) {
      this.db.exec('ALTER TABLE pins ADD COLUMN thumbnail_url TEXT;');
    }
    if (!colNames.has('gallery_thumb_urls_json')) {
      this.db.exec('ALTER TABLE pins ADD COLUMN gallery_thumb_urls_json TEXT;');
    }
    if (!colNames.has('rating')) {
      this.db.exec('ALTER TABLE pins ADD COLUMN rating TEXT;');
    }

    // Reclaim any bloated WAL file from previous restarts & shrink large empty free-page bloat
    this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    try {
      const freeRow = this.db.prepare('PRAGMA freelist_count;').get() as
        | { freelist_count?: number }
        | undefined;
      if ((freeRow?.freelist_count || 0) > 100) {
        this.db.exec('VACUUM;');
      }
    } catch {
      // Ignore optional vacuum failure
    }
  }

  public getRevision(): number {
    try {
      const row = this.db.prepare("SELECT value FROM kv WHERE key = 'state_revision'").get() as
        | { value: string }
        | undefined;
      const n = Number(row?.value);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    } catch {
      return 0;
    }
  }

  public isEmpty(): boolean {
    const pinRow = this.db.prepare('SELECT COUNT(*) AS cnt FROM pins').get() as { cnt: number };
    const kvRow = this.db.prepare('SELECT COUNT(*) AS cnt FROM kv').get() as { cnt: number };
    return (pinRow?.cnt || 0) === 0 && (kvRow?.cnt || 0) === 0;
  }

  public loadState(fallback: AppState): AppState {
    if (this.isEmpty()) {
      return {
        ...fallback,
        revision: this.getRevision(),
      };
    }

    const kvRows = this.db.prepare('SELECT key, value FROM kv').all() as Array<{
      key: string;
      value: string;
    }>;
    const kv = new Map<string, string>();
    for (const row of kvRows) kv.set(row.key, row.value);

    const parseJson = <T,>(raw: string | undefined | null, def: T): T => {
      if (!raw) return def;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return def;
      }
    };

    const boardRows = this.db
      .prepare('SELECT * FROM boards ORDER BY position ASC')
      .all() as Array<Record<string, unknown>>;

    const boards: Board[] = boardRows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      description: String(r.description || ''),
      isSecret: Boolean(r.is_secret),
      pinIds: parseJson<string[]>(r.pin_ids_json as string, []),
      updatedAt: String(r.updated_at),
    }));

    const pinRows = this.db
      .prepare('SELECT * FROM pins ORDER BY position ASC')
      .all() as Array<Record<string, unknown>>;

    const pins: Pin[] = pinRows.map((r) => ({
      id: String(r.id),
      type: (r.type === 'reference' ? 'reference' : 'comfyui') as Pin['type'],
      rating: r.rating === 'nsfw' ? 'nsfw' : r.rating === 'sfw' ? 'sfw' : undefined,
      title: String(r.title),
      description: String(r.description || ''),
      category: String(r.category),
      imageUrl: r.image_url ? String(r.image_url) : undefined,
      thumbnailUrl: r.thumbnail_url ? String(r.thumbnail_url) : undefined,
      galleryUrls: parseJson<string[] | undefined>(r.gallery_urls_json as string, undefined),
      galleryThumbUrls: parseJson<string[] | undefined>(
        r.gallery_thumb_urls_json as string,
        undefined
      ),
      artworkVariant: r.artwork_variant
        ? (String(r.artwork_variant) as Pin['artworkVariant'])
        : undefined,
      artworkAccent: r.artwork_accent ? String(r.artwork_accent) : undefined,
      aspectRatio: Number(r.aspect_ratio) || 0.75,
      positivePrompt: r.positive_prompt ? String(r.positive_prompt) : undefined,
      negativePrompt: r.negative_prompt ? String(r.negative_prompt) : undefined,
      comfy: parseJson<Pin['comfy']>(r.comfy_json as string, undefined),
      reference: parseJson<Pin['reference']>(r.reference_json as string, undefined),
      fileInfo: parseJson<Pin['fileInfo']>(r.file_info_json as string, undefined),
      galleryFileInfo: parseJson<Pin['galleryFileInfo']>(
        r.gallery_file_info_json as string,
        undefined
      ),
      galleryMeta: parseJson<Pin['galleryMeta']>(r.gallery_meta_json as string, undefined),
      creator: parseJson<Pin['creator']>(r.creator_json as string, fallback.profile as unknown as Pin['creator']),
      sourceDomain: r.source_domain ? String(r.source_domain) : undefined,
      sourceUrl: r.source_url ? String(r.source_url) : undefined,
      tags: parseJson<string[]>(r.tags_json as string, []),
      likes: Number(r.likes) || 0,
      isLiked: Boolean(r.is_liked),
      comments: parseJson<Pin['comments']>(r.comments_json as string, []),
      createdAt: String(r.created_at),
      isUserCreated: Boolean(r.is_user_created),
    }));

    return {
      revision: Number(kv.get('state_revision')) || 0,
      pins,
      boards,
      categories: parseJson<string[] | undefined>(kv.get('categories'), fallback.categories),
      profile: {
        ...fallback.profile,
        ...parseJson<Partial<AppState['profile']>>(kv.get('profile'), {}),
      },
      followingIds: parseJson<string[]>(kv.get('followingIds'), []),
      hiddenPinIds: parseJson<string[]>(kv.get('hiddenPinIds'), []),
      recentSearches: parseJson<string[]>(kv.get('recentSearches'), []),
      notifications: [],
      messageThreads: [],
      settings: {
        ...fallback.settings,
        ...parseJson<Partial<AppState['settings']>>(kv.get('settings'), {}),
      },
    };
  }

  public saveState(state: AppState, expectedRevision?: number): { ok: true; revision: number } | { ok: false; currentRevision: number } {
    this.db.exec('BEGIN IMMEDIATE TRANSACTION');
    try {
      const currentRevision = this.getRevision();
      if (
        expectedRevision !== undefined &&
        Number.isFinite(expectedRevision) &&
        expectedRevision !== currentRevision
      ) {
        this.db.exec('ROLLBACK');
        return { ok: false, currentRevision };
      }

      const nextRevision = currentRevision + 1;
      const upsertKv = this.db.prepare(
        'INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      );
      upsertKv.run('state_revision', String(nextRevision));
      upsertKv.run('profile', JSON.stringify(state.profile));
      upsertKv.run('settings', JSON.stringify(state.settings));
      upsertKv.run('categories', JSON.stringify(state.categories || []));
      upsertKv.run('followingIds', JSON.stringify(state.followingIds || []));
      upsertKv.run('hiddenPinIds', JSON.stringify(state.hiddenPinIds || []));
      upsertKv.run('recentSearches', JSON.stringify(state.recentSearches || []));

      this.db.exec('DELETE FROM boards');
      const insertBoard = this.db.prepare(`
        INSERT INTO boards (id, position, name, description, is_secret, pin_ids_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      state.boards.forEach((b, idx) => {
        insertBoard.run(
          b.id,
          idx,
          b.name,
          b.description || '',
          b.isSecret ? 1 : 0,
          JSON.stringify(b.pinIds || []),
          b.updatedAt || new Date().toISOString()
        );
      });

      this.db.exec('DELETE FROM pins');
      const insertPin = this.db.prepare(`
        INSERT INTO pins (
          id, position, type, title, description, category, image_url, thumbnail_url,
          gallery_urls_json, gallery_thumb_urls_json, artwork_variant, artwork_accent,
          aspect_ratio, positive_prompt, negative_prompt, comfy_json, reference_json,
          file_info_json, gallery_file_info_json, gallery_meta_json, creator_json,
          source_domain, source_url, tags_json, likes, is_liked, comments_json,
          created_at, is_user_created, rating
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      state.pins.forEach((p, idx) => {
        insertPin.run(
          p.id,
          idx,
          p.type,
          p.title,
          p.description || '',
          p.category,
          p.imageUrl || null,
          p.thumbnailUrl || null,
          p.galleryUrls ? JSON.stringify(p.galleryUrls) : null,
          p.galleryThumbUrls ? JSON.stringify(p.galleryThumbUrls) : null,
          p.artworkVariant || null,
          p.artworkAccent || null,
          p.aspectRatio || 0.75,
          p.positivePrompt || null,
          p.negativePrompt || null,
          p.comfy ? JSON.stringify(p.comfy) : null,
          p.reference ? JSON.stringify(p.reference) : null,
          p.fileInfo ? JSON.stringify(p.fileInfo) : null,
          p.galleryFileInfo ? JSON.stringify(p.galleryFileInfo) : null,
          p.galleryMeta ? JSON.stringify(p.galleryMeta) : null,
          JSON.stringify(p.creator),
          p.sourceDomain || null,
          p.sourceUrl || null,
          JSON.stringify(p.tags || []),
          p.likes || 0,
          p.isLiked ? 1 : 0,
          JSON.stringify(p.comments || []),
          p.createdAt || new Date().toISOString(),
          p.isUserCreated ? 1 : 0,
          p.rating === 'nsfw' ? 'nsfw' : p.rating === 'sfw' ? 'sfw' : null
        );
      });

      this.db.exec('COMMIT');
      return { ok: true, revision: nextRevision };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public getDatabaseSizeBytes(): number {
    try {
      return fs.statSync(this.dbPath).size;
    } catch {
      return 0;
    }
  }

  /**
   * Creates a clean, atomic SQLite snapshot in OS tmpdir, reads it to memory,
   * and immediately deletes the temporary file so the VPS disk never fills up.
   */
  public createSnapshotBuffer(): Buffer {
    const tmpFile = path.join(os.tmpdir(), `pinvault-snap-${Date.now()}.db`);
    const escaped = tmpFile.replace(/'/g, "''");
    try {
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      this.db.exec(`VACUUM INTO '${escaped}';`);
      return fs.readFileSync(tmpFile);
    } finally {
      try {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      } catch {
        // ignore cleanup error
      }
    }
  }

  /**
   * Encrypts SQLite snapshot with AES-256-GCM, uploads to Backblaze B2 `backups/`,
   * and immediately prunes old backups so ONLY the latest `retentionCount` (3–5) remain.
   */
  public async backupToS3(
    storage: EncryptedS3Storage,
    retentionCount: number
  ): Promise<{ key: string; sizeBytes: number; deletedKeys: string[]; timestamp: string }> {
    const snapshot = this.createSnapshotBuffer();
    const now = new Date();
    const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');
    const relKey = `backups/pinvault-db-${stamp}.db.enc`;

    const uploaded = await storage.uploadEncrypted(relKey, snapshot, 'application/x-sqlite3');
    const deletedKeys = await storage.pruneOld('backups/', retentionCount);

    return {
      key: uploaded.key,
      sizeBytes: uploaded.encryptedSizeBytes,
      deletedKeys,
      timestamp: now.toISOString(),
    };
  }

  public close(): void {
    this.db.close();
  }
}
