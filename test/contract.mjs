// Offline HTTP contract check: spawns server.mjs on an ephemeral port and
// exercises /health, /openapi.json and /v1/run error paths. No upstream calls.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ENDPOINTS } from '../handler.mjs';

const serverPath = fileURLToPath(new URL('../server.mjs', import.meta.url));
const child = spawn(process.execPath, [serverPath], { env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'] });

try {
  const base = await new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error('server did not start within 15s')), 15_000);
    child.stdout.on('data', (chunk) => {
      output += chunk;
      const found = output.match(/http:\/\/\S+:\d+/);
      if (found) {
        clearTimeout(timer);
        resolve(found[0]);
      }
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`server exited with code ${code} before listening`));
    });
  });

  const healthRes = await fetch(`${base}/health`);
  assert.equal(healthRes.status, 200);
  assert.match(healthRes.headers.get('content-type') ?? '', /^application\/json/);
  assert.equal(healthRes.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await healthRes.json(), { ok: true, provider: 'artificial-analysis', endpoints: 9 });

  const specRes = await fetch(`${base}/openapi.json`);
  assert.equal(specRes.status, 200);
  assert.equal(specRes.headers.get('cache-control'), 'no-store');
  const spec = await specRes.json();
  assert.equal(spec.openapi, '3.1.0');
  assert.ok(spec.paths['/v1/run'].post, 'POST /v1/run exists');
  const documented = Object.keys(spec.paths['/v1/run'].post.responses);
  for (const status of ['200', '400', '404', '413', '422', '429', '500', '502']) {
    assert.ok(documented.includes(status), `openapi documents ${status}`);
  }
  assert.equal(spec['x-endpoints'].length, 9);
  for (const row of spec['x-endpoints']) {
    assert.ok(
      typeof row.id === 'string' && row.name && row.description && row.input,
      `x-endpoint row ${row.id} has id, name, description, input`,
    );
  }
  assert.deepEqual(spec['x-endpoints'].map((row) => row.id), ENDPOINTS.map((row) => row.id));

  const nopeRes = await fetch(`${base}/nope`);
  assert.equal(nopeRes.status, 404);
  assert.equal(nopeRes.headers.get('cache-control'), 'no-store');
  const nope = await nopeRes.json();
  assert.equal(nope.ok, false);
  assert.equal(nope.error.code, 'not_found');

  const post = (body) => fetch(`${base}/v1/run`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
  const expectError = async (response, status, code, message) => {
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const json = await response.json();
    assert.equal(json.ok, false);
    assert.equal(json.error.code, code);
    if (message !== undefined) assert.equal(json.error.message, message);
  };

  await expectError(await post('{not json'), 400, 'invalid_json');
  await expectError(await post('{}'), 400, 'invalid_input');
  await expectError(await post(JSON.stringify({ endpoint: 'nope' })), 404, 'unknown_endpoint');

  await expectError(await post(JSON.stringify({ endpoint: 'search_models', input: {} })), 400, 'invalid_input');
  await expectError(
    await post(JSON.stringify({ endpoint: 'search_models' })),
    400,
    'invalid_input',
    'query is required',
  );
  await expectError(
    await post(JSON.stringify({ endpoint: 'search_models', input: null })),
    400,
    'invalid_input',
    'query is required',
  );
  await expectError(
    await post(JSON.stringify({ endpoint: 'artificial-analysis--~search_models', input: {} })),
    400,
    'invalid_input',
  );
  await expectError(await post(JSON.stringify({ endpoint: 'get_model_detail', input: {} })), 400, 'invalid_input');

  for (const input of ['x', [], 42]) {
    await expectError(
      await post(JSON.stringify({ endpoint: 'search_models', input })),
      400,
      'invalid_input',
      'input must be an object',
    );
  }

  const oversized = JSON.stringify({ endpoint: 'search_models', input: { pad: 'x'.repeat(1_048_577) } });
  assert.ok(Buffer.byteLength(oversized) > 1 << 20);
  await expectError(await post(oversized), 413, 'payload_too_large');

  console.log('contract ok');
} finally {
  child.kill('SIGTERM');
}
