// Explore mode: map, search, list, cards, keyboard, Back button.
import {
  test, assert, assertEqual, announced, back, clickAt, openMap, settle, pointOf, pressRegion, startQuiz, cardTitle, url,
} from '../harness.mjs';

const results = (page) => page.locator('.index__item .index__name').allTextContents();
const zoom = (page) => page.evaluate(() => {
  const { camera } = window.Atlas.app.map;
  return camera.scale / camera.homeScale;
});
const highlighted = (page) => page.evaluate(() => [...document.querySelectorAll('.region.is-hover')].map((el) => el.dataset.code));
const tooltip = (page) => page.evaluate(() => {
  const el = document.querySelector('.map-tooltip');
  return el.classList.contains('is-on') ? el.textContent.trim() : null;
});

/** A point of the sea: nothing but water within 20 px. */
const seaPoint = (page) => page.evaluate(() => {
  const isSea = (x, y) => document.elementFromPoint(x, y)?.matches('.map-sea');
  for (let y = 120; y < window.innerHeight - 40; y += 15) {
    for (let x = 100; x < window.innerWidth * 0.6; x += 15) {
      if ([[0, 0], [20, 0], [-20, 0], [0, 20], [0, -20]].every(([dx, dy]) => isSea(x + dx, y + dy))) return { x, y };
    }
  }
  return null;
});

/* ---------------------------------------------------------------- Map */
test('Explore: a region opens its card, and a neighbour opens the next one', async (page) => {
  await openMap(page, 'france');
  await pressRegion(page, '69');
  assertEqual(await cardTitle(page), 'Rhône', 'card');
  assert(page.url().endsWith('#69'), 'the address does not follow the card');
  const neighbours = await page.locator('.card .chip').allTextContents();
  assertEqual(neighbours, ['Ain', 'Isère', 'Loire', 'Saône-et-Loire'], 'neighbours');
  await page.click('.card .chip[data-code="38"]');
  assertEqual(await cardTitle(page), 'Isère', 'card of the neighbour');
  assert(page.url().endsWith('#38'), 'the address does not follow the neighbour');
});

test('Explore: the neighbours outside the map are named, and said to be outside', async (page) => {
  const cases = {
    europe: ['TR', ['Bulgarie', 'Grèce'], ['Arménie', 'Azerbaïdjan', 'Géorgie', 'Irak', 'Iran', 'Syrie']],
    suisse: ['GE', ['Vaud'], ['France']],
    france: ['54', ['Bas-Rhin', 'Meuse', 'Moselle', 'Vosges'], ['Belgique', 'Luxembourg']],
  };
  for (const [map, [code, inside, outside]] of Object.entries(cases)) {
    await openMap(page, map, `#${code}`);
    assertEqual(await page.locator('.card button.chip').allInnerTexts(), inside, `neighbours of ${code}`);
    const texts = (await page.locator('.card .chip--static').allTextContents()).map((text) => text.trim());
    assertEqual(texts, outside.map((name) => `${name} (hors de cette carte)`), `outside neighbours of ${code}`);
  }
});

test('Explore: a short slip of the hand is still a click, a real drag is not', async (page) => {
  await openMap(page, 'europe');
  const { x, y } = await pointOf(page, 'FR');
  // Sent from inside the page: the slip must be quick, however busy the machine is.
  await page.evaluate(({ x: clientX, y: clientY }) => {
    const shape = document.elementFromPoint(clientX, clientY);
    const send = (type, slip, buttons) => shape.dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons, clientX: clientX + slip, clientY: clientY + slip / 2,
    }));
    send('pointerdown', 0, 1);
    [3, 6, 8].forEach((slip) => send('pointermove', slip, 1));
    send('pointerup', 8, 0);
  }, { x, y });
  assertEqual(await cardTitle(page), 'France', 'card after a shaky press');
  await page.keyboard.press('Escape');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 120, y + 40, { steps: 8 });
  await page.mouse.up();
  assertEqual(await cardTitle(page), null, 'card after a drag');
});

test('Explore: the sea and Escape close the card', async (page) => {
  await openMap(page, 'europe');
  await pressRegion(page, 'ES');
  await settle(page);
  const sea = await seaPoint(page);
  await page.mouse.click(sea.x, sea.y);
  assertEqual(await cardTitle(page), null, 'card after a click on the sea');
  await pressRegion(page, 'IT');
  await page.keyboard.press('Escape');
  assertEqual(await cardTitle(page), null, 'card after Escape');
});

test('Explore: a neighbouring country says that it is not part of the map', async (page) => {
  await openMap(page, 'suisse');
  const point = await page.evaluate(() => {
    const el = document.elementsFromPoint(120, 500).find((e) => e.matches('.ctx'));
    return el ? { x: 120, y: 500, name: el.dataset.name } : null;
  });
  assert(point, 'no neighbouring country at this place');
  await page.mouse.click(point.x, point.y);
  assertEqual(await tooltip(page), `${point.name} hors carte`, 'answer');
});

