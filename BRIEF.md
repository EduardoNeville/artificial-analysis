# artificial-analysis — hosted server brief

Brief v1, 2026-12-15. Hosted service `artificial-analysis` on phalanx, registered at `https://gateway.openoid.eduardoneville.com` as provider `artificial-analysis`.

## Identity
- provider id: `artificial-analysis`
- directory: `~/projects/openoid-servers/artificial-analysis`
- display name: Artificial Analysis
- replaces: the paid `artificial-analysis` catalog listing (9 endpoints, $0.01–$0.10/call, x402)
- category: ai

## Agent metadata
- keywords: llm benchmarks, model benchmarks, llm leaderboard, ai model pricing, cost per task, intelligence index, api providers leaderboard, llm comparison, gpu benchmarks, datacenter inference benchmarks, model comparison, ai benchmarks, llm evaluation, ttft
- aliases: artificial analysis, aa, llm pricing, model performance, inference benchmarks, model leaderboard
- not_for: no live inference, prompt execution or streaming; no per-coding-task cost or Coding Index (not published); no end-to-end response time; no chip memory, bandwidth or TDP specs; no pagination or arbitrary date ranges

## Endpoints
9 endpoints, canonical ids `<provider>--<operation>` (`artificial_analysis--<operation>`; operation is the repo handler id with `~` removed, lowercased and `-` mapped to `_`). Example: `artificial_analysis--get_models_list`. Raw repo ids such as `artificial-analysis--~get_models_list` differ and are accepted by the gateway as aliases; the local server also accepts the trailing handler id (e.g. `get_models_list`).

Table generated from `handler.mjs`:

| canonical id | name | one-line |
|---|---|---|
| `artificial_analysis--get_cost_per_task` | Get cost per task | Get per-model cost-per-task data (Intelligence Index vs Cost Per Task chart data). |
| `artificial_analysis--get_hardware_benchmarks` | Get hardware benchmarks | Get datacenter hardware inference benchmark data (AA-AgentPerf). |
| `artificial_analysis--get_llm_providers_leaderboard` | Get provider leaderboard | Get the main LLM API Providers Leaderboard data, including all model endpoints and their performance metrics (speed, latency, price, etc.). |
| `artificial_analysis--get_model_cost_per_task` | Get model cost per task | Get cost-per-task data for a specific model by its slug. |
| `artificial_analysis--get_model_detail` | Get model detail | Get detailed information for one model variant by its slug from the full models dataset: the complete model record as the site publishes it (id, sl… |
| `artificial_analysis--get_model_providers` | Get model providers | Get API providers for a specific model from its providers page (no pagination). |
| `artificial_analysis--get_models_list` | List models | Get a list of all LLM models (one row per model variant, e.g. each effort level) with slug, display name and shortName, the release it belongs to (… |
| `artificial_analysis--get_speech_image_video_models` | List speech, image and video models | List Speech, Image, and Video model families: separate arrays for image generation, video generation, speech-to-text and text-to-speech families, e… |
| `artificial_analysis--search_models` | Search models | Search for models by name or slug. |

## Runtime contract
- `PORT` env (server defaults 8080; container sets it explicitly); bind `0.0.0.0` via `HOST` (default `0.0.0.0`)
- `GET /health` → `{"ok":true,"provider":"artificial-analysis","endpoints":9}`
- `GET /openapi.json` → OpenAPI 3.1.0 with `POST /v1/run` and an `x-endpoints` array carrying the 9 catalog rows (id, name, description, input)
- `POST /v1/run` `{"endpoint":"<catalog row id or trailing handler id>","input":{…}}` → `{"ok":true,"endpoint","data"}` or `{"ok":false,"error":{"code","message"}}`; status 400 `invalid_input`/`invalid_json`, 404 `unknown_endpoint`, 413 `payload_too_large` (>1 MiB), 422 `stale_input` (unknown model slug or upstream 404), 429 `rate_limited`, 502 `upstream_*`/`fetch_failure`/`dns_failure`, 500 otherwise
- upstream timeout 7 s per request, handler timeout 20 s (gateway timeout 25 s), response body cap 6 MB (streamed, manifests included); 5-minute in-process cache (LRU cap 100 keys, single-flight, cache stores the promise); a cold call makes at most three upstream requests (e.g. `/models` page + data manifest + `/api/nav`), warm calls hit the cache

## Upstream
- `https://artificialanalysis.ai`: public HTML pages (`/models`, `/models/<slug>`, `/models/<slug>/providers`, `/leaderboards/providers`, `/hardware-inference-stack/datacenter`), JSON `/api/nav`, and data manifests `/data/<hash>.txt`
- sends `User-Agent: OpenoidBot/0.1 (+https://openoid.eduardoneville.com)`
- `robots.txt` allows `*` with zero disallows; legacy `/api/v2/data/*` is gone (410 since 2026-11-04) and the official `/api/v2/language/models` requires a key, so neither is used; terms of the public site apply to the data, no resale
- quirks: pages stream data in Next.js RSC flight rows (`self.__next_f.push(...)`); `/models` ships an encrypted `{path, key}` manifest that is fetched and decrypted AES-GCM with the key published on the page (IV = first 12 bytes of SHA-256(key)), then gunzipped; the inline `initialModels` list is only the chart selection, the ~800 model variants come from the manifest; provider pages are release-level (effort variants redirect); missing fields stay `null` and are never derived

## Secrets
None. Keyless.

## Hosting
- compose service `artificial-analysis` in `openoid-gateway/deploy/docker-compose.yml` (project `openoid-gateway`), internal port 8080, `HOST=0.0.0.0`, `PORT=8080`, healthcheck `/health`
- image `ghcr.io/eduardoneville/openoid-servers:${OPENOID_GW_TAG:-latest}`, `restart: unless-stopped`, 192 MiB RAM / 0.5 CPU cap
- backend URL `http://artificial-analysis:8080` on `openoid-gw-net`; gateway route `https://gateway.openoid.eduardoneville.com` (`/v1/run`, `/mcp`), keyless
- update: pull the new image tag and recreate the service with `docker compose -f deploy/docker-compose.yml up -d artificial-analysis`

## Verification
- `node test/smoke.mjs` → live origin plus local HTTP front, prints `63 ok` and exits 0
- contract check: `/health` reports 9 endpoints; `/openapi.json` has `POST /v1/run` and 9 `x-endpoints` rows; `POST /v1/run` with `{"endpoint":"artificial_analysis--get_models_list","input":{}}` through the gateway (locally `get_models_list`) returns `data.models` with more than 500 rows
- the gateway registers the provider from `/health` + `/openapi.json`; both pass before deploy

## Pointers
`UPSTREAM.md` (reverse-engineering brief, input specs), `README.md` (run it, measured gaps vs paid), `AGENTS.md` (rules for editing this repo).
