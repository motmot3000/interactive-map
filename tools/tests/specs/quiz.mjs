// Quiz mode: settings, game, correction, leaving, report.
import {
  test, assert, assertEqual, openMap, settle, pressRegion, startQuiz, gameState, answerRight, cardTitle, url,
} from '../harness.mjs';

const prompt = async (page) => (await page.textContent('.hud__prompt')).replace(/\s+/g, ' ').trim();
const pins = (page) => page.evaluate(() => [...document.querySelectorAll('.map-pin')].map((el) => el.textContent.trim()));

/* ---------------------------------------------------------------- Game */
test('Quiz: a whole game, corrected on the map, then the mistakes again', async (page) => {
  await openMap(page, 'suisse');
  await startQuiz(page);
  assertEqual((await gameState(page)).length, 10, 'questions');
  await answerRight(page);

  const { target } = await gameState(page);
  const wrong = await page.evaluate((t) => Object.keys(window.ATLAS_MAP.regions).filter((code) => code !== t).slice(0, 3), target);
  for (const code of wrong) await pressRegion(page, code);
  assert(await page.evaluate((t) => document.getElementById(`r-${t}`).classList.contains('is-miss'), target), 'the answer is not shown');
  await page.click('[data-act="next"]');
  while ((await gameState(page)).status === 'play') await answerRight(page);

  await page.waitForSelector('.report');
  assertEqual(await page.textContent('.report__score strong'), '9', 'score');
  assertEqual(await page.locator('.region.is-miss').count(), 1, 'regions missed on the map');
  assertEqual(await page.textContent('.legend--counts li:last-child strong'), '1', 'regions missed in the legend');
  await page.click('[data-act="review"]');
  await settle(page);
  const review = await gameState(page);
  assertEqual([review.status, review.length, review.target], ['play', 1, target], 'review');
});

test('Quiz: the best game is kept in the browser', async (page) => {
  await openMap(page, 'france');
  await startQuiz(page, { type: 'numero' });
  while ((await gameState(page)).status === 'play') await answerRight(page);
  assertEqual((await page.textContent('.report__record')).trim(), 'Premier record', 'badge');
  await page.click('[data-act="settings"]');
  assert((await page.textContent('.record')).includes('10/10'), 'the settings do not show the record');
  // Records saved since 2026-11-25 use this key.
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('cartes:record:france:numero:10:1')));
  assertEqual([saved.hits, saved.total], [10, 10], 'record');
});

test('Quiz: tries left and score say what they count', async (page) => {
  await openMap(page, 'europe');
  await startQuiz(page, { queue: ['PL', 'IT', 'ES'] });
  const text = (selector) => page.evaluate((s) => document.querySelector(s).innerText.replace(/\s+/g, ' ').trim(), selector);
  assertEqual(await text('.hud__stat--tries'), '3 essais', 'tries');
  await pressRegion(page, 'DE');
  assertEqual(await text('.hud__stat--tries'), '2 essais', 'tries after a mistake');
  assertEqual(await pins(page), ['Allemagne'], 'name of the wrong country');
  await answerRight(page);
  assertEqual(await text('.hud__stat--score'), '0 du 1er coup', 'score after a second try');
  await answerRight(page);
  assertEqual(await text('.hud__stat--score'), '1 du 1er coup', 'score after a first try');
});

test('Quiz: the third mistake is named together with the answer', async (page) => {
  await openMap(page, 'europe');
  await startQuiz(page, { queue: ['PL', 'IT'] });
  for (const code of ['DE', 'CZ', 'SK']) await pressRegion(page, code);
  assertEqual((await pins(page)).sort(), ['Pologne', 'Slovaquie'], 'names on the map');
  const hidden = await page.evaluate(() => {
    const target = document.getElementById('r-PL').getBoundingClientRect();
    const pin = document.querySelector('.map-pin--miss').getBoundingClientRect();
    return pin.left < target.right && pin.right > target.left && pin.top < target.bottom - 4 && pin.bottom > target.top + 4;
  });
  assert(!hidden, 'the name of the mistake hides the answer');
});

