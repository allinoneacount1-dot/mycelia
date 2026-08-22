import { useEffect, useMemo, useState } from 'react';
import { useGround } from '../state/LocationContext';
import { useAsync } from '../lib/hooks/useAsync';
import {
  canPageTo,
  fetchOccurrences,
  isNonCommercial,
  licenceLabel,
  PAGE_SIZE,
  type Occurrence,
} from '../data/gbif';
import { Tag } from '../components/primitives/Readout';
import { Callout, EmptyBlock, ErrorBlock, LoadingBlock, SourceNote } from '../components/primitives/States';
import { Reveal, Section } from '../components/primitives/Section';
import { Icon } from '../components/Icon';
import { formatPair } from '../lib/geo';
import { eventDate, humanise, integer, truncate, DASH } from '../lib/format';
import { cn } from '../lib/cn';

/**
 * THE RECORD
 *
 * Every row here is something a person filed: a specimen in a herbarium, a
 * photographed observation, a survey entry. The page's job is to present that
 * archive without dressing it up — including its gaps, which are the norm in
 * biodiversity data. A record with no collector shows no collector.
 *
 * The controls map one-to-one onto parameters GBIF actually supports. There is
 * no sort control, because the occurrence search has no sort parameter, and a
 * control that silently reorders one page of results would be a lie about what
 * the archive contains.
 */

const RADII = [10, 25, 50, 100, 200] as const;
const SINCE = [
  { label: 'Any year', value: 0 },
  { label: 'Last 5 years', value: 5 },
  { label: 'Last 10 years', value: 10 },
  { label: 'Last 25 years', value: 25 },
] as const;

