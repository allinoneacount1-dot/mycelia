/**
 * Generates the brand assets from a single source of truth.
 *
 * The favicon, the touch icon and the social preview all derive from the same
 * geometry as the in-app logo mark and the stratigraph, so they cannot drift
 * apart the way hand-exported assets always do. Re-run with `npm run assets`
 * after changing the mark or the palette.
 *
 * PNGs are produced by rendering HTML in headless Chromium, which is the only
 * way to get the real typeface into the image. Chromium is a devDependency
 * (`playwright-core`) plus a browser binary; if it is not installed the script
 * says so and exits without touching anything.
 */

import { mkdir, writeFile, copyFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const TEMP = path.join(ROOT, '.asset-build');

// Palette — kept in step with src/styles/tokens.css.
const C = {
  ground: '#0a0907',
  ground1: '#100e0b',
  line: '#332c21',
  lineStrong: '#4a4132',
  ink: '#ede7da',
  ink3: '#8b8271',
  ink4: '#635c4e',
  lumin: '#bfe08a',
  luminDeep: '#7fa556',
  water: '#7fb0c4',
  horizons: ['#4a3826', '#6b4e31', '#8c5c2e', '#a08a6b', '#57534c'],
};

/** The mark: four strata with one filament threading through them.
 *  Must stay identical to src/components/Logo.tsx. */
const MARK_STRATA = 'M2.5 5h19M3 10h18M4 15h16M6 20h12';
const MARK_FILAMENT = 'M9.5 2 13 7.5 9.5 12.5 13 17.5 10 22.5';

function markSvg({ size = 24, stroke = C.lumin, background = null, padding = 0 } = {}) {
  const view = 24 + padding * 2;
  const common = `fill="none" stroke="${stroke}" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${view} ${view}" width="${size}" height="${size}">`
    + (background ? `<rect width="${view}" height="${view}" fill="${background}"/>` : '')
    + `<g transform="translate(${padding} ${padding})">`
    + `<path d="${MARK_STRATA}" ${common} opacity="0.5"/>`
    + `<path d="${MARK_FILAMENT}" ${common}/>`
    + `</g></svg>`;
}

/** Deterministic filaments for the social image — same rules, fixed seed. */
function filaments(width, height) {
  let a = 20260822 >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const paths = [];
  const grow = (x, y, angle, generation, energy) => {
    if (generation > 3 || energy < 0.06 || paths.length > 190) return;
    const points = [[x, y]];
    let heading = angle;
    const steps = Math.round(16 + energy * 44);
    for (let i = 0; i < steps; i += 1) {
      heading += (rand() - 0.5) * 0.5;
      heading = heading * 0.87 + (Math.PI / 2) * 0.13;
      x += Math.cos(heading) * (3.4 + energy * 6);
      y += Math.sin(heading) * (3.4 + energy * 6);
      if (y > height || y < 0 || x < -10 || x > width + 10) break;
      points.push([x, y]);
      if (rand() < 0.1 && generation < 3) grow(x, y, heading + (rand() < 0.5 ? -0.9 : 0.9), generation + 1, energy * 0.58);
    }
    if (points.length > 2) {
      paths.push({
        d: points.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`).join(' '),
        w: Math.max(0.5, 1.7 - generation * 0.36),
        o: Math.max(0.1, 0.46 - generation * 0.09),
      });
    }
  };

  const seeds = 11;
  for (let i = 0; i < seeds; i += 1) {
    grow((i + 0.5) * (width / seeds), 5 + rand() * 7, Math.PI / 2 + (rand() - 0.5) * 0.95, 0, 1);
  }
  return paths;
}

function ogHtml() {
  const plotW = 430;
  const plotH = 630;
  const gutter = 80; // depth labels live here, never on top of the strata

  const f = (d) => Math.min(1, (d / 81) ** 0.45);
  const bands = [[0, 1], [1, 3], [3, 9], [9, 27], [27, 81]].map(([top, bottom], index) => ({
    y: f(top) * plotH,
    h: (f(bottom) - f(top)) * plotH,
    fill: C.horizons[index],
    // Shallow bands read wetter, which is the usual profile and gives the
    // column a legible tonal gradient rather than five flat swatches. The
    // deepest band is held well back so its size does not make it the subject.
    opacity: [0.92, 0.86, 0.8, 0.58, 0.36][index],
    label: `${top}–${bottom}`,
  }));

  const threads = filaments(plotW - gutter, plotH - 24);

  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @font-face{font-family:'Fraunces';src:url('./fraunces.woff2') format('woff2-variations');font-weight:100 900;font-display:block}
  @font-face{font-family:'Archivo';src:url('./archivo.woff2') format('woff2-variations');font-weight:100 900;font-display:block}
  @font-face{font-family:'Plex';src:url('./plex.woff2') format('woff2');font-weight:500;font-display:block}
  *{margin:0;padding:0;box-sizing:border-box}
  body{width:1200px;height:630px;background:${C.ground};color:${C.ink};font-family:'Archivo',sans-serif;overflow:hidden}
  .wrap{display:flex;height:100%}
  .left{flex:1;padding:56px 44px 50px 64px;display:flex;flex-direction:column;justify-content:space-between}
  .brand{display:flex;align-items:center;gap:14px}
  .brand span{font-family:'Fraunces',serif;font-size:25px;font-weight:500;letter-spacing:.24em;text-transform:uppercase}
  .eyebrow{font-family:'Plex',monospace;font-size:14px;font-weight:500;letter-spacing:.18em;text-transform:uppercase;color:${C.luminDeep};display:flex;align-items:center;gap:14px}
  .eyebrow::before{content:'';width:42px;height:1px;background:${C.luminDeep}}
  h1{font-family:'Fraunces',serif;font-size:60px;font-weight:500;line-height:1.04;letter-spacing:-.022em;max-width:14ch;margin-top:19px}
  h1 em{font-style:normal;color:${C.lumin}}
  .foot{font-family:'Plex',monospace;font-size:14px;letter-spacing:.05em;color:${C.ink4}}
  .foot b{color:${C.ink3};font-weight:500}
  .right{width:${plotW}px;position:relative;border-left:1px solid ${C.line}}
  .grain{position:absolute;inset:0;opacity:.05;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")}
  </style></head><body>
  <div class="wrap">
    <div class="left">
      <div class="brand">${markSvg({ size: 30 })}<span>Mycelia</span></div>
      <div>
        <div class="eyebrow">An instrument for the ground</div>
        <h1>Read what the soil is doing beneath <em>any point on Earth</em></h1>
      </div>
      <div class="foot"><b>Open-Meteo</b> · <b>GBIF</b> · <b>USGS</b> — public data, no API keys</div>
    </div>
    <div class="right">
      <svg width="${plotW}" height="${plotH}" viewBox="0 0 ${plotW} ${plotH}">
        <g transform="translate(${gutter} 0)">
          ${bands.map((b) => `<rect x="0" y="${b.y.toFixed(1)}" width="${plotW - gutter}" height="${b.h.toFixed(1)}" fill="${b.fill}" opacity="${b.opacity.toFixed(2)}"/>`).join('')}
          ${bands.map((b) => `<line x1="0" x2="${plotW - gutter}" y1="${(b.y + b.h).toFixed(1)}" y2="${(b.y + b.h).toFixed(1)}" stroke="${C.lineStrong}" stroke-width="1"/>`).join('')}
          <g transform="translate(0 14)">
            ${threads.map((t) => `<path d="${t.d}" fill="none" stroke="${C.lumin}" stroke-width="${t.w}" stroke-opacity="${t.o.toFixed(2)}" stroke-linecap="round"/>`).join('')}
          </g>
        </g>
        <line x1="${gutter - 0.5}" x2="${gutter - 0.5}" y1="0" y2="${plotH}" stroke="${C.lineStrong}" stroke-width="1"/>
        ${bands.map((b) => `
          <line x1="${gutter - 6}" x2="${gutter - 0.5}" y1="${b.y.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${C.lineStrong}" stroke-width="1"/>
          <text x="${gutter - 11}" y="${(b.y + Math.min(b.h / 2, 26) + 4).toFixed(1)}" text-anchor="end" fill="${C.ink4}" font-family="Plex, monospace" font-size="11.5" letter-spacing="0.4">${b.label} cm</text>`).join('')}
      </svg>
      <div class="grain"></div>
    </div>
  </div>
  </body></html>`;
}

function iconHtml(size) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{margin:0;padding:0}
  body{width:${size}px;height:${size}px;background:${C.ground1};display:flex;align-items:center;justify-content:center}
  </style></head><body>${markSvg({ size: Math.round(size * 0.62) })}</body></html>`;
}

async function main() {
  let chromium;
  try {
    ({ chromium } = await import('playwright-core'));
  } catch {
    console.error('playwright-core is not installed. Run: npm i -D playwright-core');
    process.exitCode = 1;
    return;
  }

  const executablePath =
    process.env.CHROMIUM_PATH ??
    ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find((p) =>
      existsSync(p),
    );

  await mkdir(PUBLIC, { recursive: true });
  await mkdir(TEMP, { recursive: true });

  // --- Vector assets: no browser required -------------------------------
  await writeFile(path.join(PUBLIC, 'favicon.svg'), markSvg({ size: 32, padding: 3, background: C.ground1 }), 'utf8');

  await writeFile(
    path.join(PUBLIC, 'site.webmanifest'),
    JSON.stringify(
      {
        name: 'Mycelia',
        short_name: 'Mycelia',
        description: 'Read the ground beneath any point on Earth.',
        start_url: '/',
        display: 'standalone',
        background_color: C.ground,
        theme_color: C.ground,
        icons: [
          { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      null,
      2,
    ),
    'utf8',
  );

  await writeFile(
    path.join(PUBLIC, 'robots.txt'),
    'User-agent: *\nAllow: /\n',
    'utf8',
  );

  if (!executablePath) {
    console.warn('No Chromium binary found — SVG and manifest written, PNGs skipped.');
    console.warn('Set CHROMIUM_PATH, or run: npx playwright install chromium');
    await rm(TEMP, { recursive: true, force: true });
    return;
  }

  // Copy the exact fonts the app ships so the image matches the site.
  const fonts = {
    'fraunces.woff2': '@fontsource-variable/fraunces/files/fraunces-latin-wght-normal.woff2',
    'archivo.woff2': '@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2',
    'plex.woff2': '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2',
  };
  for (const [name, source] of Object.entries(fonts)) {
    const from = path.join(ROOT, 'node_modules', source);
    if (!existsSync(from)) {
      console.error(`Missing font ${source}. Run npm install first.`);
      process.exitCode = 1;
      return;
    }
    await copyFile(from, path.join(TEMP, name));
  }

  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox', '--font-render-hinting=none'] });

  const shoot = async (html, { width, height, out, scale = 1 }) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
    const file = path.join(TEMP, `page-${path.basename(out, '.png')}.html`);
    await writeFile(file, html, 'utf8');
    await page.goto(`file://${file}`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(PUBLIC, out), type: 'png' });
    await page.close();
    console.log(`  wrote public/${out}  ${width * scale}×${height * scale}`);
  };

  await shoot(ogHtml(), { width: 1200, height: 630, out: 'og.png' });
  await shoot(iconHtml(180), { width: 180, height: 180, out: 'apple-touch-icon.png' });
  await shoot(iconHtml(192), { width: 192, height: 192, out: 'icon-192.png' });
  await shoot(iconHtml(512), { width: 512, height: 512, out: 'icon-512.png' });

  await browser.close();
  await rm(TEMP, { recursive: true, force: true });
  console.log('Assets built.');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
