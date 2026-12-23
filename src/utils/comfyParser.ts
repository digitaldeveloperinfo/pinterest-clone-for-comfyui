import { getPinRating } from './storeLogic';
import type { ComfyMetadata, FileInfo, LoraEntry, Pin } from '../types';

export interface ParsedImageMetadata {
  detected: boolean;
  format: 'comfyui' | 'a1111' | 'none';
  positivePrompt?: string;
  negativePrompt?: string;
  comfy?: ComfyMetadata;
  summaryMessage: string;
  fileInfo: FileInfo;
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

const KNOWN_SAMPLERS = new Set([
  'euler',
  'euler_cfg_pp',
  'euler_ancestral',
  'euler_ancestral_cfg_pp',
  'heun',
  'heunpp2',
  'dpm_2',
  'dpm_2_ancestral',
  'lms',
  'dpm_fast',
  'dpm_adaptive',
  'dpmpp_2s_ancestral',
  'dpmpp_2s_ancestral_cfg_pp',
  'dpmpp_sde',
  'dpmpp_sde_gpu',
  'dpmpp_2m',
  'dpmpp_2m_cfg_pp',
  'dpmpp_2m_sde',
  'dpmpp_2m_sde_gpu',
  'dpmpp_2m_sde_heun',
  'dpmpp_2m_sde_heun_gpu',
  'dpmpp_3m_sde',
  'dpmpp_3m_sde_gpu',
  'ddpm',
  'lcm',
  'ipndm',
  'ipndm_v',
  'deis',
  'res_multistep',
  'res_multistep_cfg_pp',
  'res_multistep_ancestral',
  'res_multistep_ancestral_cfg_pp',
  'gradient_estimation',
  'gradient_estimation_cfg_pp',
  'er_sde',
  'seeds_2',
  'seeds_3',
  'sa_solver',
  'sa_solver_pece',
  'ddim',
  'uni_pc',
  'uni_pc_bh2',
  'res_2s',
  'res_2m',
  'res_3s',
  'res_3m',
  'bong_tangent',
]);

const KNOWN_SCHEDULERS = new Set([
  'normal',
  'karras',
  'exponential',
  'sgm_uniform',
  'simple',
  'ddim_uniform',
  'beta',
  'linear_quadratic',
  'kl_optimal',
  'bong_tangent',
  'beta57',
  'AYS',
  'ays',
]);

const MODEL_FILE_RE = /\.(safetensors|ckpt|gguf|pt|pth|bin)$/i;
const CONTROL_AFTER_GEN_SET = new Set(['fixed', 'increment', 'decrement', 'randomize']);

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function decodeLatin1(bytes: Uint8Array): string {
  let out = '';
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return out;
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

function decodeTextSmart(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return decodeLatin1(bytes);
  }
}

async function inflateBytes(compressed: Uint8Array): Promise<string | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([compressed as unknown as BlobPart])
      .stream()
      .pipeThrough(new DecompressionStream('deflate'));
    const buf = await new Response(stream).arrayBuffer();
    return decodeUtf8(new Uint8Array(buf));
  } catch {
    return null;
  }
}

/**
 * Extracts key/value metadata chunks (tEXt, zTXt, iTXt) from a PNG ArrayBuffer.
 */
export async function extractPngTextChunks(
  buffer: ArrayBuffer
): Promise<Record<string, string>> {
  const bytes = new Uint8Array(buffer);
  const chunks: Record<string, string> = {};

  if (bytes.length < 8) return chunks;
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return chunks;
  }

  let offset = 8;
  while (offset + 8 <= bytes.length) {
    const length = readUint32BE(bytes, offset);
    const type = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7]
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > bytes.length) break;

    if (type === 'IEND') break;

    const data = bytes.subarray(dataStart, dataEnd);

    if (type === 'tEXt') {
      const sep = data.indexOf(0);
      if (sep > 0) {
        const key = decodeLatin1(data.subarray(0, sep));
        const value = decodeTextSmart(data.subarray(sep + 1));
        chunks[key] = value;
      }
    } else if (type === 'zTXt') {
      const sep = data.indexOf(0);
      if (sep > 0 && sep + 2 <= data.length) {
        const key = decodeLatin1(data.subarray(0, sep));
        const compressionMethod = data[sep + 1];
        if (compressionMethod === 0) {
          const text = await inflateBytes(data.subarray(sep + 2));
          if (text !== null) chunks[key] = text;
        }
      }
    } else if (type === 'iTXt') {
      const keyEnd = data.indexOf(0);
      if (keyEnd > 0 && keyEnd + 3 <= data.length) {
        const key = decodeLatin1(data.subarray(0, keyEnd));
        const compressionFlag = data[keyEnd + 1];
        const compressionMethod = data[keyEnd + 2];
        let cursor = keyEnd + 3;
        const langEnd = data.indexOf(0, cursor);
        if (langEnd !== -1) {
          cursor = langEnd + 1;
          const transKeyEnd = data.indexOf(0, cursor);
          if (transKeyEnd !== -1) {
            cursor = transKeyEnd + 1;
            const payload = data.subarray(cursor);
            if (compressionFlag === 1 && compressionMethod === 0) {
              const text = await inflateBytes(payload);
              if (text !== null) chunks[key] = text;
            } else {
              chunks[key] = decodeUtf8(payload);
            }
          }
        }
      }
    }

    offset = dataEnd + 4; // skip CRC
  }

  return chunks;
}

function extractBalancedJson(text: string, start: number): string | undefined {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
    } else {
      if (ch === '"') inString = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          const candidate = text.slice(start, i + 1);
          try {
            JSON.parse(candidate);
            return candidate;
          } catch {
            return undefined;
          }
        }
      }
    }
  }
  return undefined;
}

/**
 * Fallback scanner for WebP / JPEG / TIFF files that embed ComfyUI JSON strings inside EXIF/XMP chunks.
 */
function extractEmbeddedJsonFromBinary(buffer: ArrayBuffer): {
  prompt?: string;
  workflow?: string;
  parameters?: string;
} {
  const bytes = new Uint8Array(buffer);
  const text = decodeUtf8(bytes);
  const result: { prompt?: string; workflow?: string; parameters?: string } = {};

  const tryAllAfter = (markers: string[], validator: (obj: Record<string, unknown>) => boolean) => {
    for (const marker of markers) {
      let from = 0;
      while (from < text.length) {
        const idx = text.indexOf(marker, from);
        if (idx === -1) break;
        const start = text.indexOf('{', idx + marker.length);
        if (start !== -1 && start - idx <= 24) {
          const candidate = extractBalancedJson(text, start);
          if (candidate) {
            try {
              const obj = JSON.parse(candidate) as Record<string, unknown>;
              if (obj && typeof obj === 'object' && validator(obj)) {
                return candidate;
              }
            } catch {
              // continue searching
            }
          }
        }
        from = idx + marker.length;
      }
    }
    return undefined;
  };

  result.prompt = tryAllAfter(['Prompt:', 'prompt:', '"prompt":'], (obj) =>
    Object.values(obj).some(
      (v) => v && typeof v === 'object' && 'class_type' in (v as Record<string, unknown>)
    )
  );
  result.workflow = tryAllAfter(['Workflow:', 'workflow:', '"workflow":'], (obj) =>
    Array.isArray(obj.nodes)
  );

  // Also look for A1111 parameters
  const paramIdx = text.indexOf('Negative prompt:');
  if (paramIdx !== -1 && text.indexOf('Steps:', paramIdx) !== -1) {
    const start = Math.max(0, paramIdx - 2000);
    const end = Math.min(text.length, text.indexOf('\0', paramIdx) > 0 ? text.indexOf('\0', paramIdx) : paramIdx + 2000);
    result.parameters = text.slice(start, end).trim();
  }

  return result;
}

type PromptNode = {
  class_type?: string;
  inputs?: Record<string, unknown>;
  _meta?: { title?: string };
};

