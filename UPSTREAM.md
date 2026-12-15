# Artificial Analysis (`artificial-analysis`) — UPSTREAM — reverse-engineering brief (historical)

Generated 2026-12-14 from `~/projects/openoid/data/catalog.json` and
`data/harvest/details.jsonl`. Everything below was measured from this host; re-verify before trusting it.

## What the paid listing sells

Independent LLM and provider benchmarks covering quality, speed, latency and cost per task.

- catalog: **9 endpoints**, `access: x402`, billed x402 on eip155:8453, eip155:143
- price range: 0.01 – 0.1 USD per call
- the marketplace documents it at `https://parse.bot/marketplace/artificialanalysis-ai-api` — a generated scraper page, not an API

## The origin

- base URLs: `https://artificialanalysis.ai`
- wall: none — public HTML; the old JSON API is gone

| url | measured 2026-12-14 | note |
|---|---|---|
| `https://artificialanalysis.ai/api/v2/data/llms/models` | 410 application/json | {"error":"Gone","message":"The legacy /api/v2/data/* endpoints were retired on Wed, 04 Nov 2026"} |
| `https://artificialanalysis.ai/robots.txt` | 200 text/plain Vercel | zero disallows, allows * |
| `https://artificialanalysis.ai/leaderboards/models` | 200 text/html 1530070B | leaderboard table is server-rendered |

## What the workspace already verified

- verdict: **derived** — llm-benchmarks, provider-benchmarks, model-comparison, quality-speed-cost-analysis

- `keyless` Artificial Analysis Public Leaderboards — https://artificialanalysis.ai/leaderboards/models (200, 1530070B) Public HTML leaderboards for LLM quality, speed, cost; no API key needed
- `derived` OpenRouter Free Models List — https://openrouter.ai/api/v1/models (200, 927694B) Keyless model catalog with pricing/benchmarks; includes :free models
- `derived` LMArena Public Leaderboards — https://lmarena.ai/ (200, 5269B) Crowd-voted LLM leaderboard; public HTML; no JSON API without auth

## The specification you must reproduce

