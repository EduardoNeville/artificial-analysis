import { cached, embedded, flight, getPage, ToolError } from '../lib/aa.mjs';

// The providers page ships the whole 444-row table inline as `initialRows`, so
// one page load covers every row; there is no pagination or filtering upstream.
const providerRows = () => cached('providers-leaderboard', async () => {
  const { text } = await getPage('/leaderboards/providers');
  const rows = embedded(flight(text), 'initialRows');
  if (!Array.isArray(rows) || !rows.length) {
    throw new ToolError('upstream_invalid', 'providers page had no initialRows');
  }
  return rows;
});

// Values are copied verbatim; absent fields stay null rather than being derived.
const toEndpointRow = (r) => {
  const h = r.host || {};
  const m = r.model || {};
  const f = r.features || {};
  const p = r.pricing || {};
  const perf = r.performance || {};
  return {
    id: r.id ?? null,
    label: r.label ?? null,
    hostApiId: r.hostApiId ?? null,
    footnotes: r.footnotes ?? null,
    host: {
      name: h.name ?? null,
      slug: h.slug ?? null,
      logo: h.logo ?? null,
      color: h.color ?? null,
      functionCallingUrl: h.functionCallingUrl ?? null,
      jsonModeUrl: h.jsonModeUrl ?? null,
    },
    model: {
      release: m.release ? { slug: m.release.slug ?? null } : null,
      isOpenWeights: m.isOpenWeights ?? null,
      deprecated: m.deprecated ?? null,
      reasoningModel: m.reasoningModel ?? null,
      intelligenceIndex: m.intelligenceIndex ?? null,
      omniscience: m.omniscience ?? null,
      scores: m.scores ?? null,
      sizeClass: m.sizeClass ?? null,
      creator: m.creator ? { name: m.creator.name ?? null, logo: m.creator.logo ?? null } : null,
    },
    features: {
      contextWindowTokens: f.contextWindowTokens ?? null,
      functionCalling: f.functionCalling ?? null,
      jsonMode: f.jsonMode ?? null,
      openaiCompatible: f.openaiCompatible ?? null,
    },
    pricing: {
      costPerTask: p.costPerTask ?? null,
      priceClass: p.priceClass ?? null,
      price1mInputTokens: p.price1mInputTokens ?? null,
      price1mOutputTokens: p.price1mOutputTokens ?? null,
      cacheHitPrice: p.cacheHitPrice ?? null,
      cacheWritePrice: p.cacheWritePrice ?? null,
    },
    performance: {
      outputSpeed: perf.outputSpeed ?? null,
      timeToFirstToken: perf.timeToFirstToken ?? null,
      timeToFirstAnswerToken: perf.timeToFirstAnswerToken ?? null,
      endpointErrorRate: perf.endpointErrorRate ?? null,
      intelligenceIndexTimePerTask: perf.intelligenceIndexTimePerTask ?? null,
    },
  };
};

export default {
  id: 'artificial-analysis--~get_llm_providers_leaderboard',
  name: 'Get provider leaderboard',
  description:
    'Get the main LLM API Providers Leaderboard data, including all model endpoints and their performance metrics '
    + '(speed, latency, price, etc.). Returns a large dataset of provider-model combinations with pricing, '
    + 'timescale performance data, and benchmark scores. One row per provider endpoint: id, label, hostApiId, '
    + 'footnotes, host (name, slug, logo, color, functionCallingUrl, jsonModeUrl), model (release slug, '
    + 'isOpenWeights, deprecated, reasoningModel, intelligenceIndex, omniscience, scores, sizeClass, creator), '
    + 'features (contextWindowTokens, functionCalling, jsonMode, openaiCompatible), pricing (costPerTask, '
    + 'priceClass, price1mInputTokens, price1mOutputTokens, cacheHitPrice, cacheWritePrice) and performance '
    + '(outputSpeed, timeToFirstToken, timeToFirstAnswerToken, endpointErrorRate, '
    + 'intelligenceIndexTimePerTask). One upstream page load per call; no inputs or pagination.',
  category: 'ai',
  tags: ['free', 'no-markup', 'model-benchmarks'],
  input: { type: 'object', additionalProperties: true, properties: {} },
  async run() {
    const endpoints = (await providerRows()).map(toEndpointRow);
    return { count: endpoints.length, endpoints };
  },
};
