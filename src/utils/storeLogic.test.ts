import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCommentToPin,
  deleteCategoryInData,
  deleteCommentFromPin,
  distributePinsIntoColumns,
  extractDomain,
  filterPins,
  formatCount,
  getAllSavedPinIds,
  getMasonryColumnCount,
  getPinImages,
  getPinRating,
  getRatingCounts,
  getVaultStats,
  isPinSaved,
  moveCategoryInList,
  removePinFromAllBoards,
  renameCategoryInData,
  togglePinInBoard,
  updateRecentSearches,
  validateBoardName,
  validateCategoryName,
  validatePinDraft,
} from './storeLogic';
import {
  extractPngTextChunks,
  formatPinAsObsidianMd,
  parseA1111Parameters,
  parseComfyPromptGraph,
  parseComfyWorkflowOnly,
} from './comfyParser';
import type { Board, Pin } from '../types';

const makePin = (id: string, overrides: Partial<Pin> = {}): Pin => ({
  id,
  type: 'comfyui',
  title: `Pin ${id}`,
  description: `Description for ${id}`,
  category: 'Architecture',
  aspectRatio: 0.75,
  creator: {
    id: 'c1',
    name: 'ComfyUI Output',
    username: 'comfyui',
    avatarBg: '#111111',
    avatarInitials: 'CF',
    followers: 0,
  },
  tags: ['minimal', 'light'],
  likes: 1,
  comments: [],
  createdAt: '2026-12-01T00:00:00Z',
  ...overrides,
});

const makeBoard = (id: string, name: string, pinIds: string[] = []): Board => ({
  id,
  name,
  description: '',
  isSecret: false,
  pinIds,
  updatedAt: '2026-12-01T00:00:00Z',
});

function buildMinimalPngWithText(key: string, value: string): ArrayBuffer {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  const makeChunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(4 + 4 + data.length + 4);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length, false);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    return out;
  };
  const keyBytes = new TextEncoder().encode(key);
  const valBytes = new TextEncoder().encode(value);
  const textPayload = new Uint8Array(keyBytes.length + 1 + valBytes.length);
  textPayload.set(keyBytes, 0);
  textPayload[keyBytes.length] = 0;
  textPayload.set(valBytes, keyBytes.length + 1);

  const textChunk = makeChunk('tEXt', textPayload);
  const iendChunk = makeChunk('IEND', new Uint8Array(0));
  const combined = new Uint8Array(sig.length + textChunk.length + iendChunk.length);
  combined.set(sig, 0);
  combined.set(textChunk, sig.length);
  combined.set(iendChunk, sig.length + textChunk.length);
  return combined.buffer;
}

test('getMasonryColumnCount maps responsive viewport breakpoints accurately', () => {
  assert.equal(getMasonryColumnCount(320), 2);
  assert.equal(getMasonryColumnCount(390), 2);
  assert.equal(getMasonryColumnCount(768), 3);
  assert.equal(getMasonryColumnCount(1024), 4);
  assert.equal(getMasonryColumnCount(1368), 5);
  assert.equal(getMasonryColumnCount(1848), 6);
});

test('distributePinsIntoColumns balances variable heights across columns', () => {
  const pins = [
    makePin('tall', { aspectRatio: 0.5 }),
    makePin('sq1', { aspectRatio: 1 }),
    makePin('sq2', { aspectRatio: 1 }),
    makePin('sq3', { aspectRatio: 1 }),
  ];
  const cols = distributePinsIntoColumns(pins, 2);
  assert.equal(cols.length, 2);
  assert.deepEqual(cols[0].map((p) => p.id), ['tall', 'sq3']);
  assert.deepEqual(cols[1].map((p) => p.id), ['sq1', 'sq2']);
});

test('filterPins searches prompts, models, LoRAs, platforms, types, and favorites', () => {
  const pins = [
    makePin('1', {
      type: 'comfyui',
      title: 'Kyoto Lantern Alley',
      category: 'Landscape',
      positivePrompt: 'rainy twilight alley yasaka pagoda',
      comfy: { model: 'flux1-dev-fp8.safetensors', loras: [{ name: 'BlueHour_v2.safetensors', strengthModel: 0.7 }] },
      tags: ['japan', 'rain'],
      isLiked: true,
    }),
    makePin('2', {
      type: 'reference',
      title: 'Anime Portrait Lighting',
      category: 'Anime',
      reference: { platform: 'Pixiv', aiTool: 'Gemini' },
      tags: ['lighting', 'portrait'],
      isLiked: false,
    }),
  ];

  assert.equal(filterPins(pins, { type: 'comfyui' }).length, 1);
  assert.equal(filterPins(pins, { type: 'reference' }).length, 1);
  assert.equal(filterPins(pins, { favoritesOnly: true }).length, 1);
  assert.equal(filterPins(pins, { query: 'bluehour flux' })[0].id, '1');
  assert.equal(filterPins(pins, { query: 'pagoda' })[0].id, '1');
  assert.equal(filterPins(pins, { query: 'pixiv gemini' })[0].id, '2');
  assert.equal(filterPins(pins, { hiddenPinIds: ['2'] }).length, 1);
});

