import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Code2,
  Cpu,
  FolderPlus,
  Info,
  Link2,
  Loader2,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ArtworkVisual } from './ArtworkCard';
import {
  AI_PROMPT_TOOLS,
  DEFAULT_CATEGORIES,
  SOURCE_PLATFORMS,
  extractDomain,
  getPinImages,
  getPinRating,
  validatePinDraft,
} from '../utils/storeLogic';
import {
  formatFileSize,
  parseComfyJsonText,
  parseImageFile,
} from '../utils/comfyParser';
import {
  cleanupOrphanUploadedKeys,
  dataUrlToBlob,
  generateWebpThumbnailBlob,
  rememberPreviewUrl,
  uploadMediaFileWithProgress,
} from '../utils/apiClient';
import type {
  Board,
  ComfyMetadata,
  ContentRating,
  FileInfo,
  GallerySlideMeta,
  LoraEntry,
  Pin,
  PinCategory,
  PinItemType,
  SourcePlatform,
  UserProfile,
} from '../types';

type DraftGalleryItem = {
  url: string;
  thumbUrl?: string; // Keep each slide's thumbnail coupled to the slide across reorder/delete/cover change
  rawFile?: File; // Original File kept in memory for zero-bloat multipart upload
  sha256?: string;
  fileInfo?: FileInfo;
  positivePrompt?: string;
  negativePrompt?: string;
  comfy?: ComfyMetadata;
  metaDetected?: boolean;
};

