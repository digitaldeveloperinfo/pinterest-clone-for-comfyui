import { DEFAULT_CATEGORIES } from '../utils/storeLogic';
import type {
  AppState,
  Board,
  Creator,
  ExploreCollection,
  MessageThread,
  NotificationItem,
  Pin,
  UserProfile,
} from '../types';

import archImg from '../assets/images/pin_architecture_concrete_1797919951202.jpg';
import interiorImg from '../assets/images/pin_interior_living_1797919949594.jpg';
import fashionImg from '../assets/images/pin_fashion_trench_1797919951496.jpg';
import foodImg from '../assets/images/pin_food_artisan_1797919951909.jpg';
import kyotoImg from '../assets/images/pin_travel_kyoto_1797919952962.jpg';
import dolomitesImg from '../assets/images/pin_nature_dolomites_1797919952017.jpg';

export const CREATORS: Record<string, Creator> = {
  me: {
    id: 'creator_me',
    name: 'Local Vault',
    username: 'localvault',
    avatarBg: '#111111',
    avatarInitials: 'LV',
    followers: 0,
    verified: true,
  },
  comfy: {
    id: 'c_comfy',
    name: 'ComfyUI Output',
    username: 'comfyui',
    avatarBg: '#111111',
    avatarInitials: 'CF',
    followers: 0,
    verified: true,
  },
  pinterest: {
    id: 'c_pinterest',
    name: 'Pinterest Ref',
    username: 'pinterest',
    avatarBg: '#E60023',
    avatarInitials: 'PT',
    followers: 0,
  },
  pixiv: {
    id: 'c_pixiv',
    name: 'Pixiv Ref',
    username: 'pixiv',
    avatarBg: '#0096FA',
    avatarInitials: 'PX',
    followers: 0,
  },
  civitai: {
    id: 'c_civitai',
    name: 'Civitai Ref',
    username: 'civitai',
    avatarBg: '#1D4ED8',
    avatarInitials: 'CV',
    followers: 0,
  },
};

function makeSamplePromptJson(opts: {
  model: string;
  vae: string;
  sampler: string;
  scheduler: string;
  steps: number;
  cfg: number;
  seed: string;
  width: number;
  height: number;
  positive: string;
  negative: string;
  lora?: { name: string; weight: number };
}) {
  const graph: Record<string, unknown> = {
    '1': {
      class_type: 'CheckpointLoaderSimple',
      inputs: { ckpt_name: opts.model },
    },
    '2': {
      class_type: 'VAELoader',
      inputs: { vae_name: opts.vae },
    },
    '3': {
      class_type: 'EmptyLatentImage',
      inputs: { width: opts.width, height: opts.height, batch_size: 1 },
    },
    '4': {
      class_type: 'CLIPTextEncode',
      _meta: { title: 'CLIP Text Encode (Positive)' },
      inputs: { text: opts.positive, clip: opts.lora ? ['8', 1] : ['1', 1] },
    },
    '5': {
      class_type: 'CLIPTextEncode',
      _meta: { title: 'CLIP Text Encode (Negative)' },
      inputs: { text: opts.negative, clip: opts.lora ? ['8', 1] : ['1', 1] },
    },
    '6': {
      class_type: 'KSampler',
      inputs: {
        seed: Number(opts.seed),
        steps: opts.steps,
        cfg: opts.cfg,
        sampler_name: opts.sampler,
        scheduler: opts.scheduler,
        denoise: 1,
        model: opts.lora ? ['8', 0] : ['1', 0],
        positive: ['4', 0],
        negative: ['5', 0],
        latent_image: ['3', 0],
      },
    },
    '7': {
      class_type: 'VAEDecode',
      inputs: { samples: ['6', 0], vae: ['2', 0] },
    },
  };
  if (opts.lora) {
    graph['8'] = {
      class_type: 'LoraLoader',
      inputs: {
        lora_name: opts.lora.name,
        strength_model: opts.lora.weight,
        strength_clip: opts.lora.weight,
        model: ['1', 0],
        clip: ['1', 1],
      },
    };
  }
  return JSON.stringify(graph, null, 2);
}