test('Explore: names switched off are not given away by the mouse', async (page) => {
  await openMap(page, 'europe');
  const { x, y } = await pointOf(page, 'FR');
  await page.mouse.move(x, y);
  await page.mouse.move(x + 2, y);
  assertEqual(await tooltip(page), 'France FR', 'tooltip');
  await page.click('.names-switch');
  await page.mouse.move(x, y);
  await page.mouse.move(x + 2, y);
  assertEqual(await tooltip(page), null, 'tooltip with the names off');
  await page.reload();
  await page.waitForFunction(() => window.Atlas?.app);
  assert(!(await page.isChecked('.names-switch input')), 'the choice is not remembered');
});

test('Explore: zoom buttons, whole map button, wheel, minimap', async (page) => {
  await openMap(page, 'europe');
  await page.click('[data-action="zoom-in"]');
  await page.click('[data-action="zoom-in"]'); // the second click adds up with the first, still moving
  await settle(page);
  assert(await zoom(page) > 3, `zoom after two clicks: ${await zoom(page)}`);
  await page.waitForTimeout(300);
  const covered = await page.evaluate(() => {
    const minimap = document.querySelector('.minimap').getBoundingClientRect();
    return !document.querySelector('.minimap').classList.contains('is-on')
      || minimap.bottom > document.querySelector('.scalebar').getBoundingClientRect().top;
  });
  assert(!covered, 'no minimap, or a minimap that hides the scale bar');
  await page.click('[data-action="fit"]');
  await settle(page);
  assert(Math.abs(await zoom(page) - 1) < 0.01, `zoom of the whole map: ${await zoom(page)}`);
  await page.mouse.move(500, 450);
  for (let i = 0; i < 6; i += 1) await page.mouse.wheel(0, -200);
  await settle(page);
  assert(await zoom(page) > 1.5, `zoom with the wheel: ${await zoom(page)}`);
});

test('Explore: the minimap moves the map', async (page) => {
  await openMap(page, 'france', '#29'); // Finistère, far west
  await settle(page);
  await page.waitForTimeout(300);
  const box = await page.locator('.minimap').boundingBox();
  await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.35); // Alsace
  await settle(page);
  const { x, y } = await pointOf(page, '67');
  assert(x > 0 && x < 1040 && y > 60 && y < 900, `Bas-Rhin at ${Math.round(x)}, ${Math.round(y)}`);
  assertEqual(await cardTitle(page), 'Finistère', 'card, untouched by a click on the minimap');
});

test('Explore: the wheel over the minimap zooms in the middle of the view', async (page) => {
  await openMap(page, 'europe');
  await page.click('[data-action="zoom-in"]');
  await page.click('[data-action="zoom-in"]');
  await settle(page);
  await page.waitForTimeout(300);
  const middle = () => page.evaluate(() => {
    const { camera } = window.Atlas.app.map;
    const { cx, cy } = camera.freeArea();
    const { x, y } = camera.toDrawing(cx, cy);
    return [Math.round(x), Math.round(y)];
  });
  const before = { zoom: await zoom(page), middle: await middle() };
  const box = await page.locator('.minimap').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -240);
  await page.waitForFunction((zoomBefore) => {
    const { camera } = window.Atlas.app.map;
    return camera.scale / camera.homeScale > zoomBefore * 1.2;
  }, before.zoom);
  await settle(page);
  assertEqual(await middle(), before.middle, 'place in the middle');
});

test('Explore: the map lets go of a button released in another window', async (page) => {
  await openMap(page, 'europe');
  const moved = await page.evaluate(() => {
    const { map } = window.Atlas.app;
    const shape = document.getElementById('r-FR');
    const box = shape.getBoundingClientRect();
    const send = (type, dx, buttons) => shape.dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons, clientX: box.left + 40 + dx, clientY: box.top + 40,
    }));
    send('pointerdown', 0, 1);
    send('pointermove', 30, 1);
    const before = map.camera.x;
    send('pointermove', 130, 0);
    return map.camera.x - before;
  });
  assertEqual(moved, 0, 'movement without a button pressed');
});

test('Explore: a drag takes over from a map that is still moving', async (page) => {
  await openMap(page, 'europe');
  await page.click('.index__item[data-code="AT"]');
  await page.mouse.move(400, 400);
  await page.mouse.down();
  await page.mouse.move(440, 400, { steps: 4 });
  const before = await page.evaluate(() => window.Atlas.app.map.camera.view);
  await page.mouse.move(540, 400, { steps: 4 });
  const after = await page.evaluate(() => window.Atlas.app.map.camera.view);
  await page.mouse.up();
  assert(Math.abs(after.x - before.x - 100) < 2 && after.scale === before.scale, `moved by ${after.x - before.x} px instead of 100`);
});