test('Quiz: the correction waits for the player, and the clock stops', async (page) => {
  await openMap(page, 'europe');
  await startQuiz(page, { queue: ['VA', 'IT'] });
  const before = await page.evaluate(() => window.Atlas.app.map.view);
  await page.click('[data-act="skip"]');
  const shown = await gameState(page);
  await page.waitForTimeout(4500);
  const later = await gameState(page);
  assertEqual([later.index, later.phase], [0, 'shown'], 'question on screen');
  assertEqual(later.elapsed, shown.elapsed, 'clock');
  assertEqual(await page.evaluate(() => document.activeElement.dataset.act), 'next', 'button with the focus');
  // The Vatican was shown closer: the map comes back to where it was.
  assert(await page.evaluate((k) => window.Atlas.app.map.k > k * 2, before.k), 'the small country is not shown closer');
  await page.keyboard.press('Enter');
  await settle(page);
  const after = await page.evaluate(() => window.Atlas.app.map.view);
  assert(Math.abs(after.k - before.k) < 0.001 && Math.abs(after.x - before.x) < 1, 'the view does not come back');
  assertEqual((await gameState(page)).index, 1, 'question after "Suivant"');
});

test('Quiz: the answer recalls what was asked', async (page) => {
  const cases = [
    ['europe', 'capitale', 'PL', 'Pays de la capitale : Varsovie', 'Pologne capitale Varsovie'],
    ['france', 'numero', '64', 'Trouve le département n° 64', 'Pyrénées-Atlantiques n° 64'],
    ['suisse', 'chef-lieu', 'VS', 'Canton du chef-lieu : Sion', 'Valais chef-lieu Sion'],
    ['europe', 'pays', 'PL', 'Trouve : Pologne', 'Pologne est ici'],
  ];
  for (const [map, type, code, asked, answered] of cases) {
    await page.goto('about:blank');
    await openMap(page, map);
    // One mistake redraws the bar with the question chosen for the test.
    await startQuiz(page, { type, queue: [code, 'BE', 'FR', '10'] });
    await pressRegion(page, map === 'france' ? '33' : map === 'suisse' ? 'GR' : 'ES');
    assertEqual(await prompt(page), asked, `question ${map}/${type}`);
    await page.click('[data-act="skip"]');
    assertEqual(await prompt(page), answered, `answer ${map}/${type}`);
  }
});

test('Quiz: a country outside the game costs nothing', async (page) => {
  await openMap(page, 'suisse');
  await startQuiz(page);
  await page.mouse.click(120, 500);
  assert((await page.textContent('.map-tooltip')).includes('hors du quiz'), 'no answer to the click');
  assertEqual((await gameState(page)).tries, 0, 'tries used');
});

test('Quiz: played from the keyboard', async (page) => {
  await openMap(page, 'suisse');
  await page.focus('button[data-mode="quiz"]');
  await page.keyboard.press('Enter');
  await page.focus('[data-act="start"]');
  await page.keyboard.press('Enter');
  await settle(page);
  const { queue } = await page.evaluate(() => ({ queue: window.Atlas.app.quiz.game.queue }));
  assert(await page.evaluate(() => document.activeElement.matches('.map-view')), 'the map does not have the focus');
  assert(await page.evaluate(() => document.querySelector('.sheet').inert), 'the hidden panel can still be reached');
  await page.keyboard.press('Space'); // used to press the hidden "Commencer" again
  assertEqual(await page.evaluate(() => window.Atlas.app.quiz.game.queue), queue, 'questions after a press on Space');
  await page.evaluate(() => { const { map, quiz } = window.Atlas.app; quiz.game.queue[0] = map.focusCode; });
  await page.keyboard.press('Enter');
  assertEqual((await gameState(page)).phase, 'found', 'answer given with Enter');
});

/* ---------------------------------------------------------------- Settings */
test('Quiz settings: choices are remembered, and the counts follow', async (page) => {
  await openMap(page, 'europe', '#quiz');
  await page.click('[data-type="drapeau"]');
  await page.click('.setup .switch');
  assertEqual((await page.textContent('[data-length="all"]')).trim(), 'Tous (40)', 'countries without the smallest ones');
  await page.click('[data-length="20"]');
  await page.reload();
  await page.waitForFunction(() => window.Atlas?.app);
  const pressed = await page.locator('.setup [aria-pressed="true"]').allTextContents();
  assertEqual([pressed, await page.isChecked('[data-small]')], [['Drapeaux', '20'], false], 'settings after a reload');
});