const ARCH_POS =
  'architectural photography of a brutalist board-formed concrete and travertine courtyard at golden hour, diagonal low sun rays casting crisp shadows across pale limestone gravel, single mature olive tree beside a shallow bronze reflecting pool, serene minimalist Japanese-Mediterranean aesthetic, shot on Hasselblad medium format, 35mm tilt-shift lens, ultra crisp stone texture, natural dynamic range';
const ARCH_NEG =
  'oversaturated, cartoon, 3d render, plastic texture, cluttered, people, text, watermark, distorted geometry, warped lines, low quality, blurry';

const KYOTO_POS =
  'cinematic blue hour twilight photography in Higashiyama Kyoto looking toward Yasaka Pagoda, rain-washed granite flagstones reflecting warm amber paper lanterns, traditional dark cedar machiya townhouses, subtle autumn mist rising in the background, 50mm lens, Kodak Portra 800 film grain, rich teal-and-amber color grading, atmospheric realism';
const KYOTO_NEG =
  'daylight, harsh flash, neon cyberpunk, oversharpened, hdr halo, crowd, tourists, watermark, signature, blurry, deformed roof';

const INTERIOR_POS =
  'sunlit Japandi living room interior photography, curved ivory boucle sofa, honed travertine plinth coffee table, handmade stoneware ceramic vessels, floor-to-ceiling pale white oak joinery, sheer white linen curtains diffusing soft morning window light, architectural digest editorial composition, warm neutral palette, natural shadows';
const INTERIOR_NEG =
  'dark, cluttered, neon lights, lowres, messy wires, plastic furniture, weird perspective, watermark, oversaturated';

const FOOD_POS =
  'artisan food photography on rustic linen tablecloth, thick country sourdough tartines charred lightly in olive oil, whipped lemon ricotta, halved fresh black Mission figs, thyme sprigs, drizzling raw wildflower honey, soft directional side daylight from window, shallow depth of field, 85mm macro lens, warm editorial magazine mood';
const FOOD_NEG =
  'overhead harsh flash, artificial food, burnt bread, messy background, oversaturated colors, plastic plate, blurry, watermark';

