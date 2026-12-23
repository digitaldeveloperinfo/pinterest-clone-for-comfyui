import { useEffect, useMemo, useRef, useState } from 'react';
import {
  distributePinsIntoColumns,
  getMasonryColumnCount,
} from '../utils/storeLogic';
import { PinCard } from './PinCard';
import type { Board, GridDensity, Pin } from '../types';

interface MasonryGridProps {
  pins: Pin[];
  boards: Board[];
  density?: GridDensity;
  showCaptions?: boolean;
  showTypeBadges?: boolean;
  boardContextId?: string;
  onOpenPin: (pinId: string) => void;
  onQuickSave: (pinId: string) => void;
  onOpenSavePicker: (pinId: string) => void;
  onCopyPrompt?: (pin: Pin) => void;
  onToggleFavorite?: (pinId: string) => void;
  onToggleRating?: (pinId: string) => void;
  onRemoveFromBoard?: (boardId: string, pinId: string) => void;
  onCopyLink: (pin: Pin) => void;
  onHidePin: (pinId: string) => void;
  onDeletePin?: (pinId: string) => void;
}

export function MasonryGrid({
  pins,
  boards,
  density = 'comfortable',
  showCaptions = true,
  showTypeBadges = true,
  boardContextId,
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
}: MasonryGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(300, window.innerWidth - 104) : 1280
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const measured = el.getBoundingClientRect().width;
      if (measured > 0) setContainerWidth(measured);
    };

    updateWidth();

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setContainerWidth(entry.contentRect.width);
        }
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const baseCols = getMasonryColumnCount(containerWidth);
  const columnCount =
    density === 'compact' && containerWidth >= 768
      ? Math.min(7, baseCols + 1)
      : baseCols;

  const columns = useMemo(
    () =>
      distributePinsIntoColumns(
        pins,
        columnCount,
        showCaptions ? 0.24 : 0.08
      ),
    [pins, columnCount, showCaptions]
  );

  const gapClass =
    containerWidth < 560
      ? 'gap-3'
      : density === 'compact'
        ? 'gap-3'
        : 'gap-4';

  const rowGapClass =
    containerWidth < 560
      ? 'gap-4'
      : density === 'compact'
        ? 'gap-4'
        : 'gap-5';

  return (
    <div
      ref={containerRef}
      className={`flex w-full items-start ${gapClass}`}
      data-testid="masonry-grid"
      data-columns={columnCount}
    >
      {columns.map((colPins, colIdx) => (
        <div
          key={colIdx}
          className={`flex min-w-0 flex-1 flex-col ${rowGapClass}`}
        >
          {colPins.map((pin, idx) => (
            <PinCard
              key={pin.id}
              pin={pin}
              boards={boards}
              showCaption={showCaptions}
              showTypeBadge={showTypeBadges}
              priority={idx === 0}
              boardContextId={boardContextId}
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
          ))}
        </div>
      ))}
    </div>
  );
}
