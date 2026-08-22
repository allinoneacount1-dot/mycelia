/**
 * MYCELIA — optional caching proxy and static host
 * =============================================================================
 * The app does not need this. Every upstream it uses is keyless and
 * browser-callable, so `dist/` can be dropped on any static host and will work.
 *
 * This server exists for three specific reasons:
 *
 *  1. Shared cache. A static deployment caches per visitor. Here one upstream
 *     response serves everyone, which is what keeps a busy deployment inside
 *     Open-Meteo's 10,000 calls a day.
 *
 *  2. User-Agent. GBIF asks integrators to identify themselves with a
 *     contactable User-Agent. A browser cannot set that header. This can, and
 *     does.
 *
 *  3. A route through restrictive networks. Some corporate networks block
 *     third-party API hosts outright. The client retries through `/api/*` when
 *     a direct call fails at the transport layer.
 *
 * No dependencies — node:http and fetch, both in the standard library. There is
 * nothing here to keep up to date and nothing to audit but this file.
 */

import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '0.0.0.0';
const CONTACT = process.env.MYCELIA_CONTACT ?? 'https://github.com/allinoneacount1-dot/mycelia';
const USER_AGENT = `Mycelia/1.0 (+${CONTACT})`;

/**
 * Upstream allowlist.
 *
 * A proxy that forwards an arbitrary destination is an open relay and an SSRF
 * hole. Only these four prefixes are reachable, the upstream host is fixed per
 * route rather than taken from the request, and only the query string is
 * carried through.
 */
const ROUTES = [
  { prefix: '/api/open-meteo/',           origin: 'https://api.open-meteo.com',            allow: /^\/v1\/[a-z-]+$/,                    ttl: 15 * 60_000 },
  { prefix: '/api/open-meteo-geocoding/', origin: 'https://geocoding-api.open-meteo.com',  allow: /^\/v1\/search$/,                     ttl: 24 * 60 * 60_000 },
  { prefix: '/api/gbif/',                 origin: 'https://api.gbif.org',                  allow: /^\/v1\/occurrence\/search$/,         ttl: 6 * 60 * 60_000 },
  { prefix: '/api/usgs/',                 origin: 'https://earthquake.usgs.gov',           allow: /^\/fdsnws\/event\/1\/query$/,        ttl: 5 * 60_000 },
];

// --- Cache -----------------------------------------------------------------

const CACHE_MAX_ENTRIES = 600;
/** Insertion-ordered Map doubles as an LRU when re-set on read. */
const cache = new Map();

function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (hit.expires < Date.now()) {
    cache.delete(key);
    return null;
  }
  cache.delete(key);
  cache.set(key, hit);
  return hit;
}

function cacheSet(key, value) {
  cache.set(key, value);
  while (cache.size > CACHE_MAX_ENTRIES) {
    cache.delete(cache.keys().next().value);
  }
}

/** Collapses concurrent identical upstream requests into one. */
const inFlight = new Map();

// --- Rate limiting ---------------------------------------------------------

/**
 * A blunt per-IP token bucket. It is not a security control — it exists so one
 * misbehaving client cannot burn the deployment's shared upstream quota.
 */
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 120;
const buckets = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const bucket = buckets.get(ip);
  if (!bucket || now > bucket.reset) {
    buckets.set(ip, { count: 1, reset: now + RATE_WINDOW_MS });
    return false;
  }
  bucket.count += 1;
  return bucket.count > RATE_MAX;
}

// Buckets are only useful inside their window; sweeping keeps memory flat.
const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [ip, bucket] of buckets) if (now > bucket.reset) buckets.delete(ip);
}, RATE_WINDOW_MS);
sweeper.unref?.();

// --- Static files ----------------------------------------------------------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'geolocation=(self), camera=(), microphone=(), payment=()',
};

function sendJson(res, status, body, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    ...SECURITY_HEADERS,
    ...extraHeaders,
  });
  res.end(payload);
}

