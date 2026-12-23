import { Lock, Pencil } from 'lucide-react';
import { ArtworkCard } from './ArtworkCard';
import type { Board, Pin } from '../types';

interface BoardCardProps {
  board: Board;
  pins: Pin[];
  onOpenBoard: (boardId: string) => void;
  onEditBoard: (board: Board) => void;
}

export function BoardCard({ board, pins, onOpenBoard, onEditBoard }: BoardCardProps) {
  const boardPins = board.pinIds
    .map((id) => pins.find((p) => p.id === id))
    .filter((p): p is Pin => Boolean(p));

  const p1 = boardPins[0];
  const p2 = boardPins[1];
  const p3 = boardPins[2];

  return (
    <article className="group/board relative flex flex-col">
      <div className="relative overflow-hidden rounded-[16px] bg-[#F1F1F1]">
        <button
          type="button"
          onClick={() => onOpenBoard(board.id)}
          aria-label={`Open board: ${board.name}`}
          className="grid h-[168px] w-full grid-cols-[1.4fr_1fr] grid-rows-2 gap-[2px] bg-white text-left"
        >
          <div className="row-span-2 h-full w-full overflow-hidden bg-[#EFEFEF]">
            {p1 ? (
              <ArtworkCard pin={p1} fill priority />
            ) : (
              <div className="h-full w-full bg-[#EAEAEA]" />
            )}
          </div>
          <div className="h-full w-full overflow-hidden bg-[#EFEFEF]">
            {p2 ? (
              <ArtworkCard pin={p2} fill priority />
            ) : (
              <div className="h-full w-full bg-[#E5E5E5]" />
            )}
          </div>
          <div className="h-full w-full overflow-hidden bg-[#EFEFEF]">
            {p3 ? (
              <ArtworkCard pin={p3} fill priority />
            ) : (
              <div className="h-full w-full bg-[#DEDEDE]" />
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEditBoard(board);
          }}
          aria-label={`Edit board ${board.name}`}
          className="absolute bottom-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#111111] shadow-sm opacity-100 md:opacity-0 transition-opacity duration-150 hover:bg-[#F1F1F1] md:group-hover/board:opacity-100 md:group-focus-within/board:opacity-100"
        >
          <Pencil className="h-3.5 w-3.5" strokeWidth={2.2} />
        </button>
      </div>

      <div className="mt-2 px-0.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenBoard(board.id)}
            className="truncate text-[16px] font-bold text-[#111111] hover:underline"
          >
            {board.name}
          </button>
          {board.isSecret && (
            <Lock className="h-3.5 w-3.5 shrink-0 text-[#5F5F5F]" aria-label="Secret board" />
          )}
        </div>
        <p className="text-[12px] text-[#5F5F5F] tabular-nums">
          {boardPins.length} {boardPins.length === 1 ? 'Pin' : 'Pins'}
          {boardPins.length === 0 && board.pinIds.length > 0
            ? ` (${board.pinIds.length} filtered)`
            : ''}
        </p>
      </div>
    </article>
  );
}
