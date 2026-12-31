// Phone: touch, bottom sheet, small countries.
import {
  test, assert, assertEqual, back, openMap, settle, pointOf, pressRegion, startQuiz, gameState, answerRight, cardTitle,
  PHONE,
} from '../harness.mjs';

const KEYBOARD_HEIGHT = 330; // px covered by a phone keyboard

const sheetTop = (page) => page.evaluate(() => Math.round(document.querySelector('.sheet').getBoundingClientRect().top));
const sheetSize = (page) => page.evaluate(() => window.Atlas.app.sheet.size);

/** Spreads two fingers around a point, from `from` to `to` pixels apart. */
async function pinch(page, { x, y }, from, to) {
  const client = await page.context().newCDPSession(page);
  const fingers = (gap) => [{ x: x - gap / 2, y, id: 1 }, { x: x + gap / 2, y, id: 2 }];
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(from) });
  for (let i = 1; i <= 8; i += 1) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(from + (to - from) * i / 8) });
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Pulls the handle of the sheet with one finger. */
async function pullHandle(page, distance, { steps = 12, pause = 16 } = {}) {
  const client = await page.context().newCDPSession(page);
  const y = await sheetTop(page) + 15;
  const touch = (type, points) => client.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  await touch('touchStart', [{ x: 195, y }]);
  for (let i = 1; i <= steps; i += 1) {
    await touch('touchMove', [{ x: 195, y: y - distance * i / steps }]);
    await page.waitForTimeout(pause);
  }
  await page.waitForTimeout(pause * 4); // the finger stops before lifting: not a throw
  await touch('touchMove', [{ x: 195, y: y - distance }]);
  await touch('touchEnd', []);
  await page.waitForTimeout(400);
}

test('Phone: the card opens in the sheet at the bottom, with its four main facts', async (page) => {
  await openMap(page, 'france');
  await pressRegion(page, '33');
  assertEqual(await cardTitle(page), 'Gironde', 'card');
  const facts = await page.evaluate(() => [...document.querySelectorAll('.facts dt')]
    .filter((el) => el.getBoundingClientRect().bottom < window.innerHeight).map((el) => el.textContent));
  assert(facts.length >= 4, `facts visible without scrolling: ${facts}`);
  assert(await sheetTop(page) > 300, 'the sheet covers the map');
}, PHONE);

test('Phone: two fingers zoom around their middle, and are not taken for a tap', async (page) => {
  await openMap(page, 'europe');
  const middle = await pointOf(page, 'FR');
  const before = await page.evaluate(() => window.Atlas.app.map.camera.scale);
  await pinch(page, middle, 60, 180);
  await settle(page);
  const after = await pointOf(page, 'FR');
  const zoomed = await page.evaluate(() => window.Atlas.app.map.camera.scale);
  assert(Math.abs(zoomed / before - 3) < 0.05, `zoom: x${(zoomed / before).toFixed(2)} instead of x3`);
  assert(Math.hypot(after.x - middle.x, after.y - middle.y) < 3, 'the place between the fingers has moved');
  assertEqual(await cardTitle(page), null, 'card');
}, PHONE);

test('Phone: a palm that touches the screen does not interrupt two fingers', async (page) => {
  await openMap(page, 'europe');
  const zooms = await page.evaluate(() => {
    const { map } = window.Atlas.app;
    const box = map.root.getBoundingClientRect();
    const middle = map.screenPointOf('FR');
    const send = (type, pointerId, dx, dy = 0) => document.getElementById('r-FR').dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId, pointerType: 'touch', buttons: type === 'pointerup' ? 0 : 1,
      clientX: box.left + middle.x + dx, clientY: box.top + middle.y + dy,
    }));
    const start = map.camera.scale;
    send('pointerdown', 1, -30);
    send('pointerdown', 2, 30);
    send('pointerdown', 3, 0, 80);
    send('pointerup', 3, 0, 80);
    send('pointermove', 1, -60);
    send('pointermove', 2, 60);
    const zoomed = map.camera.scale / start;
    send('pointercancel', 1, -60);
    const before = map.camera.x;
    send('pointermove', 2, 80); // the finger that is left moves the map
    const moved = map.camera.x - before;
    send('pointerup', 2, 80);
    return [Math.round(zoomed * 100) / 100, Math.round(moved), map.gestures.pointers.size];
  });
  assertEqual(zooms, [2, 20, 0], 'zoom, movement and fingers left');
}, PHONE);

test('Phone: a double tap on "Suivant" does not skip a question', async (page) => {
  await openMap(page, 'europe');
  await startQuiz(page, { queue: ['FR', 'ES', 'IT'] });
  await page.tap('[data-act="skip"]');
  await page.waitForTimeout(500);
  const box = await page.locator('[data-act="next"]').boundingBox();
  for (let i = 0; i < 2; i += 1) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  const { index, phase } = await gameState(page);
  assertEqual([index, phase], [1, 'question'], 'question on screen');
}, PHONE);

test('Phone: the last results can be brought above the keyboard', async (page) => {
  await openMap(page, 'europe');
  await page.tap('.search input');
  // No keyboard here: the browser is told that one has just opened.
  const bottom = await page.evaluate((keyboard) => {
    Object.defineProperty(window.visualViewport, 'height', { value: window.innerHeight - keyboard });
    window.visualViewport.dispatchEvent(new Event('resize'));
    const rows = document.querySelectorAll('.index__item');
    const last = rows[rows.length - 1];
    last.scrollIntoView({ block: 'end' });
    return last.getBoundingClientRect().bottom;
  }, KEYBOARD_HEIGHT);
  const { height } = page.viewportSize();
  assert(bottom <= height - KEYBOARD_HEIGHT, `last result at ${bottom} px, under the keyboard`);
}, PHONE);

