// Shared plumbing for the Artificial Analysis native handlers: fetch a public
// page, read the Next.js RSC flight payload it embeds, and decode the page's
// encrypted JSON manifest. Node 22 built-ins only.
const UA = 'OpenoidBot/0.1 (+https://openoid.eduardoneville.com)';
const ORIGIN = 'https://artificialanalysis.ai';
export const MAX_BYTES = 6_000_000;
// Worst cold chain is three sequential fetches (21 s), under the gateway's 25 s.
export const FETCH_TIMEOUT_MS = 7_000;
export const HANDLER_TIMEOUT_MS = 20_000;
const MAX_REDIRECTS = 5;
const TTL_MS = 5 * 60_000;

export class ToolError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

export function withTimeout(promise, ms, label = 'handler') {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new ToolError('fetch_failure', `${label} exceeded ${ms} ms`));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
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

export function originUrl(path) {
  let url;
  try {
    url = new URL(path, ORIGIN);
  } catch {
    throw new ToolError('fetch_failure', `invalid upstream path: ${path}`);
  }
  if (url.origin !== ORIGIN) {
    throw new ToolError('fetch_failure', `upstream url outside ${ORIGIN}: ${url.href}`);
  }
  return url.href;
}

export async function readCapped(body, maxBytes) {
  if (!body) return Buffer.alloc(0);
  const reader = body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value?.byteLength) continue;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new ToolError('upstream_error', `upstream body exceeded ${maxBytes} bytes`);
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, size);
}

// One origin lock, redirect loop and deadline for every upstream fetch (pages
// and data manifests). Redirect bodies are discarded; each hop gets the time
// left on the deadline.
async function fetchCapped(path, { accept, timeoutMs = FETCH_TIMEOUT_MS } = {}) {
  let currentUrl = originUrl(path);
  const deadline = Date.now() + timeoutMs;
  for (let hop = 0; ; hop++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new ToolError('fetch_failure', `fetch exceeded ${timeoutMs} ms`);
    const headers = accept ? { 'user-agent': UA, accept } : { 'user-agent': UA };
    const res = await fetch(currentUrl, {
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(remaining),
    }).catch((err) => { throw new ToolError('fetch_failure', `${err.name}: ${err.message}`); });
    const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (location) {
      if (res.body) await res.body.cancel().catch(() => {});
      if (hop >= MAX_REDIRECTS) throw new ToolError('fetch_failure', `too many redirects fetching ${path}`);
      let next;
      try {
        next = new URL(location, currentUrl).href;
      } catch {
        throw new ToolError('fetch_failure', `invalid redirect location: ${location}`);
      }
      currentUrl = originUrl(next);
      continue;
    }
    let body;
    try {
      body = await readCapped(res.body, MAX_BYTES);
    } catch (err) {
      if (err instanceof ToolError) throw err;
      throw new ToolError('fetch_failure', `${err.name}: ${err.message}`);
    }
    return { url: res.url || currentUrl, status: res.status, body };
  }
}

export async function getPage(path, { accept = 'text/html,*/*', timeoutMs = FETCH_TIMEOUT_MS } = {}) {
  const { url, status, body } = await fetchCapped(path, { accept, timeoutMs });
  if (status >= 400) {
    const code = status === 404 ? 'stale_input'
      : status === 429 ? 'rate_limited'
      : status === 401 || status === 403 ? 'upstream_forbidden'
      : 'upstream_error';
    throw new ToolError(code, `upstream responded ${status}`, { status });
  }
  return { url, status, text: body.toString('utf8') };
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
  const { status, body: cipher } = await fetchCapped(path);
  if (status < 200 || status >= 300) throw new ToolError('upstream_error', `manifest responded ${status}`);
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