test('getPinRating, getRatingCounts, and filterPins separate SFW and NSFW reliably', () => {
  const pins = [
    makePin('sfw_default', { tags: ['portrait'] }),
    makePin('sfw_override', { rating: 'sfw', tags: ['nsfw'] }),
    makePin('nsfw_explicit', { rating: 'nsfw', tags: ['portrait'] }),
    makePin('nsfw_legacy_tag', { tags: ['anime', 'NSFW'] }),
    makePin('nsfw_hidden', { rating: 'nsfw', tags: ['hidden'] }),
  ];

  assert.equal(getPinRating(pins[0]), 'sfw');
  assert.equal(getPinRating(pins[1]), 'sfw');
  assert.equal(getPinRating(pins[2]), 'nsfw');
  assert.equal(getPinRating(pins[3]), 'nsfw');

  assert.deepEqual(getRatingCounts(pins, ['nsfw_hidden']), {
    sfw: 2,
    nsfw: 2,
    all: 4,
  });

  assert.deepEqual(
    filterPins(pins, { rating: 'sfw', hiddenPinIds: ['nsfw_hidden'] }).map((p) => p.id),
    ['sfw_default', 'sfw_override']
  );
  assert.deepEqual(
    filterPins(pins, { rating: 'nsfw', hiddenPinIds: ['nsfw_hidden'] }).map((p) => p.id),
    ['nsfw_explicit', 'nsfw_legacy_tag']
  );
  assert.equal(filterPins(pins, { rating: 'all', hiddenPinIds: ['nsfw_hidden'] }).length, 4);
});

test('getVaultStats indexes models, LoRAs, platforms, and tags accurately', () => {
  const pins = [
    makePin('1', {
      type: 'comfyui',
      isLiked: true,
      comfy: { model: 'flux.safetensors', loras: [{ name: 'detail.safetensors' }] },
      tags: ['lighting', 'cinematic'],
    }),
    makePin('2', {
      type: 'reference',
      reference: { platform: 'Pixiv' },
      tags: ['lighting', 'anime'],
    }),
  ];
  const stats = getVaultStats(pins);
  assert.equal(stats.total, 2);
  assert.equal(stats.comfyCount, 1);
  assert.equal(stats.referenceCount, 1);
  assert.equal(stats.favoriteCount, 1);
  assert.equal(stats.topModels[0].name, 'flux.safetensors');
  assert.equal(stats.topLoras[0].name, 'detail.safetensors');
  assert.equal(stats.topPlatforms[0].name, 'Pixiv');
  assert.equal(stats.topTags[0].name, 'lighting');
  assert.equal(stats.topTags[0].count, 2);
});

test('ComfyUI PNG tEXt chunk & API prompt graph parser extracts full metadata', async () => {
  const promptGraph = {
    '1': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: 'models/juggernautXL.safetensors' } },
    '2': { class_type: 'LoraLoader', inputs: { lora_name: 'loras/cinematic.safetensors', strength_model: 0.75, strength_clip: 0.65, model: ['1', 0], clip: ['1', 1] } },
    '3': { class_type: 'CLIPTextEncode', inputs: { text: 'serene concrete courtyard at dusk', clip: ['2', 1] } },
    '4': { class_type: 'CLIPTextEncode', inputs: { text: 'blurry, watermark, cartoon', clip: ['2', 1] } },
    '5': { class_type: 'EmptyLatentImage', inputs: { width: 896, height: 1152, batch_size: 1 } },
    '6': {
      class_type: 'KSampler',
      inputs: {
        seed: 123456789,
        steps: 30,
        cfg: 5.5,
        sampler_name: 'dpmpp_2m_sde',
        scheduler: 'karras',
        denoise: 1,
        model: ['2', 0],
        positive: ['3', 0],
        negative: ['4', 0],
        latent_image: ['5', 0],
      },
    },
  };

  const pngBuf = buildMinimalPngWithText('prompt', JSON.stringify(promptGraph));
  const chunks = await extractPngTextChunks(pngBuf);
  assert.ok(chunks.prompt);

  const parsed = parseComfyPromptGraph(chunks.prompt);
  assert.ok(parsed);
  assert.equal(parsed.positivePrompt, 'serene concrete courtyard at dusk');
  assert.equal(parsed.negativePrompt, 'blurry, watermark, cartoon');
  assert.equal(parsed.comfy.model, 'juggernautXL.safetensors');
  assert.equal(parsed.comfy.loras?.[0].name, 'cinematic.safetensors');
  assert.equal(parsed.comfy.loras?.[0].strengthModel, 0.75);
  assert.equal(parsed.comfy.sampler, 'dpmpp_2m_sde');
  assert.equal(parsed.comfy.scheduler, 'karras');
  assert.equal(parsed.comfy.steps, 30);
  assert.equal(parsed.comfy.cfg, 5.5);
  assert.equal(parsed.comfy.seed, '123456789');
  assert.equal(parsed.comfy.width, 896);
  assert.equal(parsed.comfy.height, 1152);
});