### `artificial-analysis--~get_cost_per_task`
- **Get cost per task** — `GET /get_cost_per_task`
- price: $0.0500 (fixed), category `ai`, tags `model-benchmarks`
- Get per-model cost-per-task data (Intelligence Index vs Cost Per Task chart data). Returns Intelligence Index score, cost per task (USD) with granular cost breakdown, time per task, end-to-end response time, TTFT, token counts per task (input, output, reasoning), and Coding Index score. Only models the site publishes cost-per-task data for are returned (deprecated variants typically have none). Coding cost/time fields are included but currently null as the site does not expose per-coding-task cost data. When `models` is omitted, returns every model with cost-per-task data; when provided, returns only the listed slugs, and an empty models array means none of them has cost-per-task data. Two upstream page loads per call; no pagination.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": false,
  "type": "object",
  "properties": {
   "models": {
    "description": "Comma-separated list of model slugs to filter results (e.g. 'claude-fable-5-2,gpt-6-sol'). When omitted, returns all models with cost-per-task data.",
    "type": "string"
   }
  }
 }
}
```
### `artificial-analysis--~get_hardware_benchmarks`
- **Get hardware benchmarks** — `GET /get_hardware_benchmarks`
- price: $0.0300 (fixed), category `ai`, tags `model-benchmarks`
- Get datacenter hardware inference benchmark data. system_benchmarks is one row per benchmark run (a concurrency sweep point): server throughput (tokens/s), output speed percentiles, TTFT p50/p95, end-to-end speed, power draw, precision, parallelism/execution topology, inference framework name and version, the benchmarked model (with creator) and a nested system {id, shortName, numberOfChips, chip}. chips is the unique list of accelerator chips seen (id, name, shortName, creator logo/color) with any cloud rental prices per GPU-hour attached; the site no longer publishes chip memory capacity, bandwidth or TDP specs. capacity_searches lists SLO capacity-search results (max passing concurrency target under speed/TTFT SLOs) per system configuration. Single round trip; no inputs or pagination.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": true,
  "type": "object",
  "properties": {}
 }
}
```
### `artificial-analysis--~get_llm_providers_leaderboard`
- **Get provider leaderboard** — `GET /get_llm_providers_leaderboard`
- price: $0.0100 (fixed), category `ai`, tags `model-benchmarks`
- Get the main LLM API Providers Leaderboard data, including all model endpoints and their performance metrics (speed, latency, price, etc.). Returns a large dataset of provider-model combinations with pricing, timescale performance data, and benchmark scores.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": true,
  "type": "object",
  "properties": {}
 }
}
```
### `artificial-analysis--~get_model_cost_per_task`
- **Get model cost per task** — `GET /get_model_cost_per_task`
- price: $0.1000 (fixed), category `ai`, tags `model-benchmarks`
- Get cost-per-task data for a specific model by its slug. Loads the model's page and extracts Intelligence Index vs Cost Per Task metrics including cost breakdown, token counts, timing, and coding index. Non-default effort variants (e.g. a '-medium' slug) are not embedded on their own page, so they are looked up in the full models data of a default model page (one extra page load). Returns data for the single requested model only. An unknown slug returns stale_input; a known model without published cost-per-task data returns upstream_error. Coding cost/time fields are currently null as the site does not expose per-coding-task cost data.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": false,
  "type": "object",
  "properties": {
   "slug": {
    "description": "The model slug identifying the model (e.g., 'gpt-6-sol', 'claude-sonnet-5-5-medium'); slug from get_cost_per_task.models[*].slug",
    "type": "string"
   }
  },
  "required": [
   "slug"
  ]
 }
}
```
### `artificial-analysis--~get_model_detail`
- **Get model detail** — `GET /get_model_detail`
- price: $0.0100 (fixed), category `ai`, tags `model-benchmarks`
- Get detailed information for one model variant by its slug from the model's page in a single round trip: the full model record as the site publishes it (id, slug, name, shortName, suffix, effort, release, deprecated, isReasoning, isOpenWeights, sizeClass, parameters, licensing, pricing per 1M tokens, headline/multi-turn/workload performance, modalities, hosts, creator, and per-benchmark scores) plus convenience fields intelligence_index, context_window_tokens and benchmarks (map of benchmark key to score, null when unscored). An unknown slug returns stale_input.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": false,
  "type": "object",
  "properties": {
   "slug": {
    "description": "The model slug identifying the model (e.g., 'gpt-4o', 'o3', 'claude-sonnet-4')",
    "type": "string"
   }
  },
  "required": [
   "slug"
  ]
 }
}
```
### `artificial-analysis--~get_model_providers`
- **Get model providers** — `GET /get_model_providers`
- price: $0.0100 (fixed), category `ai`, tags `model-benchmarks`
- Get API providers for a specific model from its providers page in a single round trip (no pagination). Returns the model record (slug, name, releaseSlug, id, intelligence index, reasoning flag, benchmark scores, creator, context window) and one row per provider endpoint with host details, pricing (per 1M input/output tokens, blended prices, cache-hit price), intelligence-index cost and time per task, headline/multi-turn/workload-size performance (output speed tokens/s, time to first token seconds, error rate), JSON-mode and function-calling support, and the provider's context window. A model the site lists without any API providers returns an empty providers array and a model record with only slug, name and releaseSlug populated (score/context fields null). An unknown slug returns stale_input.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": false,
  "type": "object",
  "properties": {
   "slug": {
    "description": "The model slug identifying the model (e.g., 'gpt-4o', 'o3', 'claude-sonnet-4')",
    "type": "string"
   }
  },
  "required": [
   "slug"
  ]
 }
}
```
### `artificial-analysis--~get_models_list`
- **List models** — `GET /get_models_list`
- price: $0.0200 (fixed), category `ai`, tags `model-benchmarks`
- Get a list of all LLM models (one row per model variant, e.g. each effort level) with slug, display name, the release it belongs to (releaseSlug and a release object), deprecation flag, release date, and creator (slug, name, logo). Creator, deprecation and release date come from the release record, falling back to the variant's own values when the release is not in the release list. Also returns the deduplicated list of creators. Two upstream requests per call (the models page and its model data file); no inputs or pagination. Row order follows the site's data and is not guaranteed.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": true,
  "type": "object",
  "properties": {}
 }
}
```
### `artificial-analysis--~get_speech_image_video_models`
- **List speech, image and video models** — `GET /get_speech_image_video_models`
- price: $0.0100 (fixed), category `ai`, tags `model-benchmarks`
- Get Speech, Image, and Video model families and their details. Returns separate arrays for image generation, video generation, speech-to-text, and text-to-speech model families.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": true,
  "type": "object",
  "properties": {}
 }
}
```
### `artificial-analysis--~search_models`
- **Search models** — `GET /search_models`
- price: $0.0100 (fixed), category `ai`, tags `model-benchmarks`
- Search for models by name or slug. Performs client-side filtering against the full models list, matching the query string against model name, slug, and shortName fields (case-insensitive substring match).
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": false,
  "type": "object",
  "properties": {
   "query": {
    "description": "Search keyword to match against model names, slugs, and short names (e.g., 'claude', 'gpt', 'llama')",
    "type": "string"
   }
  },
  "required": [
   "query"
  ]
 }
}
```