test('Phone: the search moves above the keyboard', async (page) => {
  await openMap(page, 'europe');
  await page.tap('.search input');
  await page.keyboard.type('po');
  const readable = await page.evaluate((keyboard) => [...document.querySelectorAll('.index__item')]
    .filter((row) => row.getBoundingClientRect().bottom <= window.innerHeight - keyboard).length, KEYBOARD_HEIGHT);
  assert(readable >= 3, `results readable above the keyboard: ${readable}`);
  await page.tap('.index__item[data-code="PL"]');
  await page.waitForTimeout(400);
  assertEqual([await cardTitle(page), await sheetSize(page)], ['Pologne', 'half'], 'card and sheet after the choice');
  const { y } = await pointOf(page, 'PL');
  assert(y < await sheetTop(page), 'the country is hidden by the sheet');
}, PHONE);

test('Phone: a search left empty gives its place back to the map, the results stay', async (page) => {
  await openMap(page, 'europe');
  const leaveField = async () => {
    await page.tap('.index__hint, .index__meta >> visible=true');
    await page.waitForTimeout(700);
  };
  await page.tap('.search input');
  assertEqual(await sheetSize(page), 'full', 'size during the search');
  await leaveField();
  assertEqual(await sheetSize(page), 'half', 'size after a search left empty');

  await page.tap('.search input');
  await page.tap('.index__item[data-code="AT"]'); // the row must not slide from under the finger
  assertEqual(await cardTitle(page), 'Autriche', 'card');
  await page.tap('[data-act="back"]');

  await page.tap('.search input');
  await page.keyboard.type('po');
  await leaveField();
  assertEqual(await sheetSize(page), 'full', 'size with results to read');
}, PHONE);

test('Phone: the sheet follows the finger, and its handle folds it', async (page) => {
  await openMap(page, 'europe');
  const half = await sheetTop(page);
  await pullHandle(page, 330);
  assertEqual(await sheetSize(page), 'full', 'size after pulling up');
  assert(await sheetTop(page) < 80, 'the sheet does not reach the top');
  await pullHandle(page, -600);
  assertEqual(await sheetSize(page), 'peek', 'size after pulling down');
  assertEqual(await page.getAttribute('.sheet__handle', 'aria-expanded'), 'false', 'state given to screen readers');
  await pressRegion(page, 'FR'); // choosing a region opens the sheet again
  await page.waitForTimeout(400);
  assertEqual([await sheetSize(page), await sheetTop(page)], ['half', half], 'sheet after choosing a region');
  assertEqual(await page.getAttribute('.sheet__handle', 'aria-expanded'), 'true', 'state given to screen readers');
  await page.tap('.sheet__handle');
  await page.waitForTimeout(400);
  assertEqual(await sheetSize(page), 'peek', 'size after a tap on the handle');
}, PHONE);

test('Phone: the report opens at its normal height, even if the sheet was folded before the game', async (page) => {
  await openMap(page, 'europe', '#quiz');
  await page.tap('.sheet__handle');
  await page.waitForTimeout(400);
  await startQuiz(page, { queue: ['FR'] });
  await answerRight(page);
  await page.waitForTimeout(500);
  assertEqual(await sheetSize(page), 'half', 'size of the sheet');
  assert(await page.locator('.report__score').isVisible(), 'the score is hidden');
}, PHONE);

test('Phone: a country crowded by round markers can be found', async (page) => {
  // San Marino and the Vatican cover the middle of Italy, Liechtenstein that of Switzerland, Luxembourg that of Belgium.
  for (const code of ['IT', 'CH', 'BE', 'SM', 'LI', 'LU']) {
    await openMap(page, 'europe');
    await startQuiz(page, { queue: [code, 'FI'] });
    await pressRegion(page, code);
    assertEqual((await gameState(page)).results, { [code]: 'hit' }, `answer for ${code}`);
    await page.goto('about:blank');
  }
}, PHONE);

test('Phone: a finger that lands beside an island still finds it', async (page) => {
  await openMap(page, 'europe');
  await startQuiz(page, { queue: ['CY', 'FI'] });
  const beside = await page.evaluate(() => {
    const box = document.getElementById('r-CY').getBoundingClientRect();
    for (let y = box.bottom; y < box.bottom + 11; y += 1) {
      if (document.elementFromPoint(box.left + box.width / 2, y).matches('.map-sea')) return { x: box.left + box.width / 2, y: y + 4 };
    }
    return null;
  });
  await page.touchscreen.tap(beside.x, beside.y);
  assertEqual((await gameState(page)).results, { CY: 'hit' }, 'answer');
}, PHONE);

test('Phone: the longest name and the score fit in the quiz bar', async (page) => {
  await openMap(page, 'france');
  await startQuiz(page, { queue: ['04', '33'] });
  await pressRegion(page, '04');
  const bar = await page.evaluate(() => {
    const name = document.querySelector('.hud__target');
    const score = document.querySelector('.hud__stat--score');
    return { name: name.textContent, cut: name.scrollWidth > name.clientWidth + 1, score: score.offsetWidth > 0 };
  });
  assertEqual(bar, { name: 'Alpes-de-Haute-Provence', cut: false, score: true }, 'bar after a right answer');
}, PHONE);

test('Phone: the Back gesture does not end a game', async (page) => {
  await openMap(page, 'europe');
  await startQuiz(page, { queue: ['FR', 'ES', 'PL'] });
  await answerRight(page);
  await back(page);
  await page.waitForSelector('[data-act="resume"]');
  await pressRegion(page, 'DE'); // a press on the map goes back to the game, and is not an answer
  const { status, index, tries } = await gameState(page);
  assertEqual([status, index, tries], ['play', 1, 0], 'game');
  await settle(page);
}, PHONE);