type WorkflowNode = {
  id: number | string;
  type?: string;
  title?: string;
  mode?: number; // 0 = active, 2 = muted, 4 = bypassed
  properties?: Record<string, unknown>;
  inputs?: Array<{ name?: string; type?: string; link?: number | null }>;
  outputs?: Array<{ name?: string; type?: string; links?: number[] | null }>;
  widgets_values?: unknown[] | Record<string, unknown>;
};

type WorkflowLink = [number, number | string, number, number | string, number, string];

function isLinkTuple(val: unknown): val is [string | number, number] {
  return (
    Array.isArray(val) &&
    val.length === 2 &&
    (typeof val[0] === 'string' || typeof val[0] === 'number') &&
    typeof val[1] === 'number'
  );
}

function cleanFileName(raw?: string): string | undefined {
  if (!raw) return undefined;
  return raw.split(/[\\/]/).pop()?.trim() || raw.trim();
}

function toFiniteNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val.trim());
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function isLikelyFileOrControlToken(str: string): boolean {
  const s = str.trim();
  if (!s) return true;
  if (MODEL_FILE_RE.test(s)) return true;
  if (CONTROL_AFTER_GEN_SET.has(s.toLowerCase())) return true;
  if (KNOWN_SAMPLERS.has(s.toLowerCase())) return true;
  if (KNOWN_SCHEDULERS.has(s.toLowerCase())) return true;
  if (
    /^(rgba?|#[0-9a-f]{3,8}|true|false|on|off|yes|no|enable|disable|enabled|disabled|manual|custom|bypass|muted|active|inactive|none|null|default|auto|cpu|gpu|cuda|fp8|fp16|bf16|int8|fp32)$/i.test(
      s
    )
  ) {
    return true;
  }
  // Skip JSON arrays/objects like LoraManager JSON strings
  if ((s.startsWith('[') && s.endsWith(']')) || (s.startsWith('{') && s.endsWith('}'))) {
    try {
      JSON.parse(s);
      return true;
    } catch {
      // not JSON
    }
  }
  return false;
}

const SYSTEM_NODE_RE =
  /(system[_\s-]*prompt|system[_\s-]*instruct|prompt[_\s-]*writer|prompt[_\s-]*enhanc|auto[_\s-]*prompt|expand[_\s-]*prompt|rewrit|ollama|openai|chatgpt|claude|gemini|vision[_\s-]*llm|florence|joycaption|wd14|tagger|captioner|\bllm\b|\bvlm\b)/i;

const SYSTEM_PROMPT_TEXT_RE = [
  /^\s*you are (?:a|an)\b/i,
  /\byou receive (?:a|an) (?:picture|image|photo)\b/i,
  /\boutput only the prompt\b/i,
  /\bdescribe it as one\b/i,
  /\bprompt writer for an image model\b/i,
  /\bwrite full sentences in plain factual language\b/i,
  /\bleave out every word, letter and number\b/i,
  /\bnever use a semicolon\b/i,
  /\byour task is to\b/i,
  /\bas an ai (?:assistant|prompt)\b/i,
  /\breturn only (?:the )?(?:prompt|json|text)\b/i,
  /\bdo not include any (?:explanation|preamble|intro)/i,
  /^\s*system\s*(?:prompt|instruction)\s*:/i,
];

function isSystemPromptNode(type?: string, title?: string): boolean {
  const combined = `${type || ''} ${title || ''}`;
  return SYSTEM_NODE_RE.test(combined);
}

function isSystemPromptText(str: string): boolean {
  const s = str.trim();
  if (!s) return false;
  return SYSTEM_PROMPT_TEXT_RE.some((re) => re.test(s));
}

function isSwitchNode(type?: string, title?: string): boolean {
  const combined = `${type || ''} ${title || ''}`.toLowerCase();
  return (
    combined.includes('switch') ||
    combined.includes('ifelse') ||
    combined.includes('if else') ||
    combined.includes('if/else') ||
    combined.includes('boolean') ||
    combined.includes('toggle') ||
    combined.includes('select') ||
    combined.includes('bypass') ||
    combined.includes('mux')
  );
}

/**
 * Determines which branch name(s) are inactive on a Switch/IfElse/Boolean node so we skip disabled branches (e.g. turned-off Auto-Prompt).
 */
function getDisabledBranchNames(
  nodeType: string,
  values: unknown[] | Record<string, unknown> | undefined
): Set<string> {
  const disabled = new Set<string>();
  const t = nodeType.toLowerCase();
  if (!values) return disabled;

  const list = Array.isArray(values) ? values : Object.values(values);
  const obj = !Array.isArray(values) && typeof values === 'object' ? values : null;

  // Named object inputs (API prompt format)
  if (obj) {
    const flag = obj.boolean ?? obj.switch ?? obj.enabled ?? obj.enable ?? obj.condition;
    if (flag === false || flag === 'off' || flag === 'false' || flag === 0) {
      disabled.add('on_true');
      disabled.add('true');
      disabled.add('on');
      disabled.add('yes');
      disabled.add('input_b');
    } else if (flag === true || flag === 'on' || flag === 'true' || flag === 1) {
      disabled.add('on_false');
      disabled.add('false');
      disabled.add('off');
      disabled.add('no');
      disabled.add('input_a');
    }
    const sel = obj.select ?? obj.index ?? obj.choice;
    if (typeof sel === 'number' && Number.isInteger(sel)) {
      for (let i = 1; i <= 8; i++) {
        if (i !== sel) {
          disabled.add(`input_${i}`);
          disabled.add(`string_${i}`);
          disabled.add(`text_${i}`);
          disabled.add(`on_${i}`);
        }
      }
    }
  }

  // Array widgets_values (UI workflow format)
  if (Array.isArray(values) && (t.includes('switch') || t.includes('ifelse') || t.includes('if else') || t.includes('boolean') || t.includes('toggle'))) {
    const boolVal = list.find((v) => typeof v === 'boolean');
    if (boolVal === false) {
      disabled.add('on_true');
      disabled.add('true');
      disabled.add('on');
      disabled.add('yes');
    } else if (boolVal === true) {
      disabled.add('on_false');
      disabled.add('false');
      disabled.add('off');
      disabled.add('no');
    }
    // Check explicit numeric select index (1-based on most ComfyUI switches)
    if (boolVal === undefined && list.length > 0 && typeof list[0] === 'number' && Number.isInteger(list[0])) {
      const sel = list[0];
      for (let i = 1; i <= 8; i++) {
        if (i !== sel) {
          disabled.add(`input_${i}`);
          disabled.add(`string_${i}`);
          disabled.add(`text_${i}`);
        }
      }
    }
  }

  return disabled;
}

/**
 * Extracts clean LoRA entries from strings, JSON-encoded arrays, objects, or <lora:...> tags.
 * Handles LoraLoader, Power Lora Loader (rgthree), ComfyUI-Lora-Manager, Easy-Use, etc.
 */