async function computeFileSha256Hex(file: File): Promise<string | null> {
  try {
    if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
    const buf = await file.arrayBuffer();
    const digest = await window.crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

function extractMediaHashFromUrl(url?: string): string | null {
  if (!url) return null;
  const match = url.match(/media(?:%2F|\/)([a-f0-9]{64})/i);
  return match ? match[1].toLowerCase() : null;
}

function findDuplicatePin(
  existingPins: Pin[],
  excludePinId: string | undefined,
  fileHash: string | null,
  file: File
): Pin | null {
  const normHash = fileHash?.toLowerCase() || null;
  for (const p of existingPins) {
    if (excludePinId && p.id === excludePinId) continue;
    if (normHash) {
      const urls = [p.imageUrl, ...(p.galleryUrls || [])];
      if (urls.some((u) => extractMediaHashFromUrl(u) === normHash)) {
        return p;
      }
    }
    const infos = [p.fileInfo, ...(p.galleryFileInfo || [])].filter(Boolean) as FileInfo[];
    if (
      file.name &&
      file.size > 0 &&
      infos.some((info) => info.fileName === file.name && info.fileSizeBytes === file.size)
    ) {
      return p;
    }
  }
  return null;
}

interface CreatePinViewProps {
  boards: Board[];
  categories?: string[];
  existingPins?: Pin[];
  profile: UserProfile;
  initialPin?: Pin | null;
  defaultRating?: ContentRating;
  serverUploadEnabled?: boolean;
  onPublishPin: (pin: Pin, boardId?: string) => void;
  onUpdatePin?: (pin: Pin, boardId?: string) => void;
  onOpenPin?: (pinId: string) => void;
  onCancel?: () => void;
  onRequestCreateBoard: () => void;
  onRequestManageCategories?: () => void;
}

function titleFromFilename(name: string): string {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function CreatePinView({
  boards,
  categories = DEFAULT_CATEGORIES,
  existingPins = [],
  profile,
  initialPin,
  defaultRating = 'sfw',
  serverUploadEnabled = false,
  onPublishPin,
  onUpdatePin,
  onOpenPin,
  onCancel,
  onRequestCreateBoard,
  onRequestManageCategories,
}: CreatePinViewProps) {
  const isEditing = Boolean(initialPin);

  const [itemType, setItemType] = useState<PinItemType>(initialPin?.type || 'comfyui');
  const [contentRating, setContentRating] = useState<ContentRating>(() =>
    initialPin ? getPinRating(initialPin) : defaultRating
  );
  const [mediaMode, setMediaMode] = useState<'upload' | 'url'>(
    initialPin?.imageUrl && !initialPin.imageUrl.startsWith('data:') && /^https?:\/\//.test(initialPin.imageUrl)
      ? 'url'
      : 'upload'
  );
  const [galleryItems, setGalleryItems] = useState<DraftGalleryItem[]>(() => {
    if (!initialPin) return [];
    const imgs = getPinImages(initialPin);
    return imgs.map((url, i) => {
      const slideMeta = initialPin.galleryMeta?.[i];
      const fileInfo =
        slideMeta?.fileInfo ||
        initialPin.galleryFileInfo?.[i] ||
        (i === 0 ? initialPin.fileInfo : undefined);
      const pos = slideMeta?.positivePrompt ?? (i === 0 ? initialPin.positivePrompt : undefined);
      const neg = slideMeta?.negativePrompt ?? (i === 0 ? initialPin.negativePrompt : undefined);
      const cf = slideMeta?.comfy ?? (i === 0 ? initialPin.comfy : undefined);
      const thumbUrl =
        initialPin.galleryThumbUrls?.[i] || (i === 0 ? initialPin.thumbnailUrl : undefined);
      return {
        url,
        thumbUrl,
        sha256: extractMediaHashFromUrl(url) || undefined,
        fileInfo,
        positivePrompt: pos,
        negativePrompt: neg,
        comfy: cf,
        metaDetected: Boolean(pos || cf?.model || cf?.seed || cf?.rawWorkflowJson || cf?.rawPromptJson),
      };
    });
  });
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [imageUrlInput, setImageUrlInput] = useState<string>('');
  const [aspectRatio, setAspectRatio] = useState<number>(initialPin?.aspectRatio || 0.75);

  const [title, setTitle] = useState(initialPin?.title || '');
  const [description, setDescription] = useState(initialPin?.description || '');
  const [positivePrompt, setPositivePrompt] = useState(initialPin?.positivePrompt || '');
  const [negativePrompt, setNegativePrompt] = useState(initialPin?.negativePrompt || '');
  const [sourceUrl, setSourceUrl] = useState(initialPin?.sourceUrl || '');
  const [category, setCategory] = useState<string>(
    initialPin?.category || categories[0] || 'Other'
  );
  const [boardId, setBoardId] = useState<string>(() => {
    if (initialPin) {
      return boards.find((b) => b.pinIds.includes(initialPin.id))?.id || '';
    }
    return boards[0]?.id || '';
  });
  const [tagsInput, setTagsInput] = useState(initialPin?.tags.join(', ') || '');

  // Reference metadata
  const [platform, setPlatform] = useState<SourcePlatform>(
    initialPin?.reference?.platform || 'Pinterest'
  );
  const [aiTool, setAiTool] = useState<string>(initialPin?.reference?.aiTool || 'Gemini');
  const [styleNotes, setStyleNotes] = useState<string>(initialPin?.reference?.styleNotes || '');

  // ComfyUI metadata
  const [model, setModel] = useState(initialPin?.comfy?.model || '');
  const [vae, setVae] = useState(initialPin?.comfy?.vae || '');
  const [clip, setClip] = useState(initialPin?.comfy?.clip || '');
  const [sampler, setSampler] = useState(initialPin?.comfy?.sampler || '');
  const [scheduler, setScheduler] = useState(initialPin?.comfy?.scheduler || '');
  const [steps, setSteps] = useState(
    initialPin?.comfy?.steps !== undefined ? String(initialPin.comfy.steps) : ''
  );
  const [cfg, setCfg] = useState(
    initialPin?.comfy?.cfg !== undefined ? String(initialPin.comfy.cfg) : ''
  );
  const [seed, setSeed] = useState(initialPin?.comfy?.seed || '');
  const [denoise, setDenoise] = useState(
    initialPin?.comfy?.denoise !== undefined ? String(initialPin.comfy.denoise) : ''
  );
  const [width, setWidth] = useState(
    initialPin?.comfy?.width !== undefined ? String(initialPin.comfy.width) : ''
  );
  const [height, setHeight] = useState(
    initialPin?.comfy?.height !== undefined ? String(initialPin.comfy.height) : ''
  );
  const [clipSkip, setClipSkip] = useState(
    initialPin?.comfy?.clipSkip !== undefined ? String(initialPin.comfy.clipSkip) : ''
  );
  const [upscaler, setUpscaler] = useState(initialPin?.comfy?.upscaler || '');
  const [loras, setLoras] = useState<LoraEntry[]>(initialPin?.comfy?.loras || []);
  const [rawPromptJson, setRawPromptJson] = useState(initialPin?.comfy?.rawPromptJson || '');
  const [rawWorkflowJson, setRawWorkflowJson] = useState(initialPin?.comfy?.rawWorkflowJson || '');
  const [rawParametersText, setRawParametersText] = useState(
    initialPin?.comfy?.rawParametersText || ''
  );
  const [nodeCount, setNodeCount] = useState<number | undefined>(initialPin?.comfy?.nodeCount);
  const [metaFormat, setMetaFormat] = useState<'comfyui' | 'a1111' | 'manual'>(
    initialPin?.comfy?.format || 'manual'
  );

  const [showRawPreview, setShowRawPreview] = useState(false);
  const [parseStatus, setParseStatus] = useState<{
    kind: 'success' | 'info' | 'warning';
    text: string;
    duplicatePin?: Pin;
  } | null>(null);
  const [errors, setErrors] = useState<{ title?: string; media?: string; sourceUrl?: string }>({});
  const [dragActive, setDragActive] = useState(false);
  const [uploadState, setUploadState] = useState<{
    active: boolean;
    percent: number;
    phase: 'uploading' | 'encrypting' | 'b2-uploading' | 'saving' | 'error';
    label: string;
    detail: string;
    error?: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const safeActiveIdx = Math.min(activeSlideIdx, Math.max(0, galleryItems.length - 1));
  const primaryImageUrl = galleryItems[0]?.url || '';
  const activePreviewItem = galleryItems[safeActiveIdx] || galleryItems[0];
  const activePreviewFileInfo = activePreviewItem?.fileInfo;

  const toNumOpt = (v: string): number | undefined => {
    const t = v.trim();
    if (!t) return undefined;
    const n = Number(t);
    return Number.isFinite(n) ? n : undefined;
  };

  const buildCurrentFormMeta = useCallback((): GallerySlideMeta => {
    const cleanedLoras = loras
      .map((l) => ({
        name: l.name.trim(),
        strengthModel: l.strengthModel,
        strengthClip: l.strengthClip,
      }))
      .filter((l) => l.name.length > 0);

    const hasComfyFields = Boolean(
      model.trim() ||
        vae.trim() ||
        clip.trim() ||
        cleanedLoras.length > 0 ||
        sampler.trim() ||
        scheduler.trim() ||
        steps.trim() ||
        cfg.trim() ||
        seed.trim() ||
        denoise.trim() ||
        width.trim() ||
        height.trim() ||
        clipSkip.trim() ||
        upscaler.trim() ||
        rawPromptJson.trim() ||
        rawWorkflowJson.trim() ||
        rawParametersText.trim()
    );

    const comfyObj: ComfyMetadata | undefined =
      itemType === 'comfyui' && hasComfyFields
        ? {
            model: model.trim() || undefined,
            vae: vae.trim() || undefined,
            clip: clip.trim() || undefined,
            loras: cleanedLoras.length > 0 ? cleanedLoras : undefined,
            sampler: sampler.trim() || undefined,
            scheduler: scheduler.trim() || undefined,
            steps: toNumOpt(steps),
            cfg: toNumOpt(cfg),
            seed: seed.trim() || undefined,
            denoise: toNumOpt(denoise),
            width: toNumOpt(width),
            height: toNumOpt(height),
            clipSkip: toNumOpt(clipSkip),
            upscaler: upscaler.trim() || undefined,
            nodeCount,
            format: metaFormat,
            rawPromptJson: rawPromptJson.trim() || undefined,
            rawWorkflowJson: rawWorkflowJson.trim() || undefined,
            rawParametersText: rawParametersText.trim() || undefined,
          }
        : undefined;

    return {
      positivePrompt: positivePrompt.trim() || undefined,
      negativePrompt: negativePrompt.trim() || undefined,
      comfy: comfyObj,
    };
  }, [
    itemType,
    positivePrompt,
    negativePrompt,
    model,
    vae,
    clip,
    loras,
    sampler,
    scheduler,
    steps,
    cfg,
    seed,
    denoise,
    width,
    height,
    clipSkip,
    upscaler,
    nodeCount,
    metaFormat,
    rawPromptJson,
    rawWorkflowJson,
    rawParametersText,
  ]);

  const applyComfyParsed = useCallback(
    (parsed: { positivePrompt?: string; negativePrompt?: string; comfy?: ComfyMetadata }) => {
      setPositivePrompt(parsed.positivePrompt || '');
      setNegativePrompt(parsed.negativePrompt || '');
      const c = parsed.comfy;
      setModel(c?.model || '');
      setVae(c?.vae || '');
      setClip(c?.clip || '');
      setSampler(c?.sampler || '');
      setScheduler(c?.scheduler || '');
      setSteps(c?.steps !== undefined ? String(c.steps) : '');
      setCfg(c?.cfg !== undefined ? String(c.cfg) : '');
      setSeed(c?.seed || '');
      setDenoise(c?.denoise !== undefined ? String(c.denoise) : '');
      setWidth(c?.width !== undefined ? String(c.width) : '');
      setHeight(c?.height !== undefined ? String(c.height) : '');
      setClipSkip(c?.clipSkip !== undefined ? String(c.clipSkip) : '');
      setUpscaler(c?.upscaler || '');
      setLoras(c?.loras || []);
      setRawPromptJson(c?.rawPromptJson || '');
      setRawWorkflowJson(c?.rawWorkflowJson || '');
      setRawParametersText(c?.rawParametersText || '');
      setNodeCount(c?.nodeCount);
      setMetaFormat(c?.format || 'manual');
    },
    []
  );

  const handleSelectSlide = useCallback(
    (nextIdx: number) => {
      if (nextIdx === safeActiveIdx || nextIdx < 0 || nextIdx >= galleryItems.length) return;
      const snapshot = buildCurrentFormMeta();
      const target = galleryItems[nextIdx];
      setGalleryItems((prev) =>
        prev.map((item, i) =>
          i === safeActiveIdx
            ? {
                ...item,
                positivePrompt: snapshot.positivePrompt,
                negativePrompt: snapshot.negativePrompt,
                comfy: snapshot.comfy,
                metaDetected:
                  item.metaDetected || Boolean(snapshot.positivePrompt || snapshot.comfy),
              }
            : item
        )
      );
      setActiveSlideIdx(nextIdx);
      applyComfyParsed({
        positivePrompt: target.positivePrompt,
        negativePrompt: target.negativePrompt,
        comfy: target.comfy,
      });
    },
    [applyComfyParsed, buildCurrentFormMeta, galleryItems, safeActiveIdx]
  );

  const handleApplyPromptToAll = useCallback(() => {
    setGalleryItems((prev) =>
      prev.map((item) => ({
        ...item,
        positivePrompt: positivePrompt.trim() || undefined,
        negativePrompt: negativePrompt.trim() || undefined,
      }))
    );
    setParseStatus({
      kind: 'success',
      text: `Copied current Positive & Negative Prompt to all ${galleryItems.length} images.`,
    });
  }, [galleryItems.length, negativePrompt, positivePrompt]);

  const readImageData = (file: File): Promise<{ url: string; width?: number; height?: number }> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== 'string') {
          reject(new Error('Failed to read image'));
          return;
        }
        const dataUrl = reader.result;
        const img = new Image();
        img.onload = () => resolve({ url: dataUrl, width: img.width, height: img.height });
        img.onerror = () => resolve({ url: dataUrl });
        img.src = dataUrl;
      };
      reader.onerror = () => reject(reader.error || new Error('Failed to read image'));
      reader.readAsDataURL(file);
    });

  const handleFiles = useCallback(
    async (fileList?: FileList | File[] | null) => {
      if (!fileList) return;
      const files = Array.from(fileList);
      if (files.length === 0) return;

      // Handle standalone .json workflow file first
      const jsonFile = files.find(
        (f) => f.name.toLowerCase().endsWith('.json') || f.type === 'application/json'
      );
      if (jsonFile) {
        const text = await jsonFile.text();
        const parsed = parseComfyJsonText(text);
        if (parsed) {
          setItemType('comfyui');
          applyComfyParsed(parsed);
          setParseStatus({
            kind: 'success',
            text: `Imported ComfyUI JSON (${jsonFile.name}) — ${parsed.comfy.nodeCount ?? 0} nodes extracted.`,
          });
        } else {
          setParseStatus({
            kind: 'info',
            text: 'Could not recognize ComfyUI nodes in that JSON file.',
          });
        }
      }

      const imageFiles = files.filter((f) => f.type.startsWith('image/'));
      if (imageFiles.length === 0) {
        if (!jsonFile) {
          setErrors((prev) => ({
            ...prev,
            media: 'Select image file(s) (PNG, JPG, WebP) or a ComfyUI .json workflow.',
          }));
        }
        return;
      }

      const hadExisting = galleryItems.length > 0;
      const currentSnapshot = hadExisting ? buildCurrentFormMeta() : null;
      const addedItems: DraftGalleryItem[] = [];
      let detectedCount = 0;
      let firstDuplicatePin: Pin | null = null;
      let duplicateCount = 0;

      for (let i = 0; i < imageFiles.length; i++) {
        const file = imageFiles[i];
        const fileHash = await computeFileSha256Hex(file);

        // 1. Block images already present in the Vault
        const dupInVault = findDuplicatePin(existingPins, initialPin?.id, fileHash, file);
        if (dupInVault) {
          duplicateCount++;
          if (!firstDuplicatePin) firstDuplicatePin = dupInVault;
          continue;
        }

        // 2. Block images already added to this draft gallery
        const dupInDraft =
          galleryItems.some(
            (g) =>
              (fileHash && g.sha256 === fileHash) ||
              (file.name && g.fileInfo?.fileName === file.name && g.fileInfo?.fileSizeBytes === file.size)
          ) ||
          addedItems.some(
            (g) =>
              (fileHash && g.sha256 === fileHash) ||
              (file.name && g.fileInfo?.fileName === file.name && g.fileInfo?.fileSizeBytes === file.size)
          );
        if (dupInDraft) {
          duplicateCount++;
          continue;
        }

        const meta = await parseImageFile(file);
        const imgData = await readImageData(file);

        const nextInfo: FileInfo = {
          ...meta.fileInfo,
          width: imgData.width,
          height: imgData.height,
        };

        const comfyMeta = meta.detected && meta.comfy ? { ...meta.comfy } : undefined;
        if (comfyMeta && !comfyMeta.width && !comfyMeta.height && imgData.width && imgData.height) {
          comfyMeta.width = imgData.width;
          comfyMeta.height = imgData.height;
        }
        if (meta.detected) detectedCount++;

        addedItems.push({
          url: imgData.url,
          rawFile: file,
          sha256: fileHash || undefined,
          fileInfo: nextInfo,
          positivePrompt: meta.positivePrompt,
          negativePrompt: meta.negativePrompt,
          comfy: comfyMeta,
          metaDetected: meta.detected,
        });

        // Update cover aspect ratio when first image of an empty post is uploaded
        if (!hadExisting && addedItems.length === 1 && imgData.width && imgData.height) {
          const ratio = Math.min(1.6, Math.max(0.5, imgData.width / imgData.height));
          setAspectRatio(Number(ratio.toFixed(3)));
        }
      }

      if (addedItems.length === 0 && duplicateCount > 0) {
        const msg = firstDuplicatePin
          ? `Image already exists in your vault ("${firstDuplicatePin.title}"). Duplicate upload skipped.`
          : 'Duplicate image already in this draft — skipped.';
        setErrors((prev) => ({ ...prev, media: msg }));
        setParseStatus({
          kind: 'warning',
          text: msg,
          duplicatePin: firstDuplicatePin || undefined,
        });
        return;
      }

      const dupSuffix =
        duplicateCount > 0
          ? ` (${duplicateCount} duplicate image${duplicateCount > 1 ? 's' : ''} skipped)`
          : '';

      if (detectedCount > 0) {
        setItemType('comfyui');
        if (!hadExisting) {
          const first = addedItems[0];
          applyComfyParsed({
            positivePrompt: first.positivePrompt,
            negativePrompt: first.negativePrompt,
            comfy: first.comfy,
          });
          setActiveSlideIdx(0);
        }
        setParseStatus({
          kind: 'success',
          text:
            (addedItems.length > 1
              ? `ComfyUI metadata parsed from ${detectedCount} / ${addedItems.length} images — click any thumbnail to view or edit its own prompt & seed.`
              : addedItems[0].metaDetected
                ? `ComfyUI metadata detected — ${addedItems[0].comfy?.nodeCount ?? 0} nodes${addedItems[0].comfy?.model ? ` · ${addedItems[0].comfy.model}` : ''}${addedItems[0].positivePrompt ? ' · Prompt' : ''}${addedItems[0].comfy?.seed ? ` · Seed ${addedItems[0].comfy.seed}` : ''}`
                : `Metadata detected on ${detectedCount} new image.`) + dupSuffix,
          duplicatePin: firstDuplicatePin || undefined,
        });
      } else if (!hadExisting) {
        setParseStatus({
          kind: duplicateCount > 0 ? 'warning' : 'info',
          text:
            (addedItems.length > 1
              ? `Added ${addedItems.length} images. No embedded ComfyUI metadata found — fill details manually or import a .json workflow.`
              : 'No embedded metadata found. You can fill details manually or import a ComfyUI .json file.') +
            dupSuffix,
          duplicatePin: firstDuplicatePin || undefined,
        });
      } else if (duplicateCount > 0) {
        setParseStatus({
          kind: 'warning',
          text: `Added ${addedItems.length} image(s).${dupSuffix}`,
          duplicatePin: firstDuplicatePin || undefined,
        });
      }

      if (addedItems.length > 0) {
        setGalleryItems((prev) => {
          const updatedPrev =
            currentSnapshot && prev[safeActiveIdx]
              ? prev.map((it, idx) =>
                  idx === safeActiveIdx
                    ? {
                        ...it,
                        positivePrompt: currentSnapshot.positivePrompt,
                        negativePrompt: currentSnapshot.negativePrompt,
                        comfy: currentSnapshot.comfy,
                      }
                    : it
                )
              : prev;
          return [...updatedPrev, ...addedItems];
        });
        setMediaMode('upload');
        setErrors((prev) => ({ ...prev, media: undefined }));

        if (!title.trim() && addedItems[0]?.fileInfo?.fileName && !addedItems[0].fileInfo.fileName.startsWith('image.')) {
          setTitle(titleFromFilename(addedItems[0].fileInfo.fileName));
        }
      }
    },
    [applyComfyParsed, buildCurrentFormMeta, existingPins, galleryItems, initialPin?.id, safeActiveIdx, title]
  );

  const handleAddImageUrl = () => {
    const trimmed = imageUrlInput.trim();
    if (!trimmed) return;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('Invalid');
    } catch {
      setErrors((prev) => ({ ...prev, media: 'Enter a valid http:// or https:// image URL.' }));
      return;
    }

    const dupInVault = existingPins.find(
      (p) => p.id !== initialPin?.id && (p.imageUrl === trimmed || p.galleryUrls?.includes(trimmed))
    );
    if (dupInVault) {
      setErrors((prev) => ({
        ...prev,
        media: `Image URL already exists in your vault ("${dupInVault.title}").`,
      }));
      setParseStatus({
        kind: 'warning',
        text: `Image URL already exists in your vault ("${dupInVault.title}").`,
        duplicatePin: dupInVault,
      });
      return;
    }

    if (galleryItems.some((g) => g.url === trimmed)) {
      setErrors((prev) => ({ ...prev, media: 'That image URL is already in this post.' }));
      return;
    }

    const targetIdx = galleryItems.length;
    setGalleryItems((prev) => [...prev, { url: trimmed }]);
    setImageUrlInput('');
    setErrors((prev) => ({ ...prev, media: undefined }));

    // Measure natural aspect ratio asynchronously for clean masonry layout
    const probe = new Image();
    probe.onload = () => {
      const w = probe.naturalWidth;
      const h = probe.naturalHeight;
      if (w > 0 && h > 0) {
        setGalleryItems((prev) =>
          prev.map((item, i) =>
            i === targetIdx && item.url === trimmed
              ? { ...item, fileInfo: { ...item.fileInfo, width: w, height: h } }
              : item
          )
        );
        if (targetIdx === 0) {
          const ratio = Math.min(1.6, Math.max(0.5, w / h));
          setAspectRatio(Number(ratio.toFixed(3)));
        }
      }
    };
    probe.src = trimmed;
  };

  const handleRemoveGalleryItem = (idx: number) => {
    const nextItems = galleryItems.filter((_, i) => i !== idx);
    setGalleryItems(nextItems);
    if (nextItems.length === 0) {
      setActiveSlideIdx(0);
      return;
    }
    const nextActive = Math.min(safeActiveIdx, nextItems.length - 1);
    setActiveSlideIdx(nextActive);
    if (idx === safeActiveIdx) {
      const target = nextItems[nextActive];
      applyComfyParsed({
        positivePrompt: target.positivePrompt,
        negativePrompt: target.negativePrompt,
        comfy: target.comfy,
      });
    }
    if (idx === 0 && nextItems[0]?.fileInfo?.width && nextItems[0]?.fileInfo?.height) {
      const ratio = Math.min(1.6, Math.max(0.5, nextItems[0].fileInfo.width / nextItems[0].fileInfo.height));
      setAspectRatio(Number(ratio.toFixed(3)));
    }
  };

  const handleMoveGalleryItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= galleryItems.length) return;
    const snapshot = buildCurrentFormMeta();
    const next = galleryItems.map((it, i) =>
      i === safeActiveIdx
        ? { ...it, positivePrompt: snapshot.positivePrompt, negativePrompt: snapshot.negativePrompt, comfy: snapshot.comfy }
        : it
    );
    const temp = next[idx];
    next[idx] = next[target];
    next[target] = temp;
    setGalleryItems(next);
    if (safeActiveIdx === idx) setActiveSlideIdx(target);
    else if (safeActiveIdx === target) setActiveSlideIdx(idx);
    if (next[0]?.fileInfo?.width && next[0]?.fileInfo?.height) {
      const ratio = Math.min(1.6, Math.max(0.5, next[0].fileInfo.width / next[0].fileInfo.height));
      setAspectRatio(Number(ratio.toFixed(3)));
    }
  };

  const handleSetCover = (idx: number) => {
    if (idx === 0) return;
    const snapshot = buildCurrentFormMeta();
    const synced = galleryItems.map((it, i) =>
      i === safeActiveIdx
        ? { ...it, positivePrompt: snapshot.positivePrompt, negativePrompt: snapshot.negativePrompt, comfy: snapshot.comfy }
        : it
    );
    const picked = synced[idx];
    if (!picked) return;
    const next = [picked, ...synced.filter((_, i) => i !== idx)];
    setGalleryItems(next);
    setActiveSlideIdx(0);
    applyComfyParsed({
      positivePrompt: picked.positivePrompt,
      negativePrompt: picked.negativePrompt,
      comfy: picked.comfy,
    });
    if (picked.fileInfo?.width && picked.fileInfo?.height) {
      const ratio = Math.min(1.6, Math.max(0.5, picked.fileInfo.width / picked.fileInfo.height));
      setAspectRatio(Number(ratio.toFixed(3)));
    }
  };

  // Support Ctrl+V pasting images directly from Pinterest/Pixiv/browser (appends to gallery!)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        const hasImage = Array.from(e.clipboardData?.items || []).some((i) =>
          i.type.startsWith('image/')
        );
        if (!hasImage) return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedFiles: File[] = [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) pastedFiles.push(blob);
        }
      }
      if (pastedFiles.length > 0) {
        e.preventDefault();
        void handleFiles(pastedFiles);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFiles]);

  const handleImportJsonFile = async (file?: File) => {
    if (!file) return;
    const text = await file.text();
    const parsed = parseComfyJsonText(text);
    if (parsed) {
      applyComfyParsed(parsed);
      setParseStatus({
        kind: 'success',
        text: `Imported ${file.name} — ${parsed.comfy.nodeCount ?? 0} nodes extracted.`,
      });
    } else {
      setParseStatus({
        kind: 'info',
        text: 'That JSON file does not look like a ComfyUI API prompt or workflow.',
      });
    }
  };

  const handleAddLora = () => {
    setLoras((prev) => [...prev, { name: '', strengthModel: 0.8 }]);
  };

  const handleUpdateLora = (idx: number, patch: Partial<LoraEntry>) => {
    setLoras((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const handleRemoveLora = (idx: number) => {
    setLoras((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadState?.active) return;

    const nextErrors = validatePinDraft({
      title,
      imageUrl: primaryImageUrl,
      artworkVariant: initialPin?.artworkVariant,
      sourceUrl,
    });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const tags = tagsInput
      .split(',')
      .map((t) => t.trim().toLowerCase().replace(/^#/, ''))
      .filter(Boolean);

    // Commit current active slide edits into the gallery list before saving
    const currentSnapshot = buildCurrentFormMeta();
    const syncedGallery: DraftGalleryItem[] =
      galleryItems.length > 0
        ? galleryItems.map((item, i) =>
            i === safeActiveIdx
              ? {
                  ...item,
                  positivePrompt: currentSnapshot.positivePrompt,
                  negativePrompt: currentSnapshot.negativePrompt,
                  comfy: currentSnapshot.comfy,
                }
              : item
          )
        : [];

    // Real-time byte-accurate multipart upload to server -> AES-256-GCM -> Backblaze B2
    const finalUrls = syncedGallery.map((g) => g.url);
    const finalThumbUrls: string[] = syncedGallery.map((g) => g.thumbUrl || '');
    const uploadedKeysThisRun: string[] = [];
    const pendingUploads = serverUploadEnabled
      ? syncedGallery
          .map((item, idx) => ({ item, idx }))
          .filter(({ item }) => Boolean(item.rawFile) || item.url.startsWith('data:'))
      : [];

    if (pendingUploads.length > 0) {
      const prepared = pendingUploads.map(({ item, idx }) => {
        const blob: Blob = item.rawFile || dataUrlToBlob(item.url);
        const name = item.fileInfo?.fileName || `image-${idx + 1}.png`;
        return { idx, blob, name, size: blob.size };
      });
      const totalBytes = prepared.reduce((sum, p) => sum + p.size, 0);
      let completedBytes = 0;
      const startedAt = Date.now();

      try {
        for (let step = 0; step < prepared.length; step++) {
          const entry = prepared[step];
          setUploadState({
            active: true,
            percent: totalBytes > 0 ? Math.round((completedBytes / totalBytes) * 100) : 0,
            phase: 'uploading',
            label: `Uploading image ${step + 1} / ${prepared.length} (${entry.name})`,
            detail: `${formatFileSize(completedBytes)} / ${formatFileSize(totalBytes)}`,
          });

          const uploaded = await uploadMediaFileWithProgress(
            entry.blob,
            entry.name,
            (evt) => {
              const fileWeight = entry.size / Math.max(1, totalBytes);
              const basePct = (completedBytes / Math.max(1, totalBytes)) * 100;
              const pct = Math.min(99, Math.round(basePct + evt.percent * fileWeight));
              const elapsedSec = Math.max(0.1, (Date.now() - startedAt) / 1000);
              const speedBytesPerSec = evt.loaded / elapsedSec;
              const speedLabel = `${(speedBytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;

              let label = `Uploading ${step + 1}/${prepared.length} to server...`;
              let detail = `${formatFileSize(evt.loaded)} / ${formatFileSize(evt.total)} · ${speedLabel}`;
              if (evt.phase === 'encrypting') {
                label = `Encrypting (AES-256-GCM) image ${step + 1}/${prepared.length}...`;
                detail = `${formatFileSize(entry.size)} preparing encrypted stream`;
              } else if (evt.phase === 'b2-uploading') {
                label = `Uploading ${step + 1}/${prepared.length} to Backblaze B2...`;
                detail = `${formatFileSize(evt.loaded)} / ${formatFileSize(evt.total)} encrypted bytes sent`;
              } else if (evt.phase === 'done') {
                label = `Uploaded ${step + 1}/${prepared.length} to Backblaze B2`;
                detail = `${formatFileSize(entry.size)} verified & encrypted`;
              }

              setUploadState({
                active: true,
                percent: pct,
                phase: evt.phase === 'done' ? 'saving' : evt.phase,
                label,
                detail,
              });
            }
          );

          if (!uploaded.deduplicated && uploaded.key) {
            uploadedKeysThisRun.push(uploaded.key);
          }

          // Cache local preview URL so PinDetailView displays instantaneously at 0ms!
          const localPreview = syncedGallery[entry.idx]?.url;
          if (localPreview && localPreview.startsWith('data:')) {
            rememberPreviewUrl(uploaded.url, localPreview);

            // Generate a tiny ~50KB WebP thumbnail in the browser (zero VPS CPU load!)
            // so the Home grid loads 300x faster & saves 99% Backblaze B2 egress!
            setUploadState({
              active: true,
              percent: Math.min(99, Math.round(((completedBytes + entry.size) / Math.max(1, totalBytes)) * 100)),
              phase: 'saving',
              label: `Creating fast WebP thumbnail ${step + 1}/${prepared.length}...`,
              detail: 'Original PNG stays untouched with full ComfyUI metadata',
            });
            const thumbBlob = await generateWebpThumbnailBlob(localPreview, 600, 0.8);
            if (thumbBlob) {
              try {
                const thumbUpload = await uploadMediaFileWithProgress(
                  thumbBlob,
                  `thumb-${entry.idx + 1}.webp`,
                  () => {},
                  'thumb'
                );
                if (!thumbUpload.deduplicated && thumbUpload.key) {
                  uploadedKeysThisRun.push(thumbUpload.key);
                }
                finalThumbUrls[entry.idx] = thumbUpload.url;
                rememberPreviewUrl(thumbUpload.url, localPreview);
              } catch {
                // Non-fatal: fallback gracefully to full image if thumbnail fails
              }
            }
          }

          finalUrls[entry.idx] = uploaded.url;
          completedBytes += entry.size;
        }

        setUploadState({
          active: true,
          percent: 100,
          phase: 'saving',
          label: 'Saving metadata & workflow JSON...',
          detail: `${formatFileSize(totalBytes)} uploaded & encrypted`,
        });
      } catch (err) {
        // Clean up any newly uploaded B2 objects from this aborted/failed batch so no orphans remain
        if (uploadedKeysThisRun.length > 0) {
          void cleanupOrphanUploadedKeys(uploadedKeysThisRun);
        }
        setUploadState({
          active: false,
          percent: 0,
          phase: 'error',
          label: 'Upload failed',
          detail: '',
          error: err instanceof Error ? err.message : 'Failed to upload image(s) to server.',
        });
        return;
      }
    }

    const coverItem = syncedGallery[0];
    const finalPositive = coverItem ? coverItem.positivePrompt : currentSnapshot.positivePrompt;
    const finalNegative = coverItem ? coverItem.negativePrompt : currentSnapshot.negativePrompt;
    const finalComfy = coverItem ? coverItem.comfy : currentSnapshot.comfy;
    const finalPrimaryUrl = finalUrls[0] || primaryImageUrl || undefined;

    const pinPayload: Pin = {
      id: initialPin?.id || `pin_vault_${Date.now()}`,
      type: itemType,
      rating: contentRating,
      title: title.trim(),
      description: description.trim(),
      category,
      imageUrl: finalPrimaryUrl,
      thumbnailUrl: finalThumbUrls[0] || undefined,
      galleryUrls: finalUrls.length > 1 ? finalUrls : undefined,
      galleryThumbUrls:
        finalUrls.length > 1 && finalThumbUrls.some(Boolean)
          ? finalThumbUrls.map((t, i) => t || finalUrls[i])
          : undefined,
      artworkVariant: !finalPrimaryUrl ? initialPin?.artworkVariant : undefined,
      aspectRatio,
      positivePrompt: finalPositive,
      negativePrompt: finalNegative,
      comfy: itemType === 'comfyui' ? finalComfy : undefined,
      reference:
        itemType === 'reference'
          ? {
              platform,
              aiTool: aiTool.trim() || undefined,
              styleNotes: styleNotes.trim() || undefined,
            }
          : undefined,
      fileInfo: coverItem?.fileInfo,
      galleryFileInfo:
        syncedGallery.length > 1
          ? syncedGallery.map((g) => g.fileInfo || {})
          : undefined,
      galleryMeta:
        syncedGallery.length > 1
          ? syncedGallery.map((g) => ({
              positivePrompt: g.positivePrompt,
              negativePrompt: g.negativePrompt,
              comfy: itemType === 'comfyui' ? g.comfy : undefined,
              fileInfo: g.fileInfo,
            }))
          : undefined,
      creator: initialPin?.creator || {
        id: itemType === 'comfyui' ? 'c_comfy' : `c_${platform.toLowerCase().replace(/[^a-z]/g, '')}`,
        name: itemType === 'comfyui' ? 'ComfyUI Output' : `${platform} Ref`,
        username: profile.username,
        avatarBg: itemType === 'comfyui' ? '#111111' : '#E60023',
        avatarInitials: itemType === 'comfyui' ? 'CF' : platform.slice(0, 2).toUpperCase(),
        followers: 0,
      },
      sourceUrl: sourceUrl.trim() || undefined,
      sourceDomain: extractDomain(sourceUrl) || (itemType === 'reference' ? `${platform.toLowerCase().replace(/[^a-z]/g, '')}.com` : undefined),
      tags: tags.length > 0 ? tags : [category.toLowerCase()],
      likes: initialPin?.likes ?? 0,
      isLiked: initialPin?.isLiked ?? false,
      comments: initialPin?.comments || [],
      createdAt: initialPin?.createdAt || new Date().toISOString(),
      isUserCreated: true,
    };

    setUploadState(null);
    if (isEditing && onUpdatePin) {
      onUpdatePin(pinPayload, boardId || undefined);
    } else {
      onPublishPin(pinPayload, boardId || undefined);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1140px] px-3 sm:px-4 md:px-6 pb-20 md:pb-12 pt-4">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E5E5] pb-4">
        <div className="flex items-center gap-2">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              aria-label="Cancel"
              className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-[#F1F1F1]"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <div>
            <h1 className="text-[22px] font-bold tracking-tight text-[#111111]">
              {isEditing ? 'Edit Item & Metadata' : 'Add to Vault'}
            </h1>
            <p className="text-xs text-[#666666]">
              Drop a ComfyUI PNG to auto-extract metadata, or paste a reference image + AI prompt.
            </p>
          </div>
        </div>

        <button
          type="submit"
          form="create-pin-form"
          disabled={Boolean(uploadState?.active)}
          className="inline-flex items-center gap-2 rounded-full bg-[#111111] px-6 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#333333] disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {uploadState?.active ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span className="tabular-nums">
                {uploadState.phase === 'encrypting'
                  ? `Encrypting ${uploadState.percent}%`
                  : uploadState.phase === 'b2-uploading'
                    ? `B2 ${uploadState.percent}%`
                    : uploadState.phase === 'saving'
                      ? 'Saving...'
                      : `Uploading ${uploadState.percent}%`}
              </span>
            </>
          ) : (
            <span>{isEditing ? 'Save changes' : 'Save to Vault'}</span>
          )}
        </button>
      </div>

      {/* Real-time Upload Progress Bar */}
      {uploadState && (
        <div
          role={uploadState.phase === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`mb-6 rounded-2xl border p-4 ${
            uploadState.phase === 'error'
              ? 'border-[#FAD6DA] bg-[#FFF5F6] text-[#910000]'
              : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#111111]'
          }`}
        >
          <div className="flex items-center justify-between gap-3 text-sm">
            <div className="flex min-w-0 items-center gap-2">
              {uploadState.active && (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#111111]" />
              )}
              <span className="truncate font-semibold">{uploadState.label}</span>
            </div>
            {uploadState.phase !== 'error' && (
              <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-[#111111]">
                {uploadState.percent}%
              </span>
            )}
          </div>

          {uploadState.phase !== 'error' ? (
            <>
              <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[#E5E5E5]">
                <div
                  className={`h-full rounded-full transition-[width] duration-150 ${
                    uploadState.phase === 'encrypting'
                      ? 'bg-[#111111] animate-pulse'
                      : 'bg-[#111111]'
                  }`}
                  style={{ width: `${Math.max(2, uploadState.percent)}%` }}
                />
              </div>
              {uploadState.detail && (
                <p className="mt-2 font-mono text-[11.5px] text-[#5F5F5F] tabular-nums">
                  {uploadState.detail}
                </p>
              )}
            </>
          ) : (
            <p className="mt-1 text-xs font-medium text-[#B60000]">{uploadState.error}</p>
          )}
        </div>
      )}

      {/* Type Switcher & Content Rating (SFW / NSFW) */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="grid flex-1 min-w-[260px] max-w-[460px] grid-cols-2 gap-2 rounded-2xl bg-[#F2F2F2] p-1.5">
          <button
            type="button"
            onClick={() => setItemType('comfyui')}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition-all ${
              itemType === 'comfyui'
                ? 'bg-white text-[#111111] shadow-sm'
                : 'text-[#5F5F5F] hover:text-[#111111]'
            }`}
          >
            <Cpu className="h-4 w-4" />
            <span>ComfyUI Render</span>
          </button>
          <button
            type="button"
            onClick={() => setItemType('reference')}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition-all ${
              itemType === 'reference'
                ? 'bg-white text-[#111111] shadow-sm'
                : 'text-[#5F5F5F] hover:text-[#111111]'
            }`}
          >
            <Sparkles className="h-4 w-4 text-[#E60023]" />
            <span>Prompt Reference</span>
          </button>
        </div>

        <div
          role="group"
          aria-label="Content rating"
          className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#F2F2F2] p-1.5 min-w-[210px]"
        >
          <button
            type="button"
            aria-pressed={contentRating === 'sfw'}
            onClick={() => setContentRating('sfw')}
            className={`flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${
              contentRating === 'sfw'
                ? 'bg-zinc-900 text-white shadow-sm dark:bg-zinc-100 dark:text-zinc-900'
                : 'text-[#5F5F5F] hover:text-[#111111]'
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            <span>SFW</span>
          </button>
          <button
            type="button"
            aria-pressed={contentRating === 'nsfw'}
            onClick={() => setContentRating('nsfw')}
            className={`flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${
              contentRating === 'nsfw'
                ? 'bg-[#E60023] text-white shadow-sm'
                : 'text-[#5F5F5F] hover:text-[#E60023]'
            }`}
          >
            <ShieldAlert className="h-4 w-4" />
            <span>NSFW</span>
          </button>
        </div>
      </div>

      {/* Auto-parse status banner */}
      {parseStatus && (
        <div
          className={`mb-6 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border px-4 py-3 text-sm ${
            parseStatus.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : parseStatus.kind === 'warning'
                ? 'border-amber-300 bg-amber-50 text-amber-950'
                : 'border-[#E5E5E5] bg-[#F8F8F8] text-[#444444]'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {parseStatus.kind === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <Info
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  parseStatus.kind === 'warning' ? 'text-amber-700' : 'text-[#666666]'
                }`}
              />
            )}
            <span className="font-medium leading-snug">{parseStatus.text}</span>
          </div>
          {parseStatus.duplicatePin && onOpenPin && (
            <button
              type="button"
              onClick={() => onOpenPin(parseStatus.duplicatePin!.id)}
              className="shrink-0 rounded-full bg-[#111111] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#333333]"
            >
              Open existing pin
            </button>
          )}
        </div>
      )}

      <form
        id="create-pin-form"
        onSubmit={handleSubmit}
        noValidate
        className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]"
      >
        {/* Left: Media dropzone */}
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#F1F1F1] p-1">
            <button
              type="button"
              onClick={() => setMediaMode('upload')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
                mediaMode === 'upload'
                  ? 'bg-white text-[#111111] shadow-sm'
                  : 'text-[#5F5F5F] hover:text-[#111111]'
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload / Paste</span>
            </button>
            <button
              type="button"
              onClick={() => setMediaMode('url')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
                mediaMode === 'url'
                  ? 'bg-white text-[#111111] shadow-sm'
                  : 'text-[#5F5F5F] hover:text-[#111111]'
              }`}
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>Image URL</span>
            </button>
          </div>

          {mediaMode === 'upload' ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                void handleFiles(e.dataTransfer.files);
              }}
              className={`relative flex min-h-[380px] flex-col items-center justify-center overflow-hidden rounded-[24px] border-2 border-dashed p-4 text-center transition-colors ${
                dragActive
                  ? 'border-[#111111] bg-[#F0F4FF]'
                  : 'border-[#DADADA] bg-[#F6F6F6]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,image/gif,.json"
                className="sr-only"
                onChange={(e) => {
                  void handleFiles(e.target.files);
                  e.target.value = '';
                }}
              />

              {galleryItems.length > 0 || initialPin?.artworkVariant ? (
                <div className="w-full space-y-3">
                  {activePreviewItem?.url ? (
                    <div className="relative">
                      <img
                        src={activePreviewItem.url}
                        alt={`Page ${safeActiveIdx + 1} preview`}
                        className="max-h-[340px] w-full rounded-2xl object-contain bg-[#EAEAEA]"
                      />
                      {galleryItems.length > 1 && (
                        <span className="absolute right-2.5 top-2.5 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm tabular-nums">
                          {safeActiveIdx + 1} / {galleryItems.length}
                        </span>
                      )}
                      <span className="absolute left-2.5 top-2.5 rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] font-bold text-[#111111] shadow-sm">
                        {safeActiveIdx === 0 ? 'Cover' : `Page ${safeActiveIdx + 1}`}
                      </span>
                    </div>
                  ) : (
                    initialPin?.artworkVariant && (
                      <div className="overflow-hidden rounded-2xl" style={{ aspectRatio: String(aspectRatio) }}>
                        <ArtworkVisual variant={initialPin.artworkVariant} title={title} />
                      </div>
                    )
                  )}

                  {activePreviewFileInfo && (
                    <p className="font-mono text-[11px] text-[#666666]">
                      {[
                        activePreviewFileInfo.width && activePreviewFileInfo.height
                          ? `${activePreviewFileInfo.width}×${activePreviewFileInfo.height}`
                          : '',
                        formatFileSize(activePreviewFileInfo.fileSizeBytes),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}

                  {/* Multi-image Thumbnail Manager (click to edit each page's own metadata!) */}
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {galleryItems.map((item, idx) => (
                      <div
                        key={`${idx}_${item.url.slice(0, 24)}`}
                        onClick={() => handleSelectSlide(idx)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleSelectSlide(idx);
                          }
                        }}
                        aria-label={`Edit metadata for image ${idx + 1}`}
                        className={`group relative cursor-pointer overflow-hidden rounded-xl bg-[#E5E5E5] aspect-square transition-all ${
                          idx === safeActiveIdx
                            ? 'ring-2 ring-[#111111] opacity-100'
                            : 'opacity-80 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={item.url}
                          alt={`Page ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute left-1 top-1 inline-flex items-center gap-1 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                          {idx + 1}
                          {item.metaDetected && (
                            <span
                              title="Metadata detected"
                              className="h-1.5 w-1.5 rounded-full bg-emerald-400"
                            />
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveGalleryItem(idx);
                          }}
                          aria-label={`Remove image ${idx + 1}`}
                          className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white hover:bg-[#E60023]"
                        >
                          <X className="h-3 w-3" />
                        </button>
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-black/55 px-1 py-0.5 opacity-0 transition-opacity group-hover:opacity-100"
                        >
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveGalleryItem(idx, -1)}
                            aria-label={`Move image ${idx + 1} left`}
                            className="text-white disabled:opacity-30"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </button>
                          {idx !== 0 && (
                            <button
                              type="button"
                              onClick={() => handleSetCover(idx)}
                              aria-label={`Set image ${idx + 1} as cover`}
                              title="Set as cover"
                              className="text-amber-300 hover:text-amber-200"
                            >
                              <Star className="h-3 w-3 fill-amber-300" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={idx === galleryItems.length - 1}
                            onClick={() => handleMoveGalleryItem(idx, 1)}
                            aria-label={`Move image ${idx + 1} right`}
                            className="text-white disabled:opacity-30"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[#C8C8C8] bg-white/80 text-[11px] font-semibold text-[#444444] transition-colors hover:border-[#111111] hover:text-[#111111]"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#111111] text-white">
                    <ArrowUp className="h-5 w-5" />
                  </div>
                  <p className="text-[15px] font-semibold text-[#111111]">
                    Drop image(s) here or press Ctrl+V
                  </p>
                  <p className="mt-2 max-w-[260px] text-xs leading-relaxed text-[#666666]">
                    Supports single or multi-image sets (like Pixiv). ComfyUI PNG metadata auto-fills from your first embedded image.
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#111111] shadow-sm hover:bg-[#E5E5E5]"
                    >
                      Browse files
                    </button>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#EAEAEA] px-3 py-2 text-[11px] font-medium text-[#444444]">
                      <ClipboardPaste className="h-3.5 w-3.5" />
                      <span>Ctrl+V to paste</span>
                    </span>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3 rounded-[24px] bg-[#F7F7F7] p-4 border border-[#E5E5E5]">
              <div>
                <label htmlFor="pin-image-url" className="block text-xs font-semibold text-[#5F5F5F] mb-1.5">
                  Add Image URL
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="pin-image-url"
                    type="url"
                    value={imageUrlInput}
                    onChange={(e) => {
                      setImageUrlInput(e.target.value);
                      setErrors((prev) => ({ ...prev, media: undefined }));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddImageUrl();
                      }
                    }}
                    placeholder="https://..."
                    className="flex-1 min-w-0 rounded-xl border border-[#DADADA] bg-white px-3.5 py-2.5 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddImageUrl}
                    className="shrink-0 rounded-xl bg-[#111111] px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-[#333333]"
                  >
                    Add
                  </button>
                </div>
              </div>
              {galleryItems.length > 0 ? (
                <div className="grid grid-cols-3 gap-2">
                  {galleryItems.map((item, idx) => (
                    <div
                      key={`${idx}_${item.url}`}
                      className={`relative overflow-hidden rounded-xl bg-[#EAEAEA] aspect-square ${
                        idx === 0 ? 'ring-2 ring-[#111111]' : ''
                      }`}
                    >
                      <img
                        src={item.url}
                        alt={`URL ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute left-1 top-1 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                        {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveGalleryItem(idx)}
                        aria-label={`Remove URL ${idx + 1}`}
                        className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white hover:bg-[#E60023]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex h-[240px] items-center justify-center rounded-2xl border border-dashed border-[#DADADA] bg-white text-xs text-[#767676] px-4 text-center">
                  Paste one or more image URLs and click Add (tip: uploading or Ctrl+V saves images offline in IndexedDB!)
                </div>
              )}
            </div>
          )}

          {errors.media && (
            <p role="alert" className="text-xs font-medium text-[#B60000]">
              {errors.media}
            </p>
          )}
        </div>

        {/* Right: Structured Prompt + Metadata Form */}
        <div className="flex flex-col gap-5">
          {/* Title */}
          <div>
            <label htmlFor="pin-title-input" className="mb-1.5 block text-[13px] font-semibold text-[#111111]">
              Title *
            </label>
            <input
              id="pin-title-input"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
              }}
              placeholder={
                itemType === 'comfyui'
                  ? 'e.g., Golden Hour Courtyard — Flux test'
                  : 'e.g., Soft Anime Portrait Lighting (Pixiv Ref)'
              }
              className={`w-full rounded-2xl border px-4 py-2.5 text-[14.5px] text-[#111111] placeholder:text-[#8A8A8A] focus:outline-none ${
                errors.title
                  ? 'border-[#E60023] bg-[#FDECEE]/25'
                  : 'border-[#CDCDCD] bg-white focus:border-[#111111]'
              }`}
            />
            {errors.title && (
              <p role="alert" className="mt-1 text-xs font-medium text-[#B60000]">
                {errors.title}
              </p>
            )}
          </div>

          {/* Active slide indicator when managing 2+ images */}
          {galleryItems.length > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E5E5E5] bg-[#F7F7F7] px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-[#111111] px-2.5 py-0.5 font-bold text-white tabular-nums">
                  Page {safeActiveIdx + 1} / {galleryItems.length}
                </span>
                <span className="font-medium text-[#444444]">
                  Editing prompt &amp; metadata for this image
                </span>
              </div>
              <button
                type="button"
                onClick={handleApplyPromptToAll}
                className="font-semibold text-[#111111] underline hover:text-[#E60023]"
              >
                Apply prompt to all
              </button>
            </div>
          )}

          {/* Positive Prompt */}
          <div>
            <label htmlFor="pin-pos-prompt" className="mb-1.5 block text-[13px] font-semibold text-[#111111]">
              Positive Prompt
            </label>
            <textarea
              id="pin-pos-prompt"
              rows={5}
              value={positivePrompt}
              onChange={(e) => setPositivePrompt(e.target.value)}
              placeholder="Paste the prompt extracted by AI or auto-loaded from your ComfyUI PNG..."
              className="w-full resize-y rounded-2xl border border-[#CDCDCD] bg-[#FAFAFA] px-4 py-3 font-mono text-[12.5px] leading-relaxed text-[#111111] placeholder:font-sans placeholder:text-[#8A8A8A] focus:border-[#111111] focus:bg-white focus:outline-none"
            />
          </div>

          {/* Negative Prompt */}
          <div>
            <label htmlFor="pin-neg-prompt" className="mb-1.5 block text-[13px] font-semibold text-[#5F5F5F]">
              Negative Prompt (optional)
            </label>
            <textarea
              id="pin-neg-prompt"
              rows={2}
              value={negativePrompt}
              onChange={(e) => setNegativePrompt(e.target.value)}
              placeholder="blurry, lowres, watermark, deformed hands..."
              className="w-full resize-y rounded-2xl border border-[#DCDCDC] bg-[#FAFAFA] px-4 py-2.5 font-mono text-[12px] leading-relaxed text-[#333333] placeholder:font-sans placeholder:text-[#8A8A8A] focus:border-[#111111] focus:bg-white focus:outline-none"
            />
          </div>

          {/* Reference Specific Fields */}
          {itemType === 'reference' && (
            <div className="rounded-2xl border border-[#EFEFEF] bg-[#FAFAFA] p-4 space-y-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#111111]">
                Reference Details
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="ref-platform" className="mb-1 block text-xs font-semibold text-[#5F5F5F]">
                    Source Platform
                  </label>
                  <select
                    id="ref-platform"
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value as SourcePlatform)}
                    className="w-full rounded-xl border border-[#D4D4D4] bg-white px-3 py-2 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                  >
                    {SOURCE_PLATFORMS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="ref-aitool" className="mb-1 block text-xs font-semibold text-[#5F5F5F]">
                    Prompted With
                  </label>
                  <select
                    id="ref-aitool"
                    value={aiTool}
                    onChange={(e) => setAiTool(e.target.value)}
                    className="w-full rounded-xl border border-[#D4D4D4] bg-white px-3 py-2 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                  >
                    {AI_PROMPT_TOOLS.map((tool) => (
                      <option key={tool} value={tool}>
                        {tool}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="ref-style-notes" className="mb-1 block text-xs font-semibold text-[#5F5F5F]">
                  Style / Breakdown Notes (optional)
                </label>
                <textarea
                  id="ref-style-notes"
                  rows={2}
                  value={styleNotes}
                  onChange={(e) => setStyleNotes(e.target.value)}
                  placeholder="Kenapa gambar ini bagus, lighting arah mana, warna dominan, atau tips buat dipakai di Flux/SDXL..."
                  className="w-full resize-none rounded-xl border border-[#D4D4D4] bg-white px-3 py-2 text-sm text-[#111111] placeholder:text-[#8A8A8A] focus:border-[#111111] focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* ComfyUI Specific Metadata Fields */}
          {itemType === 'comfyui' && (
            <div className="rounded-2xl border border-[#EFEFEF] bg-[#FAFAFA] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#111111]">
                  ComfyUI Generation Metadata
                </p>
                <div>
                  <input
                    ref={jsonInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="sr-only"
                    onChange={(e) => void handleImportJsonFile(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    onClick={() => jsonInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white border border-[#DCDCDC] px-3 py-1 text-[11px] font-semibold text-[#111111] hover:bg-[#EAEAEA]"
                  >
                    <Code2 className="h-3 w-3" />
                    <span>Import .json workflow</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="cf-model" className="mb-1 block text-xs font-semibold text-[#5F5F5F]">
                    Checkpoint / Model
                  </label>
                  <input
                    id="cf-model"
                    type="text"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="flux1-dev-fp8.safetensors"
                    className="w-full rounded-xl border border-[#D4D4D4] bg-white px-3 py-2 font-mono text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="cf-sampler" className="mb-1 block text-xs font-semibold text-[#5F5F5F]">
                    Sampler
                  </label>
                  <input
                    id="cf-sampler"
                    type="text"
                    value={sampler}
                    onChange={(e) => setSampler(e.target.value)}
                    placeholder="euler / dpmpp_2m_sde"
                    className="w-full rounded-xl border border-[#D4D4D4] bg-white px-3 py-2 font-mono text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="cf-scheduler" className="mb-1 block text-xs font-semibold text-[#5F5F5F]">
                    Scheduler
                  </label>
                  <input
                    id="cf-scheduler"
                    type="text"
                    value={scheduler}
                    onChange={(e) => setScheduler(e.target.value)}
                    placeholder="simple / karras / beta"
                    className="w-full rounded-xl border border-[#D4D4D4] bg-white px-3 py-2 font-mono text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="cf-seed" className="mb-1 block text-xs font-semibold text-[#5F5F5F]">
                    Seed
                  </label>
                  <input
                    id="cf-seed"
                    type="text"
                    value={seed}
                    onChange={(e) => setSeed(e.target.value)}
                    placeholder="849201745231"
                    className="w-full rounded-xl border border-[#D4D4D4] bg-white px-3 py-2 font-mono text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="cf-steps" className="mb-1 block text-xs font-semibold text-[#5F5F5F]">
                      Steps
                    </label>
                    <input
                      id="cf-steps"
                      type="number"
                      value={steps}
                      onChange={(e) => setSteps(e.target.value)}
                      placeholder="28"
                      className="w-full rounded-xl border border-[#D4D4D4] bg-white px-2.5 py-2 font-mono text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="cf-cfg" className="mb-1 block text-xs font-semibold text-[#5F5F5F]">
                      CFG
                    </label>
                    <input
                      id="cf-cfg"
                      type="number"
                      step="0.1"
                      value={cfg}
                      onChange={(e) => setCfg(e.target.value)}
                      placeholder="3.5"
                      className="w-full rounded-xl border border-[#D4D4D4] bg-white px-2.5 py-2 font-mono text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="cf-denoise" className="mb-1 block text-xs font-semibold text-[#5F5F5F]">
                      Denoise
                    </label>
                    <input
                      id="cf-denoise"
                      type="number"
                      step="0.05"
                      value={denoise}
                      onChange={(e) => setDenoise(e.target.value)}
                      placeholder="1.0"
                      className="w-full rounded-xl border border-[#D4D4D4] bg-white px-2.5 py-2 font-mono text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="cf-vae" className="mb-1 block text-xs font-semibold text-[#5F5F5F]">
                    VAE
                  </label>
                  <input
                    id="cf-vae"
                    type="text"
                    value={vae}
                    onChange={(e) => setVae(e.target.value)}
                    placeholder="ae.safetensors"
                    className="w-full rounded-xl border border-[#D4D4D4] bg-white px-3 py-2 font-mono text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="cf-w" className="mb-1 block text-xs font-semibold text-[#5F5F5F]">
                      Width
                    </label>
                    <input
                      id="cf-w"
                      type="number"
                      value={width}
                      onChange={(e) => setWidth(e.target.value)}
                      placeholder="1024"
                      className="w-full rounded-xl border border-[#D4D4D4] bg-white px-2.5 py-2 font-mono text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="cf-h" className="mb-1 block text-xs font-semibold text-[#5F5F5F]">
                      Height
                    </label>
                    <input
                      id="cf-h"
                      type="number"
                      value={height}
                      onChange={(e) => setHeight(e.target.value)}
                      placeholder="1360"
                      className="w-full rounded-xl border border-[#D4D4D4] bg-white px-2.5 py-2 font-mono text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="cf-upscaler" className="mb-1 block text-xs font-semibold text-[#5F5F5F]">
                    Upscaler (optional)
                  </label>
                  <input
                    id="cf-upscaler"
                    type="text"
                    value={upscaler}
                    onChange={(e) => setUpscaler(e.target.value)}
                    placeholder="4x_NMKD-Siax_200k.pth"
                    className="w-full rounded-xl border border-[#D4D4D4] bg-white px-3 py-2 font-mono text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="cf-clipskip" className="mb-1 block text-xs font-semibold text-[#5F5F5F]">
                    CLIP Skip (optional)
                  </label>
                  <input
                    id="cf-clipskip"
                    type="number"
                    value={clipSkip}
                    onChange={(e) => setClipSkip(e.target.value)}
                    placeholder="2"
                    className="w-full rounded-xl border border-[#D4D4D4] bg-white px-3 py-2 font-mono text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                  />
                </div>
              </div>

              {/* LoRAs editor */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#5F5F5F]">LoRAs</span>
                  <button
                    type="button"
                    onClick={handleAddLora}
                    className="inline-flex items-center gap-1 rounded-full bg-white border border-[#D4D4D4] px-2.5 py-1 text-[11px] font-semibold text-[#111111] hover:bg-[#EAEAEA]"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add LoRA</span>
                  </button>
                </div>
                {loras.length > 0 && (
                  <div className="space-y-2">
                    {loras.map((lora, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={lora.name}
                          onChange={(e) => handleUpdateLora(idx, { name: e.target.value })}
                          placeholder="lora_filename.safetensors"
                          className="flex-1 min-w-0 rounded-xl border border-[#D4D4D4] bg-white px-3 py-1.5 font-mono text-xs focus:border-[#111111] focus:outline-none"
                        />
                        <input
                          type="number"
                          step="0.05"
                          value={lora.strengthModel ?? ''}
                          onChange={(e) =>
                            handleUpdateLora(idx, {
                              strengthModel: e.target.value ? Number(e.target.value) : undefined,
                            })
                          }
                          placeholder="0.8"
                          className="w-20 rounded-xl border border-[#D4D4D4] bg-white px-2.5 py-1.5 font-mono text-xs focus:border-[#111111] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveLora(idx)}
                          aria-label="Remove LoRA"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#767676] hover:bg-[#FDECEE] hover:text-[#B60000]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {(rawPromptJson || rawWorkflowJson) && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>
                        Raw JSON attached (
                        {[rawPromptJson ? 'Prompt API' : '', rawWorkflowJson ? 'Workflow' : '']
                          .filter(Boolean)
                          .join(' + ')}
                        ) — viewable &amp; downloadable on the detail page.
                      </span>
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowRawPreview((prev) => !prev)}
                      className="text-[11px] font-semibold text-[#5F5F5F] hover:text-[#111111] underline"
                    >
                      {showRawPreview ? 'Hide raw JSON' : 'Inspect raw JSON'}
                    </button>
                  </div>
                  {showRawPreview && (
                    <pre className="max-h-[240px] overflow-auto rounded-xl bg-[#151619] p-3 font-mono text-[10.5px] leading-relaxed text-[#D1D5DB]">
                      {rawPromptJson || rawWorkflowJson}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Description / Notes */}
          <div>
            <label htmlFor="pin-description-input" className="mb-1.5 block text-[13px] font-semibold text-[#111111]">
              Notes / Summary (optional)
            </label>
            <textarea
              id="pin-description-input"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Catatan singkat tentang hasil render atau alasan nyimpan referensi ini..."
              className="w-full resize-none rounded-2xl border border-[#CDCDCD] bg-white px-4 py-2.5 text-[14px] text-[#111111] placeholder:text-[#8A8A8A] focus:border-[#111111] focus:outline-none"
            />
          </div>

          {/* Source Link */}
          <div>
            <label htmlFor="pin-link-input" className="mb-1.5 block text-[13px] font-semibold text-[#111111]">
              Source Link (optional)
            </label>
            <input
              id="pin-link-input"
              type="url"
              value={sourceUrl}
              onChange={(e) => {
                setSourceUrl(e.target.value);
                if (errors.sourceUrl) setErrors((prev) => ({ ...prev, sourceUrl: undefined }));
              }}
              placeholder="https://www.pixiv.net/en/artworks/..."
              className={`w-full rounded-2xl border px-4 py-2.5 text-[14px] text-[#111111] placeholder:text-[#8A8A8A] focus:outline-none ${
                errors.sourceUrl
                  ? 'border-[#E60023] bg-[#FDECEE]/25'
                  : 'border-[#CDCDCD] bg-white focus:border-[#111111]'
              }`}
            />
            {errors.sourceUrl && (
              <p role="alert" className="mt-1 text-xs font-medium text-[#B60000]">
                {errors.sourceUrl}
              </p>
            )}
          </div>

          {/* Category & Board */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="pin-category-select" className="text-[13px] font-semibold text-[#111111]">
                  Category
                </label>
                {onRequestManageCategories && (
                  <button
                    type="button"
                    onClick={onRequestManageCategories}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#5F5F5F] hover:text-[#111111]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Manage</span>
                  </button>
                )}
              </div>
              <select
                id="pin-category-select"
                value={categories.includes(category) ? category : categories[0] || category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-2xl border border-[#CDCDCD] bg-white px-4 py-2.5 text-[14px] text-[#111111] focus:border-[#111111] focus:outline-none"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="pin-board-select" className="text-[13px] font-semibold text-[#111111]">
                  Board
                </label>
                <button
                  type="button"
                  onClick={onRequestCreateBoard}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#5F5F5F] hover:text-[#111111]"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  <span>New board</span>
                </button>
              </div>
              <select
                id="pin-board-select"
                value={boardId}
                onChange={(e) => setBoardId(e.target.value)}
                className="w-full rounded-2xl border border-[#CDCDCD] bg-white px-4 py-2.5 text-[14px] text-[#111111] focus:border-[#111111] focus:outline-none"
              >
                <option value="">None / Unsorted</option>
                {boards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Tags */}
          <div>
            <label htmlFor="pin-tags-input" className="mb-1.5 block text-[13px] font-semibold text-[#111111]">
              Tags
            </label>
            <input
              id="pin-tags-input"
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="flux, lighting, portrait, anime (comma separated)"
              className="w-full rounded-2xl border border-[#CDCDCD] bg-white px-4 py-2.5 text-[14px] text-[#111111] placeholder:text-[#8A8A8A] focus:border-[#111111] focus:outline-none"
            />
          </div>
        </div>
      </form>
    </div>
  );
}
