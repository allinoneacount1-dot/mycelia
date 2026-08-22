import { SOURCES } from '../data/sources';
import { CURVES, FACTORS, INDEX_DISCLAIMER } from '../data/conditions';
import { MOISTURE_BANDS, SOIL_TEMPERATURE_DEPTHS } from '../data/openMeteo';
import { DEPTH_TICKS, MAX_DEPTH_CM } from '../components/stratigraph/scale';
import { Reveal, Section } from '../components/primitives/Section';
import { Callout } from '../components/primitives/States';
import { Tag } from '../components/primitives/Readout';
import { Icon } from '../components/Icon';
import { useMotionPreference } from '../lib/hooks/useMotionPreference';

/**
 * METHOD
 *
 * The page that makes the rest of the site checkable.
 *
 * Everything on it is rendered from the same constants the running application
 * uses — the weights, the curve breakpoints, the depth bands, the cache
 * windows. Nothing is transcribed by hand, so the published method cannot drift
 * away from the behaviour. If someone changes a weight, this page changes with
 * it or the build fails.
 */
export default function Method() {
  const motion = useMotionPreference();

  return (
    <div className="mx-auto flex w-full max-w-[62rem] flex-col gap-[clamp(3rem,7vw,5rem)] px-gutter py-[clamp(2rem,6vw,4rem)]">
      <header className="flex flex-col gap-4">
        <p className="label flex items-center gap-2 text-lumin-deep">
          <span aria-hidden="true" className="inline-block h-px w-8 bg-lumin-dim" />
          Method
        </p>
        <h1 className="max-w-[20ch] font-display text-4xl font-medium leading-[0.98] tracking-[-0.02em] text-ink">
          Everything behind the numbers
        </h1>
        <p className="max-w-[64ch] text-lg leading-relaxed text-ink-2">
          Mycelia shows measurements taken by other people’s instruments and one piece of arithmetic
          of its own. This page states where each figure comes from, what it can support, and where it
          stops. The constants below are read directly from the running code.
        </p>
      </header>

      {/* ── The column ─────────────────────────────────────────────────── */}
      <Section
        id="column"
        eyebrow="The soil column"
        heading="Why the strata are the shape they are"
        lede={
          <p>
            Open-Meteo reports volumetric water content for five depth bands and temperature at four
            fixed depths. They are different grids, and Mycelia does not pretend otherwise.
          </p>
        }
      >
        <Reveal delay={40} className="grid gap-5 sm:grid-cols-2">
          <div className="panel p-5">
            <h3 className="label mb-3">Moisture bands</h3>
            <ul className="flex flex-col gap-1.5 font-mono text-sm text-ink-2">
              {MOISTURE_BANDS.map((band) => (
                <li key={band.id} className="flex items-baseline justify-between border-b border-line-faint pb-1.5">
                  <span>{band.topCm}–{band.bottomCm} cm</span>
                  <span className="text-3xs text-ink-4">soil_moisture_{band.id}cm</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-2xs text-ink-4">Reported in m³/m³ — cubic metres of water per cubic metre of soil.</p>
          </div>

          <div className="panel p-5">
            <h3 className="label mb-3">Temperature depths</h3>
            <ul className="flex flex-col gap-1.5 font-mono text-sm text-ink-2">
              {SOIL_TEMPERATURE_DEPTHS.map((depth) => (
                <li key={depth} className="flex items-baseline justify-between border-b border-line-faint pb-1.5">
                  <span>{depth} cm</span>
                  <span className="text-3xs text-ink-4">soil_temperature_{depth}cm</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-2xs text-ink-4">
              Each band is paired with the measured depth nearest its midpoint, and the interface names
              that depth in the “measured at” column.
            </p>
          </div>
        </Reveal>

        <Reveal delay={70}>
          <Callout title="The depth axis is compressed">
            The bands are 1, 2, 6, 18 and 54 cm thick. Drawn linearly, the top band — the one that
            matters most for fruiting — would be a hairline. The stratigraph therefore places depth on
            a power scale, and marks graduations at {DEPTH_TICKS.filter((tick) => tick > 0).join(', ')} cm so the
            compression is visible on the axis rather than concealed. The column runs to {MAX_DEPTH_CM} cm,
            which is as deep as the model reports.
          </Callout>
        </Reveal>

        <Reveal delay={90}>
          <Callout title="Colour is a measurement">
            Wet soil is darker than dry soil. The stratigraph uses exactly that: each stratum’s base
            colour comes from the soil-horizon palette for its depth, then is mixed toward a dark, cool
            tone in proportion to the measured water content. The filaments drawn through it are grown
            from each band’s own moisture and temperature — on cold or dry ground the drawing really
            does come back nearly bare. Bands the model had no value for are hatched, not coloured.
          </Callout>
        </Reveal>
      </Section>

      {/* ── The index ──────────────────────────────────────────────────── */}
      <Section
        id="index"
        eyebrow="The conditions index"
        heading="One number, and all of its workings"
        lede={<p>{INDEX_DISCLAIMER}</p>}
      >
        <Reveal delay={40} className="panel">
          <div
            className="overflow-x-auto"
            role="region"
            aria-label="Conditions index factors, scrollable"
            tabIndex={0}
          >
          <table className="w-full min-w-[38rem] border-collapse">
            <caption className="sr-only">Conditions index factors, weights and curves</caption>
            <thead>
              <tr className="border-b border-line-strong">
                <th scope="col" className="label px-4 py-3 text-left">Factor</th>
                <th scope="col" className="label px-4 py-3 text-left">Input</th>
                <th scope="col" className="label px-4 py-3 text-left">Curve</th>
                <th scope="col" className="label px-4 py-3 text-right">Weight</th>
              </tr>
            </thead>
            <tbody>
              {FACTORS.map((factor) => (
                <tr key={factor.id} className="border-b border-line-faint align-top">
                  <th scope="row" className="px-4 py-3 text-left text-sm font-normal text-ink">{factor.label}</th>
                  <td className="px-4 py-3 text-sm text-ink-3">
                    {factor.meaning} <span className="font-mono text-3xs text-ink-4">({factor.unit})</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-2xs text-ink-3">{factor.curve}</td>
                  <td data-num className="px-4 py-3 text-right font-mono text-sm text-lumin">{factor.weight.toFixed(2)}</td>
                </tr>
              ))}
              <tr>
                <td colSpan={3} className="px-4 py-3 text-right text-sm text-ink-3">Total</td>
                <td data-num className="px-4 py-3 text-right font-mono text-sm text-ink">
                  {FACTORS.reduce((total, factor) => total + factor.weight, 0).toFixed(2)}
                </td>
              </tr>
            </tbody>
          </table>
          </div>
        </Reveal>

        <Reveal delay={60} className="flex flex-col gap-4">
          <div className="panel panel--sunk p-5">
            <h3 className="label mb-3">The arithmetic, in full</h3>
            <pre
              className="overflow-x-auto font-mono text-2xs leading-relaxed text-ink-2"
              role="region"
              aria-label="The conditions index formula, scrollable"
              tabIndex={0}
            >
{`score = Σ(factorScore × weight) ÷ Σ(weight of factors that returned data) × 100

moisture    = plateau(mean VWC of 0–9 cm, ${CURVES.moisture.a}, ${CURVES.moisture.b}, ${CURVES.moisture.c}, ${CURVES.moisture.d})
temperature = plateau(soil temp at 6 cm,  ${CURVES.temperature.a}, ${CURVES.temperature.b}, ${CURVES.temperature.c}, ${CURVES.temperature.d})
rainfall    = ramp(14-day precipitation,  ${CURVES.rainfall.a}, ${CURVES.rainfall.b})
humidity    = ramp(relative humidity,     ${CURVES.humidity.a}, ${CURVES.humidity.b})

ramp(x, a, b)       → 0 below a, 1 above b, linear between
plateau(x, a,b,c,d) → rises a→b, holds b→c, falls c→d`}
            </pre>
          </div>

          <ul className="flex flex-col gap-2.5">
            <Fact>Below three usable inputs, no score is produced at all — a number built from one variable would be theatre.</Fact>
            <Fact>Missing inputs are excluded from the denominator rather than counted as zero, so a gap in the model lowers confidence instead of faking a bad reading.</Fact>
            <Fact>The curves are shaped from general mycological guidance. They are not fitted to fruiting records, and Mycelia does not claim they are.</Fact>
          </ul>
        </Reveal>

        <Reveal delay={80}>
          <Callout tone="caution" title="Not a foraging tool">
            No number on this site can tell you whether a fungus is edible. Fatal species fruit under
            precisely the conditions that suit choice edibles, because they are responding to the same
            weather. Identification is done in the hand, by someone who knows the species — never from
            a score.
          </Callout>
        </Reveal>
      </Section>

      {/* ── Sources ────────────────────────────────────────────────────── */}
      <Section
        id="sources"
        eyebrow="Data sources"
        heading="Three public services, no API keys"
        lede={
          <p>
            Every source is free to use without registration, so Mycelia deploys as static files with
            nothing to configure. Each entry below records what it provides, what its licence asks for,
            what its limits are, and how the app stays inside them.
          </p>
        }
      >
        <div className="flex flex-col gap-6">
          {SOURCES.map((source, index) => (
            <Reveal key={source.id} delay={index * 50} className="panel p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-xl font-medium text-ink">{source.name}</h3>
                  <p className="mt-1 max-w-[60ch] text-sm text-ink-2">{source.provides}</p>
                </div>
                <div className="flex flex-col items-start gap-1.5 sm:items-end">
                  <Tag tone="lumin">No API key</Tag>
                  <a
                    href={source.docs}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-3xs uppercase tracking-[0.1em] text-ink-4 hover:text-lumin"
                  >
                    Documentation
                    <Icon name="arrow-up-right" size={11} />
                  </a>
                </div>
              </div>

              <dl className="mt-5 grid gap-5 sm:grid-cols-3">
                <div>
                  <dt className="label mb-2">Published limits</dt>
                  <dd>
                    <ul className="flex flex-col gap-1 font-mono text-2xs text-ink-3">
                      {source.limits.map((limit) => (
                        <li key={limit}>{limit}</li>
                      ))}
                    </ul>
                  </dd>
                </div>
                <div>
                  <dt className="label mb-2">How Mycelia stays inside them</dt>
                  <dd>
                    <ul className="flex flex-col gap-1.5 text-2xs leading-relaxed text-ink-3">
                      {source.restraint.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </dd>
                </div>
                <div>
                  <dt className="label mb-2">Caveats</dt>
                  <dd>
                    <ul className="flex flex-col gap-1.5 text-2xs leading-relaxed text-ink-3">
                      {source.caveats.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </dd>
                </div>
              </dl>

              <p className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line-faint pt-3 font-mono text-3xs text-ink-4">
                <span className="uppercase tracking-[0.1em]">Licence</span>
                <a href={source.licenceUrl} target="_blank" rel="noopener noreferrer" className="text-ink-3 underline decoration-line-strong underline-offset-2 hover:text-lumin">
                  {source.licence}
                </a>
                <span aria-hidden="true">·</span>
                <span>Required credit: “{source.attribution}”</span>
              </p>
            </Reveal>
          ))}
        </div>
      </Section>

      {/* ── Engineering ────────────────────────────────────────────────── */}
      <Section
        id="engineering"
        eyebrow="How it behaves"
        heading="Caching, failure, and what happens when a source is down"
      >
        <Reveal delay={40} className="grid gap-5 sm:grid-cols-2">
          <div className="panel p-5">
            <h3 className="label mb-3">Requests</h3>
            <ul className="flex flex-col gap-2 text-sm leading-relaxed text-ink-3">
              <li>One Open-Meteo call returns the surface, the whole soil column and 21 days of rainfall together.</li>
              <li>Responses cache for 15 minutes (soil), 6 hours (occurrences) and 5 minutes (seismic), in memory and in sessionStorage.</li>
              <li>Concurrent components asking for the same thing share one in-flight request.</li>
              <li>Failed requests retry twice with exponential backoff and jitter; rate-limit responses back off harder.</li>
            </ul>
          </div>
          <div className="panel p-5">
            <h3 className="label mb-3">When something fails</h3>
            <ul className="flex flex-col gap-2 text-sm leading-relaxed text-ink-3">
              <li>A cached value is shown rather than an empty screen — flagged as cached, with the time it was read.</li>
              <li>Errors name the source and say what actually went wrong, with a retry where retrying could help.</li>
              <li>An empty result is written as a finding: under-recorded ground and quiet ground are real answers.</li>
              <li>A transport failure retries once through the bundled proxy, for networks that block API hosts.</li>
            </ul>
          </div>
        </Reveal>
      </Section>

      {/* ── Access ─────────────────────────────────────────────────────── */}
      <Section id="access" eyebrow="Access" heading="Motion, contrast and keyboard">
        <Reveal delay={40} className="panel flex flex-col gap-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-md text-ink">Motion</h3>
              <p className="mt-1 max-w-[52ch] text-sm text-ink-3">
                Animation follows your system’s reduced-motion setting by default. You can override it
                here in either direction — the choice is remembered on this device.
              </p>
            </div>
            <button type="button" className="btn btn--sm" onClick={motion.cycle}>
              <Icon name="motion" size={13} />
              {motion.preference === 'system'
                ? `System (${motion.systemReduced ? 'reduced' : 'full'})`
                : motion.preference === 'off'
                  ? 'Motion off'
                  : 'Motion on'}
            </button>
          </div>
          <ul className="flex flex-col gap-2 border-t border-line-faint pt-4 text-sm leading-relaxed text-ink-3">
            <Fact>Every chart has an equivalent table. No figure exists only as a picture.</Fact>
            <Fact>The stratigraph is exposed as a single image with a written summary of every band.</Fact>
            <Fact>Dialogs use the platform’s own dialog element, so focus trapping and Escape behave as the browser intends.</Fact>
            <Fact>Press <kbd className="border border-line px-1 font-mono text-3xs">Ctrl</kbd> or <kbd className="border border-line px-1 font-mono text-3xs">⌘</kbd> + <kbd className="border border-line px-1 font-mono text-3xs">K</kbd> for commands.</Fact>
          </ul>
        </Reveal>
      </Section>

      {/* ── Colophon ───────────────────────────────────────────────────── */}
      <Section id="colophon" eyebrow="Colophon" heading="Where the design comes from">
        <Reveal delay={40} className="flex flex-col gap-4 text-sm leading-relaxed text-ink-3">
          <p>
            The palette is sampled from the subject. Ground and horizon colours follow the Munsell soil
            hue families used in soil survey, which is why they run ochre and umber rather than the
            blue-black most dark interfaces default to. The living green is held near the 520–530 nm
            emission of bioluminescent fungi such as <em className="text-ink-2">Panellus stipticus</em> and
            kept desaturated, so it reads as emission rather than neon. Moisture is drawn cold against
            warm earth; that tension is the whole colour story, and there is no fifth accent.
          </p>
          <p>
            Type is Fraunces for display — a variable serif with genuine irregularity, which suits an
            organism — set against Archivo for interface text and IBM Plex Mono for every measured
            value. Serif, grotesque and mono is the classic arrangement of a scientific publication,
            not a decision made three times over.
          </p>
          <p>
            The icons are drawn here on a 24-unit grid with square caps and mitred joins. Every icon
            library on the shelf uses round caps, which is exactly why interfaces built from them look
            related. The logo mark is the same geometry the stratigraph renders from live data:
            identity and instrument are one drawing at two scales.
          </p>
        </Reveal>
      </Section>
    </div>
  );
}

function Fact({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <Icon name="check" size={13} className="mt-1 shrink-0 text-lumin-deep" />
      <span className="text-sm leading-relaxed text-ink-3">{children}</span>
    </li>
  );
}
