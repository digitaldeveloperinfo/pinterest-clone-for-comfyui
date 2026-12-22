import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  FolderPlus,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ArtworkCard } from './ArtworkCard';
import { formatFileSize } from '../utils/comfyParser';
import {
  fetchBackupsList,
  triggerServerBackup,
  type BackupEntry,
  type ServerHealth,
} from '../utils/apiClient';
import { validateBoardName, validateCategoryName } from '../utils/storeLogic';
import type { AppSettings, Board, Pin, UserProfile } from '../types';

function ModalShell({
  title,
  onClose,
  maxWidth = 'max-w-[460px]',
  children,
}: {
  title: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-[28px] bg-white p-6 shadow-[0_12px_40px_rgba(0,0,0,0.2)]`}
      >
        <div className="mb-5 flex items-center justify-between gap-2">
          <h2 className="text-[20px] font-bold tracking-tight text-[#111111]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#111111] hover:bg-[#F1F1F1]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* 1. Create / Edit Board Modal */
export function BoardModal({
  mode,
  initialBoard,
  existingBoards,
  onClose,
  onSave,
  onDelete,
}: {
  mode: 'create' | 'edit';
  initialBoard?: Board;
  existingBoards: Board[];
  onClose: () => void;
  onSave: (data: { name: string; description: string; isSecret: boolean }) => void;
  onDelete?: (board: Board) => void;
}) {
  const [name, setName] = useState(initialBoard?.name || '');
  const [description, setDescription] = useState(initialBoard?.description || '');
  const [isSecret, setIsSecret] = useState(initialBoard?.isSecret || false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateBoardName(name, existingBoards, initialBoard?.id);
    if (err) {
      setError(err);
      return;
    }
    onSave({ name: name.trim(), description: description.trim(), isSecret });
  };

  return (
    <ModalShell title={mode === 'create' ? 'Create board' : 'Edit board'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="board-name-input" className="mb-1.5 block text-[13px] font-medium text-[#111111]">
            Name
          </label>
          <input
            id="board-name-input"
            type="text"
            autoFocus
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
            placeholder='Like "Places to Go" or "Living Room"'
            className={`w-full rounded-2xl border px-4 py-3 text-[15px] text-[#111111] focus:outline-none ${
              error ? 'border-[#E60023]' : 'border-[#CDCDCD] focus:border-[#111111]'
            }`}
          />
          {error && (
            <p role="alert" className="mt-1 text-xs font-medium text-[#B60000]">
              {error}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="board-desc-input" className="mb-1.5 block text-[13px] font-medium text-[#111111]">
            Description
          </label>
          <textarea
            id="board-desc-input"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What is this board about?"
            className="w-full resize-none rounded-2xl border border-[#CDCDCD] px-4 py-2.5 text-[15px] text-[#111111] focus:border-[#111111] focus:outline-none"
          />
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-2xl p-2 hover:bg-[#F7F7F7]">
          <input
            type="checkbox"
            checked={isSecret}
            onChange={(e) => setIsSecret(e.target.checked)}
            className="mt-1 h-4 w-4 accent-[#111111]"
          />
          <div>
            <p className="text-[14px] font-semibold text-[#111111]">Keep this board secret</p>
            <p className="text-xs text-[#5F5F5F]">Only you can see this board on your profile.</p>
          </div>
        </label>

        <div className="flex items-center justify-between gap-2 pt-2">
          {mode === 'edit' && initialBoard && onDelete ? (
            confirmDelete ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onDelete(initialBoard)}
                  className="rounded-full bg-[#B60000] px-4 py-2 text-xs font-semibold text-white hover:bg-[#910000]"
                >
                  Confirm delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="text-xs font-semibold text-[#5F5F5F] hover:text-[#111111]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold text-[#B60000] hover:bg-[#FDECEE]"
              >
                <Trash2 className="h-4 w-4" />
                <span>Delete</span>
              </button>
            )
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full bg-[#E9E9E9] px-4 py-2.5 text-sm font-semibold text-[#111111] hover:bg-[#DADADA]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-full bg-[#E60023] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#AD081B]"
            >
              {mode === 'create' ? 'Create' : 'Done'}
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

/* 2. Save to Board Picker Modal */
export function SaveToBoardModal({
  pin,
  pins,
  boards,
  onClose,
  onToggleBoard,
  onCreateBoard,
}: {
  pin: Pin;
  pins: Pin[];
  boards: Board[];
  onClose: () => void;
  onToggleBoard: (boardId: string, pinId: string) => void;
  onCreateBoard: () => void;
}) {
  const [query, setQuery] = useState('');
  const filteredBoards = boards.filter((b) =>
    b.name.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <ModalShell title="Save to board" onClose={onClose} maxWidth="max-w-[420px]">
      <div className="mb-4 flex items-center gap-3 rounded-2xl bg-[#F7F7F7] p-2.5">
        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl">
          <ArtworkCard pin={pin} />
        </div>
        <p className="line-clamp-2 text-sm font-semibold text-[#111111]">{pin.title}</p>
      </div>

      <div className="mb-3 flex items-center gap-2 rounded-full bg-[#F1F1F1] px-3.5 py-2">
        <Search className="h-4 w-4 text-[#5F5F5F]" />
        <label htmlFor="save-board-search" className="sr-only">
          Search boards
        </label>
        <input
          id="save-board-search"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search boards"
          className="w-full min-w-0 bg-transparent text-sm text-[#111111] focus:outline-none"
        />
      </div>

      <div className="max-h-[260px] space-y-1 overflow-y-auto pr-1">
        {filteredBoards.map((board) => {
          const isSaved = board.pinIds.includes(pin.id);
          const thumbPin = board.pinIds.length
            ? pins.find((p) => p.id === board.pinIds[0])
            : undefined;
          return (
            <div
              key={board.id}
              className="flex items-center justify-between gap-2 rounded-2xl p-2 transition-colors hover:bg-[#F1F1F1]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-[#EAEAEA]">
                  {thumbPin ? <ArtworkCard pin={thumbPin} /> : null}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <p className="truncate text-sm font-semibold text-[#111111]">{board.name}</p>
                    {board.isSecret && <Lock className="h-3 w-3 shrink-0 text-[#5F5F5F]" />}
                  </div>
                  <p className="text-xs text-[#767676] tabular-nums">
                    {board.pinIds.length} {board.pinIds.length === 1 ? 'Pin' : 'Pins'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onToggleBoard(board.id, pin.id)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors ${
                  isSaved
                    ? 'bg-[#111111] text-white hover:bg-[#333333]'
                    : 'bg-[#E60023] text-white hover:bg-[#AD081B]'
                }`}
              >
                {isSaved && <Check className="h-3.5 w-3.5" />}
                <span>{isSaved ? 'Saved' : 'Save'}</span>
              </button>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onCreateBoard}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-[#F1F1F1] py-2.5 text-sm font-semibold text-[#111111] hover:bg-[#E5E5E5]"
      >
        <FolderPlus className="h-4 w-4" />
        <span>Create board</span>
      </button>
    </ModalShell>
  );
}

