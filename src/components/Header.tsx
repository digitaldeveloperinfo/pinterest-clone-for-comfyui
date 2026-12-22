import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  Download,
  FolderPlus,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { PinterestLogo } from './PinterestLogo';
import { ArtworkCard } from './ArtworkCard';
import type { AppView, Pin, PinCategory, UserProfile } from '../types';

const QUICK_SEARCH_TIPS = [
  'flux',
  'sdxl',
  'dpmpp_2m_sde',
  'pixiv',
  'pinterest',
  'golden hour',
];

interface HeaderProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSearchSubmit: (q: string) => void;
  onSelectCategory: (cat: PinCategory) => void;
  recentSearches: string[];
  onClearRecentSearch: (q: string) => void;
  pins: Pin[];
  profile: UserProfile;
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenPin: (pinId: string) => void;
  onCreateBoard: () => void;
  onOpenSettings: () => void;
  onExportVault: () => void;
  onResetDemo: () => void;
}

export function Header({
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  recentSearches,
  onClearRecentSearch,
  pins,
  profile,
  activeView,
  onNavigate,
  onOpenPin,
  onCreateBoard,
  onOpenSettings,
  onExportVault,
  onResetDemo,
}: HeaderProps) {
  const [searchFocused, setSearchFocused] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement>(null);
  const accountWrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (searchWrapRef.current && !searchWrapRef.current.contains(target)) {
        setSearchFocused(false);
      }
      if (accountWrapRef.current && !accountWrapRef.current.contains(target)) {
        setAccountMenuOpen(false);
        setConfirmReset(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchFocused(false);
        setAccountMenuOpen(false);
        setConfirmReset(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const quickMatches = searchQuery.trim()
    ? pins
        .filter((pin) => {
          const q = searchQuery.trim().toLowerCase();
          return (
            pin.title.toLowerCase().includes(q) ||
            (pin.positivePrompt || '').toLowerCase().includes(q) ||
            (pin.comfy?.model || '').toLowerCase().includes(q) ||
            (pin.comfy?.seed || '').toLowerCase().includes(q) ||
            (pin.reference?.platform || '').toLowerCase().includes(q) ||
            pin.tags.some((t) => t.toLowerCase().includes(q))
          );
        })
        .slice(0, 5)
    : [];

  return (
    <header className="sticky top-0 z-30 flex h-[64px] md:h-[76px] items-center gap-2 md:gap-3 bg-white/95 backdrop-blur-sm px-3 md:px-5">
      <button
        type="button"
        onClick={() => onNavigate('home')}
        aria-label="PinVault Home"
        className="md:hidden flex h-10 w-10 shrink-0 items-center justify-center rounded-xl hover:bg-[#F1F1F1]"
      >
        <PinterestLogo size={26} />
      </button>

      {/* Search Bar */}
      <div ref={searchWrapRef} className="relative flex-1 min-w-0">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSearchSubmit(searchQuery);
            setSearchFocused(false);
            inputRef.current?.blur();
          }}
          className={`flex h-10 md:h-12 w-full items-center gap-2.5 rounded-full bg-[#F1F1F1] px-3.5 md:px-4 transition-colors ${
            searchFocused ? 'ring-2 ring-[#4A90E2]/70 bg-[#EAEAEA]' : 'hover:bg-[#E9E9E9]'
          }`}
        >
          <Search
            className="h-[18px] w-[18px] shrink-0 text-[#5F5F5F]"
            strokeWidth={2.2}
            aria-hidden="true"
          />
          <label htmlFor="global-search" className="sr-only">
            Search prompts, models, LoRAs, seeds, tags
          </label>
          <input
            ref={inputRef}
            id="global-search"
            type="text"
            value={searchQuery}
            onFocus={() => setSearchFocused(true)}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search prompts, models, LoRAs, seeds, tags..."
            className="w-full min-w-0 bg-transparent text-[14px] md:text-[15px] text-[#111111] placeholder:text-[#767676] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                onSearchChange('');
                inputRef.current?.focus();
              }}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#5F5F5F] hover:bg-[#DCDCDC] hover:text-[#111111]"
            >
              <X className="h-4 w-4" strokeWidth={2.4} />
            </button>
          )}
        </form>

        {/* Search Autocomplete Dropdown */}
        {searchFocused && (
          <div className="absolute inset-x-0 top-12 md:top-14 z-50 max-h-[75vh] overflow-y-auto rounded-2xl border border-[#E5E5E5] bg-white p-4 shadow-[0_8px_28px_rgba(0,0,0,0.12)]">
            {quickMatches.length > 0 && (
              <div className="mb-4">
                <p className="mb-2 text-xs font-semibold text-[#5F5F5F]">Quick matches</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {quickMatches.map((pin) => (
                    <button
                      key={pin.id}
                      type="button"
                      onClick={() => {
                        onOpenPin(pin.id);
                        setSearchFocused(false);
                      }}
                      className="flex items-center gap-3 rounded-xl p-1.5 text-left transition-colors hover:bg-[#F1F1F1]"
                    >
                      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg">
                        <ArtworkCard pin={pin} />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#111111]">{pin.title}</p>
                        <p className="truncate text-xs text-[#767676]">
                          {pin.type === 'comfyui'
                            ? pin.comfy?.model || 'ComfyUI'
                            : `Ref · ${pin.reference?.platform || 'Other'}`}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {recentSearches.length > 0 && (
              <div className="mb-4">
                <p className="mb-2 text-xs font-semibold text-[#5F5F5F]">Recent searches</p>
                <div className="flex flex-wrap gap-2">
                  {recentSearches.map((term) => (
                    <div
                      key={term}
                      className="flex items-center gap-1 rounded-full bg-[#F1F1F1] pl-3 pr-1.5 py-1.5 text-[13px] font-medium text-[#111111] hover:bg-[#E9E9E9]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSearchSubmit(term);
                          setSearchFocused(false);
                        }}
                        className="flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Clock className="h-3.5 w-3.5 text-[#5F5F5F]" />
                        <span>{term}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove recent search ${term}`}
                        onClick={() => onClearRecentSearch(term)}
                        className="flex h-5 w-5 items-center justify-center rounded-full text-[#5F5F5F] hover:bg-[#DCDCDC] hover:text-[#111111]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <p className="mb-2 text-xs font-semibold text-[#5F5F5F]">
                Try searching by model, sampler, platform, or mood
              </p>
              <div className="flex flex-wrap gap-2">
                {QUICK_SEARCH_TIPS.map((tip) => (
                  <button
                    key={tip}
                    type="button"
                    onClick={() => {
                      onSearchSubmit(tip);
                      setSearchFocused(false);
                    }}
                    className="flex items-center gap-1.5 rounded-xl bg-[#F7F7F7] px-3 py-2 text-[13px] font-medium text-[#111111] transition-colors hover:bg-[#E9E9E9]"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#5F5F5F]" />
                    <span>{tip}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Primary Add Button (Desktop) */}
      <button
        type="button"
        onClick={() => onNavigate('create')}
        className="hidden sm:inline-flex h-10 md:h-11 shrink-0 items-center gap-1.5 rounded-full bg-[#111111] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#2E2E2E]"
      >
        <Plus className="h-4 w-4" strokeWidth={2.5} />
        <span>Add Image</span>
      </button>

      {/* Account / Vault Menu */}
      <div ref={accountWrapRef} className="relative hidden md:flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => onNavigate('profile')}
          aria-label={`Vault Boards: ${profile.name}`}
          className={`flex h-10 w-10 items-center justify-center rounded-full transition-shadow ${
            activeView === 'profile' ? 'ring-2 ring-[#111111] ring-offset-2' : 'hover:opacity-90'
          }`}
        >
          <span
            className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white"
            style={{ backgroundColor: profile.avatarBg }}
          >
            {profile.avatarInitials}
          </span>
        </button>

        <button
          type="button"
          aria-label="Vault menu"
          aria-expanded={accountMenuOpen}
          onClick={() => {
            setAccountMenuOpen((prev) => !prev);
            setConfirmReset(false);
          }}
          className="flex h-7 w-7 items-center justify-center rounded-full text-[#5F5F5F] transition-colors hover:bg-[#F1F1F1] hover:text-[#111111]"
        >
          <ChevronDown className="h-4 w-4" strokeWidth={2.5} />
        </button>

        {accountMenuOpen && (
          <div className="absolute right-0 top-12 z-50 w-64 rounded-2xl border border-[#E5E5E5] bg-white p-2 shadow-[0_8px_28px_rgba(0,0,0,0.12)]">
            <button
              type="button"
              onClick={() => {
                onNavigate('profile');
                setAccountMenuOpen(false);
              }}
              className="flex w-full items-center gap-3 rounded-xl p-2.5 text-left transition-colors hover:bg-[#F1F1F1]"
            >
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                style={{ backgroundColor: profile.avatarBg }}
              >
                {profile.avatarInitials}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#111111]">{profile.name}</p>
                <p className="truncate text-xs text-[#767676]">{pins.length} saved items</p>
              </div>
            </button>

            <div className="my-1.5 h-px bg-[#EFEFEF]" />

            <button
              type="button"
              onClick={() => {
                onNavigate('profile');
                setAccountMenuOpen(false);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-[#111111] hover:bg-[#F1F1F1]"
            >
              <User className="h-4 w-4 text-[#5F5F5F]" />
              <span>Boards &amp; saved</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onCreateBoard();
                setAccountMenuOpen(false);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-[#111111] hover:bg-[#F1F1F1]"
            >
              <FolderPlus className="h-4 w-4 text-[#5F5F5F]" />
              <span>Create board</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onExportVault();
                setAccountMenuOpen(false);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-[#111111] hover:bg-[#F1F1F1]"
            >
              <Download className="h-4 w-4 text-[#5F5F5F]" />
              <span>Export backup (.json)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenSettings();
                setAccountMenuOpen(false);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-[#111111] hover:bg-[#F1F1F1]"
            >
              <Settings className="h-4 w-4 text-[#5F5F5F]" />
              <span>Settings &amp; backup</span>
            </button>
            <div className="my-1.5 h-px bg-[#EFEFEF]" />
            {confirmReset ? (
              <div className="space-y-1.5 rounded-xl bg-[#FDECEE] p-2">
                <p className="text-[11px] font-semibold text-[#B60000]">
                  Replace vault with samples &amp; delete uploaded media?
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onResetDemo();
                      setConfirmReset(false);
                      setAccountMenuOpen(false);
                    }}
                    className="flex-1 rounded-lg bg-[#B60000] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#910000]"
                  >
                    Confirm reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-[#111111]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-[#5F5F5F] hover:bg-[#FDECEE] hover:text-[#B60000]"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Restore sample vault</span>
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
