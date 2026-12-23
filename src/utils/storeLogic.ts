import type {
  Board,
  ContentRating,
  ContentRatingFilter,
  Pin,
  PinCategory,
  PinComment,
  PinItemType,
  SourcePlatform,
} from '../types';

export const DEFAULT_CATEGORIES: string[] = [
  'Portrait',
  'Anime',
  'Architecture',
  'Interior Design',
  'Fashion',
  'Landscape',
  'Photography',
  'Concept Art',
  'Character',
  'Food',
  'Product',
  'Other',
];

export const PIN_CATEGORIES: PinCategory[] = ['All', ...DEFAULT_CATEGORIES];

export function validateCategoryName(
  name: string,
  existingCategories: string[],
  excludeName?: string
): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Category name is required.';
  if (trimmed.length > 32) return 'Category name must be 32 characters or fewer.';
  const lower = trimmed.toLowerCase();
  if (lower === 'all' || lower === 'all styles') {
    return '"All" is reserved for the main tab.';
  }
  const duplicate = existingCategories.some(
    (c) =>
      c.toLowerCase() !== excludeName?.toLowerCase() &&
      c.trim().toLowerCase() === lower
  );
  if (duplicate) return 'A category with that name already exists.';
  return null;
}

export function renameCategoryInData(
  categories: string[],
  pins: Pin[],
  oldName: string,
  newName: string
): { categories: string[]; pins: Pin[] } {
  const trimmed = newName.trim();
  return {
    categories: categories.map((c) => (c === oldName ? trimmed : c)),
    pins: pins.map((p) => (p.category === oldName ? { ...p, category: trimmed } : p)),
  };
}

export function deleteCategoryInData(
  categories: string[],
  pins: Pin[],
  targetName: string
): { categories: string[]; pins: Pin[]; fallback: string } {
  const nextCategories = categories.filter((c) => c !== targetName);
  const fallback =
    nextCategories.find((c) => c.toLowerCase() === 'other') ||
    nextCategories[0] ||
    'Other';
  return {
    categories: nextCategories,
    pins: pins.map((p) => (p.category === targetName ? { ...p, category: fallback } : p)),
    fallback,
  };
}

export function moveCategoryInList(
  categories: string[],
  index: number,
  direction: -1 | 1
): string[] {
  const target = index + direction;
  if (target < 0 || target >= categories.length) return categories;
  const next = [...categories];
  const temp = next[index];
  next[index] = next[target];
  next[target] = temp;
  return next;
}

export const SOURCE_PLATFORMS: SourcePlatform[] = [
  'Pinterest',
  'Pixiv',
  'Civitai',
  'X / Twitter',
  'Danbooru',
  'ArtStation',
  'Instagram',
  'Other',
];

export const AI_PROMPT_TOOLS: string[] = [
  'Gemini',
  'ChatGPT / GPT-4o',
  'Claude',
  'WD14 Tagger',
  'JoyCaption',
  'Florence-2',
  'Manual',
  'Other',
];

export function formatCount(value: number): string {
  if (value >= 1_000_000) {
    const rounded = Math.round((value / 1_000_000) * 10) / 10;
    return Number.isInteger(rounded) ? `${rounded}M` : `${rounded.toFixed(1)}M`;
  }
  if (value >= 1_000) {
    const rounded = Math.round((value / 1_000) * 10) / 10;
    return Number.isInteger(rounded) ? `${rounded}k` : `${rounded.toFixed(1)}k`;
  }
  return String(value);
}

export function getMasonryColumnCount(containerWidth: number): number {
  if (containerWidth >= 1580) return 6;
  if (containerWidth >= 1220) return 5;
  if (containerWidth >= 960) return 4;
  if (containerWidth >= 560) return 3;
  return 2;
}

export function distributePinsIntoColumns(
  pins: Pin[],
  columnCount: number,
  captionHeightRatio = 0.22
): Pin[][] {
  const safeCols = Math.max(1, Math.floor(columnCount));
  const columns: Pin[][] = Array.from({ length: safeCols }, () => []);
  const heights: number[] = Array.from({ length: safeCols }, () => 0);

  for (const pin of pins) {
    let shortestIdx = 0;
    for (let i = 1; i < safeCols; i++) {
      if (heights[i] < heights[shortestIdx]) {
        shortestIdx = i;
      }
    }
    const safeRatio = pin.aspectRatio > 0.2 ? pin.aspectRatio : 0.75;
    columns[shortestIdx].push(pin);
    heights[shortestIdx] += 1 / safeRatio + captionHeightRatio;
  }

  return columns;
}

export function getPinRating(pin: Pick<Pin, 'rating' | 'tags'>): ContentRating {
  if (pin.rating === 'nsfw' || pin.rating === 'sfw') {
    return pin.rating;
  }
  if (pin.tags?.some((t) => t.trim().toLowerCase() === 'nsfw')) {
    return 'nsfw';
  }
  return 'sfw';
}