export default function Record() {
  const { ground } = useGround();
  const [radiusKm, setRadiusKm] = useState<number>(25);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [withImageOnly, setWithImageOnly] = useState(false);
  const [sinceYears, setSinceYears] = useState(0);
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 320);
    return () => window.clearTimeout(timer);
  }, [search]);

  // Any filter change invalidates the current page position.
  useEffect(() => {
    setOffset(0);
  }, [radiusKm, debouncedSearch, withImageOnly, sinceYears, ground.latitude, ground.longitude]);

  const fromYear = sinceYears === 0 ? undefined : new Date().getUTCFullYear() - sinceYears;

  const { data, error, loading, stale, retrievedAt, reload, refreshing } = useAsync(
    (signal) =>
      fetchOccurrences(
        {
          latitude: ground.latitude,
          longitude: ground.longitude,
          radiusKm,
          offset,
          search: debouncedSearch || undefined,
          withImageOnly,
          fromYear,
        },
        signal,
      ),
    [ground.latitude, ground.longitude, radiusKm, offset, debouncedSearch, withImageOnly, fromYear],
  );

  const placeName = ground.label ?? formatPair(ground.latitude, ground.longitude);

  /** Most-recorded genera, computed over the page on screen — and labelled as such. */
  const generaOnPage = useMemo(() => {
    if (!data?.records.length) return [];
    const counts = new Map<string, number>();
    for (const record of data.records) {
      const genus = record.genus;
      if (genus) counts.set(genus, (counts.get(genus) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [data]);

  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const lastPage = data ? Math.max(1, Math.ceil(Math.min(data.total, 99_999) / PAGE_SIZE)) : 1;

  return (
    <div className="mx-auto flex w-full max-w-[96rem] flex-col gap-8 px-gutter py-[clamp(2rem,6vw,4rem)]">
      <Section
        eyebrow="The record"
        heading={`Fungi recorded around ${placeName}`}
        lede="Occurrence records for kingdom Fungi within a radius of this point, as published to GBIF by museums, herbaria, surveys and naturalists. Blank fields are blank in the source."
        headingLevel={1}
      />

      {/* ── Controls ───────────────────────────────────────────────────── */}
      <Reveal delay={60}>
        <form
          className="panel flex flex-col gap-4 p-4 sm:p-5"
          onSubmit={(event) => event.preventDefault()}
          role="search"
          aria-label="Filter occurrence records"
        >
          <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="record-search" className="label">Free text</label>
              <div className="relative">
                <Icon name="search" size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-4" />
                <input
                  id="record-search"
                  type="search"
                  className="field pl-9"
                  placeholder="Amanita, Pleurotus, a collector…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="record-radius" className="label">Radius</label>
              <select
                id="record-radius"
                className="field"
                value={radiusKm}
                onChange={(event) => setRadiusKm(Number(event.target.value))}
              >
                {RADII.map((value) => (
                  <option key={value} value={value}>{value} km</option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="record-since" className="label">Recorded</label>
              <select
                id="record-since"
                className="field"
                value={sinceYears}
                onChange={(event) => setSinceYears(Number(event.target.value))}
              >
                {SINCE.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-faint pt-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-2">
              <input
                type="checkbox"
                checked={withImageOnly}
                onChange={(event) => setWithImageOnly(event.target.checked)}
                className="h-4 w-4 accent-[var(--color-lumin)]"
              />
              Only records with a photograph
            </label>

            <p className="font-mono text-3xs text-ink-4" role="status" aria-live="polite">
              {loading && !data
                ? 'Searching the archive…'
                : data
                  ? `${integer(data.total)} matching record${data.total === 1 ? '' : 's'}${refreshing ? ' · updating' : ''}`
                  : ''}
            </p>
          </div>
        </form>
      </Reveal>

      {/* ── Results ────────────────────────────────────────────────────── */}
      {loading && !data ? (
        <LoadingBlock rows={6} label="Loading occurrence records" />
      ) : error && !data ? (
        <ErrorBlock error={error} onRetry={reload} />
      ) : data && data.records.length === 0 ? (
        <EmptyBlock
          title="Nothing has been recorded here"
          body={`No GBIF occurrence for kingdom Fungi matches these filters within ${radiusKm} km. That means nobody has filed a record — not that nothing grows here. Under-recorded ground is the normal state of most of the world. Try a wider radius, or clear the filters.`}
          action={
            <button type="button" className="btn btn--sm" onClick={() => { setRadiusKm(200); setSearch(''); setWithImageOnly(false); setSinceYears(0); }}>
              Widen to 200 km and clear filters
            </button>
          }
        />
      ) : data ? (
        <>
          {generaOnPage.length > 0 ? (
            <Reveal delay={40} className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <span className="label sm:mr-1">Most frequent genera on this page</span>
              <span className="flex flex-wrap gap-2">
              {generaOnPage.map(([genus, count]) => (
                <Tag key={genus} tone="lumin">
                  {genus} <span className="text-ink-4">×{count}</span>
                </Tag>
              ))}
              </span>
            </Reveal>
          ) : null}

          <ul className="grid gap-px border border-line bg-line sm:grid-cols-2 xl:grid-cols-3">
            {data.records.map((record, index) => (
              /* The first row is above the fold on every breakpoint. Lazy-loading
                 those images would defer the Largest Contentful Paint by exactly
                 as long as the deferral saves. */
              <RecordCard key={record.key} record={record} index={index} priority={index < 3} />
            ))}
          </ul>

          <div className="flex flex-col gap-4">
            {data.cappedByApi ? (
              <Callout>
                GBIF matches {integer(data.total)} records here, but its search API stops paging at
                99,999. Narrow the radius or the years to reach the rest — or use GBIF’s own download
                service for the complete set.
              </Callout>
            ) : null}

            <nav className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4" aria-label="Pagination">
              <button
                type="button"
                className="btn btn--sm"
                disabled={offset === 0 || refreshing}
                onClick={() => setOffset((current) => Math.max(0, current - PAGE_SIZE))}
              >
                <Icon name="chevron-left" size={13} />
                Previous
              </button>

              <p data-num className="font-mono text-2xs text-ink-3">
                Page {integer(page)} of {integer(lastPage)}
              </p>

              <button
                type="button"
                className="btn btn--sm"
                disabled={data.endOfRecords || !canPageTo(offset + PAGE_SIZE) || refreshing}
                onClick={() => setOffset((current) => current + PAGE_SIZE)}
              >
                Next
                <Icon name="chevron-right" size={13} />
              </button>
            </nav>

            <SourceNote source="gbif" retrievedAt={retrievedAt} stale={stale} />

            <p className="max-w-[74ch] text-2xs leading-relaxed text-ink-4">
              Licences differ per record and are shown on each card. Photographs are linked at their
              source and never copied or re-hosted here. When citing this data, credit the publishing
              institution named on the record — GBIF issues no single citation for search results.
            </p>
          </div>
        </>
      ) : null}
    </div>
  );
}

function RecordCard({ record, index, priority = false }: { record: Occurrence; index: number; priority?: boolean }) {
  const photo = record.media.find((item) => item.type === 'StillImage' || item.format?.startsWith('image/'));
  const licence = licenceLabel(record.licence);
  const [photoFailed, setPhotoFailed] = useState(false);

  return (
    <li>
      <Reveal
        delay={Math.min(index, 8) * 35}
        as="article"
        className="flex h-full flex-col gap-3 bg-ground-1 p-4 transition-colors hover:bg-ground-2"
      >
        {photo?.identifier ? (
          /* Publisher-hosted images rot, and a lot of them are already dead.
             The frame keeps its aspect ratio either way: collapsing it on error
             would reflow every card below and shift the whole page. */
          photoFailed ? (
            <div className="hatch flex aspect-[4/3] items-end border border-line bg-ground p-2">
              <span className="flex items-center gap-1.5 bg-ground/90 px-1.5 py-0.5 font-mono text-3xs text-ink-4">
                <Icon name="image" size={11} />
                Publisher’s image unavailable
              </span>
            </div>
          ) : (
            <a
              href={photo.references ?? photo.identifier}
              target="_blank"
              rel="noopener noreferrer"
              className="group relative block aspect-[4/3] overflow-hidden border border-line bg-ground"
            >
              <img
                src={photo.identifier}
                alt={`Photograph filed with the record for ${record.scientificName ?? 'this occurrence'}`}
                loading={priority ? 'eager' : 'lazy'}
                fetchPriority={priority ? 'high' : 'auto'}
                decoding="async"
                width={640}
                height={480}
                className="h-full w-full object-cover opacity-90 transition-opacity group-hover:opacity-100"
                onError={() => setPhotoFailed(true)}
              />
              <span className="absolute bottom-0 right-0 bg-ground/85 px-1.5 py-0.5 font-mono text-3xs text-ink-3">
                {photo.rightsHolder ? truncate(photo.rightsHolder, 24) : licenceLabel(photo.license)}
              </span>
            </a>
          )
        ) : null}

        <div className="flex flex-1 flex-col gap-2.5">
          <h2 className="font-display text-md leading-snug text-ink">
            <a
              href={record.gbifUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-line-strong underline-offset-4 transition-colors hover:text-lumin hover:decoration-lumin"
            >
              {record.scientificName ?? 'Unidentified fungus'}
            </a>
          </h2>

          <dl className="flex flex-col gap-1 font-mono text-3xs text-ink-3">
            <Row label="Family" value={record.family ?? DASH} />
            <Row label="Date" value={eventDate(record.eventDate, record.year)} />
            <Row
              label="Distance"
              value={record.distanceKm === null ? DASH : `${record.distanceKm} km`}
            />
            <Row label="Basis" value={humanise(record.basisOfRecord)} />
            <Row label="Recorded by" value={record.recordedBy ? truncate(record.recordedBy, 30) : 'Not stated'} />
          </dl>

          {record.locality ? (
            <p className="text-2xs leading-snug text-ink-4">{truncate(record.locality, 90)}</p>
          ) : null}

          <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
            <Tag tone={record.licence ? 'neutral' : 'rust'}>{licence}</Tag>
            {isNonCommercial(record.licence) ? <Tag tone="rust">non-commercial</Tag> : null}
            {record.coordinateUncertaintyM !== null && record.coordinateUncertaintyM > 5000 ? (
              <Tag tone="rust">± {Math.round(record.coordinateUncertaintyM / 1000)} km</Tag>
            ) : null}
          </div>
        </div>
      </Reveal>
    </li>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="uppercase tracking-[0.1em] text-ink-4">{label}</dt>
      <dd data-num className={cn('truncate text-right', value === DASH || value === 'Not stated' ? 'text-ink-4' : 'text-ink-2')}>
        {value}
      </dd>
    </div>
  );
}
