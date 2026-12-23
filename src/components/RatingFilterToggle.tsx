import { Layers, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { ContentRatingFilter } from '../types';

interface RatingFilterToggleProps {
  value: ContentRatingFilter;
  onChange: (next: ContentRatingFilter) => void;
  counts?: {
    sfw: number;
    nsfw: number;
    all: number;
  };
  size?: 'sm' | 'md';
}

/** Segmented button group for separating SFW, NSFW, and combined views. */
export function RatingFilterToggle({
  value,
  onChange,
  counts,
  size = 'md',
}: RatingFilterToggleProps) {
  const padClass = size === 'sm' ? 'px-2.5 py-1 text-[12px]' : 'px-3 py-1.5 text-[13px]';

  return (
    <div
      role="group"
      aria-label="Filter konten SFW dan NSFW"
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F2F2F2] p-1"
    >
      <button
        type="button"
        aria-pressed={value === 'sfw'}
        onClick={() => onChange('sfw')}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full font-semibold transition-colors ${padClass} ${
          value === 'sfw'
            ? 'bg-zinc-900 text-white shadow-sm dark:bg-zinc-100 dark:text-zinc-900'
            : 'text-[#5F5F5F] hover:text-[#111111]'
        }`}
      >
        <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
        <span>SFW</span>
        {counts !== undefined && (
          <span className="opacity-75 tabular-nums">{counts.sfw}</span>
        )}
      </button>

      <button
        type="button"
        aria-pressed={value === 'nsfw'}
        onClick={() => onChange('nsfw')}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full font-semibold transition-colors ${padClass} ${
          value === 'nsfw'
            ? 'bg-[#E60023] text-white shadow-sm'
            : 'text-[#5F5F5F] hover:text-[#E60023]'
        }`}
      >
        <ShieldAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
        <span>NSFW</span>
        {counts !== undefined && (
          <span className="opacity-80 tabular-nums">{counts.nsfw}</span>
        )}
      </button>

      <button
        type="button"
        aria-pressed={value === 'all'}
        onClick={() => onChange('all')}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full font-semibold transition-colors ${padClass} ${
          value === 'all'
            ? 'bg-zinc-900 text-white shadow-sm dark:bg-zinc-100 dark:text-zinc-900'
            : 'text-[#5F5F5F] hover:text-[#111111]'
        }`}
      >
        <Layers className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
        <span>All</span>
        {counts !== undefined && (
          <span className="opacity-75 tabular-nums">{counts.all}</span>
        )}
      </button>
    </div>
  );
}
