# Data sources

Everything Mycelia displays comes from one of three public services, or is
computed from them by arithmetic documented on the site's Method page. This
file records the terms each source publishes, what was verified against the
live service, and — importantly — what could **not** be verified.

Terms were checked against the linked pages, and the request contracts were
checked against the live services on 2026-08-22 — response shapes, units, CORS
headers and the awkward edges are observations, not assumptions. Where a claim
still could not be confirmed it is marked **UNCONFIRMED** rather than stated as
fact. If you fork this project, re-check all of it: free tiers move.

Verified live, and worth re-testing after any upstream change:

- Open-Meteo returns 504 hourly samples and 21 daily entries for
  `past_days=14&forecast_days=7`, with `daily[14]` being today in the location's
  own timezone — which is exactly what the client indexes on.
- Open-Meteo's `current=` response contains no soil variables, confirming they
  are hourly-only.
- Soil moisture is reported in `m³/m³`, soil temperature in `°C`.
- GBIF clamps `limit=1000` to `300` silently.
- All three services send `Access-Control-Allow-Origin: *`.

---

## Open-Meteo

**Used for:** soil temperature at 0, 6, 18 and 54 cm; volumetric soil moisture
across five depth bands; surface conditions; 14 days of rainfall history; place
search.

| | |
|---|---|
| Endpoint | `https://api.open-meteo.com/v1/forecast` |
| Geocoding | `https://geocoding-api.open-meteo.com/v1/search` |
| Docs | https://open-meteo.com/en/docs |
| API key | Not required for non-commercial use |
| Licence | CC BY 4.0 — https://open-meteo.com/en/licence |
| Required credit | **"Weather data by Open-Meteo.com"**, linked, next to any location the data is displayed |
| Limits | 600/minute · 5,000/hour · 10,000/day · 300,000/month |
| CORS | Confirmed — sends `Access-Control-Allow-Origin: *` (checked 2026-08-22) |

### Caveats

- **The free tier is non-commercial and carries no uptime guarantee.** Commercial
  deployment requires a paid plan and an API key on a `customer-` prefixed host.
- **Soil variables are hourly-only.** They are *not* accepted by the `current=`
  parameter. Mycelia requests the hourly series and selects the hour containing
  "now" in the location's own timezone. This is the single most important
  contract detail in the codebase — see `indexForNow` in `src/data/openMeteo.ts`.
- **Values are model output**, a reanalysis and forecast blend — not readings
  from a sensor buried at that spot. Soil is not modelled everywhere; far
  offshore and some polar cells return nulls, which the interface hatches rather
  than fills in.
- **Empty fields are omitted entirely** from geocoding responses, and when
  nothing matches, the `results` key is absent rather than an empty array. Every
  field but `id`/`name`/`latitude`/`longitude` is treated as optional in client
  code.
- `past_days` accepts 0–92; `forecast_days` accepts 0–16. Mycelia uses 14 and 7.
- **No reverse geocoding exists.** It has been requested for years and is not
  available. Mycelia does not fake one — see "A note on reverse geocoding".

### How Mycelia stays inside the limits

One request per location returns the surface, the entire soil column and 21 days
of rainfall together. Responses cache for 15 minutes — the model's own hourly
resolution, so a shorter window would buy nothing. Coordinates are rounded to
three decimals (~100 m) for cache keys. Concurrent components share one
in-flight request.

---

## GBIF

**Used for:** occurrence records for kingdom Fungi near a point.

| | |
|---|---|
| Endpoint | `https://api.gbif.org/v1/occurrence/search` |
| Docs | https://techdocs.gbif.org/en/openapi/ |
| API key | Not required for read access |
| Licence | **Per record** — CC0, CC BY or CC BY-NC |
| Terms | https://www.gbif.org/terms |
| Citation | https://www.gbif.org/citation-guidelines |
| Limits | No published quota. HTTP 429 under server load |
| CORS | Confirmed — sends `Access-Control-Allow-Origin: *` |

### Verified contract details

- `geoDistance=LAT,LON,DISTANCEkm` is the radius-search syntax, e.g.
  `geoDistance=-6.2,106.8,50km`. A malformed value returns HTTP 400.
- **`limit` is silently clamped to 300.** Requesting more does not error; it
  returns 300. GBIF's own beginner documentation says 1,000, which is wrong.
- **`offset + limit` must stay below 100,000.** At exactly 100,000 the API
  returns 404. Mycelia stops paging before that and says so in the interface
  rather than letting the request fail.
- Kingdom Fungi is `taxonKey`/`kingdomKey` **5**.
- `license` on a record is a **URL**, not an SPDX identifier.
- `media[]` entries carry `type`, `format`, `identifier`, `references`,
  `created`, `creator`, `publisher`, `license`, `rightsHolder` — all
  inconsistently populated across publishers, so all are treated as optional.

### Caveats

