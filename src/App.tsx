import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Cpu, Heart, Lock, Pencil, Plus, SearchX, Sparkles } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { MobileNavigation } from './components/MobileNavigation';
import { Header } from './components/Header';
import { MasonryGrid } from './components/MasonryGrid';
import { PinDetailView } from './components/PinDetailView';
import { ExploreView } from './components/ExploreView';
import { ProfileView } from './components/ProfileView';
import { BoardDetailView } from './components/BoardDetailView';
import { CreatePinView } from './components/CreatePinView';
import {
  BoardModal,
  EditProfileModal,
  ManageCategoriesModal,
  SaveToBoardModal,
  SettingsModal,
} from './components/Modals';
import { Toast } from './components/Toast';
import { RatingFilterToggle } from './components/RatingFilterToggle';
import { EXPLORE_COLLECTIONS, INITIAL_STATE } from './data/seedData';
import {
  clearVaultStateFromDb,
  loadVaultStateFromDb,
  saveVaultStateToDb,
  triggerFileDownload,
} from './utils/indexedDb';
import {
  checkServerHealth,
  fetchServerStateResult,
  loginWithVaultToken,
  saveServerState,
  type ServerHealth,
} from './utils/apiClient';
import {
  DEFAULT_CATEGORIES,
  addCommentToPin,
  deleteCategoryInData,
  deleteCommentFromPin,
  filterPins,
  getPinRating,
  getRatingCounts,
  isPinSaved,
  moveCategoryInList,
  removePinFromAllBoards,
  renameCategoryInData,
  sanitizeExternalUrl,
  sanitizeMediaUrl,
  togglePinInBoard,
  updatePinInList,
  updateRecentSearches,
} from './utils/storeLogic';
import type {
  AppSettings,
  AppState,
  AppView,
  Board,
  ContentRating,
  ContentRatingFilter,
  Pin,
  PinCategory,
  PinItemType,
  UserProfile,
} from './types';

const EMPTY_BOOT_STATE: AppState = {
  ...INITIAL_STATE,
  pins: [],
  boards: [],
  recentSearches: [],
};

