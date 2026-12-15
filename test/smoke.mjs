// Live shape check: every catalog handler is run once against the real origin
// (lib/aa.mjs caches for 5 min, so shared /models data costs one fetch), then the
// HTTP front is exercised locally. Prints `<N> ok` and exits 0 on success.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ENDPOINTS, HANDLERS, PROVIDER } from '../handler.mjs';

let checks = 0;
const ok = (condition, message) => {
  assert.ok(condition, message);
  checks++;
};
const num = (value) => typeof value === 'number' && Number.isFinite(value);
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

ok(PROVIDER.id === 'artificial-analysis', 'provider id');
ok(ENDPOINTS.length === 9, `expected 9 catalog rows, got ${ENDPOINTS.length}`);
for (const row of ENDPOINTS) {
  ok(row.price_micros === 0 && typeof HANDLERS[row.handler] === 'function', `${row.id} is wired to a handler`);
}

const list = await HANDLERS.get_models_list({});
ok(list.models.length > 500, `models list expected > 500, got ${list.models.length}`);
ok(list.creators.length > 20, `creators expected > 20, got ${list.creators.length}`);
const first = list.models[0];
for (const key of ['slug', 'name', 'releaseSlug', 'release', 'deprecated', 'releaseDate', 'creator']) {
  ok(key in first, `models[0] has ${key}`);
}

const search = await HANDLERS.search_models({ query: 'gpt' });
ok(search.count === search.models.length, 'search count matches models.length');
ok(search.count > 0, `search 'gpt' matched ${search.count} models`);
ok(
  search.models.every((m) => [m.name, m.slug, m.shortName]
    .some((v) => typeof v === 'string' && v.toLowerCase().includes('gpt'))),
  'every search row matches the query',
);

const cost = await HANDLERS.get_cost_per_task({});
ok(cost.count > 100, `cost-per-task expected > 100 models, got ${cost.count}`);
const costRow = cost.models[0];
ok(num(costRow.cost_per_task_usd), 'cost_per_task_usd is numeric');
ok(object(costRow.cost_breakdown), 'cost_breakdown is an object');
ok(num(costRow.time_per_task_seconds), 'time_per_task_seconds is numeric');
ok(object(costRow.output_tokens_per_task), 'output_tokens_per_task is an object');

const scored = cost.models.find((m) => num(m.intelligence_index));
const slug = scored?.slug ?? 'minimax-m4';
const detail = await HANDLERS.get_model_detail({ slug });
ok(detail.slug === slug, `detail slug is ${slug}`);
ok(num(detail.intelligence_index), `detail intelligence_index numeric for ${slug}`);
ok(object(detail.benchmarks), 'detail benchmarks is a non-null object');

const single = await HANDLERS.get_model_cost_per_task({ slug: costRow.slug });
ok(single.slug === costRow.slug, `model cost per task slug is ${costRow.slug}`);
ok(num(single.cost_per_task_usd), 'model cost_per_task_usd is numeric');
await assert.rejects(
  () => HANDLERS.get_model_cost_per_task({ slug: 'no-such-model-slug' }),
  (err) => err.code === 'stale_input',
);
checks++;

const providersSlug = 'gpt-6-sol-low';
const providers = await HANDLERS.get_model_providers({ slug: providersSlug });
ok(providers.model.slug === providersSlug, `providers model.slug is ${providersSlug}`);
ok(Array.isArray(providers.providers), 'providers is an array');
ok(providers.providers.length > 0, `${providersSlug} has ${providers.providers.length} providers`);
const providerRow = providers.providers[0];
ok(object(providerRow.host), 'provider row has host');
ok(object(providerRow.pricing), 'provider row has pricing');
ok(object(providerRow.headline), 'provider row has headline performance');
ok(num(providerRow.pricing.price1mInputTokens), 'provider pricing.price1mInputTokens is numeric');

const leaderboard = await HANDLERS.get_llm_providers_leaderboard({});
ok(leaderboard.count > 300, `leaderboard expected > 300 rows, got ${leaderboard.count}`);
const leaderboardRow = leaderboard.endpoints[0];
ok(
  object(leaderboardRow.host) && object(leaderboardRow.model)
  && object(leaderboardRow.pricing) && object(leaderboardRow.performance),
  'leaderboard row has host/model/pricing/performance',
);
ok(num(leaderboardRow.pricing.price1mInputTokens), 'leaderboard pricing.price1mInputTokens is numeric');

const hardware = await HANDLERS.get_hardware_benchmarks({});
ok(hardware.system_benchmarks.length > 0, 'hardware system_benchmarks non-empty');
ok(hardware.chips.length > 0, 'hardware chips non-empty');
ok(hardware.capacity_searches.length > 0, 'hardware capacity_searches non-empty');
const benchmark = hardware.system_benchmarks[0];
ok(num(benchmark.server_throughput_tokens_per_s), 'benchmark server_throughput_tokens_per_s is numeric');
ok(object(benchmark.system), 'benchmark has a system object');

const media = await HANDLERS.get_speech_image_video_models({});
for (const key of ['image_generation', 'video_generation', 'speech_to_text', 'text_to_speech']) {
  ok(Array.isArray(media[key]) && media[key].length > 0, `${key} is a non-empty array`);
  ok(media.counts[key] === media[key].length, `${key} count matches length`);
}

// The HTTP front: ephemeral port, so parse the port it logs. No upstream calls
// here, the handlers above already covered the live origin.
const serverPath = fileURLToPath(new URL('../server.mjs', import.meta.url));
const child = spawn(process.execPath, [serverPath], { env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'] });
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

try {
  const health = await (await fetch(`${base}/health`)).json();
  ok(health.ok === true && health.provider === 'artificial-analysis' && health.endpoints === 9, 'health returns provider and 9 endpoints');

  const spec = await (await fetch(`${base}/openapi.json`)).json();
  ok(spec.openapi === '3.1.0' && Boolean(spec.paths['/v1/run'].post), 'openapi has POST /v1/run');
  ok(spec['x-endpoints'].length === 9, 'openapi x-endpoints lists 9 rows');

  const post = (body) => fetch(`${base}/v1/run`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });

  const unknown = await post(JSON.stringify({ endpoint: 'nope' }));
  ok(unknown.status === 404 && (await unknown.json()).error.code === 'unknown_endpoint', 'unknown endpoint returns 404');

  const broken = await post('{not json');
  ok(broken.status === 400 && (await broken.json()).error.code === 'invalid_json', 'bad JSON returns 400 invalid_json');

  const empty = await post('{}');
  ok(empty.status === 400 && (await empty.json()).error.code === 'invalid_input', 'missing endpoint returns 400 invalid_input');
} finally {
  child.kill('SIGTERM');
}

console.log(`${checks} ok`);