test('ComfyUI workflow-only JSON & A1111 parameters parse cleanly', () => {
  const wf = JSON.stringify({
    nodes: [
      { id: 1, type: 'CheckpointLoaderSimple', widgets_values: ['flux1-dev.safetensors'] },
      { id: 2, type: 'CLIPTextEncode', title: 'Positive Prompt', widgets_values: ['warm sunlight'] },
      { id: 3, type: 'CLIPTextEncode', title: 'Negative Prompt', widgets_values: ['dark ugly'] },
      { id: 4, type: 'KSampler', widgets_values: [42, 'fixed', 24, 3.5, 'euler', 'simple', 1] },
    ],
  });
  const wfParsed = parseComfyWorkflowOnly(wf);
  assert.ok(wfParsed);
  assert.equal(wfParsed.comfy.model, 'flux1-dev.safetensors');
  assert.equal(wfParsed.positivePrompt, 'warm sunlight');
  assert.equal(wfParsed.negativePrompt, 'dark ugly');
  assert.equal(wfParsed.comfy.steps, 24);
  assert.equal(wfParsed.comfy.sampler, 'euler');

  const a1111 = `masterpiece portrait, <lora:add_detail:0.6>\nNegative prompt: blurry, bad hands\nSteps: 28, Sampler: DPM++ 2M, Schedule type: Karras, CFG scale: 6.5, Seed: 998877, Size: 832x1216, Model: epicRealismXL`;
  const aParsed = parseA1111Parameters(a1111);
  assert.ok(aParsed);
  assert.equal(aParsed.comfy.model, 'epicRealismXL');
  assert.equal(aParsed.comfy.loras?.[0].name, 'add_detail');
  assert.equal(aParsed.comfy.width, 832);
  assert.equal(aParsed.comfy.height, 1216);
  assert.equal(aParsed.comfy.seed, '998877');
});

