import { allModels, requireString, ToolError } from '../lib/aa.mjs';
import { toCostPerTaskRow } from './get_cost_per_task.mjs';

export default {
  id: 'artificial-analysis--~get_model_cost_per_task',
  name: 'Get model cost per task',
  description: "Get cost-per-task data for a specific model by its slug. Returns Intelligence Index score, cost per task (USD) with granular cost breakdown, time per task, TTFT, and per-task input/reasoning/answer token counts. An unknown slug returns stale_input; a known model without published cost-per-task data returns upstream_error.",
  category: 'ai',
  tags: ['free', 'no-markup', 'model-benchmarks'],
  input: {
    type: 'object',
    additionalProperties: false,
    properties: {
      slug: {
        type: 'string',
        description: "The model slug identifying the model (e.g., 'gpt-6-sol', 'claude-sonnet-5-5-medium'); slug from get_cost_per_task.models[*].slug",
      },
    },
    required: ['slug'],
  },
  async run(input) {
    const slug = requireString('slug', input?.slug);
    const model = (await allModels()).find((m) => m.slug === slug);
    if (!model) throw new ToolError('stale_input', `unknown model slug '${slug}'`);
    if (!model.intelligenceIndexCostPerTask) {
      throw new ToolError('upstream_error', `model '${slug}' has no published cost-per-task data`);
    }
    return toCostPerTaskRow(model);
  },
};
