/**
 * Web implementation of the Enclave core, used when the app runs in desktop Chrome.
 * Same interface as the Android native module:
 *  - Device brain: Firebase AI Logic hybrid inference with Chrome's built-in Gemini Nano (Prompt API)
 *  - Cloud brain: Firebase AI Logic chat with function calling, Search / Maps grounding
 *  - Sealing: WebCrypto AES-256-GCM with a non-extractable key kept in IndexedDB
 */
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { CustomProvider, initializeAppCheck } from 'firebase/app-check';
import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode as FBInferenceMode,
  Schema,
  type ChatSession,
  type FunctionDeclaration,
  type GenerativeModel,
  type Part,
  type ObjectSchemaRequest,
} from 'firebase/ai';
import type {
  AgentReply,
  DownloadEvent,
  GenerateResult,
  GroundedResult,
  InferenceMode,
  ModelStatus,
  SealInfo,
} from './types';

export * from './types';

const CLOUD_MODEL = 'gemini-4-hydrogen';
const HELPER_MODEL = 'gemini-3.8-flash';

// ---- Firebase bootstrap ------------------------------------------------------------------

let app: FirebaseApp | null = null;
function firebase(): FirebaseApp {
  if (app) return app;
  const config = {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  };
  if (!config.apiKey || !config.appId) throw new Error('Missing Firebase web config (.env EXPO_PUBLIC_FIREBASE_*)');
  app = initializeApp(config);
  // App Check is enforced for Firebase AI Logic. Local development uses a registered debug token.
  const debugToken = process.env.EXPO_PUBLIC_APPCHECK_DEBUG_TOKEN;
  (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string | boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken || true;
  initializeAppCheck(app, {
    provider: new CustomProvider({ getToken: () => Promise.reject(new Error('Production attestation not configured')) }),
    isTokenAutoRefreshEnabled: true,
  });
  return app;
}

const ai = () => getAI(firebase(), { backend: new GoogleAIBackend() });

// ---- Device brain (Chrome Prompt API through Firebase hybrid inference) ---------------------

type LM = {
  availability: (opts?: unknown) => Promise<string>;
  create: (opts?: unknown) => Promise<{ destroy?: () => void }>;
};
const languageModel = (): LM | undefined => (globalThis as unknown as { LanguageModel?: LM }).LanguageModel;

const EXPECTED = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

const hybridModels = new Map<string, GenerativeModel>();
function hybrid(mode: InferenceMode, maxTokens: number | null, temperature: number | null): GenerativeModel {
  const key = `${mode}/${maxTokens}/${temperature}`;
  let m = hybridModels.get(key);
  if (!m) {
    const fbMode = {
      PREFER_ON_DEVICE: FBInferenceMode.PREFER_ON_DEVICE,
      ONLY_ON_DEVICE: FBInferenceMode.ONLY_ON_DEVICE,
      PREFER_IN_CLOUD: FBInferenceMode.PREFER_IN_CLOUD,
      ONLY_IN_CLOUD: FBInferenceMode.ONLY_IN_CLOUD,
    }[mode];
    m = getGenerativeModel(ai(), {
      mode: fbMode,
      inCloudParams: {
        model: CLOUD_MODEL,
        generationConfig: {
          ...(maxTokens != null ? { maxOutputTokens: maxTokens } : {}),
          ...(temperature != null ? { temperature } : {}),
        },
      },
      onDeviceParams: {
        createOptions: { ...EXPECTED, ...(temperature != null ? { temperature, topK: 3 } : {}) },
      },
    } as Parameters<typeof getGenerativeModel>[1]);
    hybridModels.set(key, m);
  }
  return m;
}

const listeners = new Set<(e: DownloadEvent) => void>();
const emit = (e: DownloadEvent) => listeners.forEach((l) => l(e));

async function modelStatus(): Promise<ModelStatus> {
  const lm = languageModel();
  if (!lm) return 'unsupported';
  try {
    const a = await lm.availability(EXPECTED);
    if (a === 'available' || a === 'readily') return 'available';
    if (a === 'downloadable' || a === 'after-download') return 'downloadable';
    if (a === 'downloading') return 'downloading';
    return 'unavailable';
  } catch {
    return 'unavailable';
  }
}

async function downloadModel(): Promise<boolean> {
  const lm = languageModel();
  if (!lm) throw new Error('Chrome Prompt API not available');
  emit({ state: 'started', total: 1, downloaded: 0 });
  // Must be triggered from a user gesture (the Download button).
  await hybrid('PREFER_ON_DEVICE', null, null).initializeDeviceModel((v) => emit({ state: 'progress', total: 1, downloaded: v }));
  emit({ state: 'completed' });
  return true;
}

async function generate(prompt: string, mode: InferenceMode, maxTokens: number | null, temperature: number | null): Promise<GenerateResult> {
  const t0 = performance.now();
  const result = await hybrid(mode, maxTokens, temperature).generateContent(prompt);
  const src = result.response.inferenceSource === 'on_device' ? 'on_device' : 'in_cloud';
  return { text: result.response.text(), source: src, ms: performance.now() - t0 };
}

// ---- Cloud brain ---------------------------------------------------------------------------

type SpecProp = { type: string; description?: string; items?: SpecProp; enum?: string[]; properties?: Record<string, SpecProp>; optional?: string[] };

function schema(p: SpecProp): unknown {
  const d = p.description ? { description: p.description } : {};
  switch (p.type) {
    case 'integer':
      return Schema.integer(d);
    case 'number':
      return Schema.number(d);
    case 'boolean':
      return Schema.boolean(d);
    case 'array':
      return Schema.array({ ...d, items: schema(p.items!) as never });
    case 'object':
      return Schema.object({
        ...d,
        properties: Object.fromEntries(Object.entries(p.properties ?? {}).map(([k, v]) => [k, schema(v) as never])),
        optionalProperties: p.optional ?? [],
      });
    default:
      return p.enum ? Schema.enumString({ ...d, enum: p.enum }) : Schema.string(d);
  }
}

const sessions = new Map<string, ChatSession>();

async function agentStart(id: string, system: string, toolsJson: string, model: string): Promise<void> {
  const tools = JSON.parse(toolsJson) as { name: string; description: string; parameters: Record<string, SpecProp>; optional?: string[] }[];
  const functionDeclarations: FunctionDeclaration[] = tools.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: Schema.object({
      properties: Object.fromEntries(Object.entries(t.parameters).map(([k, v]) => [k, schema(v) as never])),
      optionalProperties: t.optional ?? [],
    }) as unknown as ObjectSchemaRequest,
  }));
  const m = getGenerativeModel(ai(), {
    model: model || CLOUD_MODEL,
    systemInstruction: system,
    tools: [{ functionDeclarations }],
    generationConfig: { temperature: 0.3 },
  });
  sessions.set(id, m.startChat());
}

