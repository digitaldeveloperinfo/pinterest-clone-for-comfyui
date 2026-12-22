import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { VaultDatabase } from './db.ts';
import type { AppState } from '../src/types.ts';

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
