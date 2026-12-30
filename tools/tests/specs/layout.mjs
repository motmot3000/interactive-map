// What must hold on every screen: a map without edges, texts that are never cut, buttons one does not have to look for.
import { test, assert, assertEqual, openMap, settle, startQuiz, LAPTOP, PHONE } from '../harness.mjs';

const MAPS = ['europe', 'suisse', 'france'];

/** Does the drawing cover the screen, and is the country entirely inside the free area? */
const framing = (page) => page.evaluate(() => {
  const { map } = window.Atlas.app;
  const area = map.freeArea();
  const { x, y, w, h } = map.homeBox;
  const left = x * map.k + map.x;
  const top = y * map.k + map.y;
  return {
    covers: map.x <= 0.5 && map.y <= 0.5
      && map.x + map.W * map.k >= map.vw - 0.5 && map.y + map.H * map.k >= map.vh - map.hiddenBottom - 0.5,
    fits: left >= area.left - 2 && top >= area.top - 2
      && left + w * map.k <= area.right + 2 && top + h * map.k <= area.bottom + 2,
  };
});

for (const [width, height] of [[1440, 900], [1920, 1080], [1366, 768], [1024, 768], [768, 1024], [390, 844]]) {
  test(`Layout ${width}x${height}: the drawing has no visible edge, the country is entirely visible`, async (page) => {
    for (const map of MAPS) {
      await openMap(page, map);
      assertEqual(await framing(page), { covers: true, fits: true }, `${map}, explore`);
      await startQuiz(page);
      assertEqual(await framing(page), { covers: true, fits: true }, `${map}, quiz`);
      for (let i = 0; i < 4; i += 1) await page.evaluate(() => window.Atlas.app.map.zoomOut());
      await settle(page);
      assert((await framing(page)).covers, `${map}: edge of the drawing visible when zoomed out`);
      assert(/^[\d\s]+ km$/.test(await page.textContent('.scalebar')), 'scale bar');
    }
  }, { viewport: { width, height } });
}

// Before, 87 questions out of 96 were cut on a phone when the prefectures were asked.
for (const [width, height] of [[360, 740], [390, 844], [768, 1024], [844, 390], [1366, 768]]) {
  test(`Layout ${width}x${height}: no question and no answer of the quiz is ever cut`, async (page) => {
    for (const map of MAPS) {
      await openMap(page, map, '#quiz');
      const types = await page.evaluate(() => window.ATLAS_MAP.questions.map(({ id }) => id));
      for (const type of types) {
        await page.click(`[data-type="${type}"]`);
        await page.click('[data-length="all"]');
        await page.click('[data-act="start"]');
        const cut = await page.evaluate(() => {
          const { quiz, map: engine } = window.Atlas.app;
          const hud = document.querySelector('.hud');
          const problems = [];
          const check = (what) => {
            const bar = hud.getBoundingClientRect();
            if (bar.left < 0 || bar.right > window.innerWidth) problems.push(`${what}: bar wider than the screen`);
            hud.querySelectorAll('.hud__target, .hud__lead, .hud__flag, button').forEach((el) => {
              const box = el.getBoundingClientRect();
              if (!box.width) return;
              const text = el.textContent || 'flag';
              if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth) problems.push(`${what}: "${text}" cut`);
              if (box.left < bar.left || box.right > bar.right + 0.5 || box.bottom > bar.bottom + 0.5) problems.push(`${what}: "${text}" outside the bar`);
              if (el.matches('button') && Math.min(box.width, box.height) < 44) problems.push(`${what}: button "${text}" under 44 px`);
            });
          };
          while (quiz.status === 'play') {
            const code = quiz.game.queue[quiz.game.index];
            check(`question ${code}`);
            hud.querySelector('[data-act="skip"]').click();
            check(`answer ${code}`);
            hud.querySelector('[data-act="next"]').click();
          }
          engine.clearPins();
          return problems;
        });
        assert(!cut.length, `${map}/${type}: ${cut.length} problems, first: ${cut.slice(0, 3).join(' | ')}`);
        await page.click('[data-act="settings"]');
      }
    }
  }, { viewport: { width, height } });
}

for (const [name, device] of [['phone', PHONE], ['laptop', LAPTOP]]) {
  test(`Layout ${name}: the next step is visible without scrolling, in the settings and in the report`, async (page) => {
    const visible = (selector) => page.evaluate((s) => {
      const box = document.querySelector(s).getBoundingClientRect();
      const onTop = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return box.height >= 44 && box.bottom <= window.innerHeight && Boolean(onTop?.closest(s));
    }, selector);
    await openMap(page, 'europe', '#quiz');
    await page.waitForTimeout(500);
    assert(await visible('[data-act="start"]'), '"Commencer" is hidden');
    await startQuiz(page, { queue: ['FR', 'ES'] });
    for (let i = 0; i < 2; i += 1) {
      await page.click('[data-act="skip"]');
      await page.click('[data-act="next"]');
    }
    await page.waitForSelector('.report');
    await page.waitForTimeout(600);
    for (const action of ['review', 'again', 'settings']) {
      assert(await visible(`[data-act="${action}"]`), `"${action}" is hidden in the report`);
    }
  }, device);
}
