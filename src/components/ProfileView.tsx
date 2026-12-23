import { useEffect, useRef, useState } from 'react';
import {
  FolderPlus,
  Plus,
  PlusSquare,
  SlidersHorizontal,
} from 'lucide-react';
import { BoardCard } from './BoardCard';
import { MasonryGrid } from './MasonryGrid';
import { RatingFilterToggle } from './RatingFilterToggle';
import {
  filterPins,
  formatCount,
  getAllSavedPinIds,
  getRatingCounts,
} from '../utils/storeLogic';
import type { Board, ContentRatingFilter, GridDensity, Pin, UserProfile } from '../types';

interface ProfileViewProps {
  profile: UserProfile;
  pins: Pin[];
  boards: Board[];
  density: GridDensity;
  showCaptions: boolean;
  showTypeBadges: boolean;
  ratingFilter: ContentRatingFilter;
  onChangeRatingFilter: (next: ContentRatingFilter) => void;
  initialTab?: 'saved' | 'created';
  onEditProfile: () => void;
  onShareProfile: () => void;
  onOpenBoard: (boardId: string) => void;
  onCreateBoard: () => void;
  onEditBoard: (board: Board) => void;
  onOpenCreatePin: () => void;
  onOpenPin: (pinId: string) => void;
  onQuickSave: (pinId: string) => void;
  onOpenSavePicker: (pinId: string) => void;
  onCopyPrompt: (pin: Pin) => void;
  onToggleFavorite: (pinId: string) => void;
  onToggleRating: (pinId: string) => void;
  onCopyLink: (pin: Pin) => void;
  onHidePin: (pinId: string) => void;
  onDeletePin: (pinId: string) => void;
}

