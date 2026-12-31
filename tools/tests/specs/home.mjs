// Home page, and consistency of the data of each map.
import { test, assert, assertEqual, clickAt, openMap, url } from '../harness.mjs';

const MAPS = [['europe', 47], ['suisse', 26], ['france', 96]];

test('Home: welcome message, then the maps', async (page) => {
  await page.goto(url('index.html'));
  assertEqual((await page.textContent('h1')).trim(), 'Cartes interactives', 'title');
  assert((await page.textContent('#welcome-title')).includes('Bienvenue'), 'no welcome message');
  // Decision of 2026-11-25: only the message and its description, nothing to play or to press before the maps.
  assertEqual(await page.locator('.welcome svg, .welcome a, .welcome button').count(), 0, 'extra elements in the welcome');
  assertEqual(await page.locator('.plate__open').count(), 3, 'maps');
  const missing = await page.evaluate(async () => {
    const files = [...document.querySelectorAll('.plate__open')].map((a) => a.href)
      .concat([...document.images].map((img) => img.src));
    const statuses = await Promise.all(files.map(async (file) => [file, (await fetch(file)).status]));
    return statuses.filter(([, status]) => status !== 200).map(([file]) => file);
  });
  assertEqual(missing, [], 'missing files');
  const names = (await page.locator('.plate__open').allTextContents()).map((text) => text.trim());
  assertEqual(names, ["Ouvrir la carte de l'Europe", 'Ouvrir la carte de la Suisse', 'Ouvrir la carte de la France'], 'links read aloud');
});

test('Home: the whole card opens its map', async (page) => {
  for (const map of ['europe', 'suisse', 'france']) {
    await page.goto(url('index.html'));
    await clickAt(page, `#plate-${map}`); // the title, not the button
    await page.waitForURL(`**/maps/${map}/index.html`);
  }
});

test('Home: the best quiz of a map shows its stars', async (page) => {
  await page.goto(url('index.html'));
  assert(!(await page.isVisible('[data-record="suisse"]')), 'a record is shown before any game');
  await page.evaluate(() => {
    localStorage.setItem('cartes:record:suisse:canton:10:1', JSON.stringify({ hits: 5, total: 10, time: 9000 }));
    localStorage.setItem('cartes:record:suisse:drapeau:20:1', JSON.stringify({ hits: 17, total: 20, time: 9000 }));
  });
  await page.reload();
  assertEqual(await page.locator('[data-record="suisse"] .is-on').count(), 2, 'stars of the best game');
  assert(!(await page.isVisible('[data-record="france"]')), 'the record of another map is shown');
});

// Browsers keep scripts for days: a page must never run with those of an older version (see .github/CONTRIBUTING.md).
test('Pages: every script and stylesheet carries the same version number', async (page) => {
  const versions = new Set();
  for (const path of ['index.html', ...MAPS.map(([map]) => `maps/${map}/index.html`)]) {
    await page.goto(url(path));
    const files = await page.evaluate(() => [...document.querySelectorAll('script[src], link[rel="stylesheet"]')]
      .map((el) => el.getAttribute('src') || el.getAttribute('href')));
    files.forEach((file) => versions.add(file.split('?v=')[1] || `none: ${file}`));
  }
  assertEqual(versions.size, 1, `versions found (${[...versions].join(', ')})`);
});

for (const [map, count] of MAPS) {
  test(`Data: ${map} has ${count} complete regions`, async (page) => {
    await openMap(page, map);
    const report = await page.evaluate(async () => {
      const { regions, flags, facts } = window.ATLAS_MAP;
      const drawn = [...document.querySelectorAll('.map-svg .region')].map((el) => el.dataset.code);
      const withFlag = Object.keys(regions).filter((code) => regions[code].flag);
      const statuses = await Promise.all(withFlag.map(async (code) => (await fetch(flags + regions[code].flag)).status));
      return {
        drawn: drawn.length,
        withoutShape: Object.keys(regions).filter((code) => !drawn.includes(code)),
        withoutCard: drawn.filter((code) => !regions[code]),
        withoutFlagFile: withFlag.filter((code, i) => statuses[i] !== 200),
        // Every fact shown on the card, except the year of entry of the countries that are not in the European Union
        incomplete: Object.keys(regions).filter((code) => ['name', ...facts.map(({ key }) => key)]
          .some((key) => key !== 'eu' && !regions[code][key])),
      };
    });
    assertEqual(report, { drawn: count, withoutShape: [], withoutCard: [], withoutFlagFile: [], incomplete: [] }, 'regions');
  });

  test(`Data: the neighbours of ${map} and the names on the map are right`, async (page) => {
    await openMap(page, map);
    const report = await page.evaluate(() => {
      const { regions, notes } = window.Atlas.app.map;
      const around = new Set([...document.querySelectorAll('.map-svg .ctx')].map((el) => el.dataset.name));
      const problems = [];
      regions.forEach(({ code, neighbors, neighborsOutside }) => {
        neighbors.filter((other) => !regions.get(other)?.neighbors.includes(code)).forEach((other) => problems.push(`${code} -> ${other}`));
        neighborsOutside.filter((name) => !around.has(name)).forEach((name) => problems.push(`${code} -> ${name}, not drawn`));
      });
      const names = [...around, ...notes.map(({ text }) => text)];
      return { problems, encoded: names.filter((name) => /&#?\w+;/.test(name)) };
    });
    assertEqual(report, { problems: [], encoded: [] }, 'neighbours, and names such as "Mer d&apos;Irlande"');
  });
}