async function agentSend(id: string, kind: 'text' | 'tool', payload: string): Promise<AgentReply> {
  const chat = sessions.get(id);
  if (!chat) throw new Error(`No agent session ${id}`);
  const t0 = performance.now();
  let message: string | Part[];
  if (kind === 'text') {
    message = payload;
  } else {
    const results = JSON.parse(payload) as { name: string; id?: string | null; response: object }[];
    message = results.map((r) => ({ functionResponse: { name: r.name, response: r.response, ...(r.id ? { id: r.id } : {}) } })) as Part[];
  }
  const res = await chat.sendMessage(message);
  const calls = (res.response.functionCalls() ?? []).map((c) => ({ name: c.name, args: JSON.stringify(c.args ?? {}), id: (c as { id?: string }).id ?? null }));
  let text = '';
  try {
    text = res.response.text();
  } catch {
    text = '';
  }
  return { text, calls, ms: performance.now() - t0 };
}

async function grounded(kind: 'search' | 'maps', query: string, model = HELPER_MODEL): Promise<GroundedResult> {
  const t0 = performance.now();
  const m = getGenerativeModel(ai(), {
    model: model || HELPER_MODEL,
    tools: [kind === 'maps' ? { googleMaps: {} } : { googleSearch: {} }] as never,
  });
  const res = await m.generateContent(query);
  const gm = res.response.candidates?.[0]?.groundingMetadata;
  const sources = (gm?.groundingChunks ?? [])
    .map((c) => {
      const chunk = c as { web?: { title?: string; uri?: string }; maps?: { title?: string; uri?: string } };
      if (chunk.web) return { title: chunk.web.title ?? chunk.web.uri ?? 'Source', uri: chunk.web.uri ?? '', kind: 'web' as const };
      if (chunk.maps) return { title: chunk.maps.title ?? 'Place', uri: chunk.maps.uri ?? '', kind: 'maps' as const };
      return null;
    })
    .filter(Boolean) as GroundedResult['sources'];
  return { text: res.response.text(), sources, entryPoint: gm?.searchEntryPoint?.renderedContent ?? null, ms: performance.now() - t0 };
}