test('ComfyUI modern workflow with LoraManager JSON array, separate sampler/scheduler/noise nodes & subgraphs parses completely', () => {
  const modernWf = JSON.stringify({
    nodes: [
      { id: 1, type: 'UNETLoader', widgets_values: ['moss_image_sft_int8_convrot.safetensors', 'default'] },
      { id: 2, type: 'VAELoader', widgets_values: ['flux2-vae_small.safetensors'] },
      {
        id: 3,
        type: 'LoraLoader',
        widgets_values: [
          JSON.stringify([
            {
              id: 'rmwzwzr137',
              name: 'moss_image_sft_4_steps_lora_v2_600_avg_rank_32',
              strength: 0.9,
              active: true,
            },
            {
              id: 'disabled1',
              name: 'should_skip_lora',
              strength: 0.5,
              active: false,
            },
          ]),
        ],
      },
      { id: 4, type: 'KSamplerSelect', widgets_values: ['euler'] },
      { id: 5, type: 'BasicScheduler', widgets_values: ['simple', 8, 1] },
      { id: 6, type: 'RandomNoise', widgets_values: [9948123456, 'randomize'] },
      { id: 7, type: 'FluxGuidance', widgets_values: [3.5] },
      {
        id: 8,
        type: 'PrimitiveStringMultiline',
        title: 'Positive Prompt',
        widgets_values: ['editorial portrait of a woman standing beside sunlit travertine wall, soft film grain'],
      },
      {
        id: 9,
        type: 'CLIPTextEncode',
        inputs: [{ name: 'text', type: 'STRING', link: 10 }],
        widgets_values: [''],
      },
      {
        id: 10,
        type: 'CFGGuider',
        inputs: [
          { name: 'positive', type: 'CONDITIONING', link: 11 },
          { name: 'negative', type: 'CONDITIONING', link: 12 },
        ],
        widgets_values: [1.0],
      },
      {
        id: 11,
        type: 'CLIPTextEncode',
        title: 'Negative',
        widgets_values: ['blurry, deformed, watermark'],
      },
    ],
    links: [
      [10, 8, 0, 9, 0, 'STRING'],
      [11, 9, 0, 10, 0, 'CONDITIONING'],
      [12, 11, 0, 10, 1, 'CONDITIONING'],
    ],
  });

  const parsed = parseComfyWorkflowOnly(modernWf);
  assert.ok(parsed);
  assert.equal(parsed.comfy.model, 'moss_image_sft_int8_convrot.safetensors');
  assert.equal(parsed.comfy.vae, 'flux2-vae_small.safetensors');
  assert.equal(parsed.comfy.loras?.length, 1);
  assert.equal(parsed.comfy.loras?.[0].name, 'moss_image_sft_4_steps_lora_v2_600_avg_rank_32');
  assert.equal(parsed.comfy.loras?.[0].strengthModel, 0.9);
  assert.equal(parsed.comfy.sampler, 'euler');
  assert.equal(parsed.comfy.scheduler, 'simple');
  assert.equal(parsed.comfy.steps, 8);
  assert.equal(parsed.comfy.denoise, 1);
  assert.equal(parsed.comfy.seed, '9948123456');
  assert.equal(parsed.comfy.cfg, 3.5);
  assert.equal(
    parsed.positivePrompt,
    'editorial portrait of a woman standing beside sunlit travertine wall, soft film grain'
  );
  assert.equal(parsed.negativePrompt, 'blurry, deformed, watermark');
});

test('ComfyUI workflow with switched-off Auto-Prompt LLM ignores system prompt & on/off tokens', () => {
  const wfWithAutoPromptOff = JSON.stringify({
    nodes: [
      {
        id: 1,
        type: 'PrimitiveStringMultiline',
        title: 'User Prompt',
        widgets_values: ['candid sunset street portrait in Tokyo, 35mm film grain'],
      },
      {
        id: 2,
        type: 'PrimitiveStringMultiline',
        title: 'System Prompt',
        mode: 2, // muted!
        widgets_values: [
          'You are a prompt writer for an image model that draws exactly the words you give it. Output only the prompt: one paragraph, 40 to 70 words.',
        ],
      },
      {
        id: 3,
        type: 'AnySwitch',
        title: 'Auto Prompt Toggle',
        inputs: [
          { name: 'on_true', type: 'STRING', link: 20 },
          { name: 'on_false', type: 'STRING', link: 21 },
        ],
        widgets_values: [false, 'on', 'off'],
      },
      {
        id: 4,
        type: 'CLIPTextEncode',
        inputs: [{ name: 'text', type: 'STRING', link: 22 }],
        widgets_values: [''],
      },
      {
        id: 5,
        type: 'CFGGuider',
        inputs: [{ name: 'positive', type: 'CONDITIONING', link: 23 }],
        widgets_values: [3.5],
      },
    ],
    links: [
      [20, 2, 0, 3, 0, 'STRING'],
      [21, 1, 0, 3, 1, 'STRING'],
      [22, 3, 0, 4, 0, 'STRING'],
      [23, 4, 0, 5, 0, 'CONDITIONING'],
    ],
  });

  const parsed = parseComfyWorkflowOnly(wfWithAutoPromptOff);
  assert.ok(parsed);
  assert.equal(parsed.positivePrompt, 'candid sunset street portrait in Tokyo, 35mm film grain');
});

test('getPinImages, search, and Obsidian markdown support per-image gallery metadata', () => {
  const single = makePin('s1', { imageUrl: 'data:image/png;base64,AAA' });
  assert.deepEqual(getPinImages(single), ['data:image/png;base64,AAA']);

  const gallery = makePin('g1', {
    imageUrl: 'data:image/png;base64,IMG1',
    galleryUrls: ['data:image/png;base64,IMG1', 'data:image/png;base64,IMG2'],
    positivePrompt: 'girl on rooftop telescope',
    comfy: { seed: '111' },
    galleryMeta: [
      { positivePrompt: 'girl on rooftop telescope', comfy: { seed: '111' } },
      { positivePrompt: 'girl standing in misty forest', comfy: { seed: '222' } },
    ],
  });
  assert.equal(getPinImages(gallery).length, 2);
  assert.equal(filterPins([gallery], { query: 'misty forest' }).length, 1);
  assert.equal(filterPins([gallery], { query: '222' }).length, 1);
  const md = formatPinAsObsidianMd(gallery);
  assert.ok(md.includes('images: 2'));
  assert.ok(md.includes('## Per-Image Breakdown'));
  assert.ok(md.includes('girl standing in misty forest'));
});

