# artificial-analysis

Free stand-in for the paid `artificial-analysis` listing (9 x402 endpoints at $0.01–$0.10 per call, billed on Base `eip155:8453` and `eip155:143`), served through the Openoid gateway. All 9 endpoints are served from the public Artificial Analysis pages with no API key and no payment. Node >= 22.5, zero dependencies, anonymous.

The hosted contract, canonical endpoint ids and agent metadata are in [`BRIEF.md`](BRIEF.md); the endpoint list is generated there from `handler.mjs`. Origin measurements and input specs are in [`UPSTREAM.md`](UPSTREAM.md).

## Run it

```bash
node server.mjs            # HOST defaults to 0.0.0.0, PORT to 8080
node test/cache.mjs        # offline cache check, prints "cache ok"
node test/contract.mjs     # offline HTTP contract check, prints "contract ok"
node test/smoke.mjs        # live shape check, prints "63 ok"
```

```bash
curl -s localhost:8080/v1/run -H 'content-type: application/json' \
  -d '{"endpoint":"get_models_list","input":{}}'
# {"ok":true,"endpoint":"artificial-analysis--~get_models_list","data":{"models":[…],"creators":[…]}}
```

`GET /health` → `{"ok":true,"provider":"artificial-analysis","endpoints":9}`; `GET /openapi.json` describes `POST /v1/run` and the 9 rows under `x-endpoints`. `endpoint` accepts either the catalog row id (raw repo id) or the trailing handler id. Error codes: `invalid_json` and `invalid_input` → 400, `unknown_endpoint` → 404, `payload_too_large` → 413, `stale_input` → 422, `rate_limited` → 429, `upstream_*`/`fetch_failure`/`dns_failure` → 502, anything else → 500. Request bodies are capped at 1 MiB.

## Source of truth

- Public HTML pages: `/models`, `/models/<slug>`, `/models/<slug>/providers`, `/leaderboards/providers`, `/hardware-inference-stack/datacenter`, plus the plain `GET /api/nav` JSON route.
- Next.js RSC flight payload: pages stream table data as `self.__next_f.push(...)` rows; handlers concatenate those rows and extract the named dataset.
- Encrypted data manifests: `/models` ships `{ path: '/data/<hash>.txt', key: <hex> }`; the handler fetches the file, decrypts AES-GCM with that key (IV = first 12 bytes of its SHA-256), gunzips it and reads the full ~800-variant model list. The page publishes the key, so no protection is bypassed.
- `robots.txt` allows `*` with zero disallows. One descriptive User-Agent (`OpenoidBot/0.1 (+https://openoid.eduardoneville.com)`), at most three upstream requests on a cold handler call (`/models` page, its manifest, `/api/nav`), and `lib/aa.mjs` caches in-flight promises for 5 minutes (LRU cap 100 keys).
- The legacy `/api/v2/data/*` JSON API is gone (410 since 2026-11-04), and the official `/api/v2/language/models` requires an API key — this repo does not use it.

## What is missing versus the paid version

- **Coding Index** and **end-to-end response time** are not in the live payload, so they are omitted rather than derived. Coding cost/time fields remain `null` upstream.
- **Media endpoint is a families index only**: slug, name, creator and logo per family. No arena scores or generation times are published on the pages we can read.
- **Hardware**: TTFT p50 and end-to-end speed are not published (left `null`, TTFT p95 is). 4 of the 9 chips have no full name because the page only names a chip inside its capacity searches, and benchmark `system.short_name` is always null (names are published only for capacity searches).
- **No pagination** anywhere — the site does not paginate these datasets, so neither do we.
- Rows are passed through as published: a field the site omits is `null` in the response, never guessed or derived.

## Layout

`lib/aa.mjs` is the fetch/cache/flight/manifest plumbing, `endpoints/*.mjs` holds one handler per row, `handler.mjs` exports `{ PROVIDER, ENDPOINTS, HANDLERS }` in the shape of Openoid's `src/free-data.mjs`, `server.mjs` is the HTTP front and `test/smoke.mjs` asserts live shapes. `test/cache.mjs` and `test/contract.mjs` are offline; `test/lib.mjs` and `test/smoke.mjs` hit the live origin.