// ---- Sealed storage: WebCrypto AES-256-GCM, non-extractable key in IndexedDB --------------

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('enclave', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('keys');
      req.result.createObjectStore('sealed');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(store: string, key: string): Promise<T | undefined> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const r = db.transaction(store).objectStore(store).get(key);
    r.onsuccess = () => resolve(r.result as T | undefined);
    r.onerror = () => reject(r.error);
  });
}

async function idbPut(store: string, key: string, value: unknown): Promise<void> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function key(): Promise<CryptoKey> {
  const existing = await idbGet<CryptoKey>('keys', 'vault');
  if (existing) return existing;
  const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  await idbPut('keys', 'vault', k);
  return k;
}

async function seal(name: string, text: string): Promise<void> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), new TextEncoder().encode(text)));
  const out = new Uint8Array(1 + iv.length + body.length);
  out[0] = iv.length;
  out.set(iv, 1);
  out.set(body, 1 + iv.length);
  await idbPut('sealed', name, out);
}

async function unseal(name: string): Promise<string | null> {
  const data = await idbGet<Uint8Array>('sealed', name);
  if (!data) return null;
  try {
    const ivLen = data[0];
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(1, 1 + ivLen) }, await key(), data.slice(1 + ivLen));
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

async function sealInfo(name: string): Promise<SealInfo> {
  const data = await idbGet<Uint8Array>('sealed', name);
  return {
    bytes: data?.length ?? 0,
    preview: data ? Array.from(data.slice(0, 20), (b) => b.toString(16).padStart(2, '0')).join('') : '',
    hardware: false,
    algorithm: 'AES-256-GCM',
    keystore: 'WebCrypto · non-extractable',
  };
}

// ---- Phone capabilities: web equivalents where they exist -----------------------------------

const unavailable = (what: string) => Promise.reject(new Error(`${what} is only available in the Android app`));
const openTab = (url: string) => {
  window.open(url, '_blank', 'noopener');
};
const pad = (n: number) => `${n}`.padStart(2, '0');
const gcal = (ms: number) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
};

const EnclaveCoreWeb = {
  modelStatus,
  onDeviceModelName: async () => (languageModel() ? 'Gemini Nano (Chrome)' : null),
  downloadModel,
  warmUp: async () => true,
  generate,
  agentStart,
  agentSend,
  agentEnd: async (id: string) => {
    sessions.delete(id);
  },
  grounded,
  seal,
  unseal,
  sealInfo,
  deviceInfo: () => {
    const ua = navigator.userAgent;
    const chrome = ua.match(/Chrome\/(\d+)/)?.[1] ?? '?';
    const os = /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Desktop';
    return { manufacturer: 'Chrome', model: `${chrome} · ${os}`, sdk: 0 };
  },
  listApps: async () => [] as { label: string; pkg: string }[],
  openApp: async () => false,
  torch: async () => false,
  setAlarm: () => unavailable('Alarms'),
  setTimer: () => unavailable('Timers'),
  composeSms: async (numbers: string[], body: string) => openTab(`sms:${numbers.map((n) => n.replace(/\s/g, '')).join(',')}?body=${encodeURIComponent(body)}`),
  dial: async (number: string) => openTab(`tel:${number.replace(/\s/g, '')}`),
  insertEvent: async (title: string, beginMs: number, endMs: number, location: string, description: string) =>
    openTab(
      `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${gcal(beginMs)}/${gcal(endMs)}&location=${encodeURIComponent(location)}&details=${encodeURIComponent(description)}`,
    ),
  navigate: async (destination: string) => openTab(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`),
  openSettings: () => unavailable('System settings'),
  mediaVolume: () => unavailable('Volume control'),
  addListener: (_event: 'onModelDownload', listener: (e: DownloadEvent) => void) => {
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) };
  },
};

export default EnclaveCoreWeb;
