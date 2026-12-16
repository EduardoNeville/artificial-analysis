// HTTP front for the Artificial Analysis free stand-in: one POST /v1/run that
// dispatches to handler.mjs. Node 22 built-ins only, no dependencies.
import http from 'node:http';
import { ENDPOINTS, HANDLERS, PROVIDER } from './handler.mjs';
import { ToolError } from './lib/aa.mjs';

const MAX_BODY = 1 << 20;
const PORT = Number(process.env.PORT ?? 8080);
const HOST = process.env.HOST || '0.0.0.0';

// Both the catalog row id and the trailing handler id resolve to the same row.
const rows = new Map();
for (const row of ENDPOINTS) {
  rows.set(row.id, row);
  rows.set(row.handler, row);
}

const statusFor = (code) => {
  if (code === 'invalid_input') return 400;
  if (code === 'stale_input') return 422;
  if (code === 'rate_limited') return 429;
  if (code === 'fetch_failure' || code === 'dns_failure' || code.startsWith('upstream_')) return 502;
  return 500;
};

const send = (res, status, body, headers = {}) => {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(json),
    'cache-control': 'no-store',
    ...headers,
  });
  res.end(json);
};

const fail = (res, status, code, message, headers) => send(res, status, { ok: false, error: { code, message } }, headers);

const readBody = (req) => new Promise((resolve, reject) => {
  if (Number(req.headers['content-length']) > MAX_BODY) {
    reject(new ToolError('payload_too_large', 'request body exceeds 1 MiB'));
    return;
  }
  let size = 0;
  const chunks = [];
  req.on('data', (chunk) => {
    size += chunk.length;
    if (size > MAX_BODY) {
      reject(new ToolError('payload_too_large', 'request body exceeds 1 MiB'));
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  req.on('error', reject);
});

// One POST /v1/run is the API, so the spec lists the catalog rows under
// x-endpoints rather than synthesising nine near-identical paths.
const openapi = () => ({
  openapi: '3.1.0',
  info: {
    title: `${PROVIDER.name} free stand-in`,
    version: '0.1.0',
    description: 'Free, anonymous access to the Artificial Analysis public model and provider benchmarks. No API key, no payment.',
  },
  paths: {
    '/v1/run': {
      post: {
        operationId: 'run',
        summary: 'Run one catalog endpoint',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['endpoint'],
                properties: {
                  endpoint: { type: 'string', description: 'Catalog row id or trailing handler id from x-endpoints' },
                  input: { type: 'object', description: 'Endpoint input; see x-endpoints[*].input', default: {} },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Handler result: { ok: true, endpoint, data }' },
          400: { description: 'invalid_json or invalid_input' },
          404: { description: 'unknown_endpoint' },
          413: { description: 'payload_too_large (request body over 1 MiB)' },
          422: { description: 'stale_input' },
          429: { description: 'rate_limited' },
          500: { description: 'internal_error' },
          502: { description: 'Upstream failure (upstream_*, fetch_failure, dns_failure)' },
        },
      },
    },
  },
  'x-endpoints': ENDPOINTS.map(({ id, name, description, input }) => ({ id, name, description, input })),
});

async function runEndpoint(req, res) {
  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch (err) {
    if (err instanceof ToolError) {
      req.resume();
      return fail(res, 413, err.code, err.message, { connection: 'close' });
    }
    return fail(res, 400, 'invalid_json', 'request body must be JSON');
  }

  const name = body?.endpoint;
  if (typeof name !== 'string' || !name.trim()) return fail(res, 400, 'invalid_input', 'endpoint is required');
  const row = rows.get(name.trim());
  if (!row) return fail(res, 404, 'unknown_endpoint', `unknown endpoint '${name}'`);

  const input = body.input ?? {};
  if (typeof input !== 'object' || Array.isArray(input)) {
    return fail(res, 400, 'invalid_input', 'input must be an object');
  }

  try {
    const data = await HANDLERS[row.handler](input);
    return send(res, 200, { ok: true, endpoint: row.id, data });
  } catch (err) {
    if (err instanceof ToolError) return fail(res, statusFor(err.code), err.code, err.message);
    console.error(`internal error: ${err?.name}: ${err?.message}`);
    return fail(res, 500, 'internal_error', 'internal error');
  }
}

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && pathname === '/health') {
    return send(res, 200, { ok: true, provider: PROVIDER.id, endpoints: ENDPOINTS.length });
  }
  if (req.method === 'GET' && pathname === '/openapi.json') return send(res, 200, openapi());
  if (req.method === 'POST' && pathname === '/v1/run') return runEndpoint(req, res);
  return fail(res, 404, 'not_found', `no route for ${req.method} ${pathname}`);
});

server.listen(PORT, HOST, () => {
  console.log(`${PROVIDER.name} free stand-in listening on http://${HOST}:${server.address().port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