function serveStatic(req, res, urlPath) {
  if (!existsSync(DIST)) {
    sendJson(res, 503, { error: 'No build found. Run `npm run build` first.' });
    return;
  }

  const decoded = decodeURIComponent(urlPath);
  const resolved = path.resolve(DIST, `.${decoded}`);
  // Path traversal guard: the resolved file must stay inside dist/.
  const inside = resolved === DIST || resolved.startsWith(DIST + path.sep);

  let file = inside && existsSync(resolved) && statSync(resolved).isFile() ? resolved : null;
  // Client-side routes have no file on disk; hand them the shell.
  if (!file) file = path.join(DIST, 'index.html');
  if (!existsSync(file)) {
    sendJson(res, 404, { error: 'Not found' });
    return;
  }

  const ext = path.extname(file);
  const isHashed = /\.[0-9a-zA-Z_-]{8,}\.(js|css|woff2|png|svg|jpg|webp)$/.test(file);

  res.writeHead(200, {
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    'Cache-Control': isHashed ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate',
    ...SECURITY_HEADERS,
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  createReadStream(file).pipe(res);
}

// --- Proxy -----------------------------------------------------------------

async function handleProxy(req, res, route, url) {
  const upstreamPath = `/${url.pathname.slice(route.prefix.length)}`;
  if (!route.allow.test(upstreamPath)) {
    sendJson(res, 404, { error: 'This path is not proxied.' });
    return;
  }

  const target = `${route.origin}${upstreamPath}${url.search}`;
  const cached = cacheGet(target);
  if (cached) {
    sendJson(res, cached.status, cached.body, {
      'Cache-Control': `public, max-age=${Math.round(route.ttl / 1000)}`,
      'X-Mycelia-Cache': 'hit',
    });
    return;
  }

  let pending = inFlight.get(target);
  if (!pending) {
    pending = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15_000);
      try {
        const upstream = await fetch(target, {
          signal: controller.signal,
          headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
        });
        const text = await upstream.text();
        let body;
        try {
          body = JSON.parse(text);
        } catch {
          return { status: 502, body: { error: 'Upstream returned a response that is not JSON.' }, cacheable: false };
        }
        return { status: upstream.status, body, cacheable: upstream.ok };
      } finally {
        clearTimeout(timer);
      }
    })();
    inFlight.set(target, pending);
  }

  try {
    const result = await pending;
    if (result.cacheable) {
      cacheSet(target, { status: result.status, body: result.body, expires: Date.now() + route.ttl });
    }
    sendJson(res, result.status, result.body, {
      'Cache-Control': result.cacheable ? `public, max-age=${Math.round(route.ttl / 1000)}` : 'no-store',
      'X-Mycelia-Cache': 'miss',
    });
  } catch (error) {
    const aborted = error?.name === 'AbortError';
    sendJson(res, aborted ? 504 : 502, {
      error: aborted ? 'The upstream service did not answer in time.' : 'Could not reach the upstream service.',
    });
  } finally {
    inFlight.delete(target);
  }
}

// --- Server ----------------------------------------------------------------

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: 'Only GET is supported.' }, { Allow: 'GET, HEAD' });
    return;
  }

  if (url.pathname === '/api/health') {
    sendJson(res, 200, {
      ok: true,
      service: 'mycelia-proxy',
      cacheEntries: cache.size,
      routes: ROUTES.map((route) => route.prefix),
    });
    return;
  }

  const route = ROUTES.find((entry) => url.pathname.startsWith(entry.prefix));
  if (route) {
    const ip = (req.headers['x-forwarded-for']?.toString().split(',')[0] ?? req.socket.remoteAddress ?? 'unknown').trim();
    if (rateLimited(ip)) {
      sendJson(res, 429, { error: 'Too many requests. Slow down — this proxy shares one upstream quota.' }, { 'Retry-After': '60' });
      return;
    }
    await handleProxy(req, res, route, url);
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    sendJson(res, 404, { error: 'Unknown API route.' });
    return;
  }

  serveStatic(req, res, url.pathname);
});

server.listen(PORT, HOST, async () => {
  let version = '1.0.0';
  try {
    version = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8')).version;
  } catch {
    /* keep the default */
  }
  console.log(`Mycelia ${version} — http://${HOST}:${PORT}`);
  console.log(existsSync(DIST) ? `  serving ${DIST}` : '  no dist/ yet: run `npm run build`');
  console.log(`  proxying ${ROUTES.map((r) => r.prefix).join(', ')}`);
  console.log(`  identifying upstream as: ${USER_AGENT}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    clearInterval(sweeper);
    server.close(() => process.exit(0));
    // Do not let a hung socket block the shutdown indefinitely.
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
