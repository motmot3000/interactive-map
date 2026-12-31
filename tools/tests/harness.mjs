// Small end-to-end test harness: serves the site, drives the Google Chrome installed on the machine, reports.
// Playwright gives real mouse and touch events; there is no test framework to learn.
import { chromium } from 'playwright-core';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const WORKERS = 4;

export const DESKTOP = { viewport: { width: 1440, height: 900 } };
export const LAPTOP = { viewport: { width: 1366, height: 768 } };
export const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

/* ---------------------------------------------------------------- Tests */
const tests = [];

/**
 * Registers a test. It fails when `run` throws, or when the page logs an error.
 * @param {string} name
 * @param {(page: import('playwright-core').Page) => Promise<void>} run
 * @param {object} [device] DESKTOP by default; any Playwright context option
 */
export function test(name, run, device = DESKTOP) {
  tests.push({ name, run, device });
}

export function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export function assertEqual(actual, expected, what) {
  const [a, b] = [actual, expected].map((value) => JSON.stringify(value));
  assert(a === b, `${what}: expected ${b}, got ${a}`);
}

/* ---------------------------------------------------------------- What a visitor does */
let base = '';
export const url = (page) => `${base}/${page}`;

/** Waits until the map no longer moves. */
export async function settle(page) {
  await page.waitForFunction(() => {
    const { map } = window.Atlas.app;
    return !map.camera.motion && !map.dirty;
  }, null, { timeout: 8000 });
}

export async function openMap(page, map, hash = '') {
  await page.goto(url(`maps/${map}/index.html${hash}`));
  await page.waitForFunction(() => window.Atlas?.app);
  await settle(page);
}

/** Place of a region on the screen. */
export const pointOf = (page, code) => page.evaluate((c) => {
  const { map } = window.Atlas.app;
  const point = map.screenPointOf(c);
  const box = map.root.getBoundingClientRect();
  return { x: box.left + point.x, y: box.top + point.y };
}, code);

/** Clicks a region, or taps it on a touch screen. */
export async function pressRegion(page, code) {
  await settle(page);
  const { x, y } = await pointOf(page, code);
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

const middleOf = async (page, selector) => {
  const element = page.locator(selector);
  await element.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await element.boundingBox();
  return [x + width / 2, y + height / 2];
};

/** Clicks where an element is, as a hand would, even if something transparent lies over it. */
export const clickAt = async (page, selector) => page.mouse.click(...await middleOf(page, selector));

/** Presses a button from inside the page, at once: for the tests that do not look at how one presses it. */
export const press = (page, selector) => page.evaluate((s) => document.querySelector(s).click(), selector);

/** Two quick clicks at the same place: the second one falls on whatever the first has put there. */
export const doubleClickAt = async (page, selector) => page.mouse.dblclick(...await middleOf(page, selector), { delay: 30 });

/** The Back button. During a game the app comes back at once: page.goBack() would wait for a page that never loads. */
export const back = (page) => page.evaluate(() => { setTimeout(() => window.history.back()); });

/** What the app tells screen readers, once it has been said. */
export async function announced(page) {
  await page.waitForTimeout(60);
  return page.textContent('.live');
}

/** Title of the open card, or null when the list is shown. */
export const cardTitle = (page) => page.evaluate(() => document.querySelector('.card h2')?.textContent ?? null);

/** Opens the quiz and starts a game; `queue` replaces the questions drawn at random. */
export async function startQuiz(page, { type, length, queue } = {}) {
  await page.click('button[data-mode="quiz"]');
  if (type) await page.click(`[data-type="${type}"]`);
  if (length) await page.click(`[data-length="${length}"]`);
  if (queue) {
    await page.evaluate((codes) => {
      const { utils } = window.Atlas;
      const { shuffle } = utils;
      utils.shuffle = () => {
        utils.shuffle = shuffle; // this game only
        return [...codes];
      };
    }, queue);
  }
  await page.click('[data-act="start"]');
  await settle(page);
}

/** What the game knows, in a form that can leave the page. */
export const gameState = (page) => page.evaluate(() => {
  const { status, game } = window.Atlas.app.quiz;
  if (!game) return { status };
  const { index, queue, tries, phase, results, clock } = game;
  return {
    status, index, tries, phase,
    length: queue.length,
    target: queue[index],
    results: Object.fromEntries(results),
    elapsed: clock.elapsed,
  };
});

/** Finds the region asked and waits for the next question, or for the report. */
export async function answerRight(page) {
  const { target, index } = await gameState(page);
  await pressRegion(page, target);
  await page.waitForFunction((i) => {
    const { status, game } = window.Atlas.app.quiz;
    return status !== 'play' || game.index > i;
  }, index);
}

/* ---------------------------------------------------------------- Run */
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
};

function serve() {
  const server = http.createServer(async (request, response) => {
    let file = path.join(root, decodeURIComponent(new URL(request.url, 'http://localhost').pathname));
    if (file.endsWith('/')) file += 'index.html';
    try {
      const body = await readFile(file);
      response.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(body);
    } catch {
      response.writeHead(404).end('not found');
    }
  });
  return new Promise((resolve) => { server.listen(0, '127.0.0.1', () => resolve(server)); });
}

/** People look before they press again. The app takes two presses at the same place within 400 ms for a double click. */
function pressCalmly(page) {
  const { click } = page;
  let last = 0;
  page.click = async (...args) => {
    await page.waitForTimeout(Math.max(0, last + 450 - Date.now()));
    await click.apply(page, args);
    last = Date.now();
  };
}

/** What went wrong, and the line of the test where it did. */
function describeFailure({ message, stack = '' }) {
  const line = stack.split('\n').find((frame) => frame.includes('/specs/'));
  return [...message.split('\n').slice(0, 10), line?.trim()].filter(Boolean).join('\n       ');
}

async function runTest(browser, { name, run, device }) {
  const context = await browser.newContext({ reducedMotion: 'no-preference', ...device });
  const page = await context.newPage();
  pressCalmly(page);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack || String(error)));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const start = Date.now();
  let failure = null;
  try {
    await run(page);
    await page.waitForTimeout(50); // the last errors take a moment to come out of the page
    assert(!errors.length, `errors in the console: ${errors.join(' | ')}`);
  } catch (error) {
    failure = describeFailure(error);
  }
  await context.close();
  return { name, failure, time: Date.now() - start };
}

/** Runs the registered tests whose name contains `filter`; returns the number of failures. */
export async function runAll(filter = '') {
  const selected = tests.filter(({ name }) => name.toLowerCase().includes(filter.toLowerCase()));
  const server = await serve();
  base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });

  const results = new Array(selected.length);
  let next = 0;
  await Promise.all(Array.from({ length: WORKERS }, async () => {
    while (next < selected.length) {
      const i = next;
      next += 1;
      results[i] = await runTest(browser, selected[i]);
    }
  }));
  await browser.close();
  server.close();

  for (const { name, failure, time } of results) {
    console.log(`${failure ? 'FAIL' : 'ok  '} ${name} (${time} ms)${failure ? `\n       ${failure}` : ''}`);
  }
  const failed = results.filter(({ failure }) => failure).length;
  console.log(`\n${results.length - failed}/${results.length} tests passed`);
  return failed;
}
