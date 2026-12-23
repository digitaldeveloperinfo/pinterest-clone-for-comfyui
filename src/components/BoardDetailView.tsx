import { useState } from 'react';
import { ArrowLeft, Lock, Pencil, Share, Trash2 } from 'lucide-react';
import { MasonryGrid } from './MasonryGrid';
import { RatingFilterToggle } from './RatingFilterToggle';
import { filterPins, getRatingCounts } from '../utils/storeLogic';
import type { Board, ContentRatingFilter, GridDensity, Pin } from '../types';

interface BoardDetailViewProps {
  board: Board;
  allPins: Pin[];
  boards: Board[];
  density: GridDensity;
  showCaptions: boolean;
  showTypeBadges: boolean;
  ratingFilter: ContentRatingFilter;
  onChangeRatingFilter: (next: ContentRatingFilter) => void;
  onBack: () => void;
  onEditBoard: (board: Board) => void;
  onDeleteBoard: (board: Board) => void;
  onShareBoard: (board: Board) => void;
  onExploreIdeas: () => void;
  onOpenPin: (pinId: string) => void;
  onQuickSave: (pinId: string) => void;
  onOpenSavePicker: (pinId: string) => void;
  onCopyPrompt: (pin: Pin) => void;
  onToggleFavorite: (pinId: string) => void;
  onToggleRating: (pinId: string) => void;
  onRemoveFromBoard: (boardId: string, pinId: string) => void;
  onCopyLink: (pin: Pin) => void;
  onHidePin: (pinId: string) => void;
  onDeletePin: (pinId: string) => void;
}

export function BoardDetailView({
  board,
  allPins,
  boards,
  density,
  showCaptions,
  showTypeBadges,
  ratingFilter,
  onChangeRatingFilter,
  onBack,
  onEditBoard,
  onDeleteBoard,
  onShareBoard,
  onExploreIdeas,
  onOpenPin,
  onQuickSave,
  onOpenSavePicker,
  onCopyPrompt,
  onToggleFavorite,
  onToggleRating,
  onRemoveFromBoard,
  onCopyLink,
  onHidePin,
  onDeletePin,
}: BoardDetailViewProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const allBoardPins = board.pinIds
    .map((id) => allPins.find((p) => p.id === id))
    .filter((p): p is Pin => Boolean(p));
  const ratingCounts = getRatingCounts(allBoardPins);
  const boardPins = filterPins(allBoardPins, { rating: ratingFilter });

  return (
    <div className="mx-auto w-full max-w-[1600px] px-3 sm:px-4 md:px-6 pb-20 md:pb-12 pt-3">
      <div className="mb-4 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to profile"
          className="flex h-11 w-11 items-center justify-center rounded-full text-[#111111] hover:bg-[#F1F1F1]"
        >
          <ArrowLeft className="h-5 w-5" strokeWidth={2.2} />
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onShareBoard(board)}
            aria-label={`Share board ${board.name}`}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F1F1F1] text-[#111111] hover:bg-[#E2E2E2]"
          >
            <Share className="h-4 w-4" strokeWidth={2.2} />
          </button>
          <button
            type="button"
            onClick={() => onEditBoard(board)}
            aria-label={`Edit board ${board.name}`}
            className="flex h-10 items-center gap-1.5 rounded-full bg-[#F1F1F1] px-4 text-sm font-semibold text-[#111111] hover:bg-[#E2E2E2]"
          >
            <Pencil className="h-3.5 w-3.5" strokeWidth={2.2} />
            <span>Edit</span>
          </button>
          {confirmDelete ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setConfirmDelete(false);
                  onDeleteBoard(board);
                }}
                className="rounded-full bg-[#B60000] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#910000]"
              >
                Confirm delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-full bg-[#F1F1F1] px-3 py-2 text-xs font-semibold text-[#111111] hover:bg-[#E2E2E2]"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label={`Delete board ${board.name}`}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F1F1F1] text-[#B60000] hover:bg-[#FDECEE]"
            >
              <Trash2 className="h-4 w-4" strokeWidth={2.2} />
            </button>
          )}
        </div>
      </div>

      <header className="mx-auto mb-8 max-w-[600px] text-center">
        <div className="inline-flex items-center gap-2">
          <h1 className="text-[30px] sm:text-[36px] font-bold tracking-tight text-[#111111]">
            {board.name}
          </h1>
          {board.isSecret && (
            <Lock className="h-5 w-5 text-[#5F5F5F]" aria-label="Secret board" />
          )}
        </div>
        {board.description && (
          <p className="mt-2 text-[15px] leading-relaxed text-[#5F5F5F]">
            {board.description}
          </p>
        )}
        <p className="mt-2 text-[13px] font-medium text-[#767676] tabular-nums">
          {allBoardPins.length} {allBoardPins.length === 1 ? 'Pin' : 'Pins'}
          {board.isSecret ? ' · Secret board' : ' · Public board'}
        </p>
        {allBoardPins.length > 0 && (
          <div className="mt-4 flex justify-center">
            <RatingFilterToggle
              value={ratingFilter}
              onChange={onChangeRatingFilter}
              counts={ratingCounts}
              size="sm"
            />
          </div>
        )}
      </header>

      {allBoardPins.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-[#EFEFEF] bg-[#FAFAFA] py-20 px-4 text-center">
          <p className="text-[18px] font-bold text-[#111111]">
            There are not any Pins on this board yet
          </p>
          <p className="mt-1 max-w-sm text-sm text-[#5F5F5F]">
            Browse the home feed and click Save to collect inspiration inside {board.name}.
          </p>
          <button
            type="button"
            onClick={onExploreIdeas}
            className="mt-5 rounded-full bg-[#E60023] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#AD081B]"
          >
            Find ideas
          </button>
        </div>
      ) : boardPins.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-[#EFEFEF] bg-[#FAFAFA] py-16 px-4 text-center">
          <p className="text-[18px] font-bold text-[#111111]">
            No {ratingFilter.toUpperCase()} items on this board
          </p>
          <p className="mt-1 max-w-sm text-sm text-[#5F5F5F]">
            All {allBoardPins.length} item{allBoardPins.length === 1 ? '' : 's'} here belong to the other filter.
          </p>
          <button
            type="button"
            onClick={() => onChangeRatingFilter(ratingFilter === 'sfw' ? 'nsfw' : 'sfw')}
            className="mt-5 rounded-full bg-[#111111] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#333333]"
          >
            Switch to {ratingFilter === 'sfw' ? 'NSFW' : 'SFW'}
          </button>
        </div>
      ) : (
        <MasonryGrid
          pins={boardPins}
          boards={boards}
          density={density}
          showCaptions={showCaptions}
          showTypeBadges={showTypeBadges}
          boardContextId={board.id}
          onOpenPin={onOpenPin}
          onQuickSave={onQuickSave}
          onOpenSavePicker={onOpenSavePicker}
          onCopyPrompt={onCopyPrompt}
          onToggleFavorite={onToggleFavorite}
          onToggleRating={onToggleRating}
          onRemoveFromBoard={onRemoveFromBoard}
          onCopyLink={onCopyLink}
          onHidePin={onHidePin}
          onDeletePin={onDeletePin}
        />
      )}
    </div>
  );
}
