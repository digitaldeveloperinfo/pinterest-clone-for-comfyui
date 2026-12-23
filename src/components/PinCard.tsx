import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Cpu,
  EyeOff,
  FolderPlus,
  Heart,
  Layers,
  MoreHorizontal,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ArtworkCard } from './ArtworkCard';
import { getPinImages, getPinRating } from '../utils/storeLogic';
import type { Board, Pin } from '../types';

interface PinCardProps {
  pin: Pin;
  boards: Board[];
  showCaption?: boolean;
  showTypeBadge?: boolean;
  priority?: boolean;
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

export function PinCard({
  pin,
  boards,
  showCaption = true,
  showTypeBadge = true,
  priority = false,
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
}: PinCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const savedBoards = boards.filter((b) => b.pinIds.includes(pin.id));
  const isSaved = savedBoards.length > 0;
  const primarySavedBoard = savedBoards[0];

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  const handleQuickCopyPrompt = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!pin.positivePrompt) return;
    if (onCopyPrompt) {
      onCopyPrompt(pin);
    } else {
      navigator.clipboard?.writeText(pin.positivePrompt).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const subtitleText =
    pin.type === 'comfyui'
      ? pin.comfy?.model?.replace(/\.(safetensors|ckpt|pth)$/i, '') || 'ComfyUI'
      : [pin.reference?.platform || 'Reference', pin.reference?.aiTool].filter(Boolean).join(' · ');

  const pageCount = getPinImages(pin).length;
  const isNsfw = getPinRating(pin) === 'nsfw';

  return (
    <article
      className={`group/pin relative flex flex-col ${menuOpen ? 'z-30' : 'z-0'}`}
      data-testid="pin-card"
    >
      <div className="relative w-full overflow-hidden rounded-[16px] bg-[#F1F1F1]">
        {/* Primary clickable surface for opening pin detail */}
        <button
          type="button"
          onClick={() => onOpenPin(pin.id)}
          aria-label={`Open: ${pin.title}`}
          className="block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px]"
        >
          <ArtworkCard pin={pin} priority={priority} />
        </button>

        {/* Subtle resting type & content rating badges */}
        {(showTypeBadge || isNsfw) && (
          <div className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1.5 transition-opacity duration-150 group-hover/pin:opacity-0">
            {showTypeBadge && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide backdrop-blur-sm ${
                  pin.type === 'comfyui'
                    ? 'bg-[#111111]/75 text-white'
                    : 'bg-white/90 text-[#111111] shadow-sm'
                }`}
              >
                {pin.type === 'comfyui' ? (
                  <>
                    <Cpu className="h-2.5 w-2.5" strokeWidth={2.4} />
                    <span>ComfyUI</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-2.5 w-2.5 text-[#E60023]" strokeWidth={2.4} />
                    <span>{pin.reference?.platform || 'Ref'}</span>
                  </>
                )}
              </span>
            )}
            {isNsfw && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#E60023]/90 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white shadow-sm backdrop-blur-sm">
                <ShieldAlert className="h-2.5 w-2.5" strokeWidth={2.4} />
                <span>NSFW</span>
              </span>
            )}
          </div>
        )}

        {/* Pixiv-style multi-image page count badge */}
        {pageCount > 1 && (
          <div className="pointer-events-none absolute right-2.5 top-2.5 transition-opacity duration-150 group-hover/pin:opacity-0">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#111111]/75 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm tabular-nums">
              <Layers className="h-2.5 w-2.5" strokeWidth={2.4} />
              <span>{pageCount}</span>
            </span>
          </div>
        )}

        {/* Desktop hover overlay scrim + controls */}
        <div
          className={`pointer-events-none hidden sm:flex absolute inset-0 flex-col justify-between p-3 transition-opacity duration-150 ${
            menuOpen
              ? 'opacity-100 bg-black/30'
              : 'opacity-0 bg-black/0 group-hover/pin:opacity-100 group-hover/pin:bg-black/30 group-focus-within/pin:opacity-100'
          }`}
        >
          <div className="pointer-events-auto flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenSavePicker(pin.id);
              }}
              aria-label={`Choose board for ${pin.title}`}
              className="flex max-w-[128px] items-center gap-1 rounded-full bg-black/55 px-2.5 py-1.5 text-[12px] font-semibold text-white backdrop-blur-[2px] transition-colors hover:bg-black/75"
            >
              <span className="truncate">
                {primarySavedBoard ? primarySavedBoard.name : 'Board'}
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickSave(pin.id);
              }}
              aria-label={isSaved ? `Unsave ${pin.title}` : `Save ${pin.title}`}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-semibold text-white transition-colors duration-150 ${
                isSaved
                  ? 'bg-[#111111] hover:bg-[#333333]'
                  : 'bg-[#E60023] hover:bg-[#AD081B]'
              }`}
            >
              {isSaved ? 'Saved' : 'Save'}
            </button>
          </div>

          <div className="pointer-events-auto flex items-center justify-between gap-2">
            {pin.positivePrompt ? (
              <button
                type="button"
                onClick={handleQuickCopyPrompt}
                aria-label={`Copy prompt for ${pin.title}`}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-[12px] font-semibold text-[#111111] shadow-sm transition-colors hover:bg-white"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" strokeWidth={2.5} />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" strokeWidth={2.2} />
                    <span>Copy prompt</span>
                  </>
                )}
              </button>
            ) : (
              <span />
            )}

            {onToggleFavorite && (
              <button
                type="button"
                aria-label={pin.isLiked ? `Unfavorite ${pin.title}` : `Favorite ${pin.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite(pin.id);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-[#111111] shadow-sm transition-colors hover:bg-white"
              >
                <Heart
                  className={`h-4 w-4 ${pin.isLiked ? 'fill-[#E60023] text-[#E60023]' : 'text-[#111111]'}`}
                  strokeWidth={2.2}
                />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Caption & contextual actions row below image */}
      <div className="mt-1.5 flex items-start justify-between gap-1 px-0.5">
        {showCaption ? (
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onOpenPin(pin.id)}
              className="block w-full truncate text-left text-[13px] font-semibold leading-snug text-[#111111] hover:underline"
            >
              {pin.title}
            </button>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#6B6B6B]">
              <span className="truncate font-medium">{subtitleText}</span>
              {pin.type === 'comfyui' && pin.comfy?.steps && (
                <span className="shrink-0 tabular-nums text-[#8A8A8A]">
                  · {pin.comfy.steps}st
                </span>
              )}
            </div>
          </div>
        ) : (
          <span className="flex-1" />
        )}

        <div ref={menuRef} className="relative shrink-0">
          <button
            type="button"
            aria-label={`More actions for ${pin.title}`}
            aria-expanded={menuOpen}
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((prev) => !prev);
            }}
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#5F5F5F] transition-colors hover:bg-[#E9E9E9] hover:text-[#111111]"
          >
            <MoreHorizontal className="h-4 w-4" strokeWidth={2.2} />
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-8 z-50 w-52 rounded-2xl border border-[#E5E5E5] bg-white p-1.5 shadow-[0_8px_28px_rgba(0,0,0,0.14)]">
              {pin.positivePrompt && (
                <button
                  type="button"
                  onClick={(e) => {
                    handleQuickCopyPrompt(e);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#111111] hover:bg-[#F1F1F1]"
                >
                  <Copy className="h-4 w-4 text-[#5F5F5F]" />
                  <span>Copy positive prompt</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onOpenSavePicker(pin.id);
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#111111] hover:bg-[#F1F1F1]"
              >
                <FolderPlus className="h-4 w-4 text-[#5F5F5F]" />
                <span>{isSaved ? 'Manage boards' : 'Save to board'}</span>
              </button>
              {onToggleRating && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleRating(pin.id);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#111111] hover:bg-[#F1F1F1]"
                >
                  {isNsfw ? (
                    <>
                      <ShieldCheck className="h-4 w-4 text-emerald-600" />
                      <span>Mark as SFW</span>
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-4 w-4 text-[#E60023]" />
                      <span>Mark as NSFW</span>
                    </>
                  )}
                </button>
              )}
              {boardContextId && onRemoveFromBoard && (
                <button
                  type="button"
                  onClick={() => {
                    onRemoveFromBoard(boardContextId, pin.id);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#B60000] hover:bg-[#FDECEE]"
                >
                  <EyeOff className="h-4 w-4" />
                  <span>Remove from board</span>
                </button>
              )}
              {onDeletePin && (
                <button
                  type="button"
                  onClick={() => {
                    onDeletePin(pin.id);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#B60000] hover:bg-[#FDECEE]"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete from vault</span>
                </button>
              )}
              {!onDeletePin && (
                <button
                  type="button"
                  onClick={() => {
                    onCopyLink(pin);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#5F5F5F] hover:bg-[#F1F1F1]"
                >
                  <EyeOff className="h-4 w-4" />
                  <span>Copy reference link</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onHidePin(pin.id);
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#5F5F5F] hover:bg-[#F1F1F1] hover:text-[#111111]"
              >
                <EyeOff className="h-4 w-4" />
                <span>Hide from feed</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
