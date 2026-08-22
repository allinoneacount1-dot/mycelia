<div align="center">

<img src="public/og.png" alt="Mycelia — read what the soil is doing beneath any point on Earth" width="820">

**A live instrument for the ground.**

Soil temperature and water content at five depths, the fungal occurrence record
around a point, and the seismic floor beneath it — read from public data, with
no API keys.

</div>

---

## What Mycelia is

Pick a place. Mycelia reads what is happening in the ground under it, right now:

- **The Descent** — the soil column from the litter layer to 81 cm. Volumetric
  water content across five depth bands, temperature at four measured depths,
  the surface conditions above it, and three weeks of rainfall behind it. Drawn
  as a stratigraph in which every mark is a data mark.
- **The Record** — occurrence records for kingdom Fungi within a radius of that
  point, as published to GBIF by museums, herbaria, surveys and naturalists.
  Species, date, collector, dataset and licence, with gaps shown as gaps.
- **Deep** — seismic hypocentres near the same coordinates, on the same vertical
  axis the Descent uses, at a scale where centimetres become kilometres.
- **Method** — every source, every limit, and the full arithmetic behind the one
  number Mycelia computes itself.

Every figure on the site is measured or modelled by a named source and stamped
with the time it was retrieved. There are no decorative statistics, no
placeholder counters, and no controls that do nothing.

### What it is not

Mycelia is **not a foraging tool**. The conditions index describes whether the
abiotic conditions at a point sit in a range that suits many fungi. It cannot
see mycelial maturity, substrate, host trees or species-specific triggers, it is
not calibrated against fruiting records, and it says nothing whatsoever about
whether anything is safe to eat. Fatal species fruit in precisely the weather
that suits choice edibles, because they are responding to the same conditions.

---

## Data sources

Three public services. No account, no key, no billing relationship.

