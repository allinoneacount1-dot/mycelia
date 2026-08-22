/**
 * QA harness.
 *
 * Boots the built app, intercepts every upstream call with the fixtures in
 * ./fixtures.mjs, then walks each route at five viewports capturing
 * screenshots, console output, failed requests, layout-shift and an axe-core
 * accessibility audit.
 *
 * Interception is deliberate rather than a workaround: it makes the states that
 * matter reachable on demand — an empty archive, a rate-limited source, a soil
 * column with missing bands — which is exactly what cannot be arranged against
 * a live API.
 *
 *   node scripts/qa/run.mjs            all viewports, all routes
 *   node scripts/qa/run.mjs --quick    laptop only
 */

import { mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import * as fixtures from './fixtures.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, '.qa');
const PORT = 8799;
const BASE = `http://127.0.0.1:${PORT}`;
const QUICK = process.argv.includes('--quick');

const EXECUTABLE =
  process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';

const VIEWPORTS = QUICK
  ? [{ name: 'laptop', width: 1280, height: 860 }]
  : [
      { name: 'mobile', width: 375, height: 812 },
      { name: 'mobile-lg', width: 430, height: 932 },
      { name: 'tablet', width: 768, height: 1024 },
      { name: 'laptop', width: 1280, height: 860 },
      { name: 'desktop', width: 1680, height: 1050 },
      { name: 'ultrawide', width: 2560, height: 1160 },
    ];

const ROUTES = [
  { name: 'descent', path: '/?lat=51.4&lon=-0.3&name=Kew&region=London' },
  { name: 'record', path: '/record?lat=51.4&lon=-0.3&name=Kew' },
  { name: 'deep', path: '/deep?lat=51.4&lon=-0.3&name=Kew' },
  { name: 'method', path: '/method?lat=51.4&lon=-0.3&name=Kew' },
  { name: 'notfound', path: '/nowhere' },
];

/** Scenario switches consumed by the request router below. */
const scenario = { openMeteo: 'nominal', gbifEmpty: false, usgsEmpty: false, fail: null };

async function installRoutes(context) {
  const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

  await context.route('**://api.open-meteo.com/**', async (route) => {
    if (scenario.fail === 'open-meteo') return route.abort('failed');
    if (scenario.fail === 'rate-limit') {
      return route.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' });
    }
    await route.fulfill(json(fixtures.openMeteoForecast({ variant: scenario.openMeteo })));
  });

  await context.route('**://geocoding-api.open-meteo.com/**', async (route) => {
    const q = new URL(route.request().url()).searchParams.get('name') ?? '';
    await route.fulfill(json(fixtures.openMeteoGeocoding(q)));
  });

  await context.route('**://api.gbif.org/**', async (route) => {
    if (scenario.fail === 'gbif') return route.abort('failed');
    const params = new URL(route.request().url()).searchParams;
    await route.fulfill(
      json(
        fixtures.gbifOccurrences({
          offset: Number(params.get('offset') ?? 0),
          limit: Number(params.get('limit') ?? 24),
          empty: scenario.gbifEmpty,
        }),
      ),
    );
  });

  await context.route('**://earthquake.usgs.gov/**', async (route) => {
    if (scenario.fail === 'usgs') return route.abort('failed');
    await route.fulfill(json(fixtures.usgsEvents({ empty: scenario.usgsEmpty })));
  });

  // Publisher-hosted photographs are deliberately unreachable in fixtures.
  await context.route('**://qa.invalid/**', (route) => route.abort('failed'));
}

const findings = { console: [], requests: [], a11y: [], layout: [], metrics: [] };

function watch(page, label) {
  page.on('console', (message) => {
    const type = message.type();
    if (type !== 'error' && type !== 'warning') return;
    const text = message.text();
    // React Router emits future-flag advisories; they are not defects.
    if (/React Router Future Flag/i.test(text)) return;
    // Fixture photographs point at an unreachable host on purpose, to exercise
    // the broken-image handler. Their failures are the test, not a defect.
    if (/qa\.invalid/.test(text) || /Failed to load resource: net::ERR_FAILED/.test(text)) return;
    // The rate-limit and transport-failure scenarios provoke these on purpose.
    if (label.startsWith('state-') && /Failed to load resource/.test(text)) return;
    findings.console.push({ label, type, text: text.slice(0, 400) });
  });
  page.on('pageerror', (error) => findings.console.push({ label, type: 'pageerror', text: String(error).slice(0, 400) }));
  page.on('requestfailed', (request) => {
    const url = request.url();
    if (url.includes('qa.invalid')) return; // intentional
    if (label.startsWith('state-')) return; // provoked by the scenario itself
    findings.requests.push({ label, url: url.slice(0, 160), error: request.failure()?.errorText });
  });
}

async function audit(page, label) {
  const axe = await readFile(path.join(ROOT, 'node_modules/axe-core/axe.min.js'), 'utf8');
  await page.evaluate(axe);
  const result = await page.evaluate(async () => {
    // @ts-ignore — axe is injected above
    return await window.axe.run(document, {
      resultTypes: ['violations'],
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
    });
  });
  for (const violation of result.violations) {
    findings.a11y.push({
      label,
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)),
    });
  }
}

