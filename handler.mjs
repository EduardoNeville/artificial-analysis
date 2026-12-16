// Catalog rows for the Artificial Analysis free stand-in, in the shape of
// openoid's src/free-data.mjs. Each endpoint lives in endpoints/<handler-id>.mjs.
import costPerTask from './endpoints/get_cost_per_task.mjs';
import hardwareBenchmarks from './endpoints/get_hardware_benchmarks.mjs';
import llmProvidersLeaderboard from './endpoints/get_llm_providers_leaderboard.mjs';
import modelCostPerTask from './endpoints/get_model_cost_per_task.mjs';
import modelDetail from './endpoints/get_model_detail.mjs';
import modelProviders from './endpoints/get_model_providers.mjs';
import modelsList from './endpoints/get_models_list.mjs';
import mediaModels from './endpoints/get_speech_image_video_models.mjs';
import searchModels from './endpoints/search_models.mjs';
import { HANDLER_TIMEOUT_MS, withTimeout } from './lib/aa.mjs';

export const PROVIDER = {
  id: 'artificial-analysis',
  name: 'Artificial Analysis',
  description: 'Independent LLM and API-provider benchmarks for quality, speed, latency and cost per task, read from public leaderboards with no key.',
  url: 'https://artificialanalysis.ai',
  docs_url: 'https://artificialanalysis.ai/models',
};

// BRIEF.md order.
const modules = [
  costPerTask,
  hardwareBenchmarks,
  llmProvidersLeaderboard,
  modelCostPerTask,
  modelDetail,
  modelProviders,
  modelsList,
  mediaModels,
  searchModels,
];

const handlerId = (m) => m.id.split('--~')[1];

export const ENDPOINTS = modules.map((m) => ({
  id: m.id,
  provider: PROVIDER.id,
  name: m.name,
  description: m.description,
  price_micros: 0,
  category: 'ai',
  tags: ['free', 'no-markup', 'model-benchmarks'],
  handler: handlerId(m),
  input: m.input,
}));

export const HANDLERS = Object.fromEntries(modules.map((m) => [
  handlerId(m),
  (input) => withTimeout(Promise.resolve().then(() => m.run(input)), HANDLER_TIMEOUT_MS),
]));
