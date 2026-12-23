export type PinItemType = 'comfyui' | 'reference';

export type ContentRating = 'sfw' | 'nsfw';
export type ContentRatingFilter = 'sfw' | 'nsfw' | 'all';

export type SourcePlatform =
  | 'Pinterest'
  | 'Pixiv'
  | 'Civitai'
  | 'X / Twitter'
  | 'Danbooru'
  | 'ArtStation'
  | 'Instagram'
  | 'Other';

export type PinCategory = string;

export type ArtworkVariant =
  | 'bauhaus_arch'
  | 'botanical_leaf'
  | 'swiss_poster'
  | 'ceramic_vessels'
  | 'japanese_wave'
  | 'color_palette_earth'
  | 'spiral_stair_plan'
  | 'camera_blueprint'
  | 'espresso_guide'
  | 'desert_dunes'
  | 'coastal_cliff'
  | 'vinyl_sleeve'
  | 'chair_elevation'
  | 'linen_editorial'
  | 'textile_weave'
  | 'sourdough_notes'
  | 'mediterranean_arch'
  | 'nordic_lamp'
  | 'monochrome_grid'
  | 'botanical_sun';

export interface LoraEntry {
  name: string;
  strengthModel?: number;
  strengthClip?: number;
}

export interface ComfyMetadata {
  model?: string;
  vae?: string;
  clip?: string;
  loras?: LoraEntry[];
  sampler?: string;
  scheduler?: string;
  steps?: number;
  cfg?: number;
  seed?: string;
  denoise?: number;
  width?: number;
  height?: number;
  clipSkip?: number;
  upscaler?: string;
  batchSize?: number;
  nodeCount?: number;
  format?: 'comfyui' | 'a1111' | 'manual';
  rawPromptJson?: string;
  rawWorkflowJson?: string;
  rawParametersText?: string;
  rawPromptKey?: string; // S3 object key when offloaded & encrypted in Backblaze B2
  rawWorkflowKey?: string;
  rawParametersKey?: string;
}

export interface ReferenceMetadata {
  platform?: SourcePlatform;
  aiTool?: string; // e.g., Gemini 2.5, ChatGPT, WD14 Tagger, JoyCaption, Manual
  styleNotes?: string;
}

export interface GallerySlideMeta {
  positivePrompt?: string;
  negativePrompt?: string;
  comfy?: ComfyMetadata;
  fileInfo?: FileInfo;
}

export interface FileInfo {
  fileName?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  width?: number;
  height?: number;
}

export interface Creator {
  id: string;
  name: string;
  username: string;
  avatarBg: string;
  avatarInitials: string;
  followers: number;
  verified?: boolean;
}

export interface PinComment {
  id: string;
  authorName: string;
  authorInitials: string;
  authorBg: string;
  text: string;
  createdAt: string;
  isOwn?: boolean;
}

export interface Pin {
  id: string;
  type: PinItemType;
  rating?: ContentRating;
  title: string;
  description: string; // Personal summary / context
  category: string;
  imageUrl?: string;
  thumbnailUrl?: string; // Lightweight ~50KB WebP thumbnail for fast grid loading
  galleryUrls?: string[]; // Ordered list of images when post has 2+ images (index 0 matches imageUrl)
  galleryThumbUrls?: string[]; // Lightweight WebP thumbnails aligned with galleryUrls
  artworkVariant?: ArtworkVariant;
  artworkAccent?: string;
  aspectRatio: number; // width / height, e.g. 0.75 for 3:4
  positivePrompt?: string;
  negativePrompt?: string;
  comfy?: ComfyMetadata;
  reference?: ReferenceMetadata;
  fileInfo?: FileInfo;
  galleryFileInfo?: FileInfo[];
  galleryMeta?: GallerySlideMeta[]; // Per-image prompt & ComfyUI metadata aligned with galleryUrls
  creator: Creator;
  sourceDomain?: string;
  sourceUrl?: string;
  tags: string[];
  likes: number;
  isLiked?: boolean; // Treated as "Favorite" in Vault
  comments: PinComment[]; // Treated as "Iteration Notes" in Vault
  createdAt: string;
  isUserCreated?: boolean;
}

export interface Board {
  id: string;
  name: string;
  description: string;
  isSecret: boolean;
  pinIds: string[];
  updatedAt: string;
}

export interface UserProfile {
  name: string;
  username: string;
  bio: string;
  avatarInitials: string;
  avatarBg: string;
  followers: number;
  following: number;
  website?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  subtitle: string;
  timeLabel: string;
  read: boolean;
  pinId?: string;
  creatorInitials: string;
  creatorBg: string;
}

export interface MessageItem {
  id: string;
  sender: 'me' | 'other';
  text: string;
  timeLabel: string;
}

export interface MessageThread {
  id: string;
  contactName: string;
  contactHandle: string;
  avatarInitials: string;
  avatarBg: string;
  unread: boolean;
  lastTimestamp: string;
  messages: MessageItem[];
}

export interface ExploreCollection {
  id: string;
  kicker: string;
  title: string;
  category: string;
  typeFilter?: 'all' | PinItemType;
  searchQuery?: string;
  coverPinId: string;
}

export type AppView =
  | 'home'
  | 'explore'
  | 'create'
  | 'profile'
  | 'pin'
  | 'board';

export type GridDensity = 'comfortable' | 'compact';
export type ThemeMode = 'light' | 'dark' | 'system';

export interface AppSettings {
  gridDensity: GridDensity;
  showPinCaptions: boolean;
  showTypeBadges: boolean;
  theme?: ThemeMode;
}

export interface AppState {
  revision?: number;
  pins: Pin[];
  boards: Board[];
  categories?: string[]; // Custom ordered category tabs (excludes built-in 'All')
  profile: UserProfile;
  followingIds: string[];
  hiddenPinIds: string[];
  recentSearches: string[];
  notifications: NotificationItem[];
  messageThreads: MessageThread[];
  settings: AppSettings;
}