async function checkOverflow(page, label, viewportWidth) {
  const problems = await page.evaluate((vw) => {
    const out = [];
    const docWidth = document.documentElement.scrollWidth;
    if (docWidth > vw + 1) out.push({ what: 'document', width: docWidth });
    for (const el of document.querySelectorAll('body *')) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.right > vw + 2 || rect.left < -2) {
        const style = getComputedStyle(el);
        // Elements that scroll internally are meant to exceed the viewport.
        if (style.overflowX === 'auto' || style.overflowX === 'scroll') continue;
        if (el.closest('[style*="overflow"], .overflow-x-auto')) continue;
        out.push({
          what: `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`,
          left: Math.round(rect.left),
          right: Math.round(rect.right),
        });
      }
      if (out.length > 6) break;
    }
    return out;
  }, viewportWidth);
  for (const problem of problems) findings.layout.push({ label, ...problem });
}

async function measure(page, label) {
  const metrics = await page.evaluate(
    () =>
      new Promise((resolve) => {
        let cls = 0;
        let lcp = 0;
        let lcpElement = 'unknown';
        const shifts = [];
        try {
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (entry.hadRecentInput) continue;
              cls += entry.value;
              for (const source of entry.sources ?? []) {
                const node = source.node;
                shifts.push({
                  value: Math.round(entry.value * 1000) / 1000,
                  node: node ? `${node.tagName?.toLowerCase?.() ?? '?'}.${String(node.className ?? '').slice(0, 70)}` : 'unknown',
                });
              }
            }
          }).observe({ type: 'layout-shift', buffered: true });
          new PerformanceObserver((list) => {
            const entries = list.getEntries();
            const last = entries[entries.length - 1];
            lcp = last?.startTime ?? 0;
            const el = last?.element;
            lcpElement = el ? `${el.tagName.toLowerCase()}.${String(el.className ?? '').slice(0, 60)}` : 'unknown';
          }).observe({ type: 'largest-contentful-paint', buffered: true });
        } catch {
          /* unsupported */
        }
        setTimeout(() => {
          const nav = performance.getEntriesByType('navigation')[0];
          resolve({
            shifts: shifts.sort((a, b) => b.value - a.value).slice(0, 5),
            cls: Math.round(cls * 1000) / 1000,
            lcp: Math.round(lcp),
            lcpElement,
            domContentLoaded: Math.round(nav?.domContentLoadedEventEnd ?? 0),
            transferKb: Math.round(
              performance.getEntriesByType('resource').reduce((total, r) => total + (r.transferSize || 0), 0) / 1024,
            ),
          });
        }, 1200);
      }),
  );
  findings.metrics.push({ label, ...metrics });
}

