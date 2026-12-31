// What must hold on every screen: a map without edges, texts that are never cut, buttons one does not have to look for.
import {
  test, assert, assertEqual, openMap, press, settle, startQuiz, url, DESKTOP, LAPTOP, PHONE,
} from '../harness.mjs';

const MAPS = ['europe', 'suisse', 'france'];

/** Does the drawing cover the screen, and is the country entirely inside the free area? */
const framing = (page) => page.evaluate(() => {
  const { camera } = window.Atlas.app.map;
  const area = camera.freeArea();
  const { x, y, w, h } = camera.homeBox;
  const left = x * camera.scale + camera.x;
  const top = y * camera.scale + camera.y;
  return {
    covers: camera.x <= 0.5 && camera.y <= 0.5
      && camera.x + camera.drawingWidth * camera.scale >= camera.viewWidth - 0.5
      && camera.y + camera.drawingHeight * camera.scale >= camera.viewHeight - camera.hiddenBottom - 0.5,
    fits: left >= area.left - 2 && top >= area.top - 2
      && left + w * camera.scale <= area.right + 2 && top + h * camera.scale <= area.bottom + 2,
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
        await press(page, `[data-type="${type}"]`);
        await press(page, '[data-length="all"]');
        await press(page, '[data-act="start"]');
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
        await press(page, '[data-act="settings"]');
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

test('Layout: the time and the score are in sight during the whole game', async (page) => {
  for (const [width, height] of [[1440, 900], [768, 1024], [390, 844], [360, 740]]) {
    await page.setViewportSize({ width, height });
    await page.goto('about:blank');
    await openMap(page, 'europe');
    await startQuiz(page, { queue: ['PL', 'ES'] });
    const seen = await page.evaluate(() => {
      const shown = (selector) => [...document.querySelectorAll(selector)].filter((el) => el.getClientRects().length).length;
      return [shown('.hud [data-time]'), shown('.hud [data-score]'), shown('.hud .tries')];
    });
    assertEqual(seen, [1, 1, 1], `time, score and tries at ${width} px`);
  }
});

/* ---------------------------------------------------------------- Narrow screens and large letters */
/** Goes through every screen of the site and calls `check` with its name. */
async function visitAll(page, check) {
  await page.goto(url('index.html'));
  await check('home');
  // The longest names of each map
  for (const [map, codes] of Object.entries({ europe: ['BA', 'MK'], suisse: ['AR', 'AI'], france: ['04', '90'] })) {
    await openMap(page, map);
    await check(`${map}, list`);
    await page.evaluate((code) => window.Atlas.app.explore.open(code, { from: 'list' }), codes[0]);
    await check(`${map}, card`);
    await startQuiz(page, { queue: codes });
    await press(page, '[data-act="stop"]');
    await check(`${map}, settings`);
    await startQuiz(page, { queue: codes });
    await check(`${map}, question`);
    await page.evaluate((code) => window.Atlas.app.quiz.press([code], { clientX: 5, clientY: 5 }), codes[0]);
    await check(`${map}, right answer`);
    await page.waitForFunction(() => window.Atlas.app.quiz.game.index === 1);
    await press(page, '[data-act="skip"]');
    await check(`${map}, answer shown`);
    await press(page, '[data-act="stop"]');
    await check(`${map}, confirmation`);
    await press(page, '[data-act="leave"]');
    await check(`${map}, report`);
  }
}

/** Texts out of their box, boxes out of the screen, and parts of a bar that overlap. */
const overflows = (page) => page.evaluate(() => {
  const isVisible = (el) => {
    const { width, height } = el.getBoundingClientRect();
    return width > 1 && height > 1 && getComputedStyle(el).visibility !== 'hidden'
      && !el.closest('[inert], svg, .map-labels, .map-help, .skip-link, .sr-only');
  };
  const nameOf = (el) => `${el.className || el.tagName} "${el.textContent.replace(/\s+/g, ' ').trim().slice(0, 30)}"`;
  const screen = document.documentElement;
  const problems = screen.scrollWidth > screen.clientWidth ? ['the page scrolls sideways'] : [];
  const range = document.createRange();
  [...document.querySelectorAll('body *')].filter(isVisible).forEach((el) => {
    const box = el.getBoundingClientRect();
    if (box.left < -1 || box.right > screen.clientWidth + 1) problems.push(`${nameOf(el)} out of the screen`);
    [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim()).forEach((node) => {
      range.selectNode(node);
      const text = range.getBoundingClientRect();
      if (text.left < box.left - 1 || text.right > box.right + 1) problems.push(`${nameOf(el)} out of its box`);
    });
  });
  for (const bar of ['.topbar', '.hud', '.hero__bar']) {
    const parts = [...document.querySelectorAll(`${bar} > *`)].filter(isVisible);
    parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => {
      const [p, q] = [a, b].map((el) => el.getBoundingClientRect());
      const isOver = p.left < q.right - 1 && p.right > q.left + 1 && p.top < q.bottom - 1 && p.bottom > q.top + 1;
      if (isOver) problems.push(`${nameOf(a)} over ${nameOf(b)}`);
    }));
  }
  return problems;
});

for (const [name, width, height, letters] of [
  ['narrow phone', 320, 568, 16], ['phone with letters twice as large', 390, 844, 32],
  ['tablet with letters twice as large', 768, 1024, 32], ['laptop with letters twice as large', 1280, 800, 32],
]) {
  test(`Layout ${name}: nothing is cut, nothing overlaps`, async (page) => {
    // The setting of the browser, the one people with low vision change
    const client = await page.context().newCDPSession(page);
    await client.send('Page.setFontSizes', { fontSizes: { standard: letters, fixed: letters } });
    await visitAll(page, async (what) => {
      const problems = await overflows(page);
      assert(!problems.length, `${what}: ${problems.length} problems, first: ${problems.slice(0, 3).join(' | ')}`);
    });
  }, { viewport: { width, height }, reducedMotion: 'reduce' });
}

/* ---------------------------------------------------------------- Seeing and touching */
for (const [name, device] of [['phone', PHONE], ['desktop', DESKTOP]]) {
  test(`Layout ${name}: 44 px under the finger for everything one can press`, async (page) => { // give or take a rounding
    await visitAll(page, async (what) => {
      const small = await page.evaluate(() => {
        const CONTROL = 'a, button, label';
        return [...document.querySelectorAll(CONTROL)].filter((el) => {
          if (!el.getClientRects().length || el.disabled || el.closest('[inert], .skip-link')) return false;
          el.scrollIntoView({ block: 'center', behavior: 'instant' });
          const box = el.getBoundingClientRect();
          const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
          // How far a press still counts, from the middle: the area may be larger than what is drawn
          const reach = (dx, dy) => {
            let far = 0;
            while (far < 44 && document.elementFromPoint(x + dx * (far + 1), y + dy * (far + 1))?.closest(CONTROL) === el) far += 1;
            return far;
          };
          return reach(-1, 0) + 1 + reach(1, 0) < 43 || reach(0, -1) + 1 + reach(0, 1) < 43;
        }).map((el) => `${el.className || el.tagName} "${(el.ariaLabel || el.textContent).replace(/\s+/g, ' ').trim()}"`);
      });
      assertEqual(small, [], `targets under 44 px, ${what}`);
    });
  }, { ...device, reducedMotion: 'reduce' });
}

test('Colours: what must be seen stands out from what is around it', async (page) => {
  await openMap(page, 'europe');
  const weak = await page.evaluate(() => {
    const css = getComputedStyle(document.documentElement);
    const luminance = (name) => {
      const channels = css.getPropertyValue(`--${name}`).trim().match(/[\da-f]{2}/gi).map((hex) => parseInt(hex, 16) / 255)
        .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };
    const contrast = (a, b) => {
      const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (high + 0.05) / (low + 0.05);
    };
    const pairs = [
      // Focus, outlines and patterns: 3:1
      ...['paper', 'cream', 'paper-2', 'paper-3', 'gold-soft', 'sea', 'ctx', 'mute'].map((back) => ['gold-ink', back, 3]),
      ...['paper', 'cream', 'paper-2'].map((back) => ['line-control', back, 3]),
      ['paper', 'navy', 3], ['retry-ink', 'retry-soft', 3], ['miss', 'miss-soft', 3], ['hit', 'mute', 3],
      // Texts: 4.5:1
      ['ctx-ink', 'ctx', 4.5], ['sea-ink', 'sea', 4.5], ['ink-3', 'paper-2', 4.5], ['ink-2', 'paper-3', 4.5],
      ['gold-ink', 'gold-soft', 4.5], ['hit-ink', 'paper', 4.5], ['miss-ink', 'paper', 4.5], ['gold-light', 'navy', 4.5],
    ];
    return pairs.map(([front, back, wanted]) => [front, back, wanted, Math.round(contrast(front, back) * 100) / 100])
      .filter(([, , wanted, measured]) => measured < wanted);
  });
  assertEqual(weak, [], 'pairs of colours too close to each other');
});

test('Colours: the focus is still drawn in the high contrast mode of Windows', async (page) => {
  await openMap(page, 'europe');
  for (const selector of ['.topbar__back', '.map-view', '.search input', '.index__item', '[data-action="zoom-in"]']) {
    await page.focus(selector);
    await page.keyboard.press('Shift'); // the keyboard is in use
    const outline = await page.evaluate(() => {
      const { outlineStyle, outlineWidth, outlineColor } = getComputedStyle(document.activeElement);
      return { outlineStyle, outlineWidth, isVisible: !/^rgba\(.*, 0\)$/.test(outlineColor) };
    });
    assertEqual(outline, { outlineStyle: 'solid', outlineWidth: '3px', isVisible: true }, `outline of ${selector}`);
  }
}, { ...DESKTOP, forcedColors: 'active' });
