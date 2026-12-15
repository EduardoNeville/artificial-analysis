import { allModels, ToolError } from '../lib/aa.mjs';

// End-to-end response time and the Coding Index are not in the live payload, so
// they are omitted rather than derived.
export function toCostPerTaskRow(m) {
  const d = m.intelligenceIndexCostPerTask;
  const c = d.cost || {};
  const o = m.intelligenceIndexOutputTokensPerTask;
  return {
    slug: m.slug,
    name: m.name,
    intelligence_index: m.intelligenceIndex ?? null,
    cost_per_task_usd: c.total ?? null,
    cost_breakdown: {
      total: c.total ?? null,
      input: c.input ?? null,
      non_cache_input: c.nonCacheInput ?? null,
      cache_read: c.cacheRead ?? null,
      cache_write: c.cacheWrite ?? null,
      output: c.output ?? null,
      reasoning: c.reasoning ?? null,
      answer: c.answer ?? null,
    },
    time_per_task_seconds: m.intelligenceIndexTimePerTask ?? null,
    input_tokens_per_task: m.intelligenceIndexInputTokensPerTask ?? null,
    output_tokens_per_task: o ? { reasoning: o.reasoning ?? null, answer: o.answer ?? null, output: o.output ?? null } : null,
    ttft_seconds: m.headline?.timeToFirstToken ?? null,
    intelligence_index_evaluations: d.evaluations ?? [],
    ...(m.creator ? { model_creator: { slug: m.creator.slug, name: m.creator.name } } : {}),
  };
}

export async function costPerTaskRows() {
  const models = await allModels();
  return models.filter((m) => m.intelligenceIndexCostPerTask).map(toCostPerTaskRow);
}

export default {
  id: 'artificial-analysis--~get_cost_per_task',
  name: 'Get cost per task',
  description: 'Get per-model cost-per-task data (Intelligence Index vs Cost Per Task chart data). Returns Intelligence Index score, cost per task (USD) with granular cost breakdown, time per task, TTFT, and per-task input/reasoning/answer token counts. Only models the site publishes cost-per-task data for are returned. When models is omitted, returns every model with cost-per-task data; when provided, returns only the listed slugs, and an empty list means none of them has cost-per-task data.',
  category: 'ai',
  tags: ['free', 'no-markup', 'model-benchmarks'],
  input: {
    type: 'object',
    additionalProperties: false,
    properties: {
      models: {
        type: 'string',
        description: "Comma-separated list of model slugs to filter results (e.g. 'claude-fable-5-2,gpt-6-sol'). When omitted, returns all models with cost-per-task data.",
      },
    },
  },
  async run(input) {
    const raw = input?.models;
    if (raw !== undefined && raw !== null && typeof raw !== 'string') {
      throw new ToolError('invalid_input', 'models must be a comma-separated string');
    }
    const wanted = typeof raw === 'string' ? raw.split(',').map((s) => s.trim()).filter(Boolean) : null;
    let rows = await costPerTaskRows();
    if (wanted) {
      const keep = new Set(wanted);
      rows = rows.filter((r) => keep.has(r.slug));
    }
    return { count: rows.length, models: rows };
  },
};
