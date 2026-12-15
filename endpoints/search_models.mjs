import { requireString } from '../lib/aa.mjs';
import { modelRows } from './get_models_list.mjs';

export default {
  id: 'artificial-analysis--~search_models',
  name: 'Search models',
  description:
    'Search for models by name or slug. Performs client-side filtering against the full models list, matching '
    + 'the query string against model name, slug, and shortName fields (case-insensitive substring match). '
    + 'Returns the query, the number of matches and the matching rows in the same shape as get_models_list '
    + '(slug, name, shortName, releaseSlug, release, deprecated, releaseDate, creator). An empty query is '
    + 'rejected with invalid_input; a query that matches nothing returns count 0 and an empty models array.',
  category: 'ai',
  tags: ['free', 'no-markup', 'model-benchmarks'],
  input: {
    type: 'object',
    additionalProperties: false,
    properties: {
      query: {
        type: 'string',
        description: "Search keyword to match against model names, slugs, and short names (e.g., 'claude', 'gpt', 'llama')",
      },
    },
    required: ['query'],
  },
  async run(input = {}) {
    const query = requireString('query', input.query);
    const q = query.toLowerCase();
    const { models } = await modelRows();
    const hits = models.filter((m) => [m.name, m.slug, m.shortName]
      .some((v) => typeof v === 'string' && v.toLowerCase().includes(q)));
    return { query, count: hits.length, models: hits };
  },
};