| Source | Provides | Key | Licence | Published limits |
|---|---|---|---|---|
| [Open-Meteo](https://open-meteo.com/) | Soil temperature (0/6/18/54 cm), volumetric soil moisture (5 bands), surface conditions, 14 days of rainfall history | None | [CC BY 4.0](https://open-meteo.com/en/licence) | 600/min · 5,000/hr · 10,000/day · 300,000/month |
| [GBIF](https://www.gbif.org/) | Fungi occurrence records: species, date, collector, dataset, licence, media | None | Per record — CC0, CC BY or CC BY-NC | No published quota; HTTP 429 under load. `limit` clamps to 300; `offset + limit` < 100,000 |
| [USGS](https://earthquake.usgs.gov/) | Seismic events: magnitude, hypocentre depth, time, review status | None | U.S. Public Domain | 20,000 results per query; unpublished rate limit, HTTP 429 |

### Why these three

The brief for this project was blunt: free APIs, no key if possible, nothing
paid as a hard dependency. These three are the strongest keyless options for
what Mycelia needs, and each was picked for a specific reason.

**Open-Meteo** is the only free, keyless weather API that publishes *soil*
variables at depth — which is the entire subject of the site. A single request
returns the whole column, the surface, and the rainfall history together, so
assembling a view never costs a second call. It also states its limits in plain
numbers, which makes it possible to design against them rather than guess.

**GBIF** is the canonical aggregator of biodiversity occurrence data. Its
occurrence search is open, supports a radius query around a point, and returns
the provenance — publisher, dataset, licence — that makes each record
citable rather than merely displayable.

**USGS** publishes the authoritative global earthquake catalogue as an open FDSN
service in the public domain, with a radius query that takes the same
coordinates as everything else on the site.

### Attribution

Open-Meteo's licence requires the credit **"Weather data by Open-Meteo.com"**
next to any location its data is displayed. Mycelia carries it beside every
reading and in the footer. GBIF issues no single citation for search results —
when citing this data, credit the publishing institution named on each record.
USGS attribution is requested rather than required and appears in the footer.

Fuller detail, including per-source caveats, is in
[`docs/DATA-SOURCES.md`](docs/DATA-SOURCES.md) and on the site's **Method** page,
which renders directly from the same constants the application runs on.

---

## Architecture

```
Browser ──▶ Open-Meteo / GBIF / USGS          (default: direct, keyless, CORS)
   │
   └──▶ /api/*  ──▶ same three services       (optional proxy, shared cache)
```

Mycelia is a static single-page app. It calls the three APIs from the browser,
so `dist/` can be dropped on any static host and works with no backend at all.

`server/index.mjs` is **optional**. It exists for three specific reasons, none
of which is required to run the site:

1. **Shared cache.** A static deployment caches per visitor. The proxy caches
   once for everyone, which is what keeps a busy deployment inside Open-Meteo's
   10,000 calls a day.
2. **User-Agent.** GBIF asks integrators to identify themselves with a
   contactable User-Agent. A browser cannot set that header; the proxy can.
3. **Restrictive networks.** Some corporate networks block third-party API hosts
   outright. When a direct call fails at the transport layer, the client retries
   once through `/api/*`.

The server has **no dependencies** — `node:http` and `fetch`, both standard
library. Set `VITE_FORCE_PROXY=true` to route through it first instead of
falling back to it.

### Request discipline

The site is designed to stay well inside every published limit:

- One Open-Meteo request returns the surface, the full soil column and 21 days
  of rainfall together.
- Responses cache in memory and `sessionStorage` — 15 minutes for soil (the
  model's own resolution), 6 hours for occurrences (they are historical), 5
  minutes for seismic (upstream caches for 60 seconds, so faster gains nothing).
- Concurrent components requesting the same thing share one in-flight promise.
- Coordinates are rounded to ~1 km for cache keys, so nudging a pin reuses the
  cached read.
- Failures retry twice with exponential backoff and jitter; rate limits back off
  harder.
- Every request is abortable and is aborted when the location changes.

### Failure behaviour

| Situation | What happens |
|---|---|
| Network fails, cached value exists | The cached value is shown, flagged **"cached — network unreachable"**, with the time it was read |
| Network fails, no cache | A typed error naming the source and what went wrong, with a retry where retrying could help |
| Rate limited (429) | Backs off harder, then reports it as temporary |
| Direct call blocked at transport layer | One retry through `/api/*`; if no proxy is deployed, that 404s fast and a real error is shown |
| A source returns nothing | Written as a finding — under-recorded ground and quiet ground are real answers, not errors |
| Model returns null for a depth band | The band is hatched, not coloured; the index renormalises over the inputs that returned |
| Publisher's photograph is dead | The frame keeps its aspect ratio and says so — collapsing it would reflow the page |

---

## Stack

| | |
|---|---|
| **UI** | React 19, React Router 7 |
| **Build** | Vite 6, TypeScript 5.8 (strict, `noUncheckedIndexedAccess`) |
| **Styling** | Tailwind CSS 4 with a hand-authored token layer |
| **Server** | Node ≥ 18, zero dependencies |
| **Fonts** | Fraunces, Archivo, IBM Plex Mono — self-hosted via `@fontsource` |
| **Runtime deps** | Three: `react`, `react-dom`, `react-router-dom` |

No component library, no icon library, no animation library, no state library.
Icons are drawn in `src/components/Icon.tsx`; motion is CSS plus
`IntersectionObserver`; the class-name helper is six lines.

---

## Project structure

```
mycelia/
├─ index.html                  Document shell, meta, social tags
├─ public/                     Generated assets — see `npm run assets`
├─ server/index.mjs            Optional caching proxy + static host
├─ scripts/
│  ├─ build-assets.mjs         Favicon, touch icons, social image
│  └─ qa/                      Offline QA harness and API fixtures
├─ docs/DATA-SOURCES.md        Per-source terms, limits and caveats
└─ src/
   ├─ main.tsx  App.tsx
   ├─ styles/                  tokens.css · base.css · fonts.css
   ├─ data/                    API clients, the conditions model, attribution
   ├─ lib/                     http, cache, geo, format, hooks
   ├─ state/                   Active-location context
   ├─ components/
   │  ├─ stratigraph/          The soil-column drawing
   │  └─ primitives/           Readouts, states, sections
   └─ routes/                  Descent · Record · Deep · Method · NotFound
```

---

## Getting started

**Requirements:** Node ≥ 18.18 (Node 20+ recommended). No API keys.

```bash
git clone https://github.com/allinoneacount1-dot/mycelia.git
cd mycelia
npm install
npm run dev            # http://localhost:5173
```

That is the whole setup. There is no `.env` to fill in before the app works.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server on :5173 |
| `npm run dev:proxy` | Caching proxy on :8787, watched. Optional — run alongside `dev` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | Typecheck, then build to `dist/` |
| `npm run preview` | Serve the build with Vite |
| `npm start` | Serve `dist/` **and** the proxy from `server/index.mjs` |
| `npm run assets` | Regenerate favicon, touch icons and social image |
| `node scripts/qa/run.mjs` | Full QA sweep — see [Verification](#verification) |

---

## Environment variables

**None are required.** Every variable below is optional; the app runs correctly
with no `.env` file at all. See [`.env.example`](.env.example).

| Variable | Side | Default | Purpose |
|---|---|---|---|
| `VITE_FORCE_PROXY` | Client, build time | `false` | `true` routes API calls through `/api/*` first instead of using it only as a fallback. Set this when you deploy the proxy and want the shared cache to absorb traffic |
| `PORT` | Server | `8787` | Port for `server/index.mjs` |
| `HOST` | Server | `0.0.0.0` | Bind address |
| `MYCELIA_CONTACT` | Server | repository URL | Contact URL or email placed in the proxy's outgoing `User-Agent`, which is what GBIF asks integrators to provide |
| `MYCELIA_PROXY_TARGET` | Dev only | `http://127.0.0.1:8787` | Where the Vite dev server forwards `/api/*` |
| `CHROMIUM_PATH` | Tooling | auto-detected | Chromium binary for `npm run assets` and the QA harness |

There are no secrets in this project. Nothing is hardcoded because there is
nothing to hardcode — if that changes, use environment variables and keep them
out of the client bundle: anything prefixed `VITE_` is **compiled into the
JavaScript your visitors download** and is public by definition.

---

## Deployment

### Static (simplest — no server)

Any static host: Netlify, GitHub Pages, Cloudflare Pages, S3, Vercel.

```bash
npm run build      # → dist/
```

Configure the host to rewrite unknown paths to `/index.html`, because the app
uses real URLs rather than hash routing. `vercel.json` in this repository does
that already.

The `/api/*` fallback will simply 404 on a static host, which is correct — the
direct calls are the primary path, and the fallback only matters when they fail.

### With the proxy

```bash
npm run build
npm start          # serves dist/ and /api/* on $PORT
```

The server sets `Cache-Control: immutable` on fingerprinted assets,
`must-revalidate` on everything else, and sends `X-Content-Type-Options`,
`Referrer-Policy`, `X-Frame-Options` and a restrictive `Permissions-Policy`. It
accepts `GET` and `HEAD` only, forwards to a fixed allowlist of four upstream
paths, and rate-limits per IP at 120 requests/minute so one client cannot burn
the deployment's shared quota.

If you deploy the proxy, build with `VITE_FORCE_PROXY=true` so its cache
actually absorbs the traffic.

---

## Verification

The QA harness boots the built app, intercepts every upstream call with fixtures
that match the verified API contracts, and walks all routes at six viewports:

```bash
npm run build
node scripts/qa/run.mjs           # full sweep
node scripts/qa/run.mjs --quick   # laptop only
```

It captures screenshots to `.qa/shots/`, writes `.qa/findings.json`, and reports
console errors, failed requests, horizontal overflow, an
[axe-core](https://github.com/dequelabs/axe-core) accessibility audit, and
layout-shift and LCP measurements with the offending elements named.

Interception is deliberate rather than a workaround: it makes the states that
matter reachable on demand — an empty archive, a rate-limited source, a soil
column with missing bands, a dead publisher image — which cannot be arranged
against a live API.

**Current state of the sweep:** 0 console errors, 0 failed requests, 0 axe
violations, 0 overflow, CLS ≤ 0.012 and LCP under 450 ms on every route.

The fixtures are checked against the live services rather than assumed. Verified
2026-08-22: Open-Meteo returns 504 hourly / 21 daily entries with `daily[14]`
being today in the location's timezone, its `current=` response carries no soil
variables, GBIF clamps `limit=1000` to 300 and returns 147,411 fungal records
within 25 km of Kew, and all three send `Access-Control-Allow-Origin: *`.

Requires `playwright-core` and a Chromium binary (both devDependencies of the
repository, or set `CHROMIUM_PATH`).

---

## Accessibility

Treated as a constraint on the design, not a pass afterwards.

- Every chart has an equivalent table. No figure exists only as a picture.
- The stratigraph is exposed as one image with a written summary of every band.
- Dialogs use the platform `<dialog>` element, so focus trapping, Escape and
  background inerting behave as the browser intends.
- Horizontally scrollable regions are keyboard-focusable and labelled.
- Every ink step is contrast-checked against the darkest **and** the lightest
  surface it can sit on; the quiet end meets 4.5:1 because the metadata set in
  it is 10–11 px.
- `prefers-reduced-motion` is respected, and an in-app toggle overrides it in
  either direction for people whose OS setting does not match their needs.
- Route changes move focus to the start of the new page.
- The command palette is on `Ctrl`/`⌘` + `K`.

---

## Troubleshooting

**"Could not reach Open-Meteo" and nothing loads.**
A network is blocking the API host, or you are offline. The app retries once
through `/api/*`; run `npm run dev:proxy` alongside `npm run dev` to make that
fallback real in development. Check `curl -s 'https://api.open-meteo.com/v1/forecast?latitude=51.4&longitude=-0.3&hourly=soil_temperature_0cm' | head -c 200`.

**Soil bands come back empty or hatched.**
Open-Meteo does not model soil everywhere — far offshore and some polar cells
return nulls. The interface hatches those bands and renormalises the index
rather than inventing a value. Try a location on land.

**"Nothing has been recorded here" on the Record page.**
Usually true rather than broken. Most of the world is under-recorded for fungi.
Widen the radius to 200 km and clear the filters; if that returns records, the
original query was simply empty.

**HTTP 429.**
GBIF and USGS rate-limit by load and do not publish thresholds. The app backs
off automatically. If it persists, deploy the proxy — one shared cache instead
of one per visitor is the actual fix.

**`npm run assets` fails.**
It needs a Chromium binary to render the PNGs. Set `CHROMIUM_PATH`, or run
`npx playwright install chromium`. The SVG favicon and the manifest are written
without it; only the PNGs are skipped.

**Fonts look wrong / text reflows on load.**
Fonts are self-hosted from `@fontsource` and the two critical faces are
preloaded by a Vite plugin that reads the built filenames. If you change the
families, update `critical` in `vite.config.ts` to match.

---

## Maintenance notes

- **The Method page renders from the running code.** Weights, curve breakpoints,
  depth bands and source terms come from `src/data/conditions.ts` and
  `src/data/sources.ts`. Change a weight and the published method changes with
  it — it cannot drift.
- **`src/data/sources.ts` is the single source of truth for attribution.** The
  footer, the per-reading credits and the Method page all read from it.
- **API contracts worth remembering:** Open-Meteo's `current=` does *not* accept
  soil variables (they are hourly-only); GBIF silently clamps `limit` to 300
  and 404s once `offset + limit` reaches 100,000; USGS returns depth as the
  third GeoJSON coordinate, in kilometres.
- **No reverse geocoding, on purpose.** Open-Meteo has none; Nominatim caps an
  entire application at one request per second and forbids client-side
  interactive use. A location taken from the device is shown as what it is — a
  coordinate, with the elevation and time zone the forecast returns for it.
- **Colour changes must be re-checked.** The palette is tuned to WCAG AA against
  two different surfaces. `node scripts/qa/run.mjs` runs axe and will catch a
  regression.
- **If you add an upstream**, add it to `ROUTES` in `server/index.mjs` with an
  explicit path allowlist. The proxy forwards to fixed origins only; a
  destination taken from the request would make it an open relay.

---

## Licence

MIT for the code. The data belongs to its sources under the licences listed
above — Open-Meteo's CC BY 4.0 attribution requirement in particular travels
with the data, so keep the credit if you fork this.