test('formatPinAsObsidianMd outputs clean YAML frontmatter and prompt blocks', () => {
  const md = formatPinAsObsidianMd(
    makePin('p1', {
      type: 'reference',
      rating: 'nsfw',
      title: 'Paris Street Trench',
      positivePrompt: 'candid fashion street photo',
      negativePrompt: 'blurry',
      reference: { platform: 'Pinterest', aiTool: 'Gemini' },
      tags: ['fashion', 'paris'],
    })
  );
  assert.ok(md.includes('type: reference'));
  assert.ok(md.includes('rating: nsfw'));
  assert.ok(md.includes('source_platform: "Pinterest"'));
  assert.ok(md.includes('## Positive Prompt'));
  assert.ok(md.includes('candid fashion street photo'));
  assert.ok(md.includes('  - fashion'));
});

test('category CRUD helpers validate, rename pins, move fallback on delete, and reorder', () => {
  const cats = ['Portrait', 'Anime', 'Other'];
  const pins = [makePin('p1', { category: 'Anime' }), makePin('p2', { category: 'Portrait' })];

  assert.equal(validateCategoryName('  ', cats), 'Category name is required.');
  assert.equal(validateCategoryName('all', cats), '"All" is reserved for the main tab.');
  assert.equal(validateCategoryName('anime', cats), 'A category with that name already exists.');
  assert.equal(validateCategoryName('anime', cats, 'Anime'), null);
  assert.equal(validateCategoryName('Cyberpunk', cats), null);

  const renamed = renameCategoryInData(cats, pins, 'Anime', 'Illustration');
  assert.deepEqual(renamed.categories, ['Portrait', 'Illustration', 'Other']);
  assert.equal(renamed.pins[0].category, 'Illustration');

  const deleted = deleteCategoryInData(renamed.categories, renamed.pins, 'Illustration');
  assert.deepEqual(deleted.categories, ['Portrait', 'Other']);
  assert.equal(deleted.pins[0].category, 'Other');

  assert.deepEqual(moveCategoryInList(['A', 'B', 'C'], 2, -1), ['A', 'C', 'B']);
  assert.deepEqual(moveCategoryInList(['A', 'B', 'C'], 0, 1), ['B', 'A', 'C']);
});

test('board, comment, validation, and formatting helpers stay solid', () => {
  const boards = [makeBoard('b1', 'Modern Homes', ['p1']), makeBoard('b2', 'Travel', [])];
  assert.equal(isPinSaved(boards, 'p1'), true);
  assert.equal(isPinSaved(boards, 'p2'), false);
  const saved = togglePinInBoard(boards, 'b2', 'p1');
  assert.deepEqual(getAllSavedPinIds(saved), ['p1']);
  const removed = removePinFromAllBoards(saved, 'p1');
  assert.equal(isPinSaved(removed, 'p1'), false);

  const pins = [makePin('p1')];
  const withNote = addCommentToPin(pins, 'p1', {
    id: 'n1',
    authorName: 'Vault',
    authorInitials: 'PV',
    authorBg: '#111111',
    text: 'Try CFG 3.5',
    createdAt: 'Now',
    isOwn: true,
  });
  assert.equal(withNote[0].comments.length, 1);
  assert.equal(deleteCommentFromPin(withNote, 'p1', 'n1')[0].comments.length, 0);

  assert.equal(validateBoardName('  ', boards), 'Board name is required.');
  assert.equal(validateBoardName('modern homes', boards), 'You already have a board with that name.');
  assert.deepEqual(
    validatePinDraft({ title: 'Test', artworkVariant: 'bauhaus_arch', sourceUrl: 'https://pixiv.net' }),
    {}
  );
  assert.equal(extractDomain('https://www.pixiv.net/artworks/123'), 'pixiv.net');
  assert.equal(formatCount(1200), '1.2k');
  assert.deepEqual(updateRecentSearches(['Flux', 'SDXL'], 'flux'), ['flux', 'SDXL']);
});