/* ---------------------------------------------------------------- Search and list */
test('Search: the best match comes first, and Enter opens it', async (page) => {
  const cases = {
    france: [['Loire', 'Loire'], ['1', 'Ain'], ['01', 'Ain'], ['2a', 'Corse-du-Sud'], ['lyon', 'Rhône'], ["cote d'or", "Côte-d'Or"], ['savoie', 'Savoie']],
    europe: [['angleterre', 'Royaume-Uni'], ['hollande', 'Pays-Bas'], ['fr', 'France'], ['suede', 'Suède'], ['berlin', 'Allemagne']],
    suisse: [['ge', 'Genève'], ['ar', 'Appenzell Rhodes-Extérieures'], ['sion', 'Valais']],
  };
  for (const [map, searches] of Object.entries(cases)) {
    await openMap(page, map);
    for (const [text, expected] of searches) {
      await page.fill('.search input', text);
      assertEqual((await results(page))[0], expected, `first result for "${text}"`);
      await page.press('.search input', 'Enter');
      assertEqual(await cardTitle(page), expected, `card opened by Enter for "${text}"`);
    }
  }
});

test('Search: departments found through their region say so', async (page) => {
  await openMap(page, 'france');
  await page.fill('.search input', 'bretagne');
  assertEqual(await results(page), ["Côtes-d'Armor", 'Finistère', 'Ille-et-Vilaine', 'Morbihan'], 'results');
  assertEqual(await page.locator('.index__sub').first().textContent(), 'Saint-Brieuc · Bretagne', 'detail');
});

test('Search: misspelled names are guessed, and an empty result offers a way out', async (page) => {
  await openMap(page, 'europe');
  for (const [text, expected] of [['portugual', 'Portugal'], ['allemange', 'Allemagne'], ['luxenb', 'Luxembourg']]) {
    await page.fill('.search input', text);
    assertEqual((await results(page))[0], expected, `guess for "${text}"`);
  }
  await page.fill('.search input', 'zzzz');
  assertEqual(await results(page), [], 'results');
  await page.click('[data-act="reset"]');
  assertEqual((await results(page)).length, 47, 'rows of the whole list');
  assertEqual(await page.inputValue('.search input'), '', 'search field');
});

test('Search: what is suggested is also said to screen readers', async (page) => {
  await openMap(page, 'europe');
  for (const [text, expected] of [
    ['portugual', 'Aucun résultat. Tu cherches peut-être : Portugal.'], ['zzzz', 'Aucun résultat'], ['berlin', '1 résultat'],
  ]) {
    await page.fill('.search input', text);
    assertEqual(await announced(page), expected, `announcement for "${text}"`);
  }
});

test('Search: a card opened from the map leads back to the results', async (page) => {
  await openMap(page, 'europe');
  await page.fill('.search input', 'port');
  const found = await results(page);
  for (const code of ['PT', 'DE']) { // Germany is not among the results
    await pressRegion(page, code);
    assertEqual((await page.textContent('[data-act="back"]')).trim(), 'Retour aux résultats', `button after ${code}`);
    await page.click('[data-act="back"]');
    assertEqual([await page.inputValue('.search input'), await results(page)], ['port', found], `search after ${code}`);
  }
});

test('List: names are written in full', async (page) => {
  for (const map of ['europe', 'suisse', 'france']) {
    await openMap(page, map);
    const cut = await page.evaluate(() => [...document.querySelectorAll('.index__name, .index__sub')]
      .filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent));
    assertEqual(cut, [], `names cut in ${map}`);
  }
});

test('Search: one single cross, in the middle of the field', async (page) => {
  await openMap(page, 'europe');
  await page.fill('.search input', 'fr');
  const offset = await page.evaluate(() => {
    const middle = (selector) => { const box = document.querySelector(selector).getBoundingClientRect(); return box.top + box.height / 2; };
    return Math.abs(middle('.search__clear') - middle('.search input'));
  });
  assert(offset < 1.5, `cross ${offset} px away from the middle`);
  await page.click('.search__clear');
  assertEqual((await results(page)).length, 47, 'rows after clearing');
});