export function ProfileView({
  profile,
  pins,
  boards,
  density,
  showCaptions,
  showTypeBadges,
  ratingFilter,
  onChangeRatingFilter,
  initialTab = 'saved',
  onEditProfile,
  onShareProfile,
  onOpenBoard,
  onCreateBoard,
  onEditBoard,
  onOpenCreatePin,
  onOpenPin,
  onQuickSave,
  onOpenSavePicker,
  onCopyPrompt,
  onToggleFavorite,
  onToggleRating,
  onCopyLink,
  onHidePin,
  onDeletePin,
}: ProfileViewProps) {
  const [activeTab, setActiveTab] = useState<'saved' | 'created'>(initialTab);
  const [boardSort, setBoardSort] = useState<'recent' | 'alpha'>('recent');
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const createRef = useRef<HTMLDivElement>(null);
  const sortRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (createRef.current && !createRef.current.contains(target)) {
        setCreateMenuOpen(false);
      }
      if (sortRef.current && !sortRef.current.contains(target)) {
        setSortMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const ratingCounts = getRatingCounts(pins);
  const scopedPins = filterPins(pins, { rating: ratingFilter });
  const createdPins = scopedPins.filter((p) => p.isUserCreated);
  const savedPinIds = getAllSavedPinIds(boards);
  const savedPins = savedPinIds
    .map((id) => scopedPins.find((p) => p.id === id))
    .filter((p): p is Pin => Boolean(p));

  const sortedBoards = [...boards].sort((a, b) => {
    if (boardSort === 'alpha') {
      return a.name.localeCompare(b.name);
    }
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  return (
    <div className="mx-auto w-full max-w-[1600px] px-3 sm:px-4 md:px-6 pb-20 md:pb-12 pt-6">
      {/* Centered Pinterest Profile Header */}
      <header className="mx-auto flex max-w-[540px] flex-col items-center text-center">
        <div
          className="flex h-[112px] w-[112px] items-center justify-center rounded-full text-[38px] font-bold text-white"
          style={{ backgroundColor: profile.avatarBg }}
          aria-hidden="true"
        >
          {profile.avatarInitials}
        </div>

        <h1 className="mt-4 text-[32px] sm:text-[36px] font-bold tracking-tight text-[#111111]">
          {profile.name}
        </h1>

        <p className="mt-1 text-[14px] text-[#5F5F5F]">@{profile.username}</p>

        {profile.bio && (
          <p className="mt-2.5 max-w-[46ch] text-[14px] leading-relaxed text-[#333333]">
            {profile.bio}
          </p>
        )}

        <div className="mt-2.5 flex items-center gap-2 text-[14px] text-[#111111] tabular-nums">
          <span>
            <strong className="font-semibold">{formatCount(profile.followers)}</strong> followers
          </span>
          <span aria-hidden="true" className="text-[#767676]">·</span>
          <span>
            <strong className="font-semibold">{formatCount(profile.following)}</strong> following
          </span>
        </div>

        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={onShareProfile}
            className="rounded-full bg-[#E9E9E9] px-4 py-2.5 text-[14px] font-semibold text-[#111111] transition-colors hover:bg-[#DADADA]"
          >
            Share
          </button>
          <button
            type="button"
            onClick={onEditProfile}
            className="rounded-full bg-[#E9E9E9] px-4 py-2.5 text-[14px] font-semibold text-[#111111] transition-colors hover:bg-[#DADADA]"
          >
            Edit profile
          </button>
        </div>
      </header>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Profile sections"
        className="mt-8 mb-6 flex items-center justify-center gap-6"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'created'}
          onClick={() => setActiveTab('created')}
          className={`relative pb-2 text-[15px] font-semibold transition-colors ${
            activeTab === 'created'
              ? 'text-[#111111]'
              : 'text-[#5F5F5F] hover:text-[#111111]'
          }`}
        >
          Created
          {activeTab === 'created' && (
            <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-[#111111]" />
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'saved'}
          onClick={() => setActiveTab('saved')}
          className={`relative pb-2 text-[15px] font-semibold transition-colors ${
            activeTab === 'saved'
              ? 'text-[#111111]'
              : 'text-[#5F5F5F] hover:text-[#111111]'
          }`}
        >
          Saved
          {activeTab === 'saved' && (
            <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-[#111111]" />
          )}
        </button>
      </div>

      <div className="mb-5 flex justify-center">
        <RatingFilterToggle
          value={ratingFilter}
          onChange={onChangeRatingFilter}
          counts={ratingCounts}
          size="sm"
        />
      </div>

      {/* Saved Tab */}
      {activeTab === 'saved' && (
        <div>
          <div className="mb-5 flex items-center justify-between gap-2">
            <div ref={sortRef} className="relative">
              <button
                type="button"
                aria-label="Sort boards"
                aria-expanded={sortMenuOpen}
                onClick={() => setSortMenuOpen((prev) => !prev)}
                className="flex h-10 items-center gap-2 rounded-full px-3 text-sm font-semibold text-[#111111] hover:bg-[#F1F1F1]"
              >
                <SlidersHorizontal className="h-4 w-4" strokeWidth={2.2} />
                <span>{boardSort === 'recent' ? 'Last saved' : 'A to Z'}</span>
              </button>
              {sortMenuOpen && (
                <div className="absolute left-0 top-11 z-40 w-44 rounded-2xl border border-[#E5E5E5] bg-white p-1.5 shadow-[0_8px_28px_rgba(0,0,0,0.12)]">
                  <button
                    type="button"
                    onClick={() => {
                      setBoardSort('recent');
                      setSortMenuOpen(false);
                    }}
                    className={`w-full rounded-xl px-3 py-2 text-left text-sm font-medium ${
                      boardSort === 'recent' ? 'bg-[#F1F1F1] text-[#111111]' : 'text-[#5F5F5F] hover:bg-[#F7F7F7]'
                    }`}
                  >
                    Last saved
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBoardSort('alpha');
                      setSortMenuOpen(false);
                    }}
                    className={`w-full rounded-xl px-3 py-2 text-left text-sm font-medium ${
                      boardSort === 'alpha' ? 'bg-[#F1F1F1] text-[#111111]' : 'text-[#5F5F5F] hover:bg-[#F7F7F7]'
                    }`}
                  >
                    A to Z
                  </button>
                </div>
              )}
            </div>

            <div ref={createRef} className="relative">
              <button
                type="button"
                aria-label="Create pin or board"
                aria-expanded={createMenuOpen}
                onClick={() => setCreateMenuOpen((prev) => !prev)}
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#111111] transition-colors hover:bg-[#F1F1F1]"
              >
                <Plus className="h-6 w-6" strokeWidth={2.2} />
              </button>

              {createMenuOpen && (
                <div className="absolute right-0 top-11 z-40 w-48 rounded-2xl border border-[#E5E5E5] bg-white p-1.5 shadow-[0_8px_28px_rgba(0,0,0,0.12)]">
                  <p className="px-3 py-1.5 text-xs font-medium text-[#767676]">Create</p>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenCreatePin();
                      setCreateMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-semibold text-[#111111] hover:bg-[#F1F1F1]"
                  >
                    <PlusSquare className="h-4 w-4 text-[#5F5F5F]" />
                    <span>Pin</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onCreateBoard();
                      setCreateMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-semibold text-[#111111] hover:bg-[#F1F1F1]"
                  >
                    <FolderPlus className="h-4 w-4 text-[#5F5F5F]" />
                    <span>Board</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {sortedBoards.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-[#EFEFEF] bg-[#FAFAFA] py-16 px-4 text-center">
              <p className="text-[18px] font-bold text-[#111111]">No boards yet</p>
              <p className="mt-1 max-w-sm text-sm text-[#5F5F5F]">
                Organize saved inspiration into themed boards.
              </p>
              <button
                type="button"
                onClick={onCreateBoard}
                className="mt-5 rounded-full bg-[#E60023] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#AD081B]"
              >
                Create board
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {sortedBoards.map((board) => (
                <BoardCard
                  key={board.id}
                  board={board}
                  pins={scopedPins}
                  onOpenBoard={onOpenBoard}
                  onEditBoard={onEditBoard}
                />
              ))}
            </div>
          )}

          {savedPins.length > 0 && (
            <section className="mt-12" aria-label="All saved pins">
              <h2 className="mb-4 text-[18px] font-bold text-[#111111] tabular-nums">
                All saved pins ({savedPins.length})
              </h2>
              <MasonryGrid
                pins={savedPins}
                boards={boards}
                density={density}
                showCaptions={showCaptions}
                showTypeBadges={showTypeBadges}
                onOpenPin={onOpenPin}
                onQuickSave={onQuickSave}
                onOpenSavePicker={onOpenSavePicker}
                onCopyPrompt={onCopyPrompt}
                onToggleFavorite={onToggleFavorite}
                onToggleRating={onToggleRating}
                onCopyLink={onCopyLink}
                onHidePin={onHidePin}
                onDeletePin={onDeletePin}
              />
            </section>
          )}
        </div>
      )}

      {/* Created Tab */}
      {activeTab === 'created' && (
        <div>
          {createdPins.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-[#EFEFEF] bg-[#FAFAFA] py-16 px-4 text-center">
              <p className="text-[18px] font-bold text-[#111111]">Nothing to show yet</p>
              <p className="mt-1 max-w-sm text-sm text-[#5F5F5F]">
                Pins you create will live here so you can revisit and organize them anytime.
              </p>
              <button
                type="button"
                onClick={onOpenCreatePin}
                className="mt-5 rounded-full bg-[#E60023] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#AD081B]"
              >
                Create Pin
              </button>
            </div>
          ) : (
            <MasonryGrid
              pins={createdPins}
              boards={boards}
              density={density}
              showCaptions={showCaptions}
              showTypeBadges={showTypeBadges}
              onOpenPin={onOpenPin}
              onQuickSave={onQuickSave}
              onOpenSavePicker={onOpenSavePicker}
              onCopyPrompt={onCopyPrompt}
              onToggleFavorite={onToggleFavorite}
              onToggleRating={onToggleRating}
              onCopyLink={onCopyLink}
              onHidePin={onHidePin}
              onDeletePin={onDeletePin}
            />
          )}
        </div>
      )}
    </div>
  );
}
