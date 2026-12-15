// Offline check of lib/aa.mjs `cached`: single-flight coalescing, 100-key LRU
// bound and failed-fetch eviction. Run with: node test/cache.mjs
import assert from 'node:assert/strict';

const { cached } = await import('../lib/aa.mjs');

// concurrent callers for one key share one in-flight promise
let calls = 0;
let release;
const gate = new Promise((resolve) => { release = resolve; });
const fn = async () => { calls++; await gate; return 'models'; };
const p1 = cached('models', fn);
const p2 = cached('models', fn);
assert.equal(p1, p2, 'same in-flight promise is shared');
release();
assert.deepEqual(await Promise.all([p1, p2]), ['models', 'models']);
assert.equal(calls, 1, 'one fetch for concurrent callers');

// LRU cap 100: after 101 more keys the oldest is evicted, the newest is cached
for (let i = 0; i < 101; i++) await cached(`k${i}`, async () => i);
let refetches = 0;
await cached('k100', async () => { refetches++; return 0; });
assert.equal(refetches, 0, 'most recent key stays cached');
await cached('models', async () => { refetches++; return 0; });
assert.equal(refetches, 1, 'oldest key was evicted');

// a rejected fetch is not cached, so the next call retries
let attempts = 0;
const fail = async () => { attempts++; throw new Error('boom'); };
await assert.rejects(cached('flaky', fail));
await assert.rejects(cached('flaky', fail));
assert.equal(attempts, 2, 'failed fetch evicted');

console.log('cache ok');
