import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileText,
  Heart,
  ImageOff,
  Loader2,
  Maximize2,
  MoreHorizontal,
  Pencil,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ArtworkCard } from './ArtworkCard';
import { MasonryGrid } from './MasonryGrid';
import {
  getPinImages,
  getPinRating,
  getRelatedPins,
  sanitizeExternalUrl,
} from '../utils/storeLogic';
import {
  extractPngTextChunks,
  formatFileSize,
  formatPinAsObsidianMd,
} from '../utils/comfyParser';
import { fetchDecryptedRaw, getSavedApiToken, resolveDisplayUrl } from '../utils/apiClient';
import { triggerFileDownload } from '../utils/indexedDb';
import type { Board, GridDensity, Pin, UserProfile } from '../types';

interface PinDetailViewProps {
  pin: Pin;
  allPins: Pin[];
  boards: Board[];
  profile: UserProfile;
  density: GridDensity;
  showCaptions: boolean;
  showTypeBadges: boolean;
  onBack: () => void;
  onOpenPin: (pinId: string) => void;
  onQuickSave: (pinId: string) => void;
  onOpenSavePicker: (pinId: string) => void;
  onToggleLike: (pinId: string) => void;
  onToggleRating?: (pinId: string) => void;
  onEditPin: (pin: Pin) => void;
  onDeletePin: (pinId: string) => void;
  onAddComment: (pinId: string, text: string) => void;
  onDeleteComment: (pinId: string, commentId: string) => void;
  onCopyLink: (pin: Pin) => void;
  onCopyPrompt: (pin: Pin) => void;
  onHidePin: (pinId: string) => void;
  onSelectTag: (tag: string) => void;
  onNotify: (msg: string) => void;
}

