// Shared plumbing for the Artificial Analysis native handlers: fetch a public
// page, read the Next.js RSC flight payload it embeds, and decode the page's
// encrypted JSON manifest. Node 22 built-ins only.
const UA = 'OpenoidBot/0.1 (+https://openoid.eduardoneville.com)';
const ORIGIN = 'https://artificialanalysis.ai';
const MAX_BYTES = 6_000_000;
const TTL_MS = 5 * 60_000;

export class ToolError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

// Cached datasets are big (models, nav, provider tables), so keep at most 100
// keys; LRU by insertion order. `model-providers:<slug>` is user-driven.
const MAX_CACHE_ENTRIES = 100;
const cache = new Map();

// Cache the promise, not the value, so concurrent handlers share one in-flight
// request (single-flight); a rejected fetch is dropped so the next call retries.
export function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) {
    cache.delete(key);
    cache.set(key, hit); // refresh LRU position on a hit
    return hit.promise;
  }
  const entry = { at: Date.now(), promise: fn() };
  cache.set(key, entry);
  if (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
  entry.promise.catch(() => { if (cache.get(key) === entry) cache.delete(key); });
  return entry.promise;
}

export async function getPage(path, { accept = 'text/html,*/*', timeoutMs = 30_000 } = {}) {
  const url = path.startsWith('http') ? path : ORIGIN + path;
  const res = await fetch(url, {
    headers: { 'user-agent': UA, accept },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  }).catch((err) => { throw new ToolError('fetch_failure', `${err.name}: ${err.message}`); });
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new ToolError('upstream_error', `upstream body exceeded ${MAX_BYTES} bytes`);
  if (res.status >= 400) {
    const head = buf.toString('utf8').replace(/\s+/g, ' ').trim().slice(0, 200);
    const code = res.status === 404 ? 'stale_input'
      : res.status === 429 ? 'rate_limited'
      : res.status === 401 || res.status === 403 ? 'upstream_forbidden'
      : 'upstream_error';
    throw new ToolError(code, `upstream responded ${res.status}${head ? `: ${head}` : ''}`, { status: res.status });
  }
  return { url: res.url || url, status: res.status, text: buf.toString('utf8') };
}

export const getHtml = (path) => getPage(path);

export async function getJson(path) {
  const doc = await getPage(path, { accept: 'application/json' });
  try {
    return JSON.parse(doc.text);
  } catch {
    throw new ToolError('upstream_invalid', 'upstream returned non-JSON');
  }
}

// Concatenate the RSC flight rows Next.js streams into the page.
export function flight(html) {
  const re = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g;
  let m;
  const parts = [];
  while ((m = re.exec(html))) {
    try { parts.push(JSON.parse(m[1])); } catch { /* skip malformed row */ }
  }
  return parts.join('');
}

// Pull a JSON array/object that follows `"key":` in the flight payload, whether
// it appears as plain JSON or escaped inside a nested string.
export function embedded(f, key) {
  let k = f.indexOf(`"${key}":`);
  let escaped = false;
  if (k < 0) { k = f.indexOf(`\\"${key}\\":`); escaped = true; }
  if (k < 0) return null;
  const bracket = f.indexOf('[', k);
  const brace = f.indexOf('{', k);
  const useArray = bracket >= 0 && (brace < 0 || bracket < brace);
  const start = useArray ? bracket : brace;
  if (start < 0) return null;
  const open = useArray ? '[' : '{';
  const close = useArray ? ']' : '}';
  let i = start, inStr = false, depth = 0;
  for (; i < f.length; i++) {
    const c = f[i];
    if (inStr) {
      if (c === '\\') { i++; continue; }
      if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; continue; }
    if (c === open) depth++;
    else if (c === close && --depth === 0) break;
  }
  if (i >= f.length) return null;
  const sub = f.slice(start, i + 1);
  try {
    return JSON.parse(escaped ? JSON.parse(`"${sub}"`) : sub);
  } catch {
    return null;
  }
}

// The page ships a few data files as { path, key } manifests: AES-GCM with the
// key from the page, IV = first 12 bytes of SHA-256(key), then gzip.
export function manifests(html) {
  const out = [];
  const re = /(?:\\?")path(?:\\?"):(?:\\?")?(\/data\/[a-f0-9]+\.txt)(?:\\?")[\s\S]{0,80}?(?:\\?")key(?:\\?"):(?:\\?")?([a-f0-9]{64})/g;
  let m;
  while ((m = re.exec(html))) out.push({ path: m[1], key: m[2] });
  return out;
}

export async function decodeManifest({ path, key }) {
  const res = await fetch(ORIGIN + path, {
    headers: { 'user-agent': UA },
    signal: AbortSignal.timeout(30_000),
  }).catch((err) => { throw new ToolError('fetch_failure', `${err.name}: ${err.message}`); });
  if (!res.ok) throw new ToolError('upstream_error', `manifest responded ${res.status}`);
  const cipher = await res.arrayBuffer();
  const keyBytes = Buffer.from(key, 'hex');
  const iv = new Uint8Array(await crypto.subtle.digest('SHA-256', keyBytes)).slice(0, 12);
  const k = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128 }, k, cipher)
    .catch(() => { throw new ToolError('upstream_error', 'manifest failed to decrypt'); });
  const json = await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  try {
    return JSON.parse(json);
  } catch {
    throw new ToolError('upstream_invalid', 'manifest payload was not JSON');
  }
}

// /models carries the full 800-variant list in its encrypted manifest; the
// inline `initialModels` is only the ~30 models the chart has selected.
export const allModels = () => cached('models', async () => {
  const { text } = await getPage('/models');
  const manifest = manifests(text).find((m) => m.path === '/data/8bcfe416eb9bf19e.txt')
    || manifests(text)[0];
  if (!manifest) throw new ToolError('upstream_invalid', 'models page has no data manifest');
  const data = await decodeManifest(manifest);
  const models = data.models || (Array.isArray(data) ? data : null);
  if (!Array.isArray(models) || !models.length) throw new ToolError('upstream_invalid', 'models manifest had no models');
  return models;
});

// Nav is a plain JSON route with releases, hosts and the media model families.
export const nav = () => cached('nav', () => getJson('/api/nav'));

export const requireString = (name, v) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) throw new ToolError('invalid_input', `${name} is required`);
  return s;
};

export const slugPattern = /^[a-z0-9][a-z0-9._-]{0,120}$/i;