export function getRatingCounts(
  pins: Pin[],
  hiddenPinIds: string[] = []
): { sfw: number; nsfw: number; all: number } {
  const hiddenSet = new Set(hiddenPinIds);
  let sfw = 0;
  let nsfw = 0;
  for (const pin of pins) {
    if (hiddenSet.has(pin.id)) continue;
    if (getPinRating(pin) === 'nsfw') nsfw++;
    else sfw++;
  }
  return { sfw, nsfw, all: sfw + nsfw };
}

export function filterPins(
  pins: Pin[],
  options: {
    type?: 'all' | PinItemType;
    category?: PinCategory;
    query?: string;
    favoritesOnly?: boolean;
    rating?: ContentRatingFilter;
    hiddenPinIds?: string[];
  }
): Pin[] {
  const {
    type = 'all',
    category = 'All',
    query = '',
    favoritesOnly = false,
    rating = 'all',
    hiddenPinIds = [],
  } = options;
  const hiddenSet = new Set(hiddenPinIds);
  const normalizedQuery = query.trim().toLowerCase();
  const terms = normalizedQuery ? normalizedQuery.split(/\s+/).filter(Boolean) : [];

  return pins.filter((pin) => {
    if (hiddenSet.has(pin.id)) return false;
    if (rating !== 'all' && getPinRating(pin) !== rating) return false;
    if (type !== 'all' && pin.type !== type) return false;
    if (favoritesOnly && !pin.isLiked) return false;
    if (category !== 'All' && pin.category !== category) return false;
    if (terms.length === 0) return true;

    const loraNames = [
      ...(pin.comfy?.loras?.map((l) => l.name) || []),
      ...(pin.galleryMeta?.flatMap((m) => m.comfy?.loras?.map((l) => l.name) || []) || []),
    ];
    const galleryPrompts = pin.galleryMeta?.flatMap((m) => [
      m.positivePrompt || '',
      m.negativePrompt || '',
      m.comfy?.model || '',
      m.comfy?.seed || '',
      m.comfy?.sampler || '',
    ]) || [];
    const noteTexts = pin.comments.map((c) => c.text);

    const haystack = [
      pin.title,
      pin.description,
      pin.type,
      pin.category,
      pin.positivePrompt || '',
      pin.negativePrompt || '',
      pin.comfy?.model || '',
      pin.comfy?.vae || '',
      pin.comfy?.sampler || '',
      pin.comfy?.scheduler || '',
      pin.comfy?.seed || '',
      pin.reference?.platform || '',
      pin.reference?.aiTool || '',
      pin.reference?.styleNotes || '',
      pin.sourceDomain || '',
      pin.creator.name,
      pin.creator.username,
      ...galleryPrompts,
      ...loraNames,
      ...noteTexts,
      ...pin.tags,
    ]
      .join(' ')
      .toLowerCase();

    return terms.every((term) => haystack.includes(term));
  });
}

export function getRelatedPins(pins: Pin[], currentPin: Pin, limit = 12): Pin[] {
  const tagSet = new Set(currentPin.tags.map((t) => t.toLowerCase()));
  return pins
    .filter((pin) => pin.id !== currentPin.id)
    .map((pin) => {
      let score = 0;
      if (pin.category === currentPin.category) score += 4;
      if (pin.type === currentPin.type) score += 2;
      if (
        pin.comfy?.model &&
        currentPin.comfy?.model &&
        pin.comfy.model === currentPin.comfy.model
      ) {
        score += 3;
      }
      for (const tag of pin.tags) {
        if (tagSet.has(tag.toLowerCase())) score += 2;
      }
      if (pin.imageUrl && currentPin.imageUrl) score += 1;
      return { pin, score };
    })
    .sort((a, b) => b.score - a.score || b.pin.createdAt.localeCompare(a.pin.createdAt))
    .slice(0, limit)
    .map((entry) => entry.pin);
}

export function getVaultStats(pins: Pin[]) {
  const comfyCount = pins.filter((p) => p.type === 'comfyui').length;
  const referenceCount = pins.filter((p) => p.type === 'reference').length;
  const favoriteCount = pins.filter((p) => p.isLiked).length;

  const modelMap = new Map<string, number>();
  const loraMap = new Map<string, number>();
  const platformMap = new Map<string, number>();
  const tagMap = new Map<string, number>();

  for (const pin of pins) {
    if (pin.comfy?.model) {
      modelMap.set(pin.comfy.model, (modelMap.get(pin.comfy.model) || 0) + 1);
    }
    if (pin.comfy?.loras) {
      for (const lora of pin.comfy.loras) {
        loraMap.set(lora.name, (loraMap.get(lora.name) || 0) + 1);
      }
    }
    if (pin.reference?.platform) {
      platformMap.set(
        pin.reference.platform,
        (platformMap.get(pin.reference.platform) || 0) + 1
      );
    }
    for (const tag of pin.tags) {
      const t = tag.trim().toLowerCase();
      if (t) tagMap.set(t, (tagMap.get(t) || 0) + 1);
    }
  }

  const sortMap = (m: Map<string, number>, max = 12) =>
    Array.from(m.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, max)
      .map(([name, count]) => ({ name, count }));

  return {
    total: pins.length,
    comfyCount,
    referenceCount,
    favoriteCount,
    topModels: sortMap(modelMap, 10),
    topLoras: sortMap(loraMap, 10),
    topPlatforms: sortMap(platformMap, 8),
    topTags: sortMap(tagMap, 18),
  };
}