export const INITIAL_PINS: Pin[] = [
  {
    id: 'pin_ref_fashion_01',
    type: 'reference',
    title: 'Paris Autumn Street Style: Camel Wool Trench',
    description:
      'Referensi outfit + street candid dari Pinterest. Bagus buat mood editorial Parisian chic, warna warm camel ketemu charcoal denim dan cahaya pagi lembut.',
    category: 'Fashion',
    imageUrl: fashionImg,
    aspectRatio: 0.5625,
    positivePrompt:
      'candid full-body street style photograph of a smiling woman walking along a historic Parisian cobblestone sidewalk in autumn, wearing a tailored double-faced camel wool trench coat over a cream fine merino crewneck sweater and charcoal wide-leg trousers, holding a structured dark espresso leather tote bag, soft golden morning sunlight filtering past Haussmann stone balconies and a classic brasserie storefront, blurred pedestrians and vintage blue bicycle in background, shot on 50mm f/2.0 lens, natural skin texture, filmic editorial color grading',
    negativePrompt:
      'studio backdrop, stiff pose, plastic skin, extra fingers, distorted bag straps, oversaturated, cartoon, watermark',
    reference: {
      platform: 'Pinterest',
      aiTool: 'Gemini',
      styleNotes:
        'Kunci visual: kontras camel coat hangat vs celana abu gelap + gerak melangkah natural (bukan pose kaku menghadap kamera). Lighting pagi diagonal dari kanan.',
    },
    fileInfo: {
      fileName: 'paris-autumn-trench.jpg',
      mimeType: 'image/jpeg',
      width: 900,
      height: 1600,
    },
    creator: CREATORS.pinterest,
    sourceDomain: 'pinterest.com',
    sourceUrl: 'https://www.pinterest.com/',
    tags: ['fashion', 'street-style', 'paris', 'trench-coat', 'editorial', 'autumn'],
    likes: 1,
    isLiked: true,
    comments: [
      {
        id: 'cm_ref_1',
        authorName: 'Local Vault',
        authorInitials: 'LV',
        authorBg: '#111111',
        text: 'Kalau dicoba di Flux, turunin guidance ke 2.5 biar muka & kain wol kelihatan natural.',
        createdAt: '2d ago',
        isOwn: true,
      },
    ],
    createdAt: '2026-12-20T14:20:00Z',
    isUserCreated: true,
  },
  {
    id: 'pin_comfy_arch_02',
    type: 'comfyui',
    title: 'Concrete & Travertine Courtyard at Golden Hour',
    description:
      'Render ComfyUI pakai Flux dev fp8 + Architectural Realism LoRA. Tekstur beton board-formed dan pantulan kolam perunggunya dapet banget.',
    category: 'Architecture',
    imageUrl: archImg,
    aspectRatio: 0.75,
    positivePrompt: ARCH_POS,
    negativePrompt: ARCH_NEG,
    comfy: {
      model: 'flux1-dev-fp8.safetensors',
      vae: 'ae.safetensors',
      clip: 'clip_l.safetensors + t5xxl_fp8_e4m3fn.safetensors',
      loras: [
        { name: 'ArchViz_NaturalLight_v2.safetensors', strengthModel: 0.72, strengthClip: 0.72 },
        { name: 'FilmGrain_Subtle.safetensors', strengthModel: 0.35, strengthClip: 0.35 },
      ],
      sampler: 'euler',
      scheduler: 'simple',
      steps: 28,
      cfg: 3.5,
      seed: '849201745231',
      denoise: 1,
      width: 1024,
      height: 1360,
      nodeCount: 8,
      format: 'comfyui',
      rawPromptJson: makeSamplePromptJson({
        model: 'flux1-dev-fp8.safetensors',
        vae: 'ae.safetensors',
        sampler: 'euler',
        scheduler: 'simple',
        steps: 28,
        cfg: 3.5,
        seed: '849201745231',
        width: 1024,
        height: 1360,
        positive: ARCH_POS,
        negative: ARCH_NEG,
        lora: { name: 'ArchViz_NaturalLight_v2.safetensors', weight: 0.72 },
      }),
    },
    fileInfo: {
      fileName: 'ComfyUI_courtyard_00142.png',
      mimeType: 'image/png',
      width: 1024,
      height: 1360,
    },
    creator: CREATORS.comfy,
    tags: ['flux', 'architecture', 'brutalism', 'concrete', 'courtyard', 'golden-hour'],
    likes: 1,
    isLiked: true,
    comments: [
      {
        id: 'cm_cf_1',
        authorName: 'Local Vault',
        authorInitials: 'LV',
        authorBg: '#111111',
        text: 'CFG 3.5 paling aman; di 4.5 bayangan daun zaitun jadi terlalu keras.',
        createdAt: '1d ago',
        isOwn: true,
      },
    ],
    createdAt: '2026-12-19T14:20:00Z',
    isUserCreated: true,
  },
  {
    id: 'pin_comfy_kyoto_03',
    type: 'comfyui',
    title: 'Rain-Washed Stone Alley in Higashiyama, Kyoto',
    description:
      'Blue hour alley scene pakai Juggernaut XL Ragnarok. Kontras lampu lampion hangat vs kabut biru malamnya rapi banget tanpa neon berlebihan.',
    category: 'Landscape',
    imageUrl: kyotoImg,
    aspectRatio: 0.667,
    positivePrompt: KYOTO_POS,
    negativePrompt: KYOTO_NEG,
    comfy: {
      model: 'juggernautXL_ragnarokBy.safetensors',
      vae: 'sdxl_vae.safetensors',
      loras: [
        { name: 'Cinematic_BlueHour_XL.safetensors', strengthModel: 0.65, strengthClip: 0.65 },
      ],
      sampler: 'dpmpp_2m_sde',
      scheduler: 'karras',
      steps: 32,
      cfg: 5.5,
      seed: '3910485721',
      denoise: 1,
      width: 896,
      height: 1344,
      clipSkip: 2,
      upscaler: '4x_NMKD-Siax_200k.pth',
      nodeCount: 8,
      format: 'comfyui',
      rawPromptJson: makeSamplePromptJson({
        model: 'juggernautXL_ragnarokBy.safetensors',
        vae: 'sdxl_vae.safetensors',
        sampler: 'dpmpp_2m_sde',
        scheduler: 'karras',
        steps: 32,
        cfg: 5.5,
        seed: '3910485721',
        width: 896,
        height: 1344,
        positive: KYOTO_POS,
        negative: KYOTO_NEG,
        lora: { name: 'Cinematic_BlueHour_XL.safetensors', weight: 0.65 },
      }),
    },
    fileInfo: {
      fileName: 'ComfyUI_kyoto_bluehour_00088.png',
      mimeType: 'image/png',
      width: 896,
      height: 1344,
    },
    creator: CREATORS.comfy,
    tags: ['sdxl', 'kyoto', 'blue-hour', 'rain', 'cinematic', 'landscape'],
    likes: 1,
    isLiked: false,
    comments: [],
    createdAt: '2026-12-18T19:00:00Z',
    isUserCreated: true,
  },
  {
    id: 'pin_comfy_interior_04',
    type: 'comfyui',
    title: 'Sunlit Japandi Living Room in Warm Oak',
    description:
      'Testing soft morning diffusion melalui gorden linen tipis. Lumayan sering dipakai jadi base prompt buat project interior.',
    category: 'Interior Design',
    imageUrl: interiorImg,
    aspectRatio: 0.667,
    positivePrompt: INTERIOR_POS,
    negativePrompt: INTERIOR_NEG,
    comfy: {
      model: 'flux1-dev-fp8.safetensors',
      vae: 'ae.safetensors',
      sampler: 'euler',
      scheduler: 'beta',
      steps: 26,
      cfg: 3.0,
      seed: '55198204771',
      denoise: 1,
      width: 896,
      height: 1344,
      nodeCount: 7,
      format: 'comfyui',
      rawPromptJson: makeSamplePromptJson({
        model: 'flux1-dev-fp8.safetensors',
        vae: 'ae.safetensors',
        sampler: 'euler',
        scheduler: 'beta',
        steps: 26,
        cfg: 3.0,
        seed: '55198204771',
        width: 896,
        height: 1344,
        positive: INTERIOR_POS,
        negative: INTERIOR_NEG,
      }),
    },
    fileInfo: {
      fileName: 'ComfyUI_japandi_00210.png',
      mimeType: 'image/png',
      width: 896,
      height: 1344,
    },
    creator: CREATORS.comfy,
    tags: ['flux', 'interior', 'japandi', 'oak', 'minimal', 'living-room'],
    likes: 0,
    isLiked: false,
    comments: [],
    createdAt: '2026-12-18T09:10:00Z',
    isUserCreated: true,
  },
  {
    id: 'pin_ref_dolomites_05',
    type: 'reference',
    title: 'Alpenglow Over Tre Cime, Italian Dolomites',
    description:
      'Referensi landscape pagi hari buat belajar komposisi kabut berlapis dan alpenglow merah-oranye di puncak tebing batu kapur.',
    category: 'Landscape',
    imageUrl: dolomitesImg,
    aspectRatio: 1.333,
    positivePrompt:
      'sweeping medium format landscape photograph of Tre Cime limestone peaks in the Italian Dolomites at dawn, warm rose-gold alpenglow illuminating vertical rock faces above a dense sea of white morning valley fog and dark alpine larch forest, serene dramatic atmosphere, wide 28mm lens, crisp distant atmospheric haze, Velvia 50 film color palette, no people',
    negativePrompt:
      'midday sun, oversaturated magenta, cgi mountains, blurry horizon, watermark, lens flare, hikers, tents',
    reference: {
      platform: 'Pinterest',
      aiTool: 'ChatGPT / GPT-4o',
      styleNotes:
        'Cocok buat background scene RPG/fantasy juga kalau tinggal ganti warna kabut jadi kebiruan.',
    },
    creator: CREATORS.pinterest,
    sourceDomain: 'pinterest.com',
    sourceUrl: 'https://www.pinterest.com/',
    tags: ['landscape', 'dolomites', 'mountains', 'alpenglow', 'fog', 'dawn'],
    likes: 1,
    isLiked: false,
    comments: [],
    createdAt: '2026-12-17T06:40:00Z',
    isUserCreated: true,
  },
  {
    id: 'pin_ref_bauhaus_06',
    type: 'reference',
    title: 'Bauhaus Form & Balance Geometric Poster',
    description:
      'Referensi poster grafis 1923 Dessau buat prompt ilustrasi flat vector & editorial graphic design.',
    category: 'Concept Art',
    artworkVariant: 'bauhaus_arch',
    aspectRatio: 0.72,
    positivePrompt:
      'minimalist Bauhaus exhibition poster print, geometric arch in burnt terracotta red, warm ochre circle counterweight, deep Prussian blue quarter-block and matte charcoal base on textured off-white cotton paper, crisp clean edges, 1923 Dessau archival lithograph style, Swiss grid typography',
    negativePrompt:
      '3d bevel, glossy gradient, photorealistic, cluttered background, blurry edges, drop shadow',
    reference: {
      platform: 'Other',
      aiTool: 'Claude',
      styleNotes:
        'Palet 4 warna aja: #F2ECE2 (paper), #C94A32 (terracotta), #E6B24C (ochre), #1E3548 (navy).',
    },
    creator: CREATORS.civitai,
    sourceDomain: 'civitai.com',
    sourceUrl: 'https://civitai.com/',
    tags: ['poster', 'bauhaus', 'geometric', 'flat-vector', 'editorial'],
    likes: 0,
    isLiked: false,
    comments: [],
    createdAt: '2026-12-16T16:40:00Z',
    isUserCreated: true,
  },
  {
    id: 'pin_comfy_food_07',
    type: 'comfyui',
    title: 'Sourdough Tartines with Black Figs & Ricotta',
    description:
      'Test makro food photography + tekstur madu transparan. Hasil dari EpicRealismXL cukup akurat tanpa bikin buahnya kelihatan plastik.',
    category: 'Food',
    imageUrl: foodImg,
    aspectRatio: 0.75,
    positivePrompt: FOOD_POS,
    negativePrompt: FOOD_NEG,
    comfy: {
      model: 'epicrealismXL_vxvii.safetensors',
      vae: 'sdxl_vae.safetensors',
      sampler: 'dpmpp_2m',
      scheduler: 'karras',
      steps: 30,
      cfg: 5.0,
      seed: '774120983',
      denoise: 1,
      width: 1024,
      height: 1360,
      nodeCount: 7,
      format: 'comfyui',
      rawPromptJson: makeSamplePromptJson({
        model: 'epicrealismXL_vxvii.safetensors',
        vae: 'sdxl_vae.safetensors',
        sampler: 'dpmpp_2m',
        scheduler: 'karras',
        steps: 30,
        cfg: 5.0,
        seed: '774120983',
        width: 1024,
        height: 1360,
        positive: FOOD_POS,
        negative: FOOD_NEG,
      }),
    },
    creator: CREATORS.comfy,
    tags: ['sdxl', 'food', 'macro', 'editorial', 'sourdough', 'daylight'],
    likes: 0,
    isLiked: false,
    comments: [],
    createdAt: '2026-12-16T08:30:00Z',
    isUserCreated: true,
  },
  {
    id: 'pin_ref_wave_08',
    type: 'reference',
    title: 'Indigo Woodblock Wave Illustration Study',
    description:
      'Gaya ilustrasi woodblock Jepang dari Pixiv — bagus buat referensi prompt anime background / poster minimalis dengan garis tinta halus.',
    category: 'Anime',
    artworkVariant: 'japanese_wave',
    aspectRatio: 0.76,
    positivePrompt:
      'traditional Japanese ukiyo-e woodblock print inspired illustration, stylized curling indigo blue ocean waves with delicate cream seafoam arcs, soft ivory washi paper grain texture, clean hand-inked contours, flat mineral pigment shading, serene negative space, vintage poster composition',
    negativePrompt:
      'photorealistic water, 3d cgi render, neon glow, airbrush gradient, noisy background, watermark',
    reference: {
      platform: 'Pixiv',
      aiTool: 'WD14 Tagger',
      styleNotes:
        'Kombinasikan keyword "washi paper grain" + "mineral pigment" supaya gak kelihatan digital terlalu licin.',
    },
    creator: CREATORS.pixiv,
    sourceDomain: 'pixiv.net',
    sourceUrl: 'https://www.pixiv.net/',
    tags: ['pixiv', 'ukiyo-e', 'illustration', 'wave', 'indigo', 'print'],
    likes: 1,
    isLiked: true,
    comments: [],
    createdAt: '2026-12-15T12:00:00Z',
    isUserCreated: true,
  },
];

