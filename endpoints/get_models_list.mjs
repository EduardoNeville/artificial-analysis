import { allModels, nav } from '../lib/aa.mjs';

// Nav (558 releases) is the only source that publishes creator country/color and
// a per-release deprecation flag; the 800 model variants carry the effort-level rows.
const creatorRow = (c) => ({
  slug: c.slug ?? null,
  name: c.name ?? null,
  logo: c.logo ?? null,
  color: c.color ?? null,
  country: c.country ?? null,
});

const releaseRow = (r, creators) => ({
  slug: r.slug ?? null,
  name: r.name ?? null,
  deprecated: r.deprecated ?? null,
  releaseDate: r.releaseDate ?? null,
  modelNames: Array.isArray(r.modelNames) ? r.modelNames : null,
  creator: creators.get(r.creator?.slug) || (r.creator ? creatorRow(r.creator) : null),
});

// Shared with search_models so both endpoints return the same row shape.
export async function modelRows() {
  const [models, n] = await Promise.all([allModels(), nav()]);
  const releases = new Map((n.releases || []).map((r) => [r.slug, r]));

  const creators = new Map();
  for (const m of models) if (m.creator?.slug) creators.set(m.creator.slug, creatorRow(m.creator));

  const rows = models.map((m) => {
    const releaseSlug = m.release?.slug ?? null;
    const release = releases.get(releaseSlug) || m.release || null;
    const creatorSlug = release?.creator?.slug ?? m.creator?.slug ?? null;
    return {
      slug: m.slug ?? null,
      name: m.name ?? null,
      shortName: m.shortName ?? null,
      releaseSlug,
      release: release ? releaseRow(release, creators) : null,
      deprecated: release?.deprecated ?? m.deprecated ?? null,
      releaseDate: release?.releaseDate ?? m.releaseDate ?? null,
      creator: creators.get(creatorSlug) || (m.creator ? creatorRow(m.creator) : null),
    };
  });

  return { models: rows, creators: [...creators.values()] };
}

export default {
  id: 'artificial-analysis--~get_models_list',
  name: 'List models',
  description:
    'Get a list of all LLM models (one row per model variant, e.g. each effort level) with slug, display name '
    + 'and shortName, the release it belongs to (releaseSlug and a release object with slug, name, deprecated, '
    + 'releaseDate, modelNames, creator), the deprecation flag, the release date (releaseDate) and the creator '
    + '(slug, name, logo, color, country). Creator, deprecation and release date come from the release record, '
    + 'falling back to the variant\'s own values when the release is not in the release list. Also returns the '
    + 'deduplicated list of creators. Two upstream requests per call (the models page and its model data file); '
    + 'no inputs or pagination. Row order follows the site\'s data and is not guaranteed.',
  category: 'ai',
  tags: ['free', 'no-markup', 'model-benchmarks'],
  input: { type: 'object', additionalProperties: true, properties: {} },
  async run() {
    return modelRows();
  },
};
