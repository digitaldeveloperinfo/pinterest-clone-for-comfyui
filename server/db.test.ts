import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import assert from 'node:assert/strict';
import { VaultDatabase } from './db.ts';
import type { AppState, Pin } from '../src/types.ts';

const baseState: AppState = {
  pins: [],
  boards: [],
  categories: ['Anime'],
  profile: {
    name: 'Test Vault',
    username: 'tester',
    bio: '',
    avatarInitials: 'TV',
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
    theme: 'dark',
  },
};

test('VaultDatabase increments revision and rejects stale expectedRevision saves', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pinvault-db-test-'));
  const db = new VaultDatabase(tmpDir);
  try {
    const initial = db.loadState(baseState);
    assert.equal(initial.revision, 0);

    const save1 = db.saveState(baseState, 0);
    assert.deepEqual(save1, { ok: true, revision: 1 });

    // Stale client still holding revision 0 must be rejected without overwriting
    const stale = db.saveState({ ...baseState, recentSearches: ['stale'] }, 0);
    assert.deepEqual(stale, { ok: false, currentRevision: 1 });

    // Current revision 1 succeeds and advances to revision 2
    const save2 = db.saveState({ ...baseState, recentSearches: ['fresh'] }, 1);
    assert.deepEqual(save2, { ok: true, revision: 2 });

    const reloaded = db.loadState(baseState);
    assert.equal(reloaded.revision, 2);
    assert.deepEqual(reloaded.recentSearches, ['fresh']);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('VaultDatabase persists SFW/NSFW ratings and migrates legacy DBs without rating column', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pinvault-db-rating-'));
  const legacyDbPath = path.join(tmpDir, 'pinvault.db');

  // Create a legacy pins table lacking the `rating` column
  const raw = new DatabaseSync(legacyDbPath);
  raw.exec(`
    CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE boards (
      id TEXT PRIMARY KEY, position INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '', is_secret INTEGER NOT NULL DEFAULT 0,
      pin_ids_json TEXT NOT NULL DEFAULT '[]', updated_at TEXT NOT NULL
    );
    CREATE TABLE pins (
      id TEXT PRIMARY KEY, position INTEGER NOT NULL DEFAULT 0, type TEXT NOT NULL,
      title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', category TEXT NOT NULL,
      image_url TEXT, artwork_variant TEXT, artwork_accent TEXT,
      aspect_ratio REAL NOT NULL DEFAULT 0.75, positive_prompt TEXT, negative_prompt TEXT,
      comfy_json TEXT, reference_json TEXT, file_info_json TEXT,
      gallery_file_info_json TEXT, gallery_meta_json TEXT, creator_json TEXT NOT NULL,
      source_domain TEXT, source_url TEXT, tags_json TEXT NOT NULL DEFAULT '[]',
      likes INTEGER NOT NULL DEFAULT 0, is_liked INTEGER NOT NULL DEFAULT 0,
      comments_json TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL,
      is_user_created INTEGER NOT NULL DEFAULT 1, gallery_urls_json TEXT
    );
    INSERT INTO pins (id, position, type, title, category, creator_json, created_at)
    VALUES ('legacy_1', 0, 'comfyui', 'Legacy Pin', 'Anime', '{"id":"c1","name":"Comfy","username":"comfy","avatarBg":"#111","avatarInitials":"CF","followers":0}', '2026-01-01T00:00:00Z');
  `);
  raw.close();

  const db = new VaultDatabase(tmpDir);
  try {
    const loadedLegacy = db.loadState(baseState);
    assert.equal(loadedLegacy.pins.length, 1);
    assert.equal(loadedLegacy.pins[0].rating, undefined);

    const makePin = (id: string, rating?: Pin['rating']): Pin => ({
      id,
      type: 'comfyui',
      rating,
      title: `Pin ${id}`,
      description: '',
      category: 'Anime',
      aspectRatio: 0.75,
      creator: {
        id: 'c1',
        name: 'Comfy',
        username: 'comfy',
        avatarBg: '#111',
        avatarInitials: 'CF',
        followers: 0,
      },
      tags: [],
      likes: 0,
      comments: [],
      createdAt: '2026-01-01T00:00:00Z',
    });

    const saveRes = db.saveState(
      {
        ...baseState,
        pins: [makePin('p_sfw', 'sfw'), makePin('p_nsfw', 'nsfw'), makePin('p_unset')],
      },
      0
    );
    assert.deepEqual(saveRes, { ok: true, revision: 1 });

    const reloaded = db.loadState(baseState);
    assert.equal(reloaded.pins.find((p) => p.id === 'p_sfw')?.rating, 'sfw');
    assert.equal(reloaded.pins.find((p) => p.id === 'p_nsfw')?.rating, 'nsfw');
    assert.equal(reloaded.pins.find((p) => p.id === 'p_unset')?.rating, undefined);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