/* ---------------------------------------------------------------- Leaving a game */
test('Quiz: the "Quiz" tab does not reset a game', async (page) => {
  await openMap(page, 'europe');
  await startQuiz(page, { queue: ['FR', 'IT', 'ES'] });
  await answerRight(page);
  await page.click('button[data-mode="quiz"]');
  const { status, index } = await gameState(page);
  assertEqual([status, index], ['play', 1], 'game');
});

test('Quiz: every way out asks before losing a game', async (page) => {
  const waysOut = {
    '"Explorer"': () => page.click('button[data-mode="explore"]'),
    'the cross': () => page.click('[data-act="stop"]'),
    '"Toutes les cartes"': () => page.click('.topbar__back'),
    'the Back button': () => page.goBack(),
  };
  await openMap(page, 'europe');
  await startQuiz(page, { queue: ['FR', 'IT', 'ES'] });
  await answerRight(page);
  for (const [name, leave] of Object.entries(waysOut)) {
    await leave();
    await page.waitForSelector('[data-act="resume"]');
    const { elapsed } = await gameState(page);
    await page.waitForTimeout(300);
    assertEqual((await gameState(page)).elapsed, elapsed, `clock while ${name} asks`);
    await page.click('[data-act="resume"]');
    const { status, index } = await gameState(page);
    assertEqual([status, index], ['play', 1], `game after ${name} and "Continuer"`);
    assert(page.url().endsWith('#quiz'), `address after ${name}: ${page.url()}`);
  }

  await page.click('[data-act="stop"]');
  await page.click('[data-act="leave"]');
  assertEqual(await page.textContent('#report-title'), 'Partie arrêtée', 'report of a stopped game');
  await page.click('[data-act="again"]');
  await settle(page);
  await answerRight(page);
  await page.goBack();
  await page.click('[data-act="leave"]');
  await page.waitForFunction(() => !window.location.hash);
  assertEqual(await page.evaluate(() => document.body.dataset.mode), 'explore', 'mode after Back and "Arrêter"');
  assert(await page.isVisible('.index__list'), 'the list is not shown');
});

test('Quiz: Back then "Arrêter" at once, before the browser has moved', async (page) => {
  await openMap(page, 'europe');
  await startQuiz(page, { queue: ['FR', 'IT', 'ES'] });
  await answerRight(page);
  await page.evaluate(() => {
    // The confirmation is accepted in the very instant it appears.
    new MutationObserver((changes, observer) => {
      const button = document.querySelector('[data-act="leave"]');
      if (!button) return;
      observer.disconnect();
      button.click();
      window.Atlas.app.explore.open('DE', { from: 'map' }); // and a country is chosen at once
    }).observe(document.querySelector('.hud'), { childList: true });
    window.history.back();
  });
  await page.waitForFunction(() => window.location.hash === '#DE');
  await page.waitForTimeout(300);
  assertEqual([await cardTitle(page), await page.evaluate(() => document.body.dataset.mode)], ['Allemagne', 'explore'], 'screen');
  await page.goBack();
  assertEqual(await cardTitle(page), null, 'card after one more Back');
});

test('Quiz: leaving before the first answer asks nothing', async (page) => {
  await openMap(page, 'europe');
  await startQuiz(page);
  await page.click('[data-act="stop"]');
  assert(await page.isVisible('[data-act="start"]'), 'the settings are not shown');
  await startQuiz(page);
  await page.click('button[data-mode="explore"]');
  assert(await page.isVisible('.index__list'), 'the list is not shown');
});

test('Quiz: the card left open is there on the way back', async (page) => {
  await openMap(page, 'europe');
  await pressRegion(page, 'AT');
  await page.click('.card [data-act="quiz"]');
  assert(page.url().endsWith('#quiz'), 'address of the quiz');
  await page.click('button[data-mode="explore"]');
  await page.waitForFunction(() => window.location.hash === '#AT');
  assertEqual(await cardTitle(page), 'Autriche', 'card');
  await page.click('[data-act="back"]');
  assertEqual(await cardTitle(page), null, 'card after "Tous les pays"');
});

test('Quiz: "Toutes les cartes" leaves at once when nothing would be lost', async (page) => {
  await openMap(page, 'europe', '#quiz');
  await page.click('.topbar__back');
  await page.waitForURL(url('index.html'));
});