- **CC BY-NC records appear in ordinary search results.** Mycelia shows each
  record's licence beside it and flags non-commercial ones. A commercial reuse
  of this data must filter them.
- **Photographs are linked at their source, never copied or re-hosted.**
  Publisher-hosted images rot; the interface keeps the frame and says the image
  is unavailable rather than collapsing the card.
- **GBIF asks integrators to set a contactable `User-Agent`.** A browser cannot
  set that header. Only the bundled proxy can honour this, which is one of the
  three reasons it exists. Set `MYCELIA_CONTACT` if you deploy it.
- **There is no single citation for search results.** GBIF issues DOIs for
  downloads, not searches. When citing, credit the publishing institution named
  on each record.
- **Absence of records means nobody filed one** — not that nothing grows there.
  Most of the world is under-recorded. The empty state says this explicitly.
- The occurrence search has **no sort parameter**. Mycelia therefore offers no
  sort control; one that silently reordered a single page would misrepresent
  what the archive contains.

### CORS

**Verified against the live service on 2026-08-22:** `api.gbif.org` responds
with `Access-Control-Allow-Origin: *`, so browser calls work without a proxy.
GBIF publishes no statement to this effect in its documentation, so treat this
as an observation rather than a guarantee — it could change. The client is built
not to depend on it: a transport-level failure retries once through the bundled
proxy.

Same check confirmed the radius query end to end — `geoDistance=51.4,-0.3,25km`
against kingdom Fungi returns 147,411 records around Kew.

---

## USGS Earthquake Hazards Program

**Used for:** seismic events near a point — magnitude, hypocentre depth, time,
review status.

| | |
|---|---|
| Endpoint | `https://earthquake.usgs.gov/fdsnws/event/1/query` |
| Docs | https://earthquake.usgs.gov/fdsnws/event/1/ |
| API key | Not required |
| Licence | U.S. Public Domain |
| Credit | Requested, not required: "U.S. Geological Survey, Department of the Interior" |
| Limits | 20,000 results per query (exceeding returns HTTP 400); unpublished rate limit returning HTTP 429 |
| CORS | Confirmed — sends `Access-Control-Allow-Origin: *` |

### Verified contract details

- `format=geojson` must be set explicitly; the default is QuakeML.
- `orderby` accepts `time`, `time-asc`, `magnitude`, `magnitude-asc`. An invalid
  value returns 400.
- **`geometry.coordinates` is `[longitude, latitude, depth_km]`** — the third
  element is depth in kilometres, which is easy to get wrong.
- Responses are cached upstream for 60 seconds, so polling faster gains nothing.

### Caveats

- **Recent events are automatic solutions and get revised.** Mycelia shows the
  `status` field so an unreviewed magnitude is never presented as settled.
- **Depth is poorly constrained** for small events far from a seismic station.
- USGS recommends the pre-built real-time GeoJSON feeds over the query API where
  they suffice. Mycelia needs a radius query around an arbitrary point, which
  the feeds cannot express, so it uses the FDSN service with an explicit result
  limit and a five-minute cache.
- **The exact rate-limit threshold has never been published.** Only the 429
  response and the 60-second upstream cache are documented.

### CORS

**Verified against the live service on 2026-08-22:** the FDSN endpoint responds
with `Access-Control-Allow-Origin: *`. The documentation also offers a JSONP
`callback` parameter, which historically signalled the *absence* of CORS — that
is now legacy, not a warning. As with GBIF this is an observation rather than a
documented promise, and the client falls back to the proxy on a transport-level
failure regardless.

---

## A note on reverse geocoding

Mycelia deliberately does **not** turn a coordinate back into a place name.

- **Open-Meteo** has no reverse endpoint. It has been on the maintainers' list
  for years with no ETA.
- **Nominatim / OpenStreetMap** caps an *entire application* at one request per
  second — collectively, not per user — requires a real `User-Agent` or
  `Referer` that a browser cannot reliably set, mandates caching, and
  **explicitly forbids client-side autocomplete**. A browser-side call from
  every visitor would breach the policy at very modest traffic.
- Keyless commercial alternatives could not be verified from this project's
  build environment, and their fair-use terms were not retrievable.

Rather than take a dependency the project cannot stand behind, a location that
came from the device is shown as what it actually is: a coordinate, with the
elevation and time zone the forecast returns for it. Named places come from
*forward* geocoding, where the name is the input and no guess is involved.

---

## The conditions index

Not a data source — arithmetic Mycelia performs on Open-Meteo values. Four
measured variables, each mapped to 0–1 by an explicit curve, weighted and
summed. Nothing is trained or fitted.

The constants live in `src/data/conditions.ts` and the site's Method page
renders from them directly, so the published formula cannot drift from the
running code. Below three usable inputs no score is produced at all; missing
inputs are excluded from the denominator rather than counted as zero.

**It is not a forecast, not specific to any species, and says nothing about
whether anything is safe to eat.** The curves are shaped from general
mycological guidance, not calibrated against fruiting records.