test('List: one comes back to the results, or to the whole list, at the same place', async (page) => {
  await openMap(page, 'europe');
  await page.fill('.search input', 'pa');
  const found = await results(page);
  await page.click('.index__item >> nth=1');
  assertEqual((await page.textContent('[data-act="back"]')).trim(), 'Retour aux résultats', 'button after a search');
  await page.click('[data-act="back"]');
  assertEqual(await results(page), found, 'results');

  await page.click('.search__clear');
  await page.evaluate(() => { document.querySelector('.sheet__body').scrollTop = 900; });
  const code = await page.evaluate(() => {
    const body = document.querySelector('.sheet__body').getBoundingClientRect();
    return document.elementFromPoint(body.left + 150, body.top + 300).closest('.index__item').dataset.code;
  });
  await page.click(`.index__item[data-code="${code}"]`);
  assertEqual((await page.textContent('[data-act="back"]')).trim(), 'Tous les pays', 'button without a search');
  await page.click('[data-act="back"]');
  const place = await page.evaluate(() => ({ scroll: document.querySelector('.sheet__body').scrollTop, focus: document.activeElement.dataset.code }));
  assertEqual(place, { scroll: 900, focus: code }, 'place in the list');
});

test('List: the region pointed at lights up, and goes out once it is opened', async (page) => {
  await openMap(page, 'europe');
  await page.hover('.index__item[data-code="AT"]');
  assertEqual(await highlighted(page), ['AT'], 'highlight under the mouse');
  await page.click('.index__item[data-code="AT"]');
  await page.click('[data-act="back"]');
  await page.mouse.move(600, 30); // the top bar
  assertEqual(await highlighted(page), [], 'highlight left on the map');
});

/* ---------------------------------------------------------------- Address bar and keyboard */
test('Back button: from card to card, then to the list, then out', async (page) => {
  await page.goto(url('index.html'));
  await clickAt(page, '#plate-europe');
  await page.waitForFunction(() => window.Atlas?.app);
  await pressRegion(page, 'ES');
  await page.click('.card .chip[data-code="FR"]');
  await page.goBack();
  assertEqual(await cardTitle(page), null, 'card after Back');
  await page.goForward();
  assertEqual(await cardTitle(page), 'France', 'card after Forward');
  await page.click('[data-act="back"]');
  await page.waitForFunction(() => !window.location.hash);
  await page.goBack();
  assert(new URL(page.url()).pathname.endsWith('/index.html') && !page.url().includes('maps/'), `Back leads to ${page.url()}`);
});

test('Address: a link opens its card or the quiz, and a broken one opens the list', async (page) => {
  await openMap(page, 'france', '#2B');
  assertEqual(await cardTitle(page), 'Haute-Corse', 'card of the link');
  for (const hash of ['#%E0%A4%A', '#constructor', '#99']) {
    await page.goto('about:blank');
    await openMap(page, 'france', hash);
    assertEqual((await results(page)).length, 96, `rows for ${hash}`);
  }
  await page.goto('about:blank');
  await openMap(page, 'france', '#quiz');
  assert(await page.isVisible('[data-act="start"]'), 'the quiz does not open');
});

test('Address: Back to a broken address shows the list, not the last card', async (page) => {
  await openMap(page, 'europe', '#99');
  await page.click('.index__item[data-code="FR"]');
  await back(page);
  await page.waitForFunction(() => window.location.hash === '#99');
  assertEqual(await cardTitle(page), null, 'card');
});

test('Keyboard: the first link leads to the list, to the quiz, or to the map during a game', async (page) => {
  const follow = async () => {
    const text = await page.textContent('.skip-link');
    await page.focus('.skip-link');
    await page.keyboard.press('Enter');
    return [text, await page.evaluate(() => document.activeElement.closest('.search, .setup, .map-view')?.className)];
  };
  await openMap(page, 'europe');
  assertEqual(await follow(), ['Aller à la liste des pays', 'search'], 'list');
  await page.click('button[data-mode="quiz"]');
  assertEqual(await follow(), ['Aller au quiz', 'setup'], 'settings');
  await startQuiz(page);
  assertEqual(await follow(), ['Aller au quiz', 'map-view'], 'game');
});

test('Keyboard: region by region on the map, then into the list and back', async (page) => {
  await openMap(page, 'europe');
  await page.focus('.map-view');
  await page.keyboard.press('Enter');
  const focus = () => page.evaluate(() => window.Atlas.app.map.keyboard.focusCode);
  const first = await focus();
  assert(first, 'no region has the focus');
  await page.keyboard.press('ArrowRight');
  const second = await focus();
  assert(second && second !== first, 'the arrow does not move the focus');
  await page.keyboard.press('Enter');
  assertEqual(await page.evaluate(() => window.Atlas.app.explore.selected), second, 'card opened by Enter');
  await page.keyboard.press('Escape'); // stops moving from region to region
  await page.keyboard.press('Escape'); // closes the card
  assertEqual(await cardTitle(page), null, 'card after Escape');

  await page.focus('.search input');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  assertEqual(await highlighted(page), ['DE'], 'second row lights up its country');
  await page.keyboard.press('Enter');
  assertEqual(await cardTitle(page), 'Allemagne', 'card opened from the list');
  assertEqual(await page.evaluate(() => document.activeElement.id), 'card-title', 'focus');
});
