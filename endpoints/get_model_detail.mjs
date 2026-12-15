import { allModels, requireString, ToolError } from '../lib/aa.mjs';

// A per-model score is a bare number, or null when the site has not scored it.
// Scalar fields that are only ever numbers across the dataset and are not a
// size, price, token count or derived index are the benchmark scores.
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
  id: 'artificial-analysis--~get_model_detail',
  name: 'Get model detail',
  description:
    'Get detailed information for one model variant by its slug from the full models dataset: the complete model record as the site publishes it (id, slug, name, shortName, suffix, effort, release, deprecated, isReasoning, isOpenWeights, sizeClass, parameters, licensing, pricing per 1M tokens, headline/multi-turn/workload performance, modalities, hosts, creator, and per-benchmark scores) plus convenience fields intelligence_index, context_window_tokens and benchmarks (map of benchmark key to score, null when unscored). The record is spread flat, so slug/name are at the top level. An unknown slug returns stale_input.',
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
    return {
      ...record,
      intelligence_index: record.intelligenceIndex ?? null,
      context_window_tokens: record.contextWindowTokens ?? null,
      benchmarks: Object.fromEntries(
        Object.keys(record).filter((key) => benches.has(key)).map((key) => [key, record[key] ?? null]),
      ),
    };
  },
};
