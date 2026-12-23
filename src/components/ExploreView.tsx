import { Cpu, Globe, Hash, Heart, Layers, Sparkles } from 'lucide-react';
import { ArtworkCard } from './ArtworkCard';
import { MasonryGrid } from './MasonryGrid';
import { RatingFilterToggle } from './RatingFilterToggle';
import { filterPins, getRatingCounts, getVaultStats } from '../utils/storeLogic';
import type {
  Board,
  ContentRatingFilter,
  ExploreCollection,
  GridDensity,
  Pin,
  PinCategory,
  PinItemType,
} from '../types';

interface ExploreViewProps {
  collections: ExploreCollection[];
  pins: Pin[];
  boards: Board[];
  density: GridDensity;
  showCaptions: boolean;
  showTypeBadges: boolean;
  ratingFilter: ContentRatingFilter;
  onChangeRatingFilter: (next: ContentRatingFilter) => void;
  onSelectCategory: (cat: PinCategory) => void;
  onFilterByType: (type: 'all' | PinItemType) => void;
  onSearchTag: (query: string) => void;
  onOpenPin: (pinId: string) => void;
  onQuickSave: (pinId: string) => void;
  onOpenSavePicker: (pinId: string) => void;
  onCopyPrompt: (pin: Pin) => void;
  onToggleFavorite: (pinId: string) => void;
  onToggleRating: (pinId: string) => void;
  onCopyLink: (pin: Pin) => void;
  onHidePin: (pinId: string) => void;
}