export default function App() {
  const [state, setState] = useState<AppState>(EMPTY_BOOT_STATE);
  const [hydrated, setHydrated] = useState(false);
  const [serverHealth, setServerHealth] = useState<ServerHealth | null>(null);
  const [serverLoadFailed, setServerLoadFailed] = useState(false);
  const [authLocked, setAuthLocked] = useState(false);
  const [unlockToken, setUnlockToken] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlockBusy, setUnlockBusy] = useState(false);

  const [activeView, setActiveView] = useState<AppView>('home');
  const [previousView, setPreviousView] = useState<AppView>('home');
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [editingPinId, setEditingPinId] = useState<string | null>(null);
  const [selectedBoardId, setSelectedBoardId] = useState<string | null>(null);
  const [profileInitialTab, setProfileInitialTab] = useState<'saved' | 'created'>('saved');

  const [typeFilter, setTypeFilter] = useState<'all' | PinItemType>('all');
  const [ratingFilter, setRatingFilter] = useState<ContentRatingFilter>('sfw');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [activeCategory, setActiveCategory] = useState<PinCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [categoriesModalOpen, setCategoriesModalOpen] = useState(false);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [savePickerPinId, setSavePickerPinId] = useState<string | null>(null);
  const [boardModal, setBoardModal] = useState<{
    mode: 'create' | 'edit';
    board?: Board;
  } | null>(null);

  const [toast, setToast] = useState<{
    message: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const syncTimerRef = useRef<number | null>(null);
  const skipNextSyncRef = useRef(false);
  const serverRevisionRef = useRef<number | undefined>(undefined);

  const reloadServerVault = useCallback(async () => {
    const serverRes = await fetchServerStateResult();
    skipNextSyncRef.current = true;
    if (serverRes.ok && Array.isArray(serverRes.state.pins) && Array.isArray(serverRes.state.boards)) {
      serverRevisionRef.current = serverRes.state.revision ?? 0;
      setState({
        ...EMPTY_BOOT_STATE,
        ...serverRes.state,
        settings: {
          ...EMPTY_BOOT_STATE.settings,
          ...(serverRes.state.settings || {}),
        },
        profile: {
          ...EMPTY_BOOT_STATE.profile,
          ...(serverRes.state.profile || {}),
        },
      });
      setServerLoadFailed(false);
      setAuthLocked(false);
      return true;
    }
    setServerLoadFailed(true);
    if (!serverRes.ok && serverRes.status === 401) {
      setAuthLocked(true);
    }
    return false;
  }, []);

  // Hydrate from Express backend (SQLite + encrypted Backblaze B2) when running, else fallback to IndexedDB
  useEffect(() => {
    let active = true;
    (async () => {
      const health = await checkServerHealth();
      if (!active) return;
      if (health) {
        setServerHealth(health);
        const serverRes = await fetchServerStateResult();
        if (!active) return;
        skipNextSyncRef.current = true;
        if (serverRes.ok && Array.isArray(serverRes.state.pins) && Array.isArray(serverRes.state.boards)) {
          serverRevisionRef.current = serverRes.state.revision ?? 0;
          setState({
            ...EMPTY_BOOT_STATE,
            ...serverRes.state,
            settings: {
              ...EMPTY_BOOT_STATE.settings,
              ...(serverRes.state.settings || {}),
            },
            profile: {
              ...EMPTY_BOOT_STATE.profile,
              ...(serverRes.state.profile || {}),
            },
          });
          setServerLoadFailed(false);
          setAuthLocked(false);
        } else {
          // Never overwrite the real SQLite DB with empty/dummy state if loading failed!
          setServerLoadFailed(true);
          if (!serverRes.ok && serverRes.status === 401) {
            setAuthLocked(true);
          }
        }
        setHydrated(true);
        return;
      }

      const saved = await loadVaultStateFromDb();
      if (!active) return;
      skipNextSyncRef.current = true;
      if (saved && Array.isArray(saved.pins) && Array.isArray(saved.boards)) {
        setState({
          ...EMPTY_BOOT_STATE,
          ...saved,
          settings: {
            ...EMPTY_BOOT_STATE.settings,
            ...(saved.settings || {}),
          },
          profile: {
            ...EMPTY_BOOT_STATE.profile,
            ...(saved.profile || {}),
          },
        });
      } else {
        setState(INITIAL_STATE);
      }
      setHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  const isServerMode = Boolean(serverHealth);

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const themeMode = state.settings.theme || 'light';
  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemPrefersDark);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('pinvault_theme', themeMode);
    } catch {
      // ignore storage errors
    }
  }, [isDark, themeMode]);

  // Persist changes to SQLite + encrypted Backblaze B2 (server mode) or IndexedDB (browser mode)
  useEffect(() => {
    if (!hydrated || serverLoadFailed) return;
    if (skipNextSyncRef.current) {
      skipNextSyncRef.current = false;
      return;
    }
    if (isServerMode) {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(() => {
        const payload: AppState = {
          ...state,
          revision: serverRevisionRef.current,
        };
        void saveServerState(payload).then((res) => {
          if (!res.ok) {
            if (res.conflict) {
              serverRevisionRef.current = res.revision;
              skipNextSyncRef.current = true;
              setState({
                ...EMPTY_BOOT_STATE,
                ...res.serverState,
                settings: {
                  ...EMPTY_BOOT_STATE.settings,
                  ...(res.serverState.settings || {}),
                },
                profile: {
                  ...EMPTY_BOOT_STATE.profile,
                  ...(res.serverState.profile || {}),
                },
              });
              setToast({
                message: 'Vault was updated on another tab/device — loaded latest version to protect your data.',
              });
            } else {
              setToast({
                message: 'Failed to sync to server / Backblaze B2 — check VPS logs or upload limit',
              });
            }
            return;
          }
          if (typeof res.revision === 'number') {
            serverRevisionRef.current = res.revision;
          }
          if (typeof res.dbSizeBytes === 'number') {
            setServerHealth((prev) => {
              if (!prev || prev.dbSizeBytes === res.dbSizeBytes) return prev;
              return { ...prev, dbSizeBytes: res.dbSizeBytes! };
            });
          }
          // Replace offloaded base64 data URLs / large raw JSON blobs with B2 keys so we don't re-upload on next edit
          if (res.pins) {
            const hadDataUrl = state.pins.some(
              (p) =>
                p.imageUrl?.startsWith('data:') ||
                p.thumbnailUrl?.startsWith('data:') ||
                p.galleryUrls?.some((u) => u.startsWith('data:')) ||
                p.galleryThumbUrls?.some((u) => u.startsWith('data:')) ||
                (p.comfy?.rawWorkflowJson && p.comfy.rawWorkflowJson.length >= 2048) ||
                (p.comfy?.rawPromptJson && p.comfy.rawPromptJson.length >= 2048)
            );
            if (hadDataUrl) {
              skipNextSyncRef.current = true;
              setState((prev) => ({ ...prev, pins: res.pins! }));
            }
          }
        });
      }, 350);
      return () => {
        if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      };
    }
    void saveVaultStateToDb(state);
  }, [state, hydrated, isServerMode, serverLoadFailed]);

  const showToast = useCallback(
    (message: string, actionLabel?: string, onAction?: () => void) => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ message, actionLabel, onAction });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 3200);
    },
    []
  );

  const handleNavigate = useCallback((view: AppView) => {
    if (view === 'create') {
      setEditingPinId(null);
    }
    if (view === 'home') {
      setActiveCategory('All');
      setTypeFilter('all');
      setFavoritesOnly(false);
      setSearchQuery('');
      setSubmittedQuery('');
    }
    if (view === 'profile') {
      setProfileInitialTab('saved');
    }
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenPin = useCallback(
    (pinId: string) => {
      if (activeView !== 'pin' && activeView !== 'create') {
        setPreviousView(activeView);
      }
      setEditingPinId(null);
      setSelectedPinId(pinId);
      setActiveView('pin');
    },
    [activeView]
  );

  const handleEditPin = useCallback((pin: Pin) => {
    setEditingPinId(pin.id);
    setActiveView('create');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenBoard = useCallback((boardId: string) => {
    setSelectedBoardId(boardId);
    setActiveView('board');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleSearchSubmit = useCallback((rawQuery: string) => {
    const trimmed = rawQuery.trim();
    setSearchQuery(trimmed);
    setSubmittedQuery(trimmed);
    if (trimmed) {
      setState((prev) => ({
        ...prev,
        recentSearches: updateRecentSearches(prev.recentSearches, trimmed),
      }));
    }
    setActiveCategory('All');
    setActiveView('home');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleSelectCategory = useCallback((category: PinCategory) => {
    setActiveCategory(category);
    setSearchQuery('');
    setSubmittedQuery('');
    setActiveView('home');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleFilterByType = useCallback((nextType: 'all' | PinItemType) => {
    setTypeFilter(nextType);
    setFavoritesOnly(false);
    setActiveCategory('All');
    setSearchQuery('');
    setSubmittedQuery('');
    setActiveView('home');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleQuickSave = useCallback(
    (pinId: string) => {
      setState((prev) => {
        const alreadySaved = isPinSaved(prev.boards, pinId);
        if (alreadySaved) {
          showToast('Removed from boards');
          return {
            ...prev,
            boards: removePinFromAllBoards(prev.boards, pinId),
          };
        }
        const targetBoard = prev.boards[0];
        if (!targetBoard) {
          setSavePickerPinId(pinId);
          return prev;
        }
        showToast(`Saved to ${targetBoard.name}`, 'Change', () =>
          setSavePickerPinId(pinId)
        );
        return {
          ...prev,
          boards: togglePinInBoard(prev.boards, targetBoard.id, pinId),
        };
      });
    },
    [showToast]
  );

  const handleTogglePinInBoard = useCallback(
    (boardId: string, pinId: string) => {
      setState((prev) => {
        const board = prev.boards.find((b) => b.id === boardId);
        const wasSaved = board?.pinIds.includes(pinId);
        if (board) {
          showToast(wasSaved ? `Removed from ${board.name}` : `Saved to ${board.name}`);
        }
        return {
          ...prev,
          boards: togglePinInBoard(prev.boards, boardId, pinId),
        };
      });
    },
    [showToast]
  );

  const handleToggleFavorite = useCallback((pinId: string) => {
    setState((prev) => ({
      ...prev,
      pins: prev.pins.map((pin) => {
        if (pin.id !== pinId) return pin;
        const nextLiked = !pin.isLiked;
        return {
          ...pin,
          isLiked: nextLiked,
          likes: Math.max(0, pin.likes + (nextLiked ? 1 : -1)),
        };
      }),
    }));
  }, []);

  const handleToggleRating = useCallback(
    (pinId: string) => {
      const existing = state.pins.find((p) => p.id === pinId);
      if (!existing) return;
      const nextRating: ContentRating =
        getPinRating(existing) === 'nsfw' ? 'sfw' : 'nsfw';
      setState((prev) => ({
        ...prev,
        pins: prev.pins.map((pin) =>
          pin.id === pinId ? { ...pin, rating: nextRating } : pin
        ),
      }));
      if (ratingFilter !== 'all' && ratingFilter !== nextRating) {
        showToast(
          nextRating === 'nsfw' ? 'Moved to NSFW' : 'Moved to SFW',
          `View ${nextRating.toUpperCase()}`,
          () => setRatingFilter(nextRating)
        );
      } else {
        showToast(nextRating === 'nsfw' ? 'Marked as NSFW' : 'Marked as SFW');
      }
    },
    [ratingFilter, showToast, state.pins]
  );

  const handleCopyPrompt = useCallback(
    (pin: Pin) => {
      if (!pin.positivePrompt) return;
      navigator.clipboard?.writeText(pin.positivePrompt).catch(() => {});
      showToast('Positive prompt copied');
    },
    [showToast]
  );

  const handleAddNote = useCallback((pinId: string, text: string) => {
    const now = new Date();
    const label = now.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    setState((prev) => ({
      ...prev,
      pins: addCommentToPin(prev.pins, pinId, {
        id: `note_${Date.now()}`,
        authorName: prev.profile.name,
        authorInitials: prev.profile.avatarInitials,
        authorBg: prev.profile.avatarBg,
        text,
        createdAt: label,
        isOwn: true,
      }),
    }));
  }, []);

  const handleDeleteNote = useCallback(
    (pinId: string, commentId: string) => {
      setState((prev) => ({
        ...prev,
        pins: deleteCommentFromPin(prev.pins, pinId, commentId),
      }));
      showToast('Note deleted');
    },
    [showToast]
  );

  const handleHidePin = useCallback(
    (pinId: string) => {
      setState((prev) => ({
        ...prev,
        hiddenPinIds: [...prev.hiddenPinIds, pinId],
      }));
      showToast('Hidden from feed', 'Undo', () => {
        setState((prev) => ({
          ...prev,
          hiddenPinIds: prev.hiddenPinIds.filter((id) => id !== pinId),
        }));
      });
    },
    [showToast]
  );

  const handleDeletePin = useCallback(
    (pinId: string) => {
      setState((prev) => ({
        ...prev,
        pins: prev.pins.filter((p) => p.id !== pinId),
        boards: removePinFromAllBoards(prev.boards, pinId),
        hiddenPinIds: prev.hiddenPinIds.filter((id) => id !== pinId),
      }));
      if (selectedPinId === pinId) {
        setSelectedPinId(null);
        setActiveView(previousView === 'pin' ? 'home' : previousView);
      }
      showToast('Deleted from vault');
    },
    [previousView, selectedPinId, showToast]
  );

  const handleCopyLink = useCallback(
    (pin: Pin) => {
      const url = pin.sourceUrl || `${window.location.origin}/#pin/${pin.id}`;
      navigator.clipboard?.writeText(url).catch(() => {});
      showToast('Link copied');
    },
    [showToast]
  );

  const handleSaveBoardModal = useCallback(
    (data: { name: string; description: string; isSecret: boolean }) => {
      if (!boardModal) return;
      if (boardModal.mode === 'create') {
        const newBoard: Board = {
          id: `board_${Date.now()}`,
          name: data.name,
          description: data.description,
          isSecret: data.isSecret,
          pinIds: savePickerPinId ? [savePickerPinId] : [],
          updatedAt: new Date().toISOString(),
        };
        setState((prev) => ({
          ...prev,
          boards: [newBoard, ...prev.boards],
        }));
        showToast(
          savePickerPinId
            ? `Created "${newBoard.name}" and saved item`
            : `Created board "${newBoard.name}"`
        );
      } else if (boardModal.board) {
        const targetId = boardModal.board.id;
        setState((prev) => ({
          ...prev,
          boards: prev.boards.map((b) =>
            b.id === targetId
              ? {
                  ...b,
                  name: data.name,
                  description: data.description,
                  isSecret: data.isSecret,
                  updatedAt: new Date().toISOString(),
                }
              : b
          ),
        }));
        showToast(`Updated "${data.name}"`);
      }
      setBoardModal(null);
    },
    [boardModal, savePickerPinId, showToast]
  );

  const handleDeleteBoard = useCallback(
    (board: Board) => {
      setState((prev) => ({
        ...prev,
        boards: prev.boards.filter((b) => b.id !== board.id),
      }));
      setBoardModal(null);
      if (activeView === 'board' && selectedBoardId === board.id) {
        setSelectedBoardId(null);
        setActiveView('profile');
      }
      showToast(`Deleted "${board.name}"`);
    },
    [activeView, selectedBoardId, showToast]
  );

  const handlePublishPin = useCallback(
    (newPin: Pin, boardId?: string) => {
      setState((prev) => ({
        ...prev,
        pins: [newPin, ...prev.pins],
        boards: boardId ? togglePinInBoard(prev.boards, boardId, newPin.id) : prev.boards,
      }));
      setEditingPinId(null);
      setSelectedPinId(newPin.id);
      setPreviousView('home');
      setActiveView('pin');
      const pinRating = getPinRating(newPin);
      if (ratingFilter !== 'all' && pinRating !== ratingFilter) {
        showToast(
          `Saved to vault (${pinRating.toUpperCase()})`,
          `View ${pinRating.toUpperCase()}`,
          () => {
            setRatingFilter(pinRating);
            setActiveView('home');
          }
        );
      } else {
        showToast('Saved to your vault');
      }
    },
    [ratingFilter, showToast]
  );

  const handleUpdatePin = useCallback(
    (updatedPin: Pin, boardId?: string) => {
      setState((prev) => {
        let nextBoards = prev.boards;
        if (boardId) {
          const alreadyIn = nextBoards.some(
            (b) => b.id === boardId && b.pinIds.includes(updatedPin.id)
          );
          if (!alreadyIn) {
            nextBoards = togglePinInBoard(nextBoards, boardId, updatedPin.id);
          }
        }
        return {
          ...prev,
          pins: updatePinInList(prev.pins, updatedPin),
          boards: nextBoards,
        };
      });
      setEditingPinId(null);
      setSelectedPinId(updatedPin.id);
      setActiveView('pin');
      const pinRating = getPinRating(updatedPin);
      if (ratingFilter !== 'all' && pinRating !== ratingFilter) {
        showToast(
          `Changes saved (${pinRating.toUpperCase()})`,
          `View ${pinRating.toUpperCase()}`,
          () => {
            setRatingFilter(pinRating);
            setActiveView('home');
          }
        );
      } else {
        showToast('Changes saved');
      }
    },
    [ratingFilter, showToast]
  );

  const handleUpdateProfile = useCallback(
    (next: Partial<UserProfile>) => {
      setState((prev) => ({
        ...prev,
        profile: { ...prev.profile, ...next },
      }));
      setEditProfileOpen(false);
      showToast('Vault profile updated');
    },
    [showToast]
  );

  const handleUpdateSettings = useCallback((next: Partial<AppSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...next },
    }));
  }, []);

  const handleExportVault = useCallback(() => {
    const json = JSON.stringify(state, null, 2);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(json, `pinvault-backup-${stamp}.json`);
    showToast(`Exported ${state.pins.length} items to JSON`);
  }, [state, showToast]);

  const handleImportVault = useCallback(
    (file: File) => {
      file.text().then((raw) => {
        try {
          const parsed = JSON.parse(raw) as Partial<AppState>;
          if (!parsed || !Array.isArray(parsed.pins) || !Array.isArray(parsed.boards)) {
            showToast('Invalid backup JSON file');
            return;
          }
          const sanitizedPins: Pin[] = parsed.pins.map((p) => ({
            ...p,
            rating: p.rating === 'nsfw' ? 'nsfw' : p.rating === 'sfw' ? 'sfw' : undefined,
            sourceUrl: sanitizeExternalUrl(p.sourceUrl),
            imageUrl: sanitizeMediaUrl(p.imageUrl),
            thumbnailUrl: sanitizeMediaUrl(p.thumbnailUrl),
            galleryUrls: p.galleryUrls
              ?.map((u) => sanitizeMediaUrl(u))
              .filter((u): u is string => Boolean(u)),
            galleryThumbUrls: p.galleryThumbUrls
              ?.map((u) => sanitizeMediaUrl(u))
              .filter((u): u is string => Boolean(u)),
          }));
          setState({
            ...INITIAL_STATE,
            ...parsed,
            pins: sanitizedPins,
            settings: {
              ...INITIAL_STATE.settings,
              ...(parsed.settings || {}),
            },
            profile: {
              ...INITIAL_STATE.profile,
              ...(parsed.profile || {}),
            },
          });
          setActiveView('home');
          showToast(`Imported ${parsed.pins.length} items from backup`);
        } catch {
          showToast('Failed to read backup file');
        }
      });
    },
    [showToast]
  );

  const handleClearVault = useCallback(() => {
    setState((prev) => ({
      ...prev,
      pins: [],
      boards: [],
      hiddenPinIds: [],
    }));
    setSelectedPinId(null);
    setSelectedBoardId(null);
    setActiveView('home');
    showToast('Vault emptied — ready for your own images');
  }, [showToast]);

  const handleResetDemo = useCallback(() => {
    void clearVaultStateFromDb();
    setState(INITIAL_STATE);
    setActiveCategory('All');
    setTypeFilter('all');
    setRatingFilter('sfw');
    setFavoritesOnly(false);
    setSearchQuery('');
    setSubmittedQuery('');
    setSelectedPinId(null);
    setEditingPinId(null);
    setSelectedBoardId(null);
    setActiveView('home');
    showToast('Sample vault restored');
  }, [showToast]);

  const categories = state.categories?.length ? state.categories : DEFAULT_CATEGORIES;
  const categoryTabs = ['All', ...categories];

  const handleAddCategory = useCallback(
    (name: string) => {
      setState((prev) => {
        const curr = prev.categories?.length ? prev.categories : DEFAULT_CATEGORIES;
        return { ...prev, categories: [...curr, name] };
      });
      showToast(`Added category "${name}"`);
    },
    [showToast]
  );

  const handleRenameCategory = useCallback(
    (oldName: string, newName: string) => {
      setState((prev) => {
        const curr = prev.categories?.length ? prev.categories : DEFAULT_CATEGORIES;
        const { categories: nextCats, pins: nextPins } = renameCategoryInData(
          curr,
          prev.pins,
          oldName,
          newName
        );
        return { ...prev, categories: nextCats, pins: nextPins };
      });
      setActiveCategory((curr) => (curr === oldName ? newName : curr));
      showToast(`Renamed "${oldName}" to "${newName}"`);
    },
    [showToast]
  );

  const handleDeleteCategory = useCallback(
    (targetName: string) => {
      setState((prev) => {
        const curr = prev.categories?.length ? prev.categories : DEFAULT_CATEGORIES;
        const { categories: nextCats, pins: nextPins, fallback } = deleteCategoryInData(
          curr,
          prev.pins,
          targetName
        );
        showToast(`Deleted "${targetName}" (items moved to ${fallback})`);
        return { ...prev, categories: nextCats, pins: nextPins };
      });
      setActiveCategory((curr) => (curr === targetName ? 'All' : curr));
    },
    [showToast]
  );

  const handleMoveCategory = useCallback((index: number, direction: -1 | 1) => {
    setState((prev) => {
      const curr = prev.categories?.length ? prev.categories : DEFAULT_CATEGORIES;
      return { ...prev, categories: moveCategoryInList(curr, index, direction) };
    });
  }, []);

  const handleResetCategories = useCallback(() => {
    setState((prev) => ({ ...prev, categories: [...DEFAULT_CATEGORIES] }));
    setActiveCategory('All');
    showToast('Default categories restored');
  }, [showToast]);

  const visiblePins = useMemo(
    () => state.pins.filter((p) => !state.hiddenPinIds.includes(p.id)),
    [state.pins, state.hiddenPinIds]
  );

  const ratingCounts = useMemo(
    () => getRatingCounts(state.pins, state.hiddenPinIds),
    [state.pins, state.hiddenPinIds]
  );

  const ratingScopedPins = useMemo(
    () =>
      filterPins(state.pins, {
        rating: ratingFilter,
        hiddenPinIds: state.hiddenPinIds,
      }),
    [state.pins, ratingFilter, state.hiddenPinIds]
  );

  const filteredHomePins = useMemo(
    () =>
      filterPins(state.pins, {
        type: typeFilter,
        category: activeCategory,
        query: submittedQuery || searchQuery,
        favoritesOnly,
        rating: ratingFilter,
        hiddenPinIds: state.hiddenPinIds,
      }),
    [
      state.pins,
      typeFilter,
      activeCategory,
      submittedQuery,
      searchQuery,
      favoritesOnly,
      ratingFilter,
      state.hiddenPinIds,
    ]
  );

  const selectedPin = selectedPinId
    ? state.pins.find((p) => p.id === selectedPinId) || null
    : null;
  const editingPin = editingPinId
    ? state.pins.find((p) => p.id === editingPinId) || null
    : null;
  const selectedBoard = selectedBoardId
    ? state.boards.find((b) => b.id === selectedBoardId) || null
    : null;
  const savePickerPin = savePickerPinId
    ? state.pins.find((p) => p.id === savePickerPinId) || null
    : null;

  const effectiveQuery = (submittedQuery || searchQuery).trim();
  const comfyCount = ratingScopedPins.filter((p) => p.type === 'comfyui').length;
  const refCount = ratingScopedPins.filter((p) => p.type === 'reference').length;
  const favCount = ratingScopedPins.filter((p) => p.isLiked).length;

  return (
    <div className="min-h-screen bg-white text-[#111111]">
      {/* Desktop Left Rail */}
      <Sidebar
        activeView={activeView}
        isDark={isDark}
        onNavigate={handleNavigate}
        onToggleTheme={() =>
          handleUpdateSettings({ theme: isDark ? 'light' : 'dark' })
        }
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {/* Main Content Area */}
      <div className="flex min-h-screen flex-col md:pl-[72px]">
        <Header
          searchQuery={searchQuery}
          onSearchChange={(q) => {
            setSearchQuery(q);
            if (!q.trim()) setSubmittedQuery('');
            if (activeView !== 'home' && q.trim()) {
              setActiveView('home');
            }
          }}
          onSearchSubmit={handleSearchSubmit}
          onSelectCategory={handleSelectCategory}
          recentSearches={state.recentSearches}
          onClearRecentSearch={(term) =>
            setState((prev) => ({
              ...prev,
              recentSearches: prev.recentSearches.filter((t) => t !== term),
            }))
          }
          pins={ratingScopedPins}
          profile={state.profile}
          activeView={activeView}
          onNavigate={handleNavigate}
          onOpenPin={handleOpenPin}
          onCreateBoard={() => setBoardModal({ mode: 'create' })}
          onOpenSettings={() => setSettingsOpen(true)}
          onExportVault={handleExportVault}
          onResetDemo={handleResetDemo}
        />

        <main className="flex-1 min-w-0">
          {serverLoadFailed && !authLocked && (
            <div
              role="alert"
              className="mx-3 sm:mx-4 md:mx-5 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FAD6DA] bg-[#FFF5F6] px-4 py-3 text-sm text-[#910000]"
            >
              <p className="font-medium">
                Could not load your vault from the server. Syncing is paused so your existing database is protected.
              </p>
              <button
                type="button"
                onClick={() => void reloadServerVault()}
                className="shrink-0 rounded-full bg-[#B60000] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#910000]"
              >
                Retry loading vault
              </button>
            </div>
          )}

          {/* Home Vault Masonry Feed */}
          {activeView === 'home' && (
            <div className="px-3 sm:px-4 md:px-5 pb-20 md:pb-10">
              {/* Type Filter Pills + Category Underline Tabs */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setTypeFilter('all');
                      setFavoritesOnly(false);
                    }}
                    className={`shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                      typeFilter === 'all' && !favoritesOnly
                        ? 'bg-[#111111] text-white'
                        : 'bg-[#F2F2F2] text-[#444444] hover:bg-[#E5E5E5]'
                    }`}
                  >
                    All <span className="ml-1 opacity-70 tabular-nums">{comfyCount + refCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTypeFilter('comfyui');
                      setFavoritesOnly(false);
                    }}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                      typeFilter === 'comfyui' && !favoritesOnly
                        ? 'bg-[#111111] text-white'
                        : 'bg-[#F2F2F2] text-[#444444] hover:bg-[#E5E5E5]'
                    }`}
                  >
                    <Cpu className="h-3.5 w-3.5" />
                    <span>ComfyUI</span>
                    <span className="opacity-70 tabular-nums">{comfyCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTypeFilter('reference');
                      setFavoritesOnly(false);
                    }}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                      typeFilter === 'reference' && !favoritesOnly
                        ? 'bg-[#E60023] text-white'
                        : 'bg-[#F2F2F2] text-[#444444] hover:bg-[#E5E5E5]'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>References</span>
                    <span className="opacity-75 tabular-nums">{refCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFavoritesOnly((prev) => !prev);
                      setTypeFilter('all');
                    }}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                      favoritesOnly
                        ? 'bg-[#FDECEE] text-[#B60000]'
                        : 'bg-[#F2F2F2] text-[#444444] hover:bg-[#E5E5E5]'
                    }`}
                  >
                    <Heart className={`h-3.5 w-3.5 ${favoritesOnly ? 'fill-[#B60000]' : ''}`} />
                    <span>Favorites</span>
                    <span className="opacity-75 tabular-nums">{favCount}</span>
                  </button>
                </div>

                <RatingFilterToggle
                  value={ratingFilter}
                  onChange={setRatingFilter}
                  counts={ratingCounts}
                />
              </div>

              {/* Category Tabs + Manage CRUD Button */}
              <div className="mb-4 flex items-center gap-1.5">
                <div
                  className="flex flex-1 min-w-0 items-center gap-1 overflow-x-auto no-scrollbar pb-1"
                  role="tablist"
                  aria-label="Categories"
                >
                  {categoryTabs.map((category) => {
                    const isActive = activeCategory === category && !effectiveQuery;
                    return (
                      <button
                        key={category}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => handleSelectCategory(category)}
                        className={`relative shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-[13.5px] font-semibold transition-colors ${
                          isActive
                            ? 'text-[#111111]'
                            : 'text-[#5F5F5F] hover:bg-[#F1F1F1] hover:text-[#111111]'
                        }`}
                      >
                        {category === 'All' ? 'All styles' : category}
                        {isActive && (
                          <span className="absolute bottom-0 left-3 right-3 h-[2.5px] rounded-full bg-[#111111]" />
                        )}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setCategoriesModalOpen(true)}
                  aria-label="Manage categories"
                  title="Manage categories (Add / Rename / Reorder / Delete)"
                  className="mb-1 inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-[#E5E5E5] bg-white px-3 text-xs font-semibold text-[#5F5F5F] transition-colors hover:border-[#111111] hover:text-[#111111]"
                >
                  <Pencil className="h-3 w-3" strokeWidth={2.2} />
                  <span className="hidden sm:inline">Edit</span>
                </button>
              </div>

              {/* Active Search Context Bar */}
              {effectiveQuery && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 px-1">
                  <p className="text-[14px] text-[#5F5F5F] tabular-nums">
                    Showing <strong className="font-semibold text-[#111111]">{filteredHomePins.length}</strong>{' '}
                    {filteredHomePins.length === 1 ? 'result' : 'results'} for{' '}
                    <strong className="font-semibold text-[#111111]">&ldquo;{effectiveQuery}&rdquo;</strong>
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSubmittedQuery('');
                    }}
                    className="rounded-full bg-[#F1F1F1] px-3.5 py-1.5 text-xs font-semibold text-[#111111] hover:bg-[#E2E2E2]"
                  >
                    Clear search
                  </button>
                </div>
              )}

              {!hydrated ? (
                <div className="mx-auto my-20 flex flex-col items-center justify-center gap-3 text-center text-sm text-[#666666]">
                  <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#E5E5E5] border-t-[#111111]" />
                  <span>Loading your vault...</span>
                </div>
              ) : serverLoadFailed ? (
                <div className="mx-auto my-14 flex max-w-md flex-col items-center justify-center rounded-3xl border border-[#FAD6DA] bg-[#FFF5F6] px-6 py-12 text-center">
                  <h2 className="text-[18px] font-bold text-[#B60000]">
                    Could not load vault from server
                  </h2>
                  <p className="mt-1.5 text-xs text-[#6B2B32]">
                    Auto-save is paused so your existing SQLite database stays safe. Check your server logs or API token, then reload.
                  </p>
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="mt-4 rounded-full bg-[#111111] px-5 py-2 text-xs font-semibold text-white hover:bg-[#333333]"
                  >
                    Retry
                  </button>
                </div>
              ) : state.pins.length === 0 ? (
                <div className="mx-auto my-14 flex max-w-md flex-col items-center justify-center rounded-3xl border border-dashed border-[#D4D4D4] bg-[#FAFAFA] px-6 py-16 text-center">
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#111111] text-white">
                    <Plus className="h-6 w-6" />
                  </div>
                  <h2 className="text-[20px] font-bold text-[#111111]">
                    Your vault is empty
                  </h2>
                  <p className="mt-1.5 text-sm text-[#5F5F5F]">
                    Drop a ComfyUI PNG to inspect its metadata automatically, or paste a Pinterest/Pixiv image with your AI-generated prompt.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleNavigate('create')}
                    className="mt-5 rounded-full bg-[#111111] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#333333]"
                  >
                    Add your first image
                  </button>
                </div>
              ) : filteredHomePins.length === 0 ? (
                <div className="mx-auto my-12 flex max-w-md flex-col items-center justify-center rounded-3xl border border-[#EFEFEF] bg-[#FAFAFA] px-6 py-16 text-center">
                  <SearchX className="mb-3 h-10 w-10 text-[#767676]" strokeWidth={1.6} />
                  {ratingFilter === 'nsfw' && ratingCounts.nsfw === 0 ? (
                    <>
                      <h2 className="text-[19px] font-bold text-[#111111]">
                        No NSFW items yet
                      </h2>
                      <p className="mt-1.5 text-sm text-[#5F5F5F]">
                        Items marked as NSFW when uploading or via the card menu (&hellip;) will appear separately here.
                      </p>
                      <button
                        type="button"
                        onClick={() => setRatingFilter('sfw')}
                        className="mt-5 rounded-full bg-[#111111] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#333333]"
                      >
                        Back to SFW
                      </button>
                    </>
                  ) : ratingFilter === 'sfw' && ratingCounts.sfw === 0 && ratingCounts.nsfw > 0 ? (
                    <>
                      <h2 className="text-[19px] font-bold text-[#111111]">
                        No SFW items in your vault
                      </h2>
                      <p className="mt-1.5 text-sm text-[#5F5F5F]">
                        All {ratingCounts.nsfw} item{ratingCounts.nsfw === 1 ? '' : 's'} in your vault are currently marked NSFW.
                      </p>
                      <button
                        type="button"
                        onClick={() => setRatingFilter('nsfw')}
                        className="mt-5 rounded-full bg-[#E60023] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#AD081B]"
                      >
                        View NSFW ({ratingCounts.nsfw})
                      </button>
                    </>
                  ) : (
                    <>
                      <h2 className="text-[19px] font-bold text-[#111111]">
                        No items match your filter
                      </h2>
                      <p className="mt-1.5 text-sm text-[#5F5F5F]">
                        Try another keyword like a model name, LoRA, sampler, seed, or platform (pixiv, pinterest).
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setSubmittedQuery('');
                          setActiveCategory('All');
                          setTypeFilter('all');
                          setFavoritesOnly(false);
                        }}
                        className="mt-5 rounded-full bg-[#111111] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#333333]"
                      >
                        Reset filters
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <MasonryGrid
                  pins={filteredHomePins}
                  boards={state.boards}
                  density={state.settings.gridDensity}
                  showCaptions={state.settings.showPinCaptions}
                  showTypeBadges={state.settings.showTypeBadges}
                  onOpenPin={handleOpenPin}
                  onQuickSave={handleQuickSave}
                  onOpenSavePicker={(pinId) => setSavePickerPinId(pinId)}
                  onCopyPrompt={handleCopyPrompt}
                  onToggleFavorite={handleToggleFavorite}
                  onToggleRating={handleToggleRating}
                  onCopyLink={handleCopyLink}
                  onHidePin={handleHidePin}
                  onDeletePin={handleDeletePin}
                />
              )}
            </div>
          )}

          {/* Index / Models / LoRAs Overview */}
          {activeView === 'explore' && (
            <ExploreView
              collections={EXPLORE_COLLECTIONS}
              pins={visiblePins}
              boards={state.boards}
              density={state.settings.gridDensity}
              showCaptions={state.settings.showPinCaptions}
              showTypeBadges={state.settings.showTypeBadges}
              ratingFilter={ratingFilter}
              onChangeRatingFilter={setRatingFilter}
              onSelectCategory={handleSelectCategory}
              onFilterByType={handleFilterByType}
              onSearchTag={(q) => handleSearchSubmit(q)}
              onOpenPin={handleOpenPin}
              onQuickSave={handleQuickSave}
              onOpenSavePicker={(pinId) => setSavePickerPinId(pinId)}
              onCopyPrompt={handleCopyPrompt}
              onToggleFavorite={handleToggleFavorite}
              onToggleRating={handleToggleRating}
              onCopyLink={handleCopyLink}
              onHidePin={handleHidePin}
            />
          )}

          {/* Detail View */}
          {activeView === 'pin' && selectedPin && (
            <PinDetailView
              pin={selectedPin}
              allPins={ratingScopedPins}
              boards={state.boards}
              profile={state.profile}
              density={state.settings.gridDensity}
              showCaptions={state.settings.showPinCaptions}
              showTypeBadges={state.settings.showTypeBadges}
              onBack={() => setActiveView(previousView === 'pin' ? 'home' : previousView)}
              onOpenPin={handleOpenPin}
              onQuickSave={handleQuickSave}
              onOpenSavePicker={(pinId) => setSavePickerPinId(pinId)}
              onToggleLike={handleToggleFavorite}
              onToggleRating={handleToggleRating}
              onEditPin={handleEditPin}
              onDeletePin={handleDeletePin}
              onAddComment={handleAddNote}
              onDeleteComment={handleDeleteNote}
              onCopyLink={handleCopyLink}
              onCopyPrompt={handleCopyPrompt}
              onHidePin={handleHidePin}
              onSelectTag={(tag) => handleSearchSubmit(tag)}
              onNotify={(msg) => showToast(msg)}
            />
          )}

          {/* Add / Edit View */}
          {activeView === 'create' && (
            <CreatePinView
              key={editingPin?.id || 'new'}
              boards={state.boards}
              categories={categories}
              existingPins={state.pins}
              profile={state.profile}
              initialPin={editingPin}
              defaultRating={ratingFilter === 'nsfw' ? 'nsfw' : 'sfw'}
              serverUploadEnabled={serverHealth?.mode === 's3-sqlite'}
              onPublishPin={handlePublishPin}
              onUpdatePin={handleUpdatePin}
              onOpenPin={handleOpenPin}
              onCancel={
                editingPin
                  ? () => {
                      setEditingPinId(null);
                      setActiveView('pin');
                    }
                  : undefined
              }
              onRequestCreateBoard={() => setBoardModal({ mode: 'create' })}
              onRequestManageCategories={() => setCategoriesModalOpen(true)}
            />
          )}

          {/* Boards / Profile View */}
          {activeView === 'profile' && (
            <ProfileView
              profile={state.profile}
              pins={visiblePins}
              boards={state.boards}
              density={state.settings.gridDensity}
              showCaptions={state.settings.showPinCaptions}
              showTypeBadges={state.settings.showTypeBadges}
              ratingFilter={ratingFilter}
              onChangeRatingFilter={setRatingFilter}
              initialTab={profileInitialTab}
              onEditProfile={() => setEditProfileOpen(true)}
              onShareProfile={handleExportVault}
              onOpenBoard={handleOpenBoard}
              onCreateBoard={() => setBoardModal({ mode: 'create' })}
              onEditBoard={(board) => setBoardModal({ mode: 'edit', board })}
              onOpenCreatePin={() => handleNavigate('create')}
              onOpenPin={handleOpenPin}
              onQuickSave={handleQuickSave}
              onOpenSavePicker={(pinId) => setSavePickerPinId(pinId)}
              onCopyPrompt={handleCopyPrompt}
              onToggleFavorite={handleToggleFavorite}
              onToggleRating={handleToggleRating}
              onCopyLink={handleCopyLink}
              onHidePin={handleHidePin}
              onDeletePin={handleDeletePin}
            />
          )}

          {/* Board Detail View */}
          {activeView === 'board' && selectedBoard && (
            <BoardDetailView
              board={selectedBoard}
              allPins={visiblePins}
              boards={state.boards}
              density={state.settings.gridDensity}
              showCaptions={state.settings.showPinCaptions}
              showTypeBadges={state.settings.showTypeBadges}
              ratingFilter={ratingFilter}
              onChangeRatingFilter={setRatingFilter}
              onBack={() => setActiveView('profile')}
              onEditBoard={(board) => setBoardModal({ mode: 'edit', board })}
              onDeleteBoard={handleDeleteBoard}
              onShareBoard={(board) => {
                navigator.clipboard
                  ?.writeText(`${window.location.origin}/#board/${board.id}`)
                  .catch(() => {});
                showToast(`Link copied for ${board.name}`);
              }}
              onExploreIdeas={() => handleNavigate('home')}
              onOpenPin={handleOpenPin}
              onQuickSave={handleQuickSave}
              onOpenSavePicker={(pinId) => setSavePickerPinId(pinId)}
              onCopyPrompt={handleCopyPrompt}
              onToggleFavorite={handleToggleFavorite}
              onToggleRating={handleToggleRating}
              onRemoveFromBoard={handleTogglePinInBoard}
              onCopyLink={handleCopyLink}
              onHidePin={handleHidePin}
              onDeletePin={handleDeletePin}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <MobileNavigation
        activeView={activeView}
        onNavigate={handleNavigate}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {/* Modals */}
      {boardModal && (
        <BoardModal
          mode={boardModal.mode}
          initialBoard={boardModal.board}
          existingBoards={state.boards}
          onClose={() => setBoardModal(null)}
          onSave={handleSaveBoardModal}
          onDelete={handleDeleteBoard}
        />
      )}

      {savePickerPin && (
        <SaveToBoardModal
          pin={savePickerPin}
          pins={state.pins}
          boards={state.boards}
          onClose={() => setSavePickerPinId(null)}
          onToggleBoard={handleTogglePinInBoard}
          onCreateBoard={() => setBoardModal({ mode: 'create' })}
        />
      )}

      {editProfileOpen && (
        <EditProfileModal
          profile={state.profile}
          onClose={() => setEditProfileOpen(false)}
          onSave={handleUpdateProfile}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={state.settings}
          itemCount={state.pins.length}
          serverHealth={serverHealth}
          onClose={() => setSettingsOpen(false)}
          onUpdateSettings={handleUpdateSettings}
          onExportVault={handleExportVault}
          onImportVault={handleImportVault}
          onClearVault={handleClearVault}
          onResetDemo={handleResetDemo}
        />
      )}

      {categoriesModalOpen && (
        <ManageCategoriesModal
          categories={categories}
          pins={state.pins}
          onClose={() => setCategoriesModalOpen(false)}
          onAddCategory={handleAddCategory}
          onRenameCategory={handleRenameCategory}
          onDeleteCategory={handleDeleteCategory}
          onMoveCategory={handleMoveCategory}
          onResetDefaults={handleResetCategories}
        />
      )}

      {/* Toast feedback */}
      {toast && (
        <Toast
          message={toast.message}
          actionLabel={toast.actionLabel}
          onAction={toast.onAction}
          onDismiss={() => setToast(null)}
        />
      )}

      {/* Vault Token Unlock Prompt when VAULT_API_TOKEN is enabled on the server */}
      {authLocked && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Unlock PinVault"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!unlockToken.trim() || unlockBusy) return;
              setUnlockBusy(true);
              setUnlockError(null);
              const ok = await loginWithVaultToken(unlockToken);
              if (!ok) {
                setUnlockBusy(false);
                setUnlockError('Invalid API token. Check VAULT_API_TOKEN in .env.');
                return;
              }
              const res = await fetchServerStateResult();
              setUnlockBusy(false);
              if (res.ok && Array.isArray(res.state.pins)) {
                serverRevisionRef.current = res.state.revision ?? 0;
                skipNextSyncRef.current = true;
                setState({
                  ...EMPTY_BOOT_STATE,
                  ...res.state,
                  settings: {
                    ...EMPTY_BOOT_STATE.settings,
                    ...(res.state.settings || {}),
                  },
                  profile: {
                    ...EMPTY_BOOT_STATE.profile,
                    ...(res.state.profile || {}),
                  },
                });
                setServerLoadFailed(false);
                setAuthLocked(false);
                setUnlockToken('');
              } else {
                setUnlockError('Authenticated, but failed to load vault state.');
              }
            }}
            className="w-full max-w-[400px] rounded-[28px] border border-[#E5E5E5] bg-white p-6 shadow-[0_16px_48px_rgba(0,0,0,0.28)]"
          >
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#111111] text-white">
                <Lock className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-lg font-bold text-[#111111]">Unlock PinVault</h2>
                <p className="text-xs text-[#5F5F5F]">
                  Enter <code className="font-mono">VAULT_API_TOKEN</code> to access your server vault.
                </p>
              </div>
            </div>

            <label htmlFor="vault-unlock-token" className="sr-only">
              Vault API Token
            </label>
            <input
              id="vault-unlock-token"
              type="password"
              autoFocus
              value={unlockToken}
              onChange={(e) => {
                setUnlockToken(e.target.value);
                if (unlockError) setUnlockError(null);
              }}
              placeholder="Paste API token..."
              className="w-full rounded-2xl border border-[#CDCDCD] px-4 py-3 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
            />
            {unlockError && (
              <p role="alert" className="mt-2 text-xs font-medium text-[#B60000]">
                {unlockError}
              </p>
            )}
            <button
              type="submit"
              disabled={!unlockToken.trim() || unlockBusy}
              className="mt-4 w-full rounded-full bg-[#E60023] py-2.5 text-sm font-semibold text-white hover:bg-[#AD081B] disabled:opacity-50"
            >
              {unlockBusy ? 'Verifying...' : 'Unlock Vault'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
