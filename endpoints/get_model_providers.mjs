import { allModels, cached, embedded, flight, getPage, requireString, ToolError } from '../lib/aa.mjs';

// The providers page is release-level: every variant slug (e.g. `-low`) redirects
// to its release page, so the variant-accurate model record comes from the cached
// model list and only the provider rows come from the page.
const providerRows = (slug) => cached(`model-providers:${slug}`, async () => {
  const { text } = await getPage(`/models/${encodeURIComponent(slug)}/providers`);
  const rows = embedded(flight(text), 'hostModels');
  if (!Array.isArray(rows)) throw new ToolError('upstream_invalid', `providers page had no hostModels: ${slug}`);
  return rows;
});

// One row per provider endpoint, keeping the site's published objects: host,
// model (ids/slugs), pricing (input/output, five blended kinds, cache-hit),
// intelligenceIndexCostPerTask (USD breakdown), intelligenceIndexTimePerTask
// (seconds), headline/multiTurn/workloads performance, and the provider's
// context window plus JSON-mode/function-calling flags grouped under features.
const providerRow = (r) => ({
  id: r.id ?? null,
  slug: r.slug ?? null,
  hostApiId: r.hostApiId ?? null,
  footnotes: r.footnotes ?? null,
  host: r.host ?? null,
  model: r.model ?? null,
  features: {
    contextWindowTokens: r.contextWindowTokens ?? null,
    functionCalling: r.functionCalling ?? null,
    jsonMode: r.jsonMode ?? null,
    openaiCompatible: r.host?.openaiCompatible ?? null,
  },
  pricing: r.pricing ?? null,
  intelligenceIndexCostPerTask: r.intelligenceIndexCostPerTask ?? null,
  intelligenceIndexTimePerTask: r.intelligenceIndexTimePerTask ?? null,
  headline: r.headline ?? null,
  multiTurn: r.multiTurn ?? null,
  workloads: r.workloads ?? null,
});

// Same rule as get_model_detail, so both endpoints publish the same benchmark map:
// a benchmark is a field that is only ever a bare number or null across the dataset.
const NOT_A_BENCHMARK =
  /^(parameters|inferenceParametersActiveBillions|contextWindowTokens|intelligenceIndex|progressIndex)$|^price|^cache|^intelligenceIndex(TimePerTask|InputTokensPerTask|OutputTokensPerTask)$/;

const benchmarkKeys = (models) => {
  const scalar = new Map();
  for (const model of models) {
    for (const [key, value] of Object.entries(model)) {
      if (scalar.get(key) !== false) scalar.set(key, (scalar.get(key) ?? true) && (value === null || typeof value === 'number'));
    }
  }
  return new Set([...scalar].filter(([key, isScalar]) => isScalar && !NOT_A_BENCHMARK.test(key)).map(([key]) => key));
};

export default {
  id: 'artificial-analysis--~get_model_providers',
  name: 'Get model providers',
  description:
    'Get API providers for a specific model from its providers page (no pagination). Returns the model record '
    + '(slug, name, releaseSlug, id, intelligence_index, is_reasoning, benchmarks, creator, context_window_tokens) '
    + 'and one row per provider endpoint with host details (id, name, slug, logo, color, openaiCompatible, '
    + 'functionCallingUrl, jsonModeUrl), pricing per 1M input/output tokens plus blended and cache-hit prices, '
    + 'intelligence-index cost and time per task, headline/multi-turn/workload-size performance (output speed '
    + 'tokens/s, time to first token seconds, endpoint error rate), JSON-mode and function-calling support, and '
    + 'the provider\'s context window. A model the site lists without any API providers returns an empty '
    + 'providers array and its full model record. An unknown slug returns stale_input.',
  category: 'ai',
  tags: ['free', 'no-markup', 'model-benchmarks'],
  input: {
    type: 'object',
    additionalProperties: false,
    required: ['slug'],
    properties: {
      slug: {
        type: 'string',
        description:
          "The model slug identifying the model variant (e.g., 'gpt-4o', 'o3', 'claude-sonnet-4', 'gpt-6-sol-low')",
      },
    },
  },
  async run(input) {
    const slug = requireString('slug', input?.slug);
    const models = await allModels();
    const record = models.find((m) => m.slug === slug);
    if (!record) throw new ToolError('stale_input', `unknown model slug: ${slug}`, { slug });

    const benches = benchmarkKeys(models);
    const providers = (await providerRows(slug)).map(providerRow);

    return {
      model: {
        slug: record.slug ?? slug,
        name: record.name ?? null,
        releaseSlug: record.release?.slug ?? null,
        id: record.id ?? null,
        intelligence_index: record.intelligenceIndex ?? null,
        is_reasoning: record.isReasoning ?? null,
        benchmarks: Object.fromEntries(
          Object.keys(record).filter((key) => benches.has(key)).map((key) => [key, record[key] ?? null]),
        ),
        creator: record.creator ?? null,
        context_window_tokens: record.contextWindowTokens ?? null,
      },
      providers,
    };
  },
};