export function PinDetailView({
  pin,
  allPins,
  boards,
  profile,
  density,
  showCaptions,
  showTypeBadges,
  onBack,
  onOpenPin,
  onQuickSave,
  onOpenSavePicker,
  onToggleLike,
  onToggleRating,
  onEditPin,
  onDeletePin,
  onAddComment,
  onDeleteComment,
  onCopyLink,
  onCopyPrompt,
  onHidePin,
  onSelectTag,
  onNotify,
}: PinDetailViewProps) {
  const [commentText, setCommentText] = useState('');
  const [notesExpanded, setNotesExpanded] = useState(true);
  const [posExpanded, setPosExpanded] = useState(false);
  const [negExpanded, setNegExpanded] = useState(false);
  const [jsonExpanded, setJsonExpanded] = useState(false);
  const [jsonTab, setJsonTab] = useState<'prompt' | 'workflow' | 'parameters'>('prompt');
  const [remoteRawCache, setRemoteRawCache] = useState<Record<string, string>>({});
  const [pngRawCache, setPngRawCache] = useState<
    Record<string, { prompt?: string; workflow?: string; parameters?: string }>
  >({});
  const [loadingRaw, setLoadingRaw] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [imgLoading, setImgLoading] = useState(true);
  const [imgError, setImgError] = useState(false);
  const [imgRetryKey, setImgRetryKey] = useState(0);
  const [detailCardHeight, setDetailCardHeight] = useState(720);
  const [sideWidth, setSideWidth] = useState(440);
  const moreRef = useRef<HTMLDivElement>(null);
  const detailCardRef = useRef<HTMLElement>(null);
  const sideAsideRef = useRef<HTMLElement>(null);

  const images = getPinImages(pin);
  const safeImageIdx = Math.min(activeImageIdx, Math.max(0, images.length - 1));
  const activeImageUrl = images[safeImageIdx] || pin.imageUrl;
  const activeDisplayUrl = resolveDisplayUrl(activeImageUrl);
  const activeSlideMeta = pin.galleryMeta?.[safeImageIdx];
  const hasOwnSlideMeta = Boolean(
    activeSlideMeta &&
      (activeSlideMeta.positivePrompt ||
        activeSlideMeta.negativePrompt ||
        activeSlideMeta.comfy)
  );
  const activeFileInfo =
    activeSlideMeta?.fileInfo ||
    pin.galleryFileInfo?.[safeImageIdx] ||
    (safeImageIdx === 0 ? pin.fileInfo : undefined);
  const activePositivePrompt = hasOwnSlideMeta
    ? activeSlideMeta?.positivePrompt
    : pin.positivePrompt;
  const activeNegativePrompt = hasOwnSlideMeta
    ? activeSlideMeta?.negativePrompt
    : pin.negativePrompt;
  const activeComfy = hasOwnSlideMeta ? activeSlideMeta?.comfy : pin.comfy;

  const savedBoards = boards.filter((b) => b.pinIds.includes(pin.id));
  const isSaved = savedBoards.length > 0;
  const primarySavedBoard = savedBoards[0];
  const relatedPins = useMemo(() => getRelatedPins(allPins, pin, 24), [allPins, pin]);

  useEffect(() => {
    const cardEl = detailCardRef.current;
    const asideEl = sideAsideRef.current;
    if (!cardEl && !asideEl) return;

    const updateSizes = () => {
      if (cardEl) {
        const h = cardEl.getBoundingClientRect().height;
        if (h > 0) setDetailCardHeight(h);
      }
      if (asideEl) {
        const w = asideEl.getBoundingClientRect().width;
        if (w > 0) setSideWidth(w);
      }
    };

    updateSizes();
    const observer = new ResizeObserver(updateSizes);
    if (cardEl) observer.observe(cardEl);
    if (asideEl) observer.observe(asideEl);
    return () => observer.disconnect();
  }, [pin.id, relatedPins.length]);

  const { sideRelatedPins, bottomRelatedPins } = useMemo(() => {
    if (relatedPins.length === 0) {
      return { sideRelatedPins: [] as Pin[], bottomRelatedPins: [] as Pin[] };
    }
    const colCount = 2;
    const gapPx = 12;
    const colWidth = Math.max(140, (sideWidth - gapPx) / colCount);
    const captionPx = showCaptions ? 52 : 16;
    const heights = [0, 0];
    const side: Pin[] = [];
    const bottom: Pin[] = [];
    let overflowed = false;

    for (const candidate of relatedPins) {
      if (overflowed) {
        bottom.push(candidate);
        continue;
      }
      const minIdx = heights[0] <= heights[1] ? 0 : 1;
      const ratio = candidate.aspectRatio > 0.2 ? candidate.aspectRatio : 0.75;
      const estHeight = colWidth / ratio + captionPx + 16;

      // Keep filling the right-side columns while the shorter column is still above the bottom of the detail card
      if (heights[minIdx] < detailCardHeight - 100) {
        side.push(candidate);
        heights[minIdx] += estHeight;
      } else {
        overflowed = true;
        bottom.push(candidate);
      }
    }

    return { sideRelatedPins: side, bottomRelatedPins: bottom };
  }, [relatedPins, sideWidth, detailCardHeight, showCaptions]);

  useEffect(() => {
    setImgError(false);
    setImgLoading(!activeDisplayUrl?.startsWith('data:'));
  }, [activeDisplayUrl, imgRetryKey]);

  useEffect(() => {
    setCommentText('');
    setZoomOpen(false);
    setActiveImageIdx(0);
    setMoreMenuOpen(false);
    setConfirmDelete(false);
    setPosExpanded(false);
    setNegExpanded(false);
    setJsonExpanded(false);
    if (activeComfy?.rawPromptJson || activeComfy?.rawPromptKey) setJsonTab('prompt');
    else if (activeComfy?.rawWorkflowJson || activeComfy?.rawWorkflowKey) setJsonTab('workflow');
    else if (activeComfy?.rawParametersText || activeComfy?.rawParametersKey) setJsonTab('parameters');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [
    pin.id,
    activeComfy?.rawPromptJson,
    activeComfy?.rawPromptKey,
    activeComfy?.rawWorkflowJson,
    activeComfy?.rawWorkflowKey,
    activeComfy?.rawParametersText,
    activeComfy?.rawParametersKey,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (zoomOpen && e.key === 'Escape') {
        setZoomOpen(false);
      } else if (images.length > 1 && e.key === 'ArrowLeft') {
        setActiveImageIdx((prev) => (prev - 1 + images.length) % images.length);
      } else if (images.length > 1 && e.key === 'ArrowRight') {
        setActiveImageIdx((prev) => (prev + 1) % images.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomOpen, images.length]);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
        setConfirmDelete(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [moreMenuOpen]);

  const copyValue = (text: string, key: string, toastLabel: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    onNotify(toastLabel);
    window.setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1600);
  };

  const handleCopyObsidian = () => {
    const md = formatPinAsObsidianMd(pin);
    copyValue(md, 'obsidian', 'Obsidian Markdown copied');
  };

  const handleDownloadObsidian = () => {
    const md = formatPinAsObsidianMd(pin);
    const safeName = pin.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'prompt-note';
    triggerFileDownload(md, `${safeName}.md`, 'text/markdown;charset=utf-8');
    onNotify('Downloaded Obsidian .md note');
  };

  const handleDownloadJson = async (kind: 'prompt' | 'workflow' | 'parameters') => {
    const safeName = pin.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'comfy';
    const suffix = images.length > 1 ? `-p${safeImageIdx + 1}` : '';
    const inline =
      kind === 'prompt'
        ? activeComfy?.rawPromptJson || extractedFromPng?.prompt
        : kind === 'workflow'
          ? activeComfy?.rawWorkflowJson || extractedFromPng?.workflow
          : activeComfy?.rawParametersText || extractedFromPng?.parameters;
    const remoteKey =
      kind === 'prompt'
        ? activeComfy?.rawPromptKey
        : kind === 'workflow'
          ? activeComfy?.rawWorkflowKey
          : activeComfy?.rawParametersKey;
    const content =
      inline || (remoteKey ? remoteRawCache[remoteKey] || (await fetchDecryptedRaw(remoteKey)) : null);
    if (!content) {
      onNotify('Raw metadata unavailable');
      return;
    }
    if (kind === 'prompt') {
      triggerFileDownload(content, `${safeName}${suffix}-prompt-api.json`);
      onNotify('Downloaded prompt API JSON');
    } else if (kind === 'workflow') {
      triggerFileDownload(content, `${safeName}${suffix}-workflow.json`);
      onNotify('Downloaded ComfyUI workflow JSON');
    } else {
      triggerFileDownload(content, `${safeName}${suffix}-parameters.txt`, 'text/plain;charset=utf-8');
      onNotify('Downloaded raw parameters');
    }
  };

  const handleDownloadImage = () => {
    if (!activeImageUrl) return;
    const a = document.createElement('a');
    a.href = activeImageUrl;
    const suffix = images.length > 1 ? `-${safeImageIdx + 1}` : '';
    a.download =
      activeFileInfo?.fileName ||
      `${pin.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}${suffix}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    onNotify('Image download started');
  };

  const handleSubmitNote = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed) return;
    onAddComment(pin.id, trimmed);
    setCommentText('');
    setNotesExpanded(true);
  };

  const comfy = activeComfy;
  const hasAnyComfyMeta = Boolean(
    comfy &&
      (comfy.model ||
        comfy.vae ||
        comfy.clip ||
        comfy.sampler ||
        comfy.scheduler ||
        comfy.steps !== undefined ||
        comfy.cfg !== undefined ||
        comfy.seed ||
        comfy.denoise !== undefined ||
        comfy.width ||
        comfy.upscaler ||
        comfy.clipSkip !== undefined)
  );
  const extractedFromPng = activeDisplayUrl ? pngRawCache[activeDisplayUrl] : undefined;
  const hasPromptTab = Boolean(
    comfy?.rawPromptJson || comfy?.rawPromptKey || extractedFromPng?.prompt
  );
  const hasWorkflowTab = Boolean(
    comfy?.rawWorkflowJson || comfy?.rawWorkflowKey || extractedFromPng?.workflow
  );
  const hasParamsTab = Boolean(
    comfy?.rawParametersText || comfy?.rawParametersKey || extractedFromPng?.parameters
  );
  const canInspectFromPng = Boolean(pin.type === 'comfyui' && activeDisplayUrl);
  const hasRawMeta = hasPromptTab || hasWorkflowTab || hasParamsTab || canInspectFromPng;

  const activeRawKey =
    jsonTab === 'prompt'
      ? comfy?.rawPromptKey
      : jsonTab === 'workflow'
        ? comfy?.rawWorkflowKey
        : comfy?.rawParametersKey;

  const activeRawInline =
    jsonTab === 'prompt'
      ? comfy?.rawPromptJson || extractedFromPng?.prompt
      : jsonTab === 'workflow'
        ? comfy?.rawWorkflowJson || extractedFromPng?.workflow
        : comfy?.rawParametersText || extractedFromPng?.parameters;

  const rawTabContent = activeRawInline || (activeRawKey ? remoteRawCache[activeRawKey] : undefined);

  useEffect(() => {
    if (!jsonExpanded) return;

    // 1. If an offloaded B2 workflow key exists, fetch & decrypt it
    if (!activeRawInline && activeRawKey && !remoteRawCache[activeRawKey]) {
      let alive = true;
      setLoadingRaw(true);
      fetchDecryptedRaw(activeRawKey).then((text) => {
        if (!alive) return;
        if (text !== null) {
          setRemoteRawCache((prev) => ({ ...prev, [activeRawKey]: text }));
        }
        setLoadingRaw(false);
      });
      return () => {
        alive = false;
      };
    }

    // 2. Otherwise read embedded ComfyUI chunks directly from the PNG image (0 extra B2 storage!)
    if (
      canInspectFromPng &&
      activeDisplayUrl &&
      !comfy?.rawPromptJson &&
      !comfy?.rawWorkflowJson &&
      !comfy?.rawParametersText &&
      !activeRawKey &&
      !pngRawCache[activeDisplayUrl]
    ) {
      let alive = true;
      setLoadingRaw(true);
      const savedToken = getSavedApiToken();
      fetch(activeDisplayUrl, {
        credentials: 'same-origin',
        headers: savedToken ? { Authorization: `Bearer ${savedToken}` } : undefined,
      })
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then(async (buf) => {
          if (!buf) return null;
          const chunks = await extractPngTextChunks(buf);
          const pretty = (raw?: string) => {
            if (!raw) return undefined;
            try {
              return JSON.stringify(JSON.parse(raw), null, 2);
            } catch {
              return raw;
            }
          };
          return {
            prompt: pretty(chunks.prompt || chunks.Prompt),
            workflow: pretty(chunks.workflow || chunks.Workflow),
            parameters: chunks.parameters || chunks.Parameters,
          };
        })
        .then((parsed) => {
          if (!alive) return;
          setPngRawCache((prev) => ({
            ...prev,
            [activeDisplayUrl]: parsed || {},
          }));
          if (parsed) {
            if (parsed.prompt) setJsonTab('prompt');
            else if (parsed.workflow) setJsonTab('workflow');
            else if (parsed.parameters) setJsonTab('parameters');
          }
          setLoadingRaw(false);
        })
        .catch(() => {
          if (alive) setLoadingRaw(false);
        });
      return () => {
        alive = false;
      };
    }
  }, [
    jsonExpanded,
    activeRawInline,
    activeRawKey,
    remoteRawCache,
    canInspectFromPng,
    activeDisplayUrl,
    comfy?.rawPromptJson,
    comfy?.rawWorkflowJson,
    comfy?.rawParametersText,
    pngRawCache,
  ]);

  const safeSourceUrl = sanitizeExternalUrl(pin.sourceUrl);
  const isNsfw = getPinRating(pin) === 'nsfw';
  const metaRows: { label: string; value: string; copyable?: boolean; mono?: boolean; span2?: boolean }[] = [];
  if (comfy) {
    if (comfy.model) metaRows.push({ label: 'Checkpoint / Model', value: comfy.model, copyable: true, mono: true, span2: true });
    if (comfy.seed) metaRows.push({ label: 'Seed', value: comfy.seed, copyable: true, mono: true });
    if (comfy.steps !== undefined) metaRows.push({ label: 'Steps', value: String(comfy.steps), mono: true });
    if (comfy.cfg !== undefined) metaRows.push({ label: 'CFG / Guidance', value: String(comfy.cfg), mono: true });
    if (comfy.sampler) metaRows.push({ label: 'Sampler', value: comfy.sampler, copyable: true, mono: true });
    if (comfy.scheduler) metaRows.push({ label: 'Scheduler', value: comfy.scheduler, mono: true });
    if (comfy.denoise !== undefined) metaRows.push({ label: 'Denoise', value: String(comfy.denoise), mono: true });
    if (comfy.width && comfy.height) {
      metaRows.push({ label: 'Resolution', value: `${comfy.width} × ${comfy.height}`, mono: true });
    }
    if (comfy.clipSkip !== undefined) metaRows.push({ label: 'CLIP Skip', value: String(comfy.clipSkip), mono: true });
    if (comfy.vae) metaRows.push({ label: 'VAE', value: comfy.vae, copyable: true, mono: true, span2: true });
    if (comfy.clip) metaRows.push({ label: 'CLIP / Text Encoder', value: comfy.clip, mono: true, span2: true });
    if (comfy.upscaler) metaRows.push({ label: 'Upscaler', value: comfy.upscaler, mono: true, span2: true });
  }

  const fileDims =
    activeFileInfo?.width && activeFileInfo?.height
      ? `${activeFileInfo.width} × ${activeFileInfo.height}`
      : comfy?.width && comfy?.height
        ? `${comfy.width} × ${comfy.height}`
        : null;
  const fileFormat = activeFileInfo?.mimeType?.split('/')[1]?.toUpperCase() || null;
  const fileSize = formatFileSize(activeFileInfo?.fileSizeBytes);
  const fileSummary = [fileDims, fileFormat, fileSize].filter(Boolean).join(' · ');

  return (
    <div className="mx-auto w-full max-w-[1680px] px-3 sm:px-4 md:px-6 pb-20 md:pb-12 pt-2">
      <div
        className={
          relatedPins.length > 0
            ? 'grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_500px] xl:items-start'
            : 'mx-auto max-w-[1060px]'
        }
      >
        {/* Left Main Column: Detail Card + Bottom Related Feed */}
        <div className="min-w-0">
          {/* Main Two-Column Pinterest-Style Detail Card */}
          <section
            ref={detailCardRef}
            aria-label={pin.title}
            className="mb-6 grid grid-cols-1 overflow-clip rounded-[24px] md:rounded-[32px] border border-[#EAEAEA] bg-white shadow-[0_4px_24px_rgba(0,0,0,0.06)] lg:grid-cols-[minmax(0,1.02fr)_minmax(0,1fr)] lg:items-start"
          >
            {/* Left: Pure-White Image Showcase (sticky on desktop so it stays visible while scrolling metadata) */}
            <div className="flex flex-col gap-2 bg-white p-4 sm:p-5 lg:sticky lg:top-[84px]">
              {/* Top Row: Back Button & Multi-image Counter (aligned with right action bar) */}
              <div className="flex h-10 items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={onBack}
                  aria-label="Back to vault"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-[#111111] transition-colors hover:bg-[#F1F1F1]"
                >
                  <ArrowLeft className="h-4 w-4" strokeWidth={2.3} />
                  <span>Back</span>
                </button>

                {images.length > 1 && (
                  <span className="rounded-full bg-[#F1F1F1] px-2.5 py-1 text-[11px] font-bold text-[#111111] tabular-nums">
                    {safeImageIdx + 1} / {images.length}
                  </span>
                )}
              </div>

              {/* Centered Image Frame on Pure White Background */}
              <div className="group relative flex w-full items-center justify-center bg-white">
                <button
                  type="button"
                  onClick={() => setZoomOpen(true)}
                  aria-label={`View full size: ${pin.title}`}
                  className="relative inline-flex max-w-full items-center justify-center overflow-hidden rounded-[20px] bg-white"
                >
                  {activeDisplayUrl ? (
                    <div
                      className={`relative inline-flex max-w-full items-center justify-center overflow-hidden rounded-[20px] ${
                        imgLoading || imgError ? 'min-h-[340px] w-full bg-[#F5F5F5]' : 'bg-white'
                      }`}
                      style={
                        imgLoading || imgError
                          ? { aspectRatio: String(Math.max(0.55, Math.min(1.6, pin.aspectRatio || 0.75))) }
                          : undefined
                      }
                    >
                      {imgLoading && !imgError && (
                        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs font-medium text-[#5F5F5F]">
                          <Loader2 className="h-6 w-6 animate-spin text-[#111111]" />
                          <span>Loading image...</span>
                        </div>
                      )}
                      {imgError ? (
                        <div className="flex flex-col items-center justify-center gap-2 p-6 text-center text-[#5F5F5F]">
                          <ImageOff className="h-7 w-7 text-[#888888]" />
                          <p className="text-xs font-medium">Could not load image from server / B2</p>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setImgError(false);
                              setImgLoading(true);
                              setImgRetryKey((k) => k + 1);
                            }}
                            className="rounded-full bg-[#111111] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#333333]"
                          >
                            Retry
                          </button>
                        </div>
                      ) : (
                        <img
                          key={`${activeDisplayUrl}_${imgRetryKey}`}
                          src={activeDisplayUrl}
                          alt={`${pin.title}${images.length > 1 ? ` — ${safeImageIdx + 1}/${images.length}` : ''}`}
                          ref={(el) => {
                            if (el?.complete && el.naturalWidth > 0 && imgLoading) {
                              setImgLoading(false);
                            }
                          }}
                          onLoad={() => setImgLoading(false)}
                          onError={() => {
                            setImgLoading(false);
                            setImgError(true);
                          }}
                          className={`block w-auto max-w-full rounded-[20px] object-contain transition-opacity duration-200 ${
                            imgLoading ? 'opacity-0' : 'opacity-100'
                          } ${
                            images.length > 1 ? 'max-h-[calc(100vh-290px)]' : 'max-h-[calc(100vh-230px)]'
                          }`}
                        />
                      )}
                    </div>
                  ) : (
                    <div className="w-full">
                      <ArtworkCard pin={pin} priority />
                    </div>
                  )}
                </button>

                {images.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveImageIdx((prev) => (prev - 1 + images.length) % images.length)
                      }
                      aria-label="Previous image"
                      className="absolute left-3 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-opacity hover:bg-black/75 sm:opacity-0 sm:group-hover:opacity-100"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveImageIdx((prev) => (prev + 1) % images.length)
                      }
                      aria-label="Next image"
                      className="absolute right-3 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-opacity hover:bg-black/75 sm:opacity-0 sm:group-hover:opacity-100"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  </>
                )}
              </div>

              {/* Pixiv-style Thumbnail Strip + Compact File Summary & Actions */}
              <div className="flex flex-col gap-2.5 border-t border-[#F0F0F0] bg-white pt-2.5">
                {images.length > 1 && (
                  <div className="flex w-full items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
                    {images.map((url, idx) => (
                      <button
                        key={`${idx}_${url.slice(0, 20)}`}
                        type="button"
                        onClick={() => setActiveImageIdx(idx)}
                        aria-label={`View image ${idx + 1} of ${images.length}`}
                        className={`relative h-12 w-12 shrink-0 overflow-hidden rounded-xl transition-all ${
                          idx === safeImageIdx
                            ? 'ring-2 ring-[#111111] opacity-100'
                            : 'opacity-60 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={
                            resolveDisplayUrl(pin.galleryThumbUrls?.[idx] || url) || url
                          }
                          alt={`Thumbnail ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5F5F5F]">
                  <span className="font-mono truncate">
                    {fileSummary || (pin.artworkVariant ? 'Vector study' : 'Saved image')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {activeImageUrl && (
                      <button
                        type="button"
                        onClick={handleDownloadImage}
                        className="inline-flex items-center gap-1 rounded-full bg-[#F4F4F4] px-3 py-1.5 text-[11px] font-semibold text-[#111111] transition-colors hover:bg-[#E7E7E7]"
                      >
                        <Download className="h-3 w-3" />
                        <span>{images.length > 1 ? `Page ${safeImageIdx + 1}` : 'Image'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setZoomOpen(true)}
                      className="inline-flex items-center gap-1 rounded-full bg-[#F4F4F4] px-3 py-1.5 text-[11px] font-semibold text-[#111111] transition-colors hover:bg-[#E7E7E7]"
                    >
                      <Maximize2 className="h-3 w-3" />
                      <span>Zoom</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Structured Prompts, ComfyUI Metadata, Reference Info & Notes */}
            <div className="flex flex-col p-4 sm:p-5 lg:p-6">
          {/* Action bar */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onToggleLike(pin.id)}
                aria-label={pin.isLiked ? 'Remove from favorites' : 'Add to favorites'}
                aria-pressed={Boolean(pin.isLiked)}
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#111111] transition-colors hover:bg-[#F1F1F1]"
                title={pin.isLiked ? 'Favorited' : 'Favorite'}
              >
                <Heart
                  className={`h-5 w-5 ${pin.isLiked ? 'fill-[#E60023] text-[#E60023]' : 'text-[#111111]'}`}
                  strokeWidth={2}
                />
              </button>

              <button
                type="button"
                onClick={handleCopyObsidian}
                className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-[#111111] transition-colors hover:bg-[#F1F1F1]"
                title="Copy as Obsidian Markdown"
              >
                {copiedKey === 'obsidian' ? (
                  <Check className="h-4 w-4 text-emerald-600" strokeWidth={2.4} />
                ) : (
                  <FileText className="h-4 w-4" strokeWidth={2} />
                )}
                <span>Obsidian MD</span>
              </button>

              <button
                type="button"
                onClick={() => onEditPin(pin)}
                aria-label="Edit details"
                title="Edit details"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#111111] transition-colors hover:bg-[#F1F1F1]"
              >
                <Pencil className="h-4 w-4" strokeWidth={2} />
              </button>

              <div ref={moreRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMoreMenuOpen((prev) => !prev)}
                  aria-label="More actions"
                  aria-expanded={moreMenuOpen}
                  className="flex h-10 w-10 items-center justify-center rounded-full text-[#111111] transition-colors hover:bg-[#F1F1F1]"
                >
                  <MoreHorizontal className="h-5 w-5" strokeWidth={2} />
                </button>

                {moreMenuOpen && (
                  <div className="absolute left-0 top-11 z-40 w-56 rounded-2xl border border-[#E5E5E5] bg-white p-1.5 shadow-[0_8px_28px_rgba(0,0,0,0.14)]">
                    <button
                      type="button"
                      onClick={() => {
                        onEditPin(pin);
                        setMoreMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#111111] hover:bg-[#F1F1F1]"
                    >
                      <Pencil className="h-4 w-4 text-[#5F5F5F]" />
                      <span>Edit item &amp; metadata</span>
                    </button>
                    {onToggleRating && (
                      <button
                        type="button"
                        onClick={() => {
                          onToggleRating(pin.id);
                          setMoreMenuOpen(false);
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
                    <button
                      type="button"
                      onClick={() => {
                        handleDownloadObsidian();
                        setMoreMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#111111] hover:bg-[#F1F1F1]"
                    >
                      <Download className="h-4 w-4 text-[#5F5F5F]" />
                      <span>Download Obsidian .md</span>
                    </button>
                    {pin.comfy?.rawPromptJson && (
                      <button
                        type="button"
                        onClick={() => {
                          handleDownloadJson('prompt');
                          setMoreMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#111111] hover:bg-[#F1F1F1]"
                      >
                        <Code2 className="h-4 w-4 text-[#5F5F5F]" />
                        <span>Download prompt API .json</span>
                      </button>
                    )}
                    {pin.comfy?.rawWorkflowJson && (
                      <button
                        type="button"
                        onClick={() => {
                          handleDownloadJson('workflow');
                          setMoreMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#111111] hover:bg-[#F1F1F1]"
                      >
                        <Code2 className="h-4 w-4 text-[#5F5F5F]" />
                        <span>Download workflow .json</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onCopyLink(pin);
                        setMoreMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#111111] hover:bg-[#F1F1F1]"
                    >
                      <ExternalLink className="h-4 w-4 text-[#5F5F5F]" />
                      <span>Copy source link</span>
                    </button>
                    <div className="my-1 h-px bg-[#EFEFEF]" />
                    {confirmDelete ? (
                      <button
                        type="button"
                        onClick={() => {
                          onDeletePin(pin.id);
                          setMoreMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#B60000] px-3 py-2 text-[13px] font-semibold text-white hover:bg-[#910000]"
                      >
                        <span>Confirm delete</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#B60000] hover:bg-[#FDECEE]"
                      >
                        <Trash2 className="h-4 w-4" />
                        <span>Delete from vault</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenSavePicker(pin.id)}
                aria-label="Choose board"
                className="flex max-w-[165px] items-center gap-1 rounded-full px-3 py-2 text-sm font-semibold text-[#111111] transition-colors hover:bg-[#F1F1F1]"
              >
                <span className="truncate">
                  {primarySavedBoard ? primarySavedBoard.name : 'Board'}
                </span>
                <ChevronDown className="h-4 w-4 shrink-0" strokeWidth={2.2} />
              </button>

              <button
                type="button"
                onClick={() => onQuickSave(pin.id)}
                className={`rounded-full px-5 py-2 text-[14px] font-semibold text-white transition-colors ${
                  isSaved
                    ? 'bg-[#111111] hover:bg-[#333333]'
                    : 'bg-[#E60023] hover:bg-[#AD081B]'
                }`}
              >
                {isSaved ? 'Saved' : 'Save'}
              </button>
            </div>
          </div>

          {/* Type badge & Source */}
          <div className="mb-2.5 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                pin.type === 'comfyui'
                  ? 'bg-[#111111] text-white'
                  : 'bg-[#FDECEE] text-[#B60000]'
              }`}
            >
              {pin.type === 'comfyui' ? (
                <>
                  <Cpu className="h-3 w-3" />
                  <span>
                    ComfyUI Render
                    {comfy?.format === 'a1111' ? ' (A1111)' : ''}
                  </span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3 w-3" />
                  <span>Prompt Ref · {pin.reference?.platform || 'Other'}</span>
                </>
              )}
            </span>

            {pin.reference?.aiTool && pin.type === 'reference' && (
              <span className="rounded-full bg-[#F1F1F1] px-2.5 py-1 text-[11px] font-medium text-[#444444]">
                via {pin.reference.aiTool}
              </span>
            )}

            {onToggleRating ? (
              <button
                type="button"
                onClick={() => onToggleRating(pin.id)}
                aria-pressed={isNsfw}
                title={isNsfw ? 'Marked NSFW — click to move to SFW' : 'Marked SFW — click to move to NSFW'}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  isNsfw
                    ? 'bg-[#E60023] text-white hover:bg-[#AD081B]'
                    : 'bg-[#F1F1F1] text-[#444444] hover:bg-[#E5E5E5] hover:text-[#111111]'
                }`}
              >
                {isNsfw ? (
                  <>
                    <ShieldAlert className="h-3 w-3" />
                    <span>NSFW</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-3 w-3" />
                    <span>SFW</span>
                  </>
                )}
              </button>
            ) : (
              isNsfw && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#E60023] px-2.5 py-1 text-[11px] font-semibold text-white">
                  <ShieldAlert className="h-3 w-3" />
                  <span>NSFW</span>
                </span>
              )
            )}

            {safeSourceUrl && (
              <a
                href={safeSourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#5F5F5F] hover:text-[#111111] hover:underline"
              >
                <ExternalLink className="h-3 w-3" />
                <span className="truncate max-w-[180px]">{pin.sourceDomain || 'Open source'}</span>
              </a>
            )}
          </div>

          {/* Title & Description */}
          <h1 className="text-[24px] sm:text-[28px] font-bold leading-tight tracking-tight text-[#111111] text-balance">
            {pin.title}
          </h1>

          {pin.description && (
            <p className="mt-2.5 text-[14px] sm:text-[15px] leading-relaxed text-[#444444]">
              {pin.description}
            </p>
          )}

          {/* Clickable category & tags */}
          <div className="mt-3.5 flex flex-wrap items-center gap-1.5 text-[12px]">
            <span className="rounded-full bg-[#111111]/5 px-2.5 py-1 font-semibold text-[#111111]">
              {pin.category}
            </span>
            {pin.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onSelectTag(tag)}
                className="rounded-full bg-[#F4F4F4] px-2.5 py-1 font-medium text-[#555555] transition-colors hover:bg-[#E6E6E6] hover:text-[#111111]"
              >
                #{tag}
              </button>
            ))}
          </div>

          {/* POSITIVE PROMPT */}
          {activePositivePrompt && (
            <div className="mt-6 rounded-2xl border border-[#E7E7E7] bg-[#FAFAFA] p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#111111]">
                    Positive Prompt
                  </span>
                  {images.length > 1 && (
                    <span className="rounded-full bg-[#111111]/8 px-2 py-0.5 text-[10px] font-semibold text-[#444444] tabular-nums">
                      {hasOwnSlideMeta ? `Page ${safeImageIdx + 1} / ${images.length}` : 'Shared'}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    copyValue(activePositivePrompt, 'pos', 'Positive prompt copied');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#111111] px-3 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#333333]"
                >
                  {copiedKey === 'pos' ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" strokeWidth={2.6} />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <p
                className={`whitespace-pre-wrap break-words font-mono text-[12.5px] leading-[1.65] text-[#222222] ${
                  !posExpanded && activePositivePrompt.length > 360 ? 'line-clamp-6' : ''
                }`}
              >
                {activePositivePrompt}
              </p>
              {activePositivePrompt.length > 360 && (
                <button
                  type="button"
                  onClick={() => setPosExpanded((p) => !p)}
                  className="mt-2 text-xs font-semibold text-[#5F5F5F] hover:text-[#111111]"
                >
                  {posExpanded ? 'Show less' : 'Show full prompt'}
                </button>
              )}
            </div>
          )}

          {/* NEGATIVE PROMPT */}
          {activeNegativePrompt && (
            <div className="mt-3 rounded-2xl border border-[#EFEFEF] bg-[#F5F5F5]/70 p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#666666]">
                  Negative Prompt
                </span>
                <button
                  type="button"
                  onClick={() => copyValue(activeNegativePrompt, 'neg', 'Negative prompt copied')}
                  className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[#333333] border border-[#E2E2E2] transition-colors hover:bg-[#EAEAEA]"
                >
                  {copiedKey === 'neg' ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" strokeWidth={2.6} />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <p
                className={`whitespace-pre-wrap break-words font-mono text-[12px] leading-[1.6] text-[#555555] ${
                  !negExpanded && activeNegativePrompt.length > 240 ? 'line-clamp-3' : ''
                }`}
              >
                {activeNegativePrompt}
              </p>
              {activeNegativePrompt.length > 240 && (
                <button
                  type="button"
                  onClick={() => setNegExpanded((p) => !p)}
                  className="mt-1.5 text-xs font-semibold text-[#5F5F5F] hover:text-[#111111]"
                >
                  {negExpanded ? 'Show less' : 'Show full negative prompt'}
                </button>
              )}
            </div>
          )}

          {/* Style Breakdown Notes (for Reference Items) */}
          {pin.reference?.styleNotes && (
            <div className="mt-3 rounded-2xl border border-[#EFEFEF] bg-[#FFFDF8] p-4">
              <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[#8C6D1F]">
                Style &amp; Prompt Breakdown
              </p>
              <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-[#3F3621]">
                {pin.reference.styleNotes}
              </p>
            </div>
          )}

          {/* COMFYUI METADATA TABLE */}
          {hasAnyComfyMeta && (
            <div className="mt-5">
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="text-[12px] font-bold uppercase tracking-wider text-[#111111]">
                  Generation Parameters
                </h2>
                {comfy?.nodeCount ? (
                  <span className="text-[11px] font-medium text-[#767676] tabular-nums">
                    {comfy.nodeCount} nodes
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {metaRows.map((row) => (
                  <div
                    key={row.label}
                    className={`rounded-xl border border-[#EFEFEF] bg-[#FAFAFA] px-3 py-2.5 ${
                      row.span2 ? 'col-span-2 sm:col-span-3' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[#767676]">
                        {row.label}
                      </span>
                      {row.copyable && (
                        <button
                          type="button"
                          onClick={() => copyValue(row.value, `meta_${row.label}`, `${row.label} copied`)}
                          aria-label={`Copy ${row.label}`}
                          className="text-[#767676] hover:text-[#111111]"
                        >
                          {copiedKey === `meta_${row.label}` ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      )}
                    </div>
                    <p
                      className={`mt-0.5 break-all text-[12.5px] font-semibold text-[#111111] ${
                        row.mono ? 'font-mono' : ''
                      }`}
                    >
                      {row.value}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* LoRAs */}
          {comfy?.loras && comfy.loras.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#5F5F5F]">
                LoRAs ({comfy.loras.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {comfy.loras.map((lora, idx) => (
                  <button
                    key={`${lora.name}_${idx}`}
                    type="button"
                    onClick={() => onSelectTag(lora.name)}
                    className="inline-flex items-center gap-2 rounded-xl border border-[#E5E5E5] bg-white px-2.5 py-1.5 text-xs transition-colors hover:bg-[#F4F4F4]"
                  >
                    <span className="font-mono font-medium text-[#111111] truncate max-w-[240px]">
                      {lora.name}
                    </span>
                    {lora.strengthModel !== undefined && (
                      <span className="rounded-md bg-[#111111] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white tabular-nums">
                        {lora.strengthModel}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Raw ComfyUI JSON Inspector */}
          {hasRawMeta && (
            <div className="mt-5 rounded-2xl border border-[#EAEAEA] bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => setJsonExpanded((prev) => !prev)}
                aria-expanded={jsonExpanded}
                className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-[#F8F8F8]"
              >
                <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#111111]">
                  <Code2 className="h-4 w-4 text-[#5F5F5F]" />
                  <span>Workflow &amp; Raw Metadata</span>
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-[#5F5F5F] transition-transform duration-150 ${
                    jsonExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {jsonExpanded && (
                <div className="border-t border-[#EFEFEF] p-3 bg-[#151619] text-[#E6E7EB]">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {hasPromptTab && (
                        <button
                          type="button"
                          onClick={() => setJsonTab('prompt')}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                            jsonTab === 'prompt'
                              ? 'bg-white text-[#111111]'
                              : 'text-[#9DA3AE] hover:text-white'
                          }`}
                        >
                          Prompt API
                        </button>
                      )}
                      {hasWorkflowTab && (
                        <button
                          type="button"
                          onClick={() => setJsonTab('workflow')}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                            jsonTab === 'workflow'
                              ? 'bg-white text-[#111111]'
                              : 'text-[#9DA3AE] hover:text-white'
                          }`}
                        >
                          Workflow JSON
                        </button>
                      )}
                      {hasParamsTab && (
                        <button
                          type="button"
                          onClick={() => setJsonTab('parameters')}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                            jsonTab === 'parameters'
                              ? 'bg-white text-[#111111]'
                              : 'text-[#9DA3AE] hover:text-white'
                          }`}
                        >
                          Parameters
                        </button>
                      )}
                    </div>

                    {rawTabContent && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => copyValue(rawTabContent, 'raw_json', 'JSON copied')}
                          className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/20"
                        >
                          {copiedKey === 'raw_json' ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>Copy</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadJson(jsonTab)}
                          className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/20"
                        >
                          <Download className="h-3 w-3" />
                          <span>.json</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <pre className="max-h-[280px] overflow-auto rounded-xl bg-[#0D0E11] p-3 font-mono text-[11px] leading-relaxed text-[#D1D5DB]">
                    {loadingRaw ? 'Reading embedded metadata...' : rawTabContent || 'No embedded workflow/prompt chunks found in this image.'}
                  </pre>
                </div>
              )}
            </div>
          )}

          {/* Personal Iteration Notes (replacing social Comments) */}
          <div className="mt-6 border-t border-[#EFEFEF] pt-5">
            <button
              type="button"
              onClick={() => setNotesExpanded((prev) => !prev)}
              aria-expanded={notesExpanded}
              className="flex w-full items-center justify-between py-1 text-left"
            >
              <span className="text-[15px] font-semibold text-[#111111] tabular-nums">
                Notes ({pin.comments.length})
              </span>
              <ChevronDown
                className={`h-4 w-4 text-[#5F5F5F] transition-transform duration-150 ${
                  notesExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>

            {notesExpanded && (
              <div className="mt-2.5 flex flex-col gap-2.5 max-h-[240px] overflow-y-auto pr-1">
                {pin.comments.length === 0 ? (
                  <p className="text-xs text-[#767676]">
                    Log prompt tweaks, CFG tests, or ideas for your next render.
                  </p>
                ) : (
                  pin.comments.map((note) => (
                    <div
                      key={note.id}
                      className="group flex items-start justify-between gap-2 rounded-xl bg-[#F7F7F7] px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-[13.5px] leading-snug text-[#111111]">{note.text}</p>
                        <p className="mt-1 text-[11px] text-[#767676]">{note.createdAt}</p>
                      </div>
                      <button
                        type="button"
                        aria-label="Delete note"
                        onClick={() => onDeleteComment(pin.id, note.id)}
                        className="shrink-0 rounded-full p-1 text-[#888888] opacity-70 hover:bg-[#EAEAEA] hover:text-[#B60000] hover:opacity-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            <form onSubmit={handleSubmitNote} className="mt-3.5 flex items-center gap-2">
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                style={{ backgroundColor: profile.avatarBg }}
                aria-hidden="true"
              >
                {profile.avatarInitials}
              </span>
              <div className="flex flex-1 items-center gap-2 rounded-full border border-[#DCDCDC] bg-[#F7F7F7] px-3.5 py-2 focus-within:border-[#111111] focus-within:bg-white">
                <label htmlFor="pin-note-input" className="sr-only">
                  Add a personal note
                </label>
                <input
                  id="pin-note-input"
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Add a note (e.g., CFG 4.0 works better)"
                  className="w-full min-w-0 bg-transparent text-[13.5px] text-[#111111] placeholder:text-[#767676] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!commentText.trim()}
                  aria-label="Save note"
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors ${
                    commentText.trim()
                      ? 'bg-[#111111] text-white hover:bg-[#333333]'
                      : 'text-[#AAAAAA] cursor-not-allowed'
                  }`}
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </div>
            </form>
          </div>
        </div>
          </section>
        </div>

        {/* Right Side Column (Desktop xl+): fills beside Detail Card until matching its height */}
        {sideRelatedPins.length > 0 && (
          <aside ref={sideAsideRef} aria-label="Related items" className="hidden xl:block min-w-0">
            <MasonryGrid
              pins={sideRelatedPins}
              boards={boards}
              density="compact"
              showCaptions={showCaptions}
              showTypeBadges={showTypeBadges}
              onOpenPin={onOpenPin}
              onQuickSave={onQuickSave}
              onOpenSavePicker={onOpenSavePicker}
              onCopyPrompt={onCopyPrompt}
              onToggleFavorite={onToggleLike}
              onToggleRating={onToggleRating}
              onCopyLink={onCopyLink}
              onHidePin={onHidePin}
            />
          </aside>
        )}
      </div>

      {/* Full-Width Bottom Related Feed: fills left-to-right across the entire width */}
      {relatedPins.length > 0 && (
        <>
          <section aria-label="Similar in your vault" className="xl:hidden">
            <h2 className="mb-4 text-[17px] font-bold tracking-tight text-[#111111]">
              Similar in your vault
            </h2>
            <MasonryGrid
              pins={relatedPins}
              boards={boards}
              density={density}
              showCaptions={showCaptions}
              showTypeBadges={showTypeBadges}
              onOpenPin={onOpenPin}
              onQuickSave={onQuickSave}
              onOpenSavePicker={onOpenSavePicker}
              onCopyPrompt={onCopyPrompt}
              onToggleFavorite={onToggleLike}
              onToggleRating={onToggleRating}
              onCopyLink={onCopyLink}
              onHidePin={onHidePin}
            />
          </section>
          {bottomRelatedPins.length > 0 && (
            <section aria-label="More in your vault" className="hidden xl:block mt-2">
              <MasonryGrid
                pins={bottomRelatedPins}
                boards={boards}
                density={density}
                showCaptions={showCaptions}
                showTypeBadges={showTypeBadges}
                onOpenPin={onOpenPin}
                onQuickSave={onQuickSave}
                onOpenSavePicker={onOpenSavePicker}
                onCopyPrompt={onCopyPrompt}
                onToggleFavorite={onToggleLike}
                onCopyLink={onCopyLink}
                onHidePin={onHidePin}
              />
            </section>
          )}
        </>
      )}

      {/* Fullscreen Lightbox */}
      {zoomOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Full view of ${pin.title}`}
          onClick={() => setZoomOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/92 p-4"
        >
          <button
            type="button"
            onClick={() => setZoomOpen(false)}
            aria-label="Close full view"
            className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#111111] hover:bg-[#E9E9E9]"
          >
            <X className="h-5 w-5" />
          </button>

          {images.length > 1 && (
            <>
              <span className="absolute left-4 top-4 rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-sm tabular-nums">
                {safeImageIdx + 1} / {images.length}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveImageIdx((prev) => (prev - 1 + images.length) % images.length);
                }}
                aria-label="Previous image"
                className="absolute left-4 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm hover:bg-white/30"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveImageIdx((prev) => (prev + 1) % images.length);
                }}
                aria-label="Next image"
                className="absolute right-4 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm hover:bg-white/30"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </>
          )}

          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] max-w-[92vw] overflow-hidden rounded-[18px]"
          >
            {activeDisplayUrl ? (
              <img
                src={activeDisplayUrl}
                alt={`${pin.title}${images.length > 1 ? ` — ${safeImageIdx + 1}/${images.length}` : ''}`}
                className="max-h-[92vh] max-w-[92vw] object-contain"
              />
            ) : (
              <div className="w-[460px] max-w-[90vw]">
                <ArtworkCard pin={pin} priority />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
