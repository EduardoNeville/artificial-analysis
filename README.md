# artificial-analysis

Free stand-in for the paid `artificial-analysis` listing in the Openoid catalog.
All 9 endpoints are served from the public Artificial Analysis pages with no API
key and no payment. Node >= 22.5, zero dependencies, anonymous.

## What it replaces

The catalog sells 9 x402 endpoints at $0.01–$0.10 per call, billed on Base
(`eip155:8453`) and `eip155:143`: model list/search/detail, model providers, cost
per task (all models and one model), the LLM API Providers Leaderboard, datacenter
hardware benchmarks, and speech/image/video model families. Each one here returns
the same typed data at `price_micros: 0`, with at most two upstream requests per
handler call (the page plus its data manifest) and a 5-minute in-process cache
(LRU cap 100 keys, single-flight so concurrent callers share one fetch).

## Source of truth

- Public HTML pages: `/models`, `/models/<slug>`, `/models/<slug>/providers`,
  `/leaderboards/providers`, `/hardware-inference-stack/datacenter`, plus the
  plain `GET /api/nav` JSON route.
- Next.js RSC flight payload: the pages stream their table data as
  `self.__next_f.push(...)` rows; the handlers concatenate those rows and extract
  the named dataset (`initialRows`, `hostModels`, `agentPerf`, `capacitySearches`, …).
- Encrypted data manifests: `/models` ships `{ path: '/data/<hash>.txt', key: <hex> }`
  and the handler fetches the file, decrypts AES-GCM with that key (IV = first 12
  bytes of its SHA-256), gunzips it and reads the full 800-variant model list. The
  page publishes the key, so no protection is bypassed.
- `robots.txt` allows `*` with zero disallows. One descriptive User-Agent
  (`OpenoidBot/0.1 (+https://openoid.eduardoneville.com)`), at most two requests
  per handler call, `lib/aa.mjs` caches the in-flight promise per key for 5
  minutes (LRU cap 100 keys) so concurrent calls and the smoke test's
  model-backed endpoints share one `/models` fetch. Model detail and model providers resolve the exact variant
  record from that shared model list; provider measurements are release-level
  because the site redirects effort variants (e.g. `-low`) to the release page.

The legacy `/api/v2/data/*` JSON API is gone (410 since 2026-11-04), and the
official `/api/v2/language/models` now requires an API key — this repo does not
use it.

## What is missing versus the paid version

- **Coding Index** and **end-to-end response time** are not in the live payload,
  so they are omitted rather than derived. Coding cost/time fields remain `null`
  upstream.
- **Media endpoint is a families index only**: slug, name, creator and logo per
  family. No arena scores or generation times are published on the pages we can
  read.
- **Hardware**: TTFT p50 and end-to-end speed are not published (left `null`,
  TTFT p95 is). 4 of the 9 chips have no full name because the page only names a
  chip inside its capacity searches, and benchmark `system.short_name` is always
  null (names are published only for capacity searches).
- **No pagination** anywhere — the site does not paginate these datasets, so
  neither do we.
- Rows are passed through as published: a field the site omits is `null` in the
  response, never guessed or derived.

## Run it

```bash
node server.mjs            # HOST defaults to 0.0.0.0, PORT to 8080
node test/smoke.mjs        # live shape check, prints "<N> ok"
```

```bash
curl -s localhost:8080/health
curl -s localhost:8080/openapi.json

curl -s localhost:8080/v1/run -H 'content-type: application/json' \
  -d '{"endpoint":"get_models_list","input":{}}'

curl -s localhost:8080/v1/run -H 'content-type: application/json' \
  -d '{"endpoint":"artificial-analysis--~get_model_detail","input":{"slug":"minimax-m4"}}'

curl -s localhost:8080/v1/run -H 'content-type: application/json' \
  -d '{"endpoint":"search_models","input":{"query":"gpt"}}'

curl -s localhost:8080/v1/run -H 'content-type: application/json' \
  -d '{"endpoint":"get_cost_per_task","input":{"models":"gpt-6-sol,claude-sonnet-5-5"}}'
```

`POST /v1/run` takes `{ endpoint, input }` and answers `{ ok: true, endpoint, data }`
or `{ ok: false, error: { code, message } }`. `endpoint` accepts either the catalog
row id or the trailing handler id. Error codes: `invalid_json` and `invalid_input`
→ 400, `stale_input` → 422, `rate_limited` → 429, `upstream_*`/`fetch_failure`/
`dns_failure` → 502, anything else → 500. Request bodies are capped at 1 MiB.

## Endpoints

| id | input |
|---|---|
| `artificial-analysis--~get_models_list` | none (800 variants, 61 creators) |
| `artificial-analysis--~search_models` | `query` (string, required) |
| `artificial-analysis--~get_model_detail` | `slug` (string, required) |
| `artificial-analysis--~get_model_providers` | `slug` (string, required) |
| `artificial-analysis--~get_cost_per_task` | `models` (optional comma-separated slugs) |
| `artificial-analysis--~get_model_cost_per_task` | `slug` (string, required) |
| `artificial-analysis--~get_llm_providers_leaderboard` | none (444 provider endpoints) |
| `artificial-analysis--~get_hardware_benchmarks` | none (runs, chips, capacity searches) |
| `artificial-analysis--~get_speech_image_video_models` | none (four model-family arrays) |

Layout: `lib/aa.mjs` is the fetch/cache/flight/manifest plumbing, `endpoints/*.mjs`
holds one handler per row, `handler.mjs` exports `{ PROVIDER, ENDPOINTS, HANDLERS }`
in the shape of Openoid's `src/free-data.mjs`, `server.mjs` is the HTTP front and
`test/smoke.mjs` asserts live shapes. `BRIEF.md` records the measured origin data.