export function extractLorasFromUnknown(
  val: unknown,
  fallbackStrengthModel?: number,
  fallbackStrengthClip?: number
): LoraEntry[] {
  const out: LoraEntry[] = [];

  const handleObject = (obj: Record<string, unknown>) => {
    if (obj.active === false || obj.enabled === false || obj.on === false) return;
    const rawName = obj.name ?? obj.lora ?? obj.lora_name ?? obj.model_name;
    if (typeof rawName !== 'string') return;
    const cleaned = cleanFileName(rawName);
    if (!cleaned || cleaned.toLowerCase() === 'none') return;

    const sm =
      toFiniteNumber(obj.strength_model) ??
      toFiniteNumber(obj.strengthModel) ??
      toFiniteNumber(obj.model_weight) ??
      toFiniteNumber(obj.strength) ??
      toFiniteNumber(obj.weight) ??
      toFiniteNumber(obj.lora_wt) ??
      fallbackStrengthModel;
    const sc =
      toFiniteNumber(obj.strength_clip) ??
      toFiniteNumber(obj.strengthClip) ??
      toFiniteNumber(obj.clip_weight) ??
      toFiniteNumber(obj.strengthTwo) ??
      fallbackStrengthClip;

    out.push({ name: cleaned, strengthModel: sm, strengthClip: sc });
  };

  if (Array.isArray(val)) {
    for (const item of val) {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        handleObject(item as Record<string, unknown>);
      }
    }
    return out;
  }

  if (val && typeof val === 'object') {
    handleObject(val as Record<string, unknown>);
    return out;
  }

  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed || trimmed.toLowerCase() === 'none') return out;

    // 1. JSON array/object string (e.g. ComfyUI-Lora-Manager: [{"id":"...","name":"...","strength":0.8}])
    if (
      (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
      (trimmed.startsWith('{') && trimmed.endsWith('}'))
    ) {
      try {
        const parsed = JSON.parse(trimmed);
        const nested = extractLorasFromUnknown(parsed, fallbackStrengthModel, fallbackStrengthClip);
        if (nested.length > 0) return nested;
      } catch {
        // Fallback: truncated JSON array string — extract name/strength via regex!
        const nameMatch = trimmed.match(/"name"\s*:\s*"([^"]+)"/);
        const strMatch = trimmed.match(/"(?:strength|strength_model|model_weight|weight)"\s*:\s*"?([0-9.-]+)"?/);
        if (nameMatch) {
          out.push({
            name: cleanFileName(nameMatch[1]) || nameMatch[1],
            strengthModel: strMatch ? Number(strMatch[1]) : fallbackStrengthModel,
          });
          return out;
        }
      }
    }

    // 2. <lora:name:weight> syntax
    const loraRegex = /<lora:([^:>]+)(?::([0-9.-]+))?(?::([0-9.-]+))?>/gi;
    let m: RegExpExecArray | null;
    while ((m = loraRegex.exec(trimmed)) !== null) {
      out.push({
        name: cleanFileName(m[1]) || m[1],
        strengthModel: m[2] !== undefined ? Number(m[2]) : fallbackStrengthModel,
        strengthClip: m[3] !== undefined ? Number(m[3]) : fallbackStrengthClip,
      });
    }
    if (out.length > 0) return out;

    // 3. Direct LoRA filename
    if (MODEL_FILE_RE.test(trimmed)) {
      out.push({
        name: cleanFileName(trimmed) || trimmed,
        strengthModel: fallbackStrengthModel,
        strengthClip: fallbackStrengthClip,
      });
    }
  }

  return out;
}

