# AGENTS.md — editing this hosted repo

This repo is a hosted Openoid stand-in server, not a from-scratch build. Facts live in `BRIEF.md` (hosting contract + discovery metadata), `UPSTREAM.md` (historical reverse-engineering brief and input specs) and `README.md` (quickstart, measured gaps).

## Commands
- `node --check handler.mjs server.mjs lib/aa.mjs` and `node --check endpoints/*.mjs`
- `node test/cache.mjs` and `node test/contract.mjs` — offline checks (cache semantics, HTTP contract); no upstream calls
- `node test/smoke.mjs` — live origin + local HTTP front smoke test; must exit 0 and print `63 ok`
- contract check on a running server: `GET /health`, `GET /openapi.json`, one `POST /v1/run` fixture (see `BRIEF.md`)

## Never change
- Endpoint ids (`artificial-analysis--~<operation>` in `ENDPOINTS`): the gateway registry derives canonical ids from them and does not rename repos. Do not rename or reorder without coordinating the gateway rebuild.
- `PROVIDER.id` (`artificial-analysis`) and the provider row fields; `input` schemas and input field names (the gateway registry copies them verbatim).
- Response envelope `{ok:true,endpoint,data}` / `{ok:false,error:{code,message}}` and the `/health`, `/openapi.json` shapes (`x-endpoints` included).
- Upstream provenance: no keys, no payment, no bypassing robots/ToS, no new upstream origins without updating `BRIEF.md`.

## Rules
- Node 22 built-ins only; zero npm dependencies; no install step.
- Keep the 5-minute single-flight cache (LRU 100 keys), the 7 s per-request upstream timeout and 20 s handler cap (gateway ceiling 25 s), and the 6 MB body cap; never return raw HTML or derive missing fields.
- Keep the input parameter names from `UPSTREAM.md`; update `BRIEF.md`'s generated endpoint table and metadata when an endpoint is added or described differently.
- Do not edit gateway or sibling-repo files from here.

## Done means
- `node --check` clean, `node test/smoke.mjs` exits 0 with `63 ok`, `BRIEF.md` still accurate, and a clean commit (no stray artifacts).