export const INITIAL_BOARDS: Board[] = [
  {
    id: 'board_comfy_best',
    name: 'ComfyUI Keepers',
    description: 'Render terbaik lengkap dengan metadata checkpoint, LoRA, seed & workflow JSON.',
    isSecret: false,
    pinIds: ['pin_comfy_arch_02', 'pin_comfy_kyoto_03', 'pin_comfy_interior_04', 'pin_comfy_food_07'],
    updatedAt: '2026-12-20T10:00:00Z',
  },
  {
    id: 'board_prompt_refs',
    name: 'Prompt References',
    description: 'Gambar dari Pinterest / Pixiv yang sudah di-convert ke prompt AI biar nggak lupa visualnya.',
    isSecret: false,
    pinIds: ['pin_ref_fashion_01', 'pin_ref_dolomites_05', 'pin_ref_bauhaus_06', 'pin_ref_wave_08'],
    updatedAt: '2026-12-19T18:00:00Z',
  },
  {
    id: 'board_flux_lighting',
    name: 'Golden Hour & Lighting',
    description: 'Koleksi referensi dan test lighting natural untuk portrait & architectural scene.',
    isSecret: true,
    pinIds: ['pin_comfy_arch_02', 'pin_ref_fashion_01', 'pin_ref_dolomites_05'],
    updatedAt: '2026-12-18T12:00:00Z',
  },
];