async function main() {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(path.join(OUT, 'shots'), { recursive: true });

  const server = spawn(process.execPath, [path.join(ROOT, 'server/index.mjs')], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore',
  });
  await new Promise((resolve) => setTimeout(resolve, 900));

  const browser = await chromium.launch({ executablePath: EXECUTABLE, args: ['--no-sandbox'] });

  try {
    for (const viewport of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: viewport.width <= 500 ? 2 : 1,
        isMobile: viewport.width <= 500,
        hasTouch: viewport.width <= 500,
        reducedMotion: 'reduce', // stable screenshots; motion is checked separately
      });
      await installRoutes(context);

      for (const route of ROUTES) {
        const label = `${viewport.name}/${route.name}`;
        const page = await context.newPage();
        watch(page, label);
        await page.goto(`${BASE}${route.path}`, { waitUntil: 'networkidle', timeout: 30_000 });
        await page.waitForTimeout(700);

        // Order matters: measure first. A full-page screenshot expands the
        // viewport, which pulls below-fold elements into view and pollutes LCP.
        if (viewport.name === 'laptop') await measure(page, label);
        await checkOverflow(page, label, viewport.width);
        if (viewport.name === 'laptop' || viewport.name === 'mobile') await audit(page, label);

        await page.screenshot({
          path: path.join(OUT, 'shots', `${viewport.name}--${route.name}.png`),
          fullPage: true,
        });
        await page.close();
      }
      await context.close();
    }

    // --- Non-nominal scenarios, laptop only -----------------------------
    if (!QUICK) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' });
      await installRoutes(context);

      const scenarios = [
        { name: 'state-error-soil', apply: () => { scenario.fail = 'open-meteo'; }, path: '/?lat=51.4&lon=-0.3&name=Kew' },
        { name: 'state-ratelimit', apply: () => { scenario.fail = 'rate-limit'; }, path: '/?lat=1.2&lon=2.3&name=Nowhere' },
        { name: 'state-empty-record', apply: () => { scenario.fail = null; scenario.gbifEmpty = true; }, path: '/record?lat=51.4&lon=-0.3&name=Kew' },
        { name: 'state-empty-deep', apply: () => { scenario.gbifEmpty = false; scenario.usgsEmpty = true; }, path: '/deep?lat=51.4&lon=-0.3&name=Kew' },
        { name: 'state-dry-column', apply: () => { scenario.usgsEmpty = false; scenario.openMeteo = 'dry'; }, path: '/?lat=25&lon=45&name=Desert' },
        { name: 'state-partial-column', apply: () => { scenario.openMeteo = 'partial'; }, path: '/?lat=68&lon=25&name=Partial' },
      ];

      for (const entry of scenarios) {
        entry.apply();
        const page = await context.newPage();
        watch(page, entry.name);
        await page.goto(`${BASE}${entry.path}`, { waitUntil: 'networkidle', timeout: 30_000 });
        await page.waitForTimeout(900);
        await page.screenshot({ path: path.join(OUT, 'shots', `${entry.name}.png`), fullPage: true });
        await page.close();
      }
      scenario.openMeteo = 'nominal';

      // --- Interaction: dialogs, keyboard, palette -----------------------
      const page = await context.newPage();
      watch(page, 'interaction');
      await page.goto(`${BASE}/?lat=51.4&lon=-0.3&name=Kew`, { waitUntil: 'networkidle' });

      await page.keyboard.press('Control+k');
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(OUT, 'shots', 'ui-command-palette.png') });
      const paletteOpen = await page.evaluate(() => Boolean(document.querySelector('dialog[open]')));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      const paletteClosed = await page.evaluate(() => !document.querySelector('dialog[open]'));

      await page.getByRole('button', { name: /Ground:/ }).click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(OUT, 'shots', 'ui-ground-picker.png') });
      await page.getByPlaceholder(/Kew, Kyoto/).fill('kew');
      await page.waitForTimeout(900);
      await page.screenshot({ path: path.join(OUT, 'shots', 'ui-ground-search.png') });
      const optionCount = await page.locator('[role="option"]').count();
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);

      // Focus visibility: tab through and confirm a ring is actually painted.
      const focusRing = await page.evaluate(() => {
        const el = document.querySelector('.btn');
        if (!(el instanceof HTMLElement)) return null;
        el.focus();
        return getComputedStyle(el).boxShadow;
      });

      findings.metrics.push({
        label: 'interaction',
        paletteOpen,
        paletteClosed,
        searchOptions: optionCount,
        focusRingPainted: Boolean(focusRing && focusRing !== 'none'),
      });

      await page.close();
      await context.close();
    }
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }

  await writeFile(path.join(OUT, 'findings.json'), JSON.stringify(findings, null, 2));

  const summarise = (name, list) => `${name}: ${list.length}`;
  console.log('\n=== QA SUMMARY ===');
  console.log(summarise('console errors/warnings', findings.console));
  console.log(summarise('failed requests', findings.requests));
  console.log(summarise('a11y violations', findings.a11y));
  console.log(summarise('overflow problems', findings.layout));
  console.log('\nmetrics:', JSON.stringify(findings.metrics, null, 1));
  if (findings.console.length) console.log('\nconsole:', JSON.stringify(findings.console.slice(0, 12), null, 1));
  if (findings.a11y.length) console.log('\na11y:', JSON.stringify(findings.a11y.slice(0, 12), null, 1));
  if (findings.layout.length) console.log('\noverflow:', JSON.stringify(findings.layout.slice(0, 12), null, 1));
  if (findings.requests.length) console.log('\nrequests:', JSON.stringify(findings.requests.slice(0, 8), null, 1));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