function dedupeLoras(loras: LoraEntry[]): LoraEntry[] {
  const seen = new Set<string>();
  const out: LoraEntry[] = [];
  for (const l of loras) {
    const key = `${l.name.toLowerCase()}:${l.strengthModel ?? ''}:${l.strengthClip ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(l);
  }
  return out;
}

function resolveTextFromPromptNode(
  graph: Record<string, PromptNode>,
  nodeId: string,
  visited = new Set<string>()
): string[] {
  if (visited.has(nodeId)) return [];
  visited.add(nodeId);
  const node = graph[nodeId];
  if (!node || !node.inputs) return [];

  const inputs = node.inputs;
  const classType = (node.class_type || '').toLowerCase();
  const title = (node._meta?.title || '').toLowerCase();
  if (isSystemPromptNode(classType, title)) return [];

  const disabledBranches = getDisabledBranchNames(classType, inputs);
  const collected: string[] = [];

  // Never read system_prompt / instruction keys
  const textKeys = [
    'text',
    'text_g',
    'text_l',
    't5xxl',
    'clip_l',
    'prompt',
    'string',
    'positive',
    'on_true',
    'on_false',
    'string_a',
    'string_b',
    'text_a',
    'text_b',
    'value',
    'wildcard_text',
    'populated_text',
  ];
  for (const key of textKeys) {
    if (disabledBranches.has(key.toLowerCase())) continue;
    const val = inputs[key];
    if (
      typeof val === 'string' &&
      val.trim() &&
      !isLikelyFileOrControlToken(val) &&
      !isSystemPromptText(val)
    ) {
      collected.push(val.trim());
    } else if (isLinkTuple(val)) {
      collected.push(...resolveTextFromPromptNode(graph, String(val[0]), visited));
    }
  }

  if (
    collected.length === 0 ||
    classType.includes('conditioning') ||
    classType.includes('fluxguidance') ||
    classType.includes('controlnetapply') ||
    classType.includes('concat') ||
    classType.includes('combine') ||
    classType.includes('switch') ||
    classType.includes('ifelse') ||
    classType.includes('textencode')
  ) {
    for (const [k, v] of Object.entries(inputs)) {
      const kl = k.toLowerCase();
      if (disabledBranches.has(kl)) continue;
      if (kl.includes('system') || kl.includes('instruct')) continue;
      if (
        (kl.includes('conditioning') ||
          kl.includes('text') ||
          kl.includes('string') ||
          kl.includes('prompt') ||
          kl === 'a' ||
          kl === 'b' ||
          kl === 'on_true' ||
          kl === 'on_false' ||
          kl === 'positive') &&
        isLinkTuple(v)
      ) {
        collected.push(...resolveTextFromPromptNode(graph, String(v[0]), visited));
      }
    }
  }

  return Array.from(new Set(collected.map((s) => s.trim()).filter(Boolean)));
}

function resolveNumberOrString(
  graph: Record<string, PromptNode>,
  val: unknown,
  visited = new Set<string>()
): unknown {
  if (!isLinkTuple(val)) return val;
  const id = String(val[0]);
  if (visited.has(id)) return undefined;
  visited.add(id);
  const node = graph[id];
  if (!node?.inputs) return undefined;
  for (const k of ['seed', 'noise_seed', 'value', 'steps', 'cfg', 'guidance', 'number', 'width', 'height', 'int', 'float']) {
    if (k in node.inputs) {
      return resolveNumberOrString(graph, node.inputs[k], visited);
    }
  }
  return undefined;
}

/**
 * Parses a ComfyUI API prompt JSON object into clean structured metadata.
 */
export function parseComfyPromptGraph(
  promptJson: string,
  workflowJson?: string
): { positivePrompt?: string; negativePrompt?: string; comfy: ComfyMetadata } | null {
  let graph: Record<string, PromptNode>;
  try {
    const parsed = JSON.parse(promptJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    graph = parsed as Record<string, PromptNode>;
  } catch {
    return null;
  }

  const entries = Object.entries(graph).filter(
    ([, n]) => n && typeof n === 'object' && typeof n.class_type === 'string'
  );
  if (entries.length === 0) return null;

  let positivePrompt: string | undefined;
  let negativePrompt: string | undefined;
  let model: string | undefined;
  let vae: string | undefined;
  let clip: string | undefined;
  let sampler: string | undefined;
  let scheduler: string | undefined;
  let steps: number | undefined;
  let cfg: number | undefined;
  let seed: string | undefined;
  let denoise: number | undefined;
  let width: number | undefined;
  let height: number | undefined;
  let clipSkip: number | undefined;
  let upscaler: string | undefined;
  let batchSize: number | undefined;
  const loras: LoraEntry[] = [];

  for (const [, node] of entries) {
    const ct = (node.class_type || '').toLowerCase();
    const inputs = node.inputs || {};

    // Checkpoints / Diffusion models
    if (
      !model &&
      (ct.includes('checkpointloader') ||
        ct.includes('unetloader') ||
        ct.includes('diffusionmodelloader') ||
        ct.includes('ggufloader') ||
        ct.includes('modelloader'))
    ) {
      const ckpt = inputs.ckpt_name || inputs.unet_name || inputs.model_name;
      if (typeof ckpt === 'string' && ckpt.trim()) model = cleanFileName(ckpt);
    }

    // VAE
    if (!vae && ct.includes('vaeloader')) {
      const v = inputs.vae_name;
      if (typeof v === 'string' && v.trim()) vae = cleanFileName(v);
    }

    // CLIP
    if (!clip && ct.includes('cliploader')) {
      const list = [inputs.clip_name, inputs.clip_name1, inputs.clip_name2, inputs.clip_name3]
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => cleanFileName(x));
      if (list.length) clip = list.join(' + ');
    }

    // CLIP Skip
    if (clipSkip === undefined && ct.includes('clipsetlastlayer')) {
      const v = toFiniteNumber(inputs.stop_at_clip_layer);
      if (v !== undefined) clipSkip = Math.abs(v);
    }

    // LoRAs (all common nodes including LoraManager JSON arrays & Power Lora Loader)
    if (ct.includes('lora')) {
      const sm = toFiniteNumber(inputs.strength_model) ?? toFiniteNumber(inputs.strength);
      const sc = toFiniteNumber(inputs.strength_clip);
      if (inputs.lora_name !== undefined) {
        loras.push(...extractLorasFromUnknown(inputs.lora_name, sm, sc));
      }
      if (inputs.loras !== undefined) {
        loras.push(...extractLorasFromUnknown(inputs.loras, sm, sc));
      }
      if (inputs.text !== undefined) {
        loras.push(...extractLorasFromUnknown(inputs.text, sm, sc));
      }
      for (const [k, v] of Object.entries(inputs)) {
        if (k.startsWith('lora_') && v && typeof v === 'object') {
          loras.push(...extractLorasFromUnknown(v));
        }
      }
    }

    // Upscaler
    if (!upscaler && ct.includes('upscalemodelloader')) {
      if (typeof inputs.model_name === 'string') upscaler = cleanFileName(inputs.model_name);
    }

    // Latent dimensions
    if (
      (width === undefined || height === undefined) &&
      (ct.includes('emptylatent') ||
        ct.includes('emptysd3') ||
        ct.includes('emptyflux') ||
        ct.includes('latentimage') ||
        ct.includes('resolution') ||
        ct.includes('emptyimage'))
    ) {
      const w = toFiniteNumber(resolveNumberOrString(graph, inputs.width));
      const h = toFiniteNumber(resolveNumberOrString(graph, inputs.height));
      const b = toFiniteNumber(resolveNumberOrString(graph, inputs.batch_size));
      if (w !== undefined && w > 0 && w <= 16384) width = w;
      if (h !== undefined && h > 0 && h <= 16384) height = h;
      if (b !== undefined && b > 0) batchSize = b;
    }

    // Samplers
    const isSampler =
      ct.includes('ksampler') ||
      ct.includes('samplercustom') ||
      ct.includes('clownshark') ||
      ct.includes('clownsampler') ||
      ct.includes('ultimatesdupscale') ||
      ct.includes('facedetailer');

    if (isSampler) {
      if (!sampler && typeof inputs.sampler_name === 'string') sampler = inputs.sampler_name;
      if (!scheduler && typeof inputs.scheduler === 'string') scheduler = inputs.scheduler;
      if (steps === undefined) {
        const s = toFiniteNumber(resolveNumberOrString(graph, inputs.steps));
        if (s !== undefined) steps = s;
      }
      if (cfg === undefined) {
        const c = toFiniteNumber(resolveNumberOrString(graph, inputs.cfg));
        if (c !== undefined) cfg = c;
      }
      if (seed === undefined) {
        const sd = resolveNumberOrString(graph, inputs.seed ?? inputs.noise_seed);
        if (sd !== undefined && sd !== null && String(sd).trim() !== '') {
          seed = String(sd);
        }
      }
      if (denoise === undefined) {
        const d = toFiniteNumber(resolveNumberOrString(graph, inputs.denoise));
        if (d !== undefined) denoise = d;
      }

      if (!positivePrompt && isLinkTuple(inputs.positive)) {
        const texts = resolveTextFromPromptNode(graph, String(inputs.positive[0]));
        if (texts.length) positivePrompt = texts.join('\n\n');
      }
      if (!negativePrompt && isLinkTuple(inputs.negative)) {
        const texts = resolveTextFromPromptNode(graph, String(inputs.negative[0]));
        if (texts.length) negativePrompt = texts.join('\n\n');
      }
    }

    if (ct.includes('randomnoise') && seed === undefined) {
      const sd = resolveNumberOrString(graph, inputs.noise_seed ?? inputs.seed);
      if (sd !== undefined && sd !== null) seed = String(sd);
    }
    if (ct.includes('scheduler')) {
      if (!scheduler && typeof inputs.scheduler === 'string') scheduler = inputs.scheduler;
      if (steps === undefined) {
        const s = toFiniteNumber(resolveNumberOrString(graph, inputs.steps));
        if (s !== undefined) steps = s;
      }
      if (denoise === undefined) {
        const d = toFiniteNumber(resolveNumberOrString(graph, inputs.denoise));
        if (d !== undefined) denoise = d;
      }
    }
    if (ct === 'ksamplerselect' && !sampler && typeof inputs.sampler_name === 'string') {
      sampler = inputs.sampler_name;
    }
    if (ct.includes('guider')) {
      if (cfg === undefined) {
        const c = toFiniteNumber(resolveNumberOrString(graph, inputs.cfg ?? inputs.cfg_conds));
        if (c !== undefined) cfg = c;
      }
      if (!positivePrompt && isLinkTuple(inputs.positive || inputs.conditioning)) {
        const link = (inputs.positive || inputs.conditioning) as [string | number, number];
        const texts = resolveTextFromPromptNode(graph, String(link[0]));
        if (texts.length) positivePrompt = texts.join('\n\n');
      }
      if (!negativePrompt && isLinkTuple(inputs.negative)) {
        const texts = resolveTextFromPromptNode(graph, String(inputs.negative[0]));
        if (texts.length) negativePrompt = texts.join('\n\n');
      }
    }
    if (ct.includes('fluxguidance') && cfg === undefined) {
      const g = toFiniteNumber(resolveNumberOrString(graph, inputs.guidance));
      if (g !== undefined) cfg = g;
    }
  }

  // Fallback prompt scan
  if (!positivePrompt || !negativePrompt) {
    for (const [id, node] of entries) {
      const ct = (node.class_type || '').toLowerCase();
      const title = (node._meta?.title || '').toLowerCase();
      if (ct.includes('textencode') || ct.includes('prompt') || ct.includes('stringmultiline')) {
        const resolved = resolveTextFromPromptNode(graph, id);
        const txt = resolved.join('\n\n').trim();
        if (!txt) continue;
        if (title.includes('neg')) {
          if (!negativePrompt) negativePrompt = txt;
        } else if (!positivePrompt) {
          positivePrompt = txt;
        }
      }
    }
  }

  let prettyPrompt = promptJson;
  try {
    prettyPrompt = JSON.stringify(JSON.parse(promptJson), null, 2);
  } catch {
    // leave raw
  }

  let prettyWorkflow = workflowJson;
  if (workflowJson) {
    try {
      prettyWorkflow = JSON.stringify(JSON.parse(workflowJson), null, 2);
    } catch {
      // leave raw
    }
  }

  const uniqueLoras = dedupeLoras(loras);

  return {
    positivePrompt,
    negativePrompt,
    comfy: {
      model,
      vae,
      clip,
      loras: uniqueLoras.length > 0 ? uniqueLoras : undefined,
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
      batchSize,
      nodeCount: entries.length,
      format: 'comfyui',
      rawPromptJson: prettyPrompt,
      rawWorkflowJson: prettyWorkflow,
    },
  };
}

/**
 * Parses a ComfyUI UI workflow JSON (including `links` graph tracing & `definitions.subgraphs`).
 */
export function parseComfyWorkflowOnly(
  workflowJson: string
): { positivePrompt?: string; negativePrompt?: string; comfy: ComfyMetadata } | null {
  try {
    const wf = JSON.parse(workflowJson) as {
      nodes?: WorkflowNode[];
      links?: WorkflowLink[];
      definitions?: {
        subgraphs?: Array<{
          nodes?: WorkflowNode[];
          links?: Array<WorkflowLink | { id: number; origin_id: number | string; target_id: number | string; origin_slot?: number; target_slot?: number }>;
        }>;
      };
    };
    if (!wf || !Array.isArray(wf.nodes)) return null;

    // Collect top-level nodes + any subgraph nodes
    const allNodes: WorkflowNode[] = [...wf.nodes];
    const linkOriginMap = new Map<string, string>(); // `${nodeKey}:linkId` -> originNodeKey

    const registerLinks = (
      scope: string,
      links?: Array<WorkflowLink | { id: number; origin_id: number | string; target_id: number | string }>
    ) => {
      if (!Array.isArray(links)) return;
      for (const link of links) {
        if (Array.isArray(link) && link.length >= 4) {
          linkOriginMap.set(`${scope}:${link[0]}`, `${scope}:${link[1]}`);
        } else if (link && typeof link === 'object' && 'id' in link && 'origin_id' in link) {
          linkOriginMap.set(`${scope}:${link.id}`, `${scope}:${link.origin_id}`);
        }
      }
    };

    const nodeByKey = new Map<string, { scope: string; node: WorkflowNode }>();
    for (const n of wf.nodes) {
      nodeByKey.set(`root:${n.id}`, { scope: 'root', node: n });
    }
    registerLinks('root', wf.links);

    if (Array.isArray(wf.definitions?.subgraphs)) {
      wf.definitions.subgraphs.forEach((sg, idx) => {
        const scope = `sg${idx}`;
        if (Array.isArray(sg.nodes)) {
          for (const n of sg.nodes) {
            allNodes.push(n);
            nodeByKey.set(`${scope}:${n.id}`, { scope, node: n });
          }
        }
        registerLinks(scope, sg.links);
      });
    }

    const getWidgetList = (node: WorkflowNode): unknown[] => {
      if (Array.isArray(node.widgets_values)) return node.widgets_values;
      if (node.widgets_values && typeof node.widgets_values === 'object') {
        return Object.values(node.widgets_values);
      }
      return [];
    };

    const traceString = (nodeKey: string, visited = new Set<string>()): string[] => {
      if (visited.has(nodeKey)) return [];
      visited.add(nodeKey);
      const entry = nodeByKey.get(nodeKey);
      if (!entry) return [];
      const { scope, node } = entry;
      // Skip muted nodes (mode 2) and LLM/system-prompt nodes completely
      if (node.mode === 2) return [];
      const t = (node.type || '').toLowerCase();
      const title = (node.title || '').toLowerCase();
      if (
        t === 'note' ||
        t === 'markdownnote' ||
        t.includes('lora') ||
        t.includes('loader') ||
        isSystemPromptNode(t, title)
      ) {
        return [];
      }

      const isBypassed = node.mode === 4;
      const isSwitch = isSwitchNode(t, title);
      const disabledBranches = getDisabledBranchNames(t, node.widgets_values);
      const collected: string[] = [];

      // Don't read own string widgets from bypassed nodes or Switch/Toggle nodes (avoids "on"/"off" labels!)
      if (!isBypassed && !isSwitch) {
        const wv = getWidgetList(node);
        for (const v of wv) {
          if (
            typeof v === 'string' &&
            v.trim() &&
            !isLikelyFileOrControlToken(v) &&
            !isSystemPromptText(v)
          ) {
            collected.push(v.trim());
          }
        }
        if (
          node.widgets_values &&
          !Array.isArray(node.widgets_values) &&
          typeof node.widgets_values === 'object'
        ) {
          const obj = node.widgets_values as Record<string, unknown>;
          for (const k of ['text', 'prompt', 'string', 'value', 'populated_text']) {
            const val = obj[k];
            if (
              typeof val === 'string' &&
              val.trim() &&
              !isLikelyFileOrControlToken(val) &&
              !isSystemPromptText(val)
            ) {
              collected.push(val.trim());
            }
          }
        }
      }

      if (Array.isArray(node.inputs)) {
        for (const inp of node.inputs) {
          if (inp.link === null || inp.link === undefined) continue;
          const inpName = (inp.name || '').toLowerCase();
          if (disabledBranches.has(inpName)) continue;
          if (inpName.includes('system') || inpName.includes('instruct')) continue;
          if (
            inpName.includes('text') ||
            inpName.includes('prompt') ||
            inpName.includes('string') ||
            inpName.includes('conditioning') ||
            inpName === 'a' ||
            inpName === 'b' ||
            inpName === 'on_true' ||
            inpName === 'on_false' ||
            inpName === 'positive' ||
            inpName === 'negative' ||
            inpName === 'value' ||
            isSwitch ||
            isBypassed
          ) {
            const origin = linkOriginMap.get(`${scope}:${inp.link}`);
            if (origin) collected.push(...traceString(origin, visited));
          }
        }
      }

      return Array.from(new Set(collected));
    };

    const traceNumber = (nodeKey: string, visited = new Set<string>()): number | undefined => {
      if (visited.has(nodeKey)) return undefined;
      visited.add(nodeKey);
      const entry = nodeByKey.get(nodeKey);
      if (!entry) return undefined;
      const wv = getWidgetList(entry.node);
      for (const v of wv) {
        const n = toFiniteNumber(v);
        if (n !== undefined) return n;
      }
      if (Array.isArray(entry.node.inputs)) {
        for (const inp of entry.node.inputs) {
          if (inp.link !== null && inp.link !== undefined) {
            const origin = linkOriginMap.get(`${entry.scope}:${inp.link}`);
            if (origin) {
              const found = traceNumber(origin, visited);
              if (found !== undefined) return found;
            }
          }
        }
      }
      return undefined;
    };

    let positivePrompt: string | undefined;
    let negativePrompt: string | undefined;
    let model: string | undefined;
    let vae: string | undefined;
    let clip: string | undefined;
    let sampler: string | undefined;
    let scheduler: string | undefined;
    let steps: number | undefined;
    let cfg: number | undefined;
    let seed: string | undefined;
    let denoise: number | undefined;
    let width: number | undefined;
    let height: number | undefined;
    let clipSkip: number | undefined;
    let upscaler: string | undefined;
    const loras: LoraEntry[] = [];

    for (const [nodeKey, { scope, node }] of nodeByKey.entries()) {
      const t = (node.type || '').toLowerCase();
      const title = (node.title || '').toLowerCase();
      const wv = getWidgetList(node);
      const wObj =
        node.widgets_values && !Array.isArray(node.widgets_values) && typeof node.widgets_values === 'object'
          ? (node.widgets_values as Record<string, unknown>)
          : null;

      // 1. Skip pure documentation note nodes & muted nodes (mode 2)
      if (node.mode === 2 || t === 'note' || t === 'markdownnote' || t === 'reroute') continue;

      // 2. LoRAs (handles LoraLoader, Power Lora Loader, LoraManager JSON arrays, CR LoRA Stack, etc.)
      if (t.includes('lora') || title.includes('lora')) {
        const numArgs = wv.filter((x) => typeof x === 'number') as number[];
        let foundInNode = false;
        for (const val of wv) {
          const parsed = extractLorasFromUnknown(val, numArgs[0], numArgs[1]);
          if (parsed.length > 0) {
            loras.push(...parsed);
            foundInNode = true;
          }
        }
        if (!foundInNode && wObj) {
          for (const val of Object.values(wObj)) {
            loras.push(...extractLorasFromUnknown(val));
          }
        }
        continue;
      }

      // 3. Checkpoints / Diffusion models / UNET
      if (
        !model &&
        (t.includes('checkpointloader') ||
          t.includes('unetloader') ||
          t.includes('diffusionmodel') ||
          t.includes('ggufloader') ||
          t.includes('modelloader'))
      ) {
        const fileVal = wv.find((v) => typeof v === 'string' && MODEL_FILE_RE.test(v));
        if (typeof fileVal === 'string') model = cleanFileName(fileVal);
      }

      // 4. VAE
      if (!vae && (t.includes('vaeloader') || (title.includes('vae') && t.includes('loader')))) {
        const fileVal = wv.find((v) => typeof v === 'string' && MODEL_FILE_RE.test(v));
        if (typeof fileVal === 'string') vae = cleanFileName(fileVal);
      }

      // 5. CLIP / Text encoders loader
      if (!clip && t.includes('cliploader')) {
        const files = wv
          .filter((v): v is string => typeof v === 'string' && MODEL_FILE_RE.test(v))
          .map((v) => cleanFileName(v));
        if (files.length) clip = files.join(' + ');
      }

      // 6. Upscaler
      if (!upscaler && t.includes('upscalemodelloader')) {
        const fileVal = wv.find((v) => typeof v === 'string' && v.trim().length > 0);
        if (typeof fileVal === 'string') upscaler = cleanFileName(fileVal);
      }

      // 7. CLIP Skip
      if (clipSkip === undefined && t.includes('clipsetlastlayer')) {
        const n = toFiniteNumber(wv[0]);
        if (n !== undefined) clipSkip = Math.abs(n);
      }

      // 8. Latent / Dimensions
      if (
        (width === undefined || height === undefined) &&
        (t.includes('emptylatent') ||
          t.includes('emptysd3') ||
          t.includes('emptyflux') ||
          t.includes('latentimage') ||
          t.includes('emptyimage') ||
          t.includes('resolution'))
      ) {
        const nums = wv
          .map((v) => toFiniteNumber(v))
          .filter((n): n is number => n !== undefined && n >= 64 && n <= 16384);
        if (nums.length >= 2) {
          width = width ?? nums[0];
          height = height ?? nums[1];
        }
      }

      // 9. Samplers (KSampler, KSamplerAdvanced, ClownsharKSampler, SamplerCustom, etc.)
      if (t === 'ksampler' && wv.length >= 6) {
        if (seed === undefined && wv[0] !== undefined) seed = String(wv[0]);
        const isOffset = typeof wv[1] === 'string' && CONTROL_AFTER_GEN_SET.has(wv[1].toLowerCase());
        const stepIdx = isOffset ? 2 : 1;
        const samplerVal = wv[stepIdx + 2];
        const schedulerVal = wv[stepIdx + 3];
        if (steps === undefined) steps = toFiniteNumber(wv[stepIdx]);
        if (cfg === undefined) cfg = toFiniteNumber(wv[stepIdx + 1]);
        if (!sampler && typeof samplerVal === 'string') sampler = samplerVal;
        if (!scheduler && typeof schedulerVal === 'string') scheduler = schedulerVal;
        if (denoise === undefined) denoise = toFiniteNumber(wv[stepIdx + 4]);
      } else if (t === 'ksampleradvanced' && wv.length >= 7) {
        // [add_noise, noise_seed, control, steps, cfg, sampler, scheduler, start, end, leftover]
        if (seed === undefined && wv[1] !== undefined) seed = String(wv[1]);
        const isOffset = typeof wv[2] === 'string' && CONTROL_AFTER_GEN_SET.has(wv[2].toLowerCase());
        const stepIdx = isOffset ? 3 : 2;
        const samplerVal = wv[stepIdx + 2];
        const schedulerVal = wv[stepIdx + 3];
        if (steps === undefined) steps = toFiniteNumber(wv[stepIdx]);
        if (cfg === undefined) cfg = toFiniteNumber(wv[stepIdx + 1]);
        if (!sampler && typeof samplerVal === 'string') sampler = samplerVal;
        if (!scheduler && typeof schedulerVal === 'string') scheduler = schedulerVal;
      } else if (t === 'ksamplerselect') {
        const s = wv.find((v) => typeof v === 'string' && v.trim());
        if (!sampler && typeof s === 'string') sampler = s.trim();
      } else if (t.includes('scheduler')) {
        for (const v of wv) {
          if (typeof v === 'string' && KNOWN_SCHEDULERS.has(v.toLowerCase()) && !scheduler) {
            scheduler = v;
          }
        }
        const nums = wv.map((v) => toFiniteNumber(v)).filter((n): n is number => n !== undefined);
        // BasicScheduler: [scheduler, steps, denoise]
        if (steps === undefined) {
          const stepCandidate = nums.find((n) => Number.isInteger(n) && n >= 1 && n <= 200);
          if (stepCandidate !== undefined) steps = stepCandidate;
        }
        if (denoise === undefined) {
          const denoiseCandidate = nums.find((n) => n > 0 && n <= 1);
          if (denoiseCandidate !== undefined) denoise = denoiseCandidate;
        }
      } else if (t.includes('randomnoise') || (t.includes('seed') && !t.includes('sampler'))) {
        if (seed === undefined) {
          const n = wv.find((v) => typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v.trim())));
          if (n !== undefined) seed = String(n);
        }
      } else if (t.includes('guider') || t.includes('fluxguidance')) {
        if (cfg === undefined) {
          const n = wv.map((v) => toFiniteNumber(v)).find((x) => x !== undefined && x >= 0 && x <= 30);
          if (n !== undefined) cfg = n;
        }
      } else if (t.includes('sampler') || t.includes('clown')) {
        // Generic custom sampler scanner: pick known sampler/scheduler strings and numeric slots
        for (const v of wv) {
          if (typeof v === 'string') {
            if (!sampler && KNOWN_SAMPLERS.has(v.toLowerCase())) sampler = v;
            else if (!scheduler && KNOWN_SCHEDULERS.has(v.toLowerCase())) scheduler = v;
          }
        }
      }

      // Check linked inputs on sampler / guider nodes for exact prompt / seed / steps / cfg / dims
      if (Array.isArray(node.inputs)) {
        for (const inp of node.inputs) {
          if (inp.link === null || inp.link === undefined) continue;
          const inpName = (inp.name || '').toLowerCase();
          const origin = linkOriginMap.get(`${scope}:${inp.link}`);
          if (!origin) continue;

          if ((t.includes('sampler') || t.includes('guider')) && inpName === 'positive' && !positivePrompt) {
            const txts = traceString(origin);
            if (txts.length) positivePrompt = txts.join('\n\n');
          }
          if ((t.includes('sampler') || t.includes('guider')) && inpName === 'negative' && !negativePrompt) {
            const txts = traceString(origin);
            if (txts.length) negativePrompt = txts.join('\n\n');
          }
          if ((inpName === 'seed' || inpName === 'noise_seed') && seed === undefined) {
            const n = traceNumber(origin);
            if (n !== undefined) seed = String(n);
          }
          if (inpName === 'steps' && steps === undefined) {
            const n = traceNumber(origin);
            if (n !== undefined && n >= 1 && n <= 200) steps = n;
          }
          if ((inpName === 'cfg' || inpName === 'guidance') && cfg === undefined) {
            const n = traceNumber(origin);
            if (n !== undefined && n >= 0 && n <= 30) cfg = n;
          }
          if (inpName === 'width' && width === undefined) {
            const n = traceNumber(origin);
            if (n !== undefined && n >= 64) width = n;
          }
          if (inpName === 'height' && height === undefined) {
            const n = traceNumber(origin);
            if (n !== undefined && n >= 64) height = n;
          }
        }
      }

      // 10. Direct prompt / text encoder nodes (skip system prompt / LLM / auto-prompt nodes!)
      if (
        !isSystemPromptNode(t, title) &&
        !isSwitchNode(t, title) &&
        (t.includes('textencode') ||
          t.includes('prompt') ||
          t.includes('primitivestring') ||
          t.includes('text multiline') ||
          t.includes('textbox') ||
          t === 'text' ||
          t === 'string' ||
          t === 'cr text')
      ) {
        const texts = traceString(nodeKey);
        const joined = texts.join('\n\n').trim();
        if (joined && !isSystemPromptText(joined)) {
          if (title.includes('neg')) {
            if (!negativePrompt) negativePrompt = joined;
          } else if (title.includes('pos') || !positivePrompt) {
            if (title.includes('pos')) positivePrompt = joined;
            else if (!positivePrompt) positivePrompt = joined;
          }
        }
      }
    }

    // Last-resort scan for active user prompt (skipping muted nodes, system prompts, and LLM instructions!)
    if (!positivePrompt) {
      let bestCandidate = '';
      for (const [, { node }] of nodeByKey.entries()) {
        if (node.mode === 2 || node.mode === 4) continue;
        const t = (node.type || '').toLowerCase();
        const title = (node.title || '').toLowerCase();
        if (
          t === 'note' ||
          t === 'markdownnote' ||
          t.includes('lora') ||
          t.includes('loader') ||
          t.includes('saveimage') ||
          t.includes('preview') ||
          isSystemPromptNode(t, title) ||
          isSwitchNode(t, title) ||
          title.includes('neg')
        ) {
          continue;
        }
        for (const v of getWidgetList(node)) {
          if (
            typeof v === 'string' &&
            v.trim().length >= 20 &&
            !isLikelyFileOrControlToken(v) &&
            !isSystemPromptText(v) &&
            !v.includes('http://') &&
            !v.includes('https://')
          ) {
            if (v.trim().length > bestCandidate.length) {
              bestCandidate = v.trim();
            }
          }
        }
      }
      if (bestCandidate) positivePrompt = bestCandidate;
    }

    const uniqueLoras = dedupeLoras(loras);

    return {
      positivePrompt,
      negativePrompt,
      comfy: {
        model,
        vae,
        clip,
        loras: uniqueLoras.length > 0 ? uniqueLoras : undefined,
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
        nodeCount: allNodes.length,
        format: 'comfyui',
        rawWorkflowJson: JSON.stringify(wf, null, 2),
      },
    };
  } catch {
    return null;
  }
}

/**
 * Merges API prompt metadata + UI workflow metadata so no field is missed.
 */
function mergeComfyResults(
  primary: { positivePrompt?: string; negativePrompt?: string; comfy: ComfyMetadata } | null,
  secondary: { positivePrompt?: string; negativePrompt?: string; comfy: ComfyMetadata } | null
): { positivePrompt?: string; negativePrompt?: string; comfy: ComfyMetadata } | null {
  if (!primary) return secondary;
  if (!secondary) return primary;

  const a = primary.comfy;
  const b = secondary.comfy;
  const mergedLoras = dedupeLoras([...(a.loras || []), ...(b.loras || [])]);

  return {
    positivePrompt: primary.positivePrompt || secondary.positivePrompt,
    negativePrompt: primary.negativePrompt || secondary.negativePrompt,
    comfy: {
      model: a.model || b.model,
      vae: a.vae || b.vae,
      clip: a.clip || b.clip,
      loras: mergedLoras.length > 0 ? mergedLoras : undefined,
      sampler: a.sampler || b.sampler,
      scheduler: a.scheduler || b.scheduler,
      steps: a.steps ?? b.steps,
      cfg: a.cfg ?? b.cfg,
      seed: a.seed || b.seed,
      denoise: a.denoise ?? b.denoise,
      width: a.width ?? b.width,
      height: a.height ?? b.height,
      clipSkip: a.clipSkip ?? b.clipSkip,
      upscaler: a.upscaler || b.upscaler,
      batchSize: a.batchSize ?? b.batchSize,
      nodeCount: a.nodeCount ?? b.nodeCount,
      format: 'comfyui',
      rawPromptJson: a.rawPromptJson || b.rawPromptJson,
      rawWorkflowJson: a.rawWorkflowJson || b.rawWorkflowJson,
    },
  };
}

/**
 * Parses AUTOMATIC1111 / Forge `parameters` PNG text chunk.
 */
export function parseA1111Parameters(
  raw: string
): { positivePrompt?: string; negativePrompt?: string; comfy: ComfyMetadata } | null {
  if (!raw || !raw.trim()) return null;

  const negMarker = '\nNegative prompt:';
  const stepsMarker = '\nSteps:';

  let positivePrompt = '';
  let negativePrompt = '';
  let paramsLine = '';

  const stepsIdx = raw.indexOf(stepsMarker);
  const body = stepsIdx !== -1 ? raw.slice(0, stepsIdx) : raw;
  if (stepsIdx !== -1) paramsLine = raw.slice(stepsIdx + 1).trim();

  const negIdx = body.indexOf(negMarker);
  if (negIdx !== -1) {
    positivePrompt = body.slice(0, negIdx).trim();
    negativePrompt = body.slice(negIdx + negMarker.length).trim();
  } else {
    positivePrompt = body.trim();
  }

  const getField = (name: string): string | undefined => {
    const regex = new RegExp(`${name}:\\s*([^,\\n]+)`);
    const match = paramsLine.match(regex);
    return match ? match[1].trim() : undefined;
  };

  const size = getField('Size');
  let width: number | undefined;
  let height: number | undefined;
  if (size) {
    const [w, h] = size.split('x').map((n) => Number(n.trim()));
    if (Number.isFinite(w) && Number.isFinite(h)) {
      width = w;
      height = h;
    }
  }

  const loras = extractLorasFromUnknown(positivePrompt);
  const stepsVal = Number(getField('Steps'));
  const cfgVal = Number(getField('CFG scale'));
  const denoiseVal = Number(getField('Denoising strength'));
  const clipSkipVal = Number(getField('Clip skip'));

  return {
    positivePrompt: positivePrompt || undefined,
    negativePrompt: negativePrompt || undefined,
    comfy: {
      model: getField('Model'),
      vae: getField('VAE'),
      sampler: getField('Sampler'),
      scheduler: getField('Schedule type'),
      steps: Number.isFinite(stepsVal) ? stepsVal : undefined,
      cfg: Number.isFinite(cfgVal) ? cfgVal : undefined,
      seed: getField('Seed'),
      denoise: Number.isFinite(denoiseVal) ? denoiseVal : undefined,
      clipSkip: Number.isFinite(clipSkipVal) ? clipSkipVal : undefined,
      upscaler: getField('Hires upscaler'),
      width,
      height,
      loras: loras.length ? loras : undefined,
      format: 'a1111',
      rawParametersText: raw,
    },
  };
}

/**
 * Parse a ComfyUI JSON file pasted or dropped by the user (either API prompt JSON or UI workflow JSON).
 */
export function parseComfyJsonText(
  jsonText: string
): { positivePrompt?: string; negativePrompt?: string; comfy: ComfyMetadata } | null {
  const trimmed = jsonText.trim();
  if (!trimmed) return null;
  try {
    const obj = JSON.parse(trimmed) as Record<string, unknown>;
    if (obj && typeof obj === 'object' && Array.isArray(obj.nodes)) {
      return parseComfyWorkflowOnly(trimmed);
    }
    return parseComfyPromptGraph(trimmed);
  } catch {
    return null;
  }
}

function getChunkCaseInsensitive(chunks: Record<string, string>, keys: string[]): string | undefined {
  const lowerMap = new Map<string, string>();
  for (const [k, v] of Object.entries(chunks)) {
    lowerMap.set(k.toLowerCase(), v);
  }
  for (const key of keys) {
    const val = lowerMap.get(key.toLowerCase());
    if (val) return val;
  }
  return undefined;
}

/**
 * Main entry point: inspect an uploaded image File and extract dimensions + ComfyUI / A1111 metadata.
 */
export async function parseImageFile(file: File): Promise<ParsedImageMetadata> {
  const fileInfo: FileInfo = {
    fileName: file.name,
    mimeType: file.type,
    fileSizeBytes: file.size,
  };

  try {
    const buffer = await file.arrayBuffer();
    const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');

    let promptJson: string | undefined;
    let workflowJson: string | undefined;
    let parametersText: string | undefined;

    if (isPng) {
      const chunks = await extractPngTextChunks(buffer);
      promptJson = getChunkCaseInsensitive(chunks, ['prompt', 'comfyui_prompt']);
      workflowJson = getChunkCaseInsensitive(chunks, ['workflow', 'comfyui_workflow']);
      parametersText = getChunkCaseInsensitive(chunks, ['parameters', 'usercomment']);
    }

    // Fallback binary scan for WebP / JPEG / TIFF or unusual PNG wrappers
    if (!promptJson && !workflowJson && !parametersText) {
      const fallback = extractEmbeddedJsonFromBinary(buffer);
      promptJson = fallback.prompt;
      workflowJson = fallback.workflow;
      parametersText = fallback.parameters;
    }

    const fromPrompt = promptJson ? parseComfyPromptGraph(promptJson, workflowJson) : null;
    const fromWorkflow = workflowJson ? parseComfyWorkflowOnly(workflowJson) : null;
    const merged = mergeComfyResults(fromPrompt, fromWorkflow);

    if (merged) {
      const parts = [`${merged.comfy.nodeCount ?? 0} nodes`];
      if (merged.comfy.model) parts.push(merged.comfy.model);
      if (merged.comfy.loras?.length) {
        parts.push(`${merged.comfy.loras.length} LoRA${merged.comfy.loras.length > 1 ? 's' : ''}`);
      }
      if (merged.positivePrompt) parts.push('Prompt');
      if (merged.comfy.sampler) parts.push(merged.comfy.sampler);
      if (merged.comfy.seed) parts.push(`Seed ${merged.comfy.seed}`);
      const label = fromPrompt ? 'ComfyUI metadata detected' : 'ComfyUI workflow detected';
      return {
        detected: true,
        format: 'comfyui',
        positivePrompt: merged.positivePrompt,
        negativePrompt: merged.negativePrompt,
        comfy: merged.comfy,
        summaryMessage: `${label} — ${parts.join(' · ')}`,
        fileInfo,
      };
    }

    if (parametersText) {
      const parsed = parseA1111Parameters(parametersText);
      if (parsed) {
        const parts = ['A1111 / Forge'];
        if (parsed.comfy.model) parts.push(parsed.comfy.model);
        if (parsed.comfy.steps) parts.push(`${parsed.comfy.steps} steps`);
        return {
          detected: true,
          format: 'a1111',
          positivePrompt: parsed.positivePrompt,
          negativePrompt: parsed.negativePrompt,
          comfy: parsed.comfy,
          summaryMessage: `Embedded generation parameters detected — ${parts.join(' · ')}`,
          fileInfo,
        };
      }
    }
  } catch {
    // Graceful fallback if parsing fails
  }

  return {
    detected: false,
    format: 'none',
    summaryMessage: 'No embedded metadata found. You can fill details manually or import a ComfyUI .json file.',
    fileInfo,
  };
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Generates clean Obsidian-ready Markdown with YAML frontmatter, prompt blocks, and parameters table.
 */
export function formatPinAsObsidianMd(pin: Pin): string {
  const tagsYaml =
    pin.tags.length > 0 ? `\n${pin.tags.map((t) => `  - ${t}`).join('\n')}` : ' []';

  const lines: string[] = [
    '---',
    `title: "${pin.title.replace(/"/g, '\\"')}"`,
    `type: ${pin.type}`,
    `rating: ${getPinRating(pin)}`,
    `category: "${pin.category}"`,
    `created: ${pin.createdAt.slice(0, 10)}`,
  ];

  if (pin.type === 'comfyui' && pin.comfy) {
    if (pin.comfy.model) lines.push(`model: "${pin.comfy.model}"`);
    if (pin.comfy.sampler) lines.push(`sampler: "${pin.comfy.sampler}"`);
    if (pin.comfy.scheduler) lines.push(`scheduler: "${pin.comfy.scheduler}"`);
    if (pin.comfy.steps !== undefined) lines.push(`steps: ${pin.comfy.steps}`);
    if (pin.comfy.cfg !== undefined) lines.push(`cfg: ${pin.comfy.cfg}`);
    if (pin.comfy.seed) lines.push(`seed: "${pin.comfy.seed}"`);
  }

  if (pin.type === 'reference' && pin.reference) {
    if (pin.reference.platform) lines.push(`source_platform: "${pin.reference.platform}"`);
    if (pin.reference.aiTool) lines.push(`prompt_tool: "${pin.reference.aiTool}"`);
  }

  if (pin.sourceUrl) lines.push(`source_url: "${pin.sourceUrl}"`);
  if (pin.galleryUrls && pin.galleryUrls.length > 1) {
    lines.push(`images: ${pin.galleryUrls.length}`);
  }
  lines.push(`tags:${tagsYaml}`);
  lines.push('---', '');

  lines.push(`# ${pin.title}`, '');

  if (pin.description) {
    lines.push(pin.description, '');
  }

  if (pin.sourceUrl) {
    lines.push(`**Source:** ${pin.sourceUrl}`, '');
  }

  if (pin.positivePrompt) {
    lines.push('## Positive Prompt', '', '```text', pin.positivePrompt, '```', '');
  }

  if (pin.negativePrompt) {
    lines.push('## Negative Prompt', '', '```text', pin.negativePrompt, '```', '');
  }

  if (pin.comfy) {
    const rows: [string, string][] = [];
    if (pin.comfy.model) rows.push(['Model', pin.comfy.model]);
    if (pin.comfy.vae) rows.push(['VAE', pin.comfy.vae]);
    if (pin.comfy.clip) rows.push(['CLIP', pin.comfy.clip]);
    if (pin.comfy.sampler) rows.push(['Sampler', pin.comfy.sampler]);
    if (pin.comfy.scheduler) rows.push(['Scheduler', pin.comfy.scheduler]);
    if (pin.comfy.steps !== undefined) rows.push(['Steps', String(pin.comfy.steps)]);
    if (pin.comfy.cfg !== undefined) rows.push(['CFG', String(pin.comfy.cfg)]);
    if (pin.comfy.seed) rows.push(['Seed', pin.comfy.seed]);
    if (pin.comfy.denoise !== undefined) rows.push(['Denoise', String(pin.comfy.denoise)]);
    if (pin.comfy.width && pin.comfy.height) {
      rows.push(['Resolution', `${pin.comfy.width} × ${pin.comfy.height}`]);
    }
    if (pin.comfy.upscaler) rows.push(['Upscaler', pin.comfy.upscaler]);

    if (rows.length > 0) {
      lines.push('## Generation Metadata', '', '| Parameter | Value |', '| --- | --- |');
      for (const [k, v] of rows) lines.push(`| ${k} | \`${v}\` |`);
      lines.push('');
    }

    if (pin.comfy.loras?.length) {
      lines.push('### LoRAs', '');
      for (const l of pin.comfy.loras) {
        const w =
          l.strengthModel !== undefined ? ` (weight: ${l.strengthModel})` : '';
        lines.push(`- \`${l.name}\`${w}`);
      }
      lines.push('');
    }
  }

  if (pin.galleryMeta && pin.galleryMeta.length > 1) {
    const distinctPrompts = new Set(pin.galleryMeta.map((m) => (m.positivePrompt || '').trim()).filter(Boolean));
    const distinctSeeds = new Set(pin.galleryMeta.map((m) => m.comfy?.seed || '').filter(Boolean));
    if (distinctPrompts.size > 1 || distinctSeeds.size > 1) {
      lines.push('## Per-Image Breakdown', '');
      pin.galleryMeta.forEach((m, idx) => {
        lines.push(`### Page ${idx + 1}`, '');
        if (m.comfy?.seed) lines.push(`- **Seed:** \`${m.comfy.seed}\``);
        if (m.comfy?.model) lines.push(`- **Model:** \`${m.comfy.model}\``);
        if (m.comfy?.steps !== undefined || m.comfy?.cfg !== undefined) {
          lines.push(`- **Steps / CFG:** \`${m.comfy?.steps ?? '-'} / ${m.comfy?.cfg ?? '-'}\``);
        }
        if (m.positivePrompt) {
          lines.push('', '```text', m.positivePrompt, '```');
        }
        lines.push('');
      });
    }
  }

  if (pin.reference?.styleNotes) {
    lines.push('## Style / Breakdown Notes', '', pin.reference.styleNotes, '');
  }

  if (pin.comments.length > 0) {
    lines.push('## Notes', '');
    for (const c of pin.comments) {
      lines.push(`- **${c.createdAt}:** ${c.text}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
