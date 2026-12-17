// Offline unit checks for lib/aa.mjs: origin locking, redirect handling,
// streamed body cap, error status mapping and timeout budget. No network.
import assert from 'node:assert/strict';
import {
  FETCH_TIMEOUT_MS,
  HANDLER_TIMEOUT_MS,
  MAX_BYTES,
  ToolError,
  getPage,
  originUrl,
  readCapped,
  withTimeout,
} from '../lib/aa.mjs';

const ORIGIN = 'https://artificialanalysis.ai';
const realFetch = globalThis.fetch;

const isToolError = (err, code) => {
  assert.ok(err instanceof ToolError, `expected ToolError, got ${err?.name}: ${err?.message}`);
  assert.equal(err.code, code);
  return true;
};

const expectToolError = async (promise, code, message) => {
  await assert.rejects(promise, (err) => {
    isToolError(err, code);
    if (message !== undefined) assert.equal(err.message, message);
    return true;
  });
};

const withFetch = async (impl, fn) => {
  globalThis.fetch = impl;
  try {
    await fn();
  } finally {
    globalThis.fetch = realFetch;
  }
};

// originUrl accepts same-origin paths and absolute URLs, rejects everything else.
for (const path of ['/models', '/api/nav', `${ORIGIN}/models`, `${ORIGIN}/data/abc.txt`]) {
  assert.equal(originUrl(path), path.startsWith('http') ? path : `${ORIGIN}${path}`);
}
for (const path of [
  'https://evil.test/x',
  '//evil.test/x',
  'http://artificialanalysis.ai/models',
  'data:text/plain,x',
  'javascript:alert(1)',
]) {
  assert.throws(() => originUrl(path), (err) => isToolError(err, 'fetch_failure'));
}

// Off-origin paths are rejected before fetch is called.
{
  let calls = 0;
  await withFetch(async () => { calls++; return new Response('nope'); }, async () => {
    await expectToolError(getPage('https://evil.test/x'), 'fetch_failure');
    await expectToolError(getPage('//evil.test/x'), 'fetch_failure');
    assert.equal(calls, 0, 'off-origin paths never hit fetch');
  });
}

// Same-origin redirects are followed manually with redirect: 'manual'.
{
  const seen = [];
  await withFetch(async (url, init) => {
    seen.push({ url: String(url), redirect: init?.redirect, signal: init?.signal });
    if (String(url) === `${ORIGIN}/models/gpt-6-sol-low/providers`) {
      return new Response(null, { status: 308, headers: { location: '/models/gpt-6-sol/providers' } });
    }
    if (String(url) === `${ORIGIN}/models/gpt-6-sol/providers`) {
      return new Response('flight-row', { status: 200 });
    }
    throw new Error(`unexpected fetch ${url}`);
  }, async () => {
    const doc = await getPage('/models/gpt-6-sol-low/providers');
    assert.equal(doc.status, 200);
    assert.equal(doc.text, 'flight-row');
    assert.equal(doc.url, `${ORIGIN}/models/gpt-6-sol/providers`);
  });
  assert.deepEqual(seen.map((s) => s.url), [
    `${ORIGIN}/models/gpt-6-sol-low/providers`,
    `${ORIGIN}/models/gpt-6-sol/providers`,
  ]);
  assert.ok(seen.every((s) => s.redirect === 'manual' && s.signal instanceof AbortSignal));
}

// Off-origin redirect targets are rejected without fetching the evil URL.
{
  const seen = [];
  await withFetch(async (url) => {
    seen.push(String(url));
    return new Response(null, { status: 302, headers: { location: 'https://evil.test/x' } });
  }, async () => {
    await expectToolError(getPage('/start'), 'fetch_failure');
  });
  assert.deepEqual(seen, [`${ORIGIN}/start`], 'off-origin redirect was not fetched');
}

// Redirect loops stop after five hops.
{
  let calls = 0;
  await withFetch(async () => {
    calls++;
    return new Response(null, { status: 302, headers: { location: '/loop' } });
  }, async () => {
    await expectToolError(getPage('/loop'), 'fetch_failure');
  });
  assert.equal(calls, 6, 'five redirects followed, sixth rejected');
}

// Non-2xx status mapping and error message hygiene (no upstream HTML body).
{
  await withFetch(async (url) => {
    const status = Number(new URL(String(url)).pathname.slice(1));
    return new Response('<html>secret-body-should-not-leak</html>', { status });
  }, async () => {
    const cases = [
      [404, 'stale_input'],
      [429, 'rate_limited'],
      [401, 'upstream_forbidden'],
      [403, 'upstream_forbidden'],
      [500, 'upstream_error'],
    ];
    for (const [status, code] of cases) {
      await assert.rejects(getPage(`/${status}`), (err) => {
        isToolError(err, code);
        assert.equal(err.message, `upstream responded ${status}`);
        assert.equal(err.details?.status, status);
        assert.ok(!err.message.includes('secret-body-should-not-leak'));
        assert.ok(!err.message.includes('<html'));
        return true;
      });
    }
  });
}

// A streamed body over MAX_BYTES is rejected as soon as the cap is crossed and
// the stream is canceled instead of pulled to completion.
{
  const CHUNK = 256 * 1024;
  let pulls = 0;
  let canceled = false;
  const stream = new ReadableStream({
    pull(controller) {
      pulls++;
      controller.enqueue(new Uint8Array(CHUNK));
    },
    cancel() {
      canceled = true;
    },
  });
  await withFetch(async () => new Response(stream, { status: 200 }), async () => {
    await expectToolError(
      getPage('/huge'),
      'upstream_error',
      `upstream body exceeded ${MAX_BYTES} bytes`,
    );
  });
  assert.equal(canceled, true, 'stream was canceled at the cap');
  assert.ok(pulls > 0 && pulls <= Math.ceil(MAX_BYTES / CHUNK) + 4, `expected capped pulls, got ${pulls}`);
}

// A null body reads as an empty buffer.
assert.equal((await readCapped(null, 100)).length, 0);

// withTimeout resolves fast work, rejects slow work with fetch_failure, and
// clears its timer in finally.
assert.equal(await withTimeout(Promise.resolve('fast'), 1_000), 'fast');
await expectToolError(
  withTimeout(new Promise(() => {}), 20, 'slow'),
  'fetch_failure',
  'slow exceeded 20 ms',
);
{
  const realSetTimeout = globalThis.setTimeout;
  const realClearTimeout = globalThis.clearTimeout;
  let created;
  let cleared = false;
  globalThis.setTimeout = (fn, ms, ...args) => {
    created = realSetTimeout(fn, ms, ...args);
    return created;
  };
  globalThis.clearTimeout = (timer) => {
    if (timer === created) cleared = true;
    return realClearTimeout(timer);
  };
  try {
    assert.equal(await withTimeout(Promise.resolve('done'), 1_000), 'done');
  } finally {
    globalThis.setTimeout = realSetTimeout;
    globalThis.clearTimeout = realClearTimeout;
  }
  assert.equal(cleared, true, 'withTimeout cleared its timer in finally');
}

// Budget fits under the gateway's 25 s request ceiling.
assert.equal(FETCH_TIMEOUT_MS, 7_000);
assert.equal(HANDLER_TIMEOUT_MS, 20_000);
assert.ok(HANDLER_TIMEOUT_MS < 25_000);
assert.ok(3 * FETCH_TIMEOUT_MS < 25_000);

console.log('unit ok');