export function getPinImages(pin: Pin): string[] {
  if (pin.galleryUrls && pin.galleryUrls.length > 0) {
    return pin.galleryUrls.filter(Boolean);
  }
  return pin.imageUrl ? [pin.imageUrl] : [];
}

export function getSavedBoardIdsForPin(boards: Board[], pinId: string): string[] {
  return boards.filter((board) => board.pinIds.includes(pinId)).map((board) => board.id);
}

export function isPinSaved(boards: Board[], pinId: string): boolean {
  return boards.some((board) => board.pinIds.includes(pinId));
}

export function getAllSavedPinIds(boards: Board[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const board of boards) {
    for (const pinId of board.pinIds) {
      if (!seen.has(pinId)) {
        seen.add(pinId);
        ordered.push(pinId);
      }
    }
  }
  return ordered;
}

export function togglePinInBoard(boards: Board[], boardId: string, pinId: string): Board[] {
  return boards.map((board) => {
    if (board.id !== boardId) return board;
    const exists = board.pinIds.includes(pinId);
    const nextPinIds = exists
      ? board.pinIds.filter((id) => id !== pinId)
      : [pinId, ...board.pinIds];
    return {
      ...board,
      pinIds: nextPinIds,
      updatedAt: new Date().toISOString(),
    };
  });
}

export function removePinFromAllBoards(boards: Board[], pinId: string): Board[] {
  return boards.map((board) =>
    board.pinIds.includes(pinId)
      ? {
          ...board,
          pinIds: board.pinIds.filter((id) => id !== pinId),
          updatedAt: new Date().toISOString(),
        }
      : board
  );
}

export function updatePinInList(pins: Pin[], updated: Pin): Pin[] {
  return pins.map((p) => (p.id === updated.id ? updated : p));
}

export function addCommentToPin(
  pins: Pin[],
  pinId: string,
  comment: PinComment
): Pin[] {
  return pins.map((pin) =>
    pin.id === pinId
      ? { ...pin, comments: [...pin.comments, comment] }
      : pin
  );
}

export function deleteCommentFromPin(
  pins: Pin[],
  pinId: string,
  commentId: string
): Pin[] {
  return pins.map((pin) =>
    pin.id === pinId
      ? { ...pin, comments: pin.comments.filter((c) => c.id !== commentId) }
      : pin
  );
}

export function validateBoardName(
  name: string,
  existingBoards: Board[],
  excludeBoardId?: string
): string | null {
  const trimmed = name.trim();
  if (!trimmed) {
    return 'Board name is required.';
  }
  if (trimmed.length > 50) {
    return 'Board name must be 50 characters or fewer.';
  }
  const duplicate = existingBoards.some(
    (b) =>
      b.id !== excludeBoardId &&
      b.name.trim().toLowerCase() === trimmed.toLowerCase()
  );
  if (duplicate) {
    return 'You already have a board with that name.';
  }
  return null;
}

export function validatePinDraft(draft: {
  title: string;
  imageUrl?: string;
  artworkVariant?: string;
  sourceUrl?: string;
}): { title?: string; media?: string; sourceUrl?: string } {
  const errors: { title?: string; media?: string; sourceUrl?: string } = {};
  if (!draft.title.trim()) {
    errors.title = 'Add a title so you can easily find this image later.';
  } else if (draft.title.trim().length > 120) {
    errors.title = 'Title must be 120 characters or fewer.';
  }
  if (!draft.imageUrl?.trim() && !draft.artworkVariant?.trim()) {
    errors.media = 'Upload an image, paste from clipboard, paste an image URL, or pick a studio visual.';
  }
  if (draft.sourceUrl?.trim()) {
    try {
      const parsed = new URL(draft.sourceUrl.trim());
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        errors.sourceUrl = 'Enter a valid http:// or https:// link.';
      }
    } catch {
      errors.sourceUrl = 'Enter a valid URL (for example, https://www.pixiv.net/...).';
    }
  }
  return errors;
}

export function sanitizeExternalUrl(url?: string): string | undefined {
  const trimmed = url?.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function sanitizeMediaUrl(url?: string): string | undefined {
  const trimmed = url?.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/api/media?') || trimmed.startsWith('/src/assets/')) {
    return trimmed;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) {
    return trimmed;
  }
  return sanitizeExternalUrl(trimmed);
}

export function extractDomain(url?: string): string | undefined {
  const safe = sanitizeExternalUrl(url);
  if (!safe) return undefined;
  try {
    return new URL(safe).hostname.replace(/^www\./, '');
  } catch {
    return undefined;
  }
}

export function updateRecentSearches(existing: string[], query: string, max = 6): string[] {
  const trimmed = query.trim();
  if (!trimmed) return existing;
  const deduped = existing.filter(
    (item) => item.toLowerCase() !== trimmed.toLowerCase()
  );
  return [trimmed, ...deduped].slice(0, max);
}