export const INITIAL_PROFILE: UserProfile = {
  name: 'My Prompt Vault',
  username: 'localvault',
  bio: 'Arsip pribadi hasil render ComfyUI + referensi prompt visual dari Pinterest & Pixiv. Semua tersimpan lokal di browser ini (IndexedDB).',
  avatarInitials: 'PV',
  avatarBg: '#111111',
  followers: 0,
  following: 0,
};

export const INITIAL_NOTIFICATIONS: NotificationItem[] = [];
export const INITIAL_MESSAGE_THREADS: MessageThread[] = [];

export const EXPLORE_COLLECTIONS: ExploreCollection[] = [
  {
    id: 'col_comfy',
    kicker: 'Embedded PNG Metadata',
    title: 'ComfyUI Renders',
    category: 'Architecture',
    typeFilter: 'comfyui',
    coverPinId: 'pin_comfy_arch_02',
  },
  {
    id: 'col_refs',
    kicker: 'Pinterest · Pixiv · Civitai',
    title: 'Visual Prompt References',
    category: 'Fashion',
    typeFilter: 'reference',
    coverPinId: 'pin_ref_fashion_01',
  },
  {
    id: 'col_mood',
    kicker: 'Atmosphere & Color',
    title: 'Blue Hour & Landscapes',
    category: 'Landscape',
    coverPinId: 'pin_comfy_kyoto_03',
  },
];

export const INITIAL_STATE: AppState = {
  pins: INITIAL_PINS,
  boards: INITIAL_BOARDS,
  categories: [...DEFAULT_CATEGORIES],
  profile: INITIAL_PROFILE,
  followingIds: [],
  hiddenPinIds: [],
  recentSearches: ['flux', 'dpmpp_2m_sde', 'pixiv', 'golden hour'],
  notifications: INITIAL_NOTIFICATIONS,
  messageThreads: INITIAL_MESSAGE_THREADS,
  settings: {
    gridDensity: 'comfortable',
    showPinCaptions: true,
    showTypeBadges: true,
  },
};
