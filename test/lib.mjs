import assert from 'node:assert/strict';
import { allModels, nav, getPage, flight, embedded, manifests } from '../lib/aa.mjs';

const models = await allModels();
assert.ok(models.length > 500, `expected many models, got ${models.length}`);
assert.ok(models.every((m) => m.slug && m.name), 'every model has slug and name');
assert.ok(models.some((m) => m.intelligenceIndexCostPerTask), 'cost-per-task data present');
assert.ok(models.some((m) => m.release?.slug), 'release data present');

const n = await nav();
assert.ok(Array.isArray(n.releases) && n.releases.length > 100, 'releases present');
for (const k of ['imageModelFamilies', 'videoModelFamilies', 'sttModelFamilies', 'textToSpeechModelFamilies']) {
  assert.ok(Array.isArray(n[k]), `${k} is an array`);
}

const page = await getPage('/models/minimax-m4');
const f = flight(page.text);
assert.ok(f.length > 10_000, 'flight payload parsed');
assert.ok(embedded(f, 'initialModels')?.length, 'embedded initialModels readable');
assert.ok(manifests(page.text).length, 'manifests found');
console.log(`${models.length} models, ${n.releases.length} releases ok`);