/* 3. Edit Profile Modal */
const AVATAR_SWATCHES = ['#111111', '#E60023', '#2B3A4A', '#4E5B50', '#8E4A36', '#5C3D2E'];

export function EditProfileModal({
  profile,
  onClose,
  onSave,
}: {
  profile: UserProfile;
  onClose: () => void;
  onSave: (next: Partial<UserProfile>) => void;
}) {
  const [name, setName] = useState(profile.name);
  const [username, setUsername] = useState(profile.username);
  const [bio, setBio] = useState(profile.bio);
  const [avatarBg, setAvatarBg] = useState(profile.avatarBg);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !username.trim()) {
      setError('Display name and username are required.');
      return;
    }
    const initials = name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('');
    onSave({
      name: name.trim(),
      username: username.trim().replace(/^@/, '').toLowerCase(),
      bio: bio.trim(),
      avatarBg,
      avatarInitials: initials || profile.avatarInitials,
    });
  };

  return (
    <ModalShell title="Edit profile" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center gap-4">
          <div
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-xl font-bold text-white"
            style={{ backgroundColor: avatarBg }}
          >
            {name
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((p) => p[0]?.toUpperCase() || '')
              .join('') || 'U'}
          </div>
          <div className="flex flex-wrap gap-2">
            {AVATAR_SWATCHES.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`Select avatar color ${color}`}
                onClick={() => setAvatarBg(color)}
                className={`h-7 w-7 rounded-full transition-transform ${
                  avatarBg === color ? 'scale-110 ring-2 ring-[#111111] ring-offset-2' : ''
                }`}
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="profile-name" className="mb-1.5 block text-[13px] font-medium text-[#111111]">
            Name
          </label>
          <input
            id="profile-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            className="w-full rounded-2xl border border-[#CDCDCD] px-4 py-2.5 text-[15px] focus:border-[#111111] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="profile-username" className="mb-1.5 block text-[13px] font-medium text-[#111111]">
            Username
          </label>
          <input
            id="profile-username"
            type="text"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              setError(null);
            }}
            className="w-full rounded-2xl border border-[#CDCDCD] px-4 py-2.5 text-[15px] focus:border-[#111111] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="profile-bio" className="mb-1.5 block text-[13px] font-medium text-[#111111]">
            About
          </label>
          <textarea
            id="profile-bio"
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full resize-none rounded-2xl border border-[#CDCDCD] px-4 py-2.5 text-[15px] focus:border-[#111111] focus:outline-none"
          />
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-[#B60000]">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#E9E9E9] px-4 py-2.5 text-sm font-semibold text-[#111111] hover:bg-[#DADADA]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-full bg-[#E60023] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#AD081B]"
          >
            Save
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/* 4. Settings Modal */
export function SettingsModal({
  settings,
  itemCount,
  serverHealth,
  onClose,
  onUpdateSettings,
  onExportVault,
  onImportVault,
  onClearVault,
  onResetDemo,
}: {
  settings: AppSettings;
  itemCount: number;
  serverHealth?: ServerHealth | null;
  onClose: () => void;
  onUpdateSettings: (next: Partial<AppSettings>) => void;
  onExportVault: () => void;
  onImportVault: (file: File) => void;
  onClearVault: () => void;
  onResetDemo: () => void;
}) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!serverHealth || serverHealth.mode !== 's3-sqlite') return;
    fetchBackupsList().then((res) => {
      if (res) setBackups(res.backups || []);
    });
  }, [serverHealth]);

  const handleManualBackup = async () => {
    setBackupBusy(true);
    setBackupMsg(null);
    const res = await triggerServerBackup();
    setBackupBusy(false);
    if (res.ok) {
      setBackups(res.backups || []);
      setBackupMsg(`Encrypted DB backup saved (keeping latest ${res.retentionCount ?? 5}).`);
    } else {
      setBackupMsg(res.error || 'Backup failed.');
    }
  };

  return (
    <ModalShell title="Vault settings & backup" onClose={onClose} maxWidth="max-w-[460px]">
      <div className="space-y-5">
        <div>
          <p className="mb-2 text-sm font-semibold text-[#111111]">Appearance</p>
          <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F1F1F1] p-1">
            {(['light', 'dark', 'system'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateSettings({ theme: mode })}
                className={`rounded-lg py-2 text-sm font-semibold capitalize transition-colors ${
                  (settings.theme || 'light') === mode
                    ? 'bg-white text-[#111111] shadow-sm'
                    : 'text-[#5F5F5F] hover:text-[#111111]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold text-[#111111]">Grid density</p>
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#F1F1F1] p-1">
            {(['comfortable', 'compact'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateSettings({ gridDensity: mode })}
                className={`rounded-lg py-2 text-sm font-semibold capitalize transition-colors ${
                  settings.gridDensity === mode
                    ? 'bg-white text-[#111111] shadow-sm'
                    : 'text-[#5F5F5F] hover:text-[#111111]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[#EFEFEF] p-3.5">
          <div>
            <p className="text-sm font-semibold text-[#111111]">Show titles &amp; model</p>
            <p className="text-xs text-[#5F5F5F]">Display title and checkpoint/platform below images.</p>
          </div>
          <input
            type="checkbox"
            checked={settings.showPinCaptions}
            onChange={(e) => onUpdateSettings({ showPinCaptions: e.target.checked })}
            className="h-4 w-4 accent-[#111111]"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[#EFEFEF] p-3.5">
          <div>
            <p className="text-sm font-semibold text-[#111111]">Show type badges</p>
            <p className="text-xs text-[#5F5F5F]">Display ComfyUI / Pixiv / Pinterest badge on thumbnails.</p>
          </div>
          <input
            type="checkbox"
            checked={settings.showTypeBadges}
            onChange={(e) => onUpdateSettings({ showTypeBadges: e.target.checked })}
            className="h-4 w-4 accent-[#111111]"
          />
        </label>

        <div className="border-t border-[#EFEFEF] pt-4 space-y-3">
          {serverHealth ? (
            <div className="space-y-3">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950">
                <p className="font-bold">
                  {serverHealth.mode === 's3-sqlite'
                    ? `Backblaze B2 + SQLite (${serverHealth.encryption.toUpperCase()})`
                    : 'SQLite Server Mode'}
                </p>
                <p className="mt-1 text-emerald-800">
                  {serverHealth.bucket ? `Bucket: ${serverHealth.bucket} · ` : ''}
                  DB size: {formatFileSize(serverHealth.dbSizeBytes) || '0 KB'} · Retention:{' '}
                  <strong>{serverHealth.retentionCount}</strong> latest backups
                </p>
              </div>

              {serverHealth.mode === 's3-sqlite' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#5F5F5F]">
                      Encrypted DB Backups in B2 ({backups.length}/{serverHealth.retentionCount})
                    </p>
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={() => void handleManualBackup()}
                      className="rounded-full bg-[#111111] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#333333] disabled:opacity-50"
                    >
                      {backupBusy ? 'Backing up...' : 'Backup now'}
                    </button>
                  </div>
                  {backupMsg && (
                    <p className="text-[11px] font-medium text-emerald-700">{backupMsg}</p>
                  )}
                  {backups.length > 0 && (
                    <div className="max-h-[120px] space-y-1 overflow-y-auto pr-1">
                      {backups.map((b) => (
                        <div
                          key={b.key}
                          className="flex items-center justify-between rounded-lg bg-[#F7F7F7] px-2.5 py-1.5 font-mono text-[10.5px] text-[#333333]"
                        >
                          <span className="truncate">{b.key.replace('backups/', '')}</span>
                          <span className="shrink-0 ml-2 text-[#666666]">
                            {formatFileSize(b.sizeBytes)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="text-[11px] leading-snug text-[#767676]">
                    Tip: In Backblaze B2 Bucket Lifecycle Settings, select <strong>&ldquo;Keep only the last version of the file&rdquo;</strong> so deleted media and pruned backups don&rsquo;t remain as hidden versions.
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div>
              <p className="text-sm font-semibold text-[#111111]">Backup &amp; restore (IndexedDB)</p>
              <p className="mt-0.5 text-xs text-[#5F5F5F]">
                Currently storing <strong className="text-[#111111]">{itemCount}</strong> items locally in your browser. Start the backend server with Backblaze B2 env vars for encrypted cloud storage + auto DB backups.
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onExportVault}
              className="rounded-full bg-[#111111] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#333333]"
            >
              Export JSON backup
            </button>
            <label className="flex cursor-pointer items-center justify-center rounded-full bg-[#E9E9E9] px-4 py-2.5 text-xs font-semibold text-[#111111] hover:bg-[#DADADA]">
              <span>Import JSON</span>
              <input
                type="file"
                accept=".json,application/json"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onImportVault(file);
                    onClose();
                  }
                }}
              />
            </label>
          </div>
        </div>

        <div className="border-t border-[#EFEFEF] pt-4 space-y-2.5">
          <p className="text-xs font-semibold text-[#767676] uppercase tracking-wider">Reset options</p>
          <div className="flex flex-wrap items-center gap-2">
            {confirmClear ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClearVault();
                    onClose();
                  }}
                  className="rounded-full bg-[#B60000] px-4 py-2 text-xs font-semibold text-white hover:bg-[#910000]"
                >
                  Confirm empty vault
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded-full bg-[#E9E9E9] px-3 py-2 text-xs font-semibold text-[#111111]"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setConfirmClear(true);
                  setConfirmReset(false);
                }}
                className="rounded-full bg-[#FDECEE] px-4 py-2 text-xs font-semibold text-[#B60000] hover:bg-[#FAD6DA]"
              >
                Clear all items (start empty)
              </button>
            )}

            {confirmReset ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onResetDemo();
                    onClose();
                  }}
                  className="rounded-full bg-[#111111] px-4 py-2 text-xs font-semibold text-white"
                >
                  Confirm restore
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-full bg-[#E9E9E9] px-3 py-2 text-xs font-semibold text-[#111111]"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setConfirmReset(true);
                  setConfirmClear(false);
                }}
                className="rounded-full bg-[#E9E9E9] px-4 py-2 text-xs font-semibold text-[#111111] hover:bg-[#DADADA]"
              >
                Restore samples
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalShell>
  );
}

/* 5. Manage Categories Modal (Full CRUD + Reorder) */
export function ManageCategoriesModal({
  categories,
  pins,
  onClose,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onMoveCategory,
  onResetDefaults,
}: {
  categories: string[];
  pins: Pin[];
  onClose: () => void;
  onAddCategory: (name: string) => void;
  onRenameCategory: (oldName: string, newName: string) => void;
  onDeleteCategory: (name: string) => void;
  onMoveCategory: (index: number, direction: -1 | 1) => void;
  onResetDefaults: () => void;
}) {
  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [editingName, setEditingName] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDeleteName, setConfirmDeleteName] = useState<string | null>(null);

  const countFor = (cat: string) => pins.filter((p) => p.category === cat).length;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateCategoryName(newName, categories);
    if (err) {
      setAddError(err);
      return;
    }
    onAddCategory(newName.trim());
    setNewName('');
    setAddError(null);
  };

  const handleStartEdit = (cat: string) => {
    setEditingName(cat);
    setEditDraft(cat);
    setEditError(null);
    setConfirmDeleteName(null);
  };

  const handleSaveEdit = (oldName: string) => {
    const trimmed = editDraft.trim();
    if (trimmed === oldName) {
      setEditingName(null);
      setEditError(null);
      return;
    }
    const err = validateCategoryName(trimmed, categories, oldName);
    if (err) {
      setEditError(err);
      return;
    }
    onRenameCategory(oldName, trimmed);
    setEditingName(null);
    setEditError(null);
  };

  return (
    <ModalShell title="Manage categories" onClose={onClose} maxWidth="max-w-[480px]">
      <div className="space-y-4">
        {/* Create new category */}
        <form onSubmit={handleAdd} className="space-y-1.5">
          <label htmlFor="new-category-input" className="block text-xs font-semibold text-[#5F5F5F]">
            Add new category
          </label>
          <div className="flex items-center gap-2">
            <input
              id="new-category-input"
              type="text"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                if (addError) setAddError(null);
              }}
              placeholder="e.g., Cyberpunk, Chibi, Mecha, Wallpaper..."
              className={`flex-1 min-w-0 rounded-2xl border px-3.5 py-2.5 text-sm text-[#111111] placeholder:text-[#8A8A8A] focus:outline-none ${
                addError ? 'border-[#E60023]' : 'border-[#CDCDCD] focus:border-[#111111]'
              }`}
            />
            <button
              type="submit"
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#111111] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#333333]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
              <span>Add</span>
            </button>
          </div>
          {addError && (
            <p role="alert" className="text-xs font-medium text-[#B60000]">
              {addError}
            </p>
          )}
        </form>

        {/* List / Rename / Reorder / Delete */}
        <div className="max-h-[340px] space-y-1.5 overflow-y-auto pr-1">
          <div className="flex items-center justify-between rounded-xl bg-[#F7F7F7] px-3 py-2 text-xs text-[#666666]">
            <span className="font-semibold text-[#111111]">All styles</span>
            <span>Default main tab (pinned)</span>
          </div>

          {categories.map((cat, idx) => {
            const count = countFor(cat);
            const isEditing = editingName === cat;
            const isConfirmingDelete = confirmDeleteName === cat;

            return (
              <div
                key={cat}
                className="rounded-xl border border-[#EFEFEF] bg-white px-2.5 py-2 transition-colors hover:bg-[#FAFAFA]"
              >
                {isEditing ? (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        autoFocus
                        value={editDraft}
                        onChange={(e) => {
                          setEditDraft(e.target.value);
                          if (editError) setEditError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveEdit(cat);
                          } else if (e.key === 'Escape') {
                            setEditingName(null);
                            setEditError(null);
                          }
                        }}
                        className={`flex-1 min-w-0 rounded-lg border px-2.5 py-1.5 text-sm font-medium focus:outline-none ${
                          editError ? 'border-[#E60023]' : 'border-[#111111]'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(cat)}
                        aria-label="Save category name"
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#111111] text-white hover:bg-[#333333]"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingName(null);
                          setEditError(null);
                        }}
                        aria-label="Cancel rename"
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F1F1F1] text-[#5F5F5F] hover:bg-[#E2E2E2]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    {editError && (
                      <p role="alert" className="text-[11px] font-medium text-[#B60000]">
                        {editError}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-sm font-semibold text-[#111111]">
                        {cat}
                      </span>
                      <span className="shrink-0 rounded-full bg-[#F1F1F1] px-2 py-0.5 text-[10px] font-bold text-[#5F5F5F] tabular-nums">
                        {count}
                      </span>
                    </div>

                    {isConfirmingDelete ? (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteCategory(cat);
                            setConfirmDeleteName(null);
                          }}
                          className="rounded-full bg-[#B60000] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#910000]"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteName(null)}
                          className="rounded-full bg-[#E9E9E9] px-2.5 py-1 text-[11px] font-semibold text-[#111111]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onMoveCategory(idx, -1)}
                          aria-label={`Move ${cat} up`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#5F5F5F] hover:bg-[#F1F1F1] hover:text-[#111111] disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === categories.length - 1}
                          onClick={() => onMoveCategory(idx, 1)}
                          aria-label={`Move ${cat} down`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#5F5F5F] hover:bg-[#F1F1F1] hover:text-[#111111] disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(cat)}
                          aria-label={`Rename ${cat}`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#5F5F5F] hover:bg-[#F1F1F1] hover:text-[#111111]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={categories.length <= 1}
                          onClick={() => {
                            if (count === 0) {
                              onDeleteCategory(cat);
                            } else {
                              setConfirmDeleteName(cat);
                              setEditingName(null);
                            }
                          }}
                          aria-label={`Delete ${cat}`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#5F5F5F] hover:bg-[#FDECEE] hover:text-[#B60000] disabled:opacity-30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between border-t border-[#EFEFEF] pt-3">
          <button
            type="button"
            onClick={onResetDefaults}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5F5F5F] hover:text-[#111111]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset defaults</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#111111] px-5 py-2 text-xs font-semibold text-white hover:bg-[#333333]"
          >
            Done
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