export function ExploreView({
  collections,
  pins,
  boards,
  density,
  showCaptions,
  showTypeBadges,
  ratingFilter,
  onChangeRatingFilter,
  onSelectCategory,
  onFilterByType,
  onSearchTag,
  onOpenPin,
  onQuickSave,
  onOpenSavePicker,
  onCopyPrompt,
  onToggleFavorite,
  onToggleRating,
  onCopyLink,
  onHidePin,
}: ExploreViewProps) {
  const ratingCounts = getRatingCounts(pins);
  const scopedPins = filterPins(pins, { rating: ratingFilter });
  const stats = getVaultStats(scopedPins);

  return (
    <div className="mx-auto w-full max-w-[1600px] px-3 sm:px-4 md:px-6 pb-20 md:pb-12 pt-4">
      <div className="mb-6 flex flex-col items-center text-center">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-[#767676]">
          Vault Overview
        </p>
        <h1 className="mt-1 text-[28px] sm:text-[34px] font-bold tracking-tight text-[#111111] text-balance">
          Models, LoRAs &amp; Prompt Index
        </h1>
        <div className="mt-4">
          <RatingFilterToggle
            value={ratingFilter}
            onChange={onChangeRatingFilter}
            counts={ratingCounts}
          />
        </div>
      </div>

      {/* Compact Vault Stats Row */}
      <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => onFilterByType('all')}
          className="flex items-center gap-3 rounded-2xl border border-[#EFEFEF] bg-[#FAFAFA] p-4 text-left transition-colors hover:bg-[#F1F1F1]"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#111111] text-white">
            <Layers className="h-5 w-5" />
          </span>
          <div>
            <p className="text-[22px] font-bold leading-none tabular-nums text-[#111111]">
              {stats.total}
            </p>
            <p className="mt-1 text-xs font-medium text-[#5F5F5F]">Total Items</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onFilterByType('comfyui')}
          className="flex items-center gap-3 rounded-2xl border border-[#EFEFEF] bg-[#FAFAFA] p-4 text-left transition-colors hover:bg-[#F1F1F1]"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#111111]/90 text-white">
            <Cpu className="h-5 w-5" />
          </span>
          <div>
            <p className="text-[22px] font-bold leading-none tabular-nums text-[#111111]">
              {stats.comfyCount}
            </p>
            <p className="mt-1 text-xs font-medium text-[#5F5F5F]">ComfyUI Renders</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onFilterByType('reference')}
          className="flex items-center gap-3 rounded-2xl border border-[#EFEFEF] bg-[#FAFAFA] p-4 text-left transition-colors hover:bg-[#F1F1F1]"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E60023] text-white">
            <Sparkles className="h-5 w-5" />
          </span>
          <div>
            <p className="text-[22px] font-bold leading-none tabular-nums text-[#111111]">
              {stats.referenceCount}
            </p>
            <p className="mt-1 text-xs font-medium text-[#5F5F5F]">Prompt References</p>
          </div>
        </button>

        <div className="flex items-center gap-3 rounded-2xl border border-[#EFEFEF] bg-[#FAFAFA] p-4 text-left">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDECEE] text-[#E60023]">
            <Heart className="h-5 w-5 fill-[#E60023]" />
          </span>
          <div>
            <p className="text-[22px] font-bold leading-none tabular-nums text-[#111111]">
              {stats.favoriteCount}
            </p>
            <p className="mt-1 text-xs font-medium text-[#5F5F5F]">Favorites</p>
          </div>
        </div>
      </div>

      {/* Featured Collection Cards */}
      <div className="mb-10 grid grid-cols-1 gap-4 md:grid-cols-3">
        {collections.map((collection) => {
          const coverPin = scopedPins.find((p) => p.id === collection.coverPinId) || scopedPins[0];
          return (
            <button
              key={collection.id}
              type="button"
              onClick={() =>
                collection.typeFilter
                  ? onFilterByType(collection.typeFilter)
                  : onSelectCategory(collection.category)
              }
              className="group relative h-[220px] sm:h-[248px] overflow-hidden rounded-[24px] bg-[#1F1F1F] text-left"
            >
              {coverPin && (
                <div className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]">
                  <ArtworkCard pin={coverPin} priority fill />
                </div>
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 p-5 text-white">
                <p className="text-[12px] font-medium text-white/85">{collection.kicker}</p>
                <p className="mt-0.5 text-[21px] font-bold leading-tight text-balance">
                  {collection.title}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Indexed Checkpoints / LoRAs / Platforms */}
      <div className="mb-10 grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="rounded-[24px] border border-[#EFEFEF] bg-white p-5">
          <div className="mb-3 flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[#111111]" />
            <h2 className="text-[15px] font-bold text-[#111111]">Checkpoints &amp; Models</h2>
          </div>
          {stats.topModels.length === 0 ? (
            <p className="text-xs text-[#767676]">Upload ComfyUI renders to index your models.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {stats.topModels.map((m) => (
                <button
                  key={m.name}
                  type="button"
                  onClick={() => onSearchTag(m.name)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#F4F4F4] px-3 py-1.5 text-left text-xs font-medium text-[#111111] transition-colors hover:bg-[#E5E5E5]"
                >
                  <span className="truncate max-w-[200px] font-mono">{m.name}</span>
                  <span className="rounded-full bg-white px-1.5 py-0.5 text-[10px] font-bold text-[#5F5F5F] tabular-nums">
                    {m.count}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-[24px] border border-[#EFEFEF] bg-white p-5">
          <div className="mb-3 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#111111]" />
            <h2 className="text-[15px] font-bold text-[#111111]">LoRAs Used</h2>
          </div>
          {stats.topLoras.length === 0 ? (
            <p className="text-xs text-[#767676]">LoRAs from ComfyUI workflows will appear here.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {stats.topLoras.map((l) => (
                <button
                  key={l.name}
                  type="button"
                  onClick={() => onSearchTag(l.name)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#F4F4F4] px-3 py-1.5 text-left text-xs font-medium text-[#111111] transition-colors hover:bg-[#E5E5E5]"
                >
                  <span className="truncate max-w-[200px] font-mono">{l.name}</span>
                  <span className="rounded-full bg-white px-1.5 py-0.5 text-[10px] font-bold text-[#5F5F5F] tabular-nums">
                    {l.count}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-[24px] border border-[#EFEFEF] bg-white p-5">
          <div className="mb-3 flex items-center gap-2">
            <Globe className="h-4 w-4 text-[#111111]" />
            <h2 className="text-[15px] font-bold text-[#111111]">Reference Sources</h2>
          </div>
          {stats.topPlatforms.length === 0 ? (
            <p className="text-xs text-[#767676]">Add Pinterest/Pixiv references to track sources.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {stats.topPlatforms.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => onSearchTag(p.name)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F4F4] px-3 py-1.5 text-xs font-semibold text-[#111111] transition-colors hover:bg-[#E5E5E5]"
                >
                  <span>{p.name}</span>
                  <span className="rounded-full bg-white px-1.5 py-0.5 text-[10px] font-bold text-[#5F5F5F] tabular-nums">
                    {p.count}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Top Tags Cloud */}
      {stats.topTags.length > 0 && (
        <section aria-label="Prompt tags" className="mb-10">
          <h2 className="mb-3 flex items-center justify-center gap-1.5 text-[17px] font-bold text-[#111111]">
            <Hash className="h-4 w-4 text-[#767676]" />
            <span>Browse by tag</span>
          </h2>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {stats.topTags.map((tag) => (
              <button
                key={tag.name}
                type="button"
                onClick={() => onSearchTag(tag.name)}
                className="rounded-full bg-[#F1F1F1] px-3.5 py-1.5 text-[13px] font-medium text-[#111111] transition-colors hover:bg-[#E2E2E2]"
              >
                #{tag.name} <span className="text-[#767676] tabular-nums ml-1">{tag.count}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Favorites */}
      {scopedPins.some((p) => p.isLiked) && (
        <section aria-label="Favorited items">
          <h2 className="mb-4 text-[18px] font-bold text-[#111111]">Favorited Prompts &amp; Renders</h2>
          <MasonryGrid
            pins={scopedPins.filter((p) => p.isLiked)}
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
          />
        </section>
      )}
    </div>
  );
}
