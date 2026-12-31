/*
 * Cartes interactives — a map page, put together. Loaded last.
 *
 * The page describes its map in window.ATLAS_MAP (see the data.js of each map). This file builds the pieces, gives them
 * to each other, and decides which mode receives what happens on the map.
 */
(function (global) {
  'use strict';

  const { Atlas, ATLAS_MAP: config } = global;
  const { $, $$, escapeHtml, store } = Atlas.utils;
  const { regions } = config;

  const stage = $('.stage');
  const hud = $('.hud');

  /* ---------------------------------------------------------------- Preferences, kept in the browser */
  const saved = store.get('prefs', null) || {};
  const prefs = { sound: saved.sound === true, labels: saved.labels !== false };
  const savePrefs = () => store.set('prefs', prefs);

  /** Tells screen readers. The text is emptied first, or the same message twice in a row would be read only once. */
  function announce(text) {
    const live = $('.live');
    live.textContent = '';
    setTimeout(() => { live.textContent = text; }, 30);
  }

  /* ---------------------------------------------------------------- Regions, in the order of the list */
  /** Corsica has letters (2A, 2B) but comes between 19 and 21. */
  const numberOf = (code) => parseFloat(code.replace('2A', '20.1').replace('2B', '20.2'));

  const codes = Object.keys(regions).sort(config.sort === 'code'
    ? (a, b) => numberOf(a) - numberOf(b)
    : (a, b) => regions[a].name.localeCompare(regions[b].name, 'fr'));

  /* ---------------------------------------------------------------- Pieces */
  const address = Atlas.createAddressBar();
  const map = new Atlas.MapView($('.map-view'), {
    names: Object.fromEntries(codes.map((code) => [code, regions[code].name])),
    shortNames: config.labels.short === 'code' ? Object.fromEntries(codes.map((code) => [code, code])) : null,
    capsNames: config.labels.caps,
    small: config.small || [],
    maxZoom: config.maxZoom,
    occluders: '.sheet, .hud, .map-compass, .map-controls',
    tooltip,
  });
  const sheet = new Atlas.Sheet({ root: $('.sheet'), stage, hud, controls: $('.map-controls'), map });
  const sound = Atlas.createSound(() => prefs.sound);

  const explore = Atlas.createExplore({
    config, codes, map, sheet, prefs, savePrefs, announce, address, openQuiz: () => chooseMode('quiz'),
  });
  const quiz = Atlas.createQuiz({
    config, codes, map, sheet, hud, stage, sound, announce, onStart: () => address.putListBelow(),
  });

  /** Name beside the mouse; silent when the name is already on the card, or hidden on purpose. */
  function tooltip(code, neighbour) {
    if (mode !== 'explore') return null;
    if (!code) return `${escapeHtml(neighbour)} <span class="code">hors carte</span>`;
    if (!prefs.labels || code === explore.selected) return null;
    return `${escapeHtml(regions[code].name)} <span class="code">${escapeHtml(code)}</span>`;
  }

  /* ---------------------------------------------------------------- Modes: Explorer and Quiz */
  const modes = { explore, quiz };
  let mode = null;

  const skipLink = $('.skip-link');
  const skipTexts = { explore: skipLink.textContent, quiz: 'Aller au quiz' };

  function showMode(next) {
    if (next === mode) return;
    if (mode) modes[mode].leave();
    mode = next;
    document.body.dataset.mode = mode;
    $$('button[data-mode]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
    skipLink.textContent = skipTexts[mode];
    modes[mode].enter();
  }

  /** A mode chosen by the visitor: confirmed if a game would be lost, and written in the address. */
  function chooseMode(next) {
    if (next === mode) {
      if (quiz.status === 'report') quiz.enter(); // "Quiz" pressed from the report: back to the settings
      return;
    }
    if (next === 'quiz') {
      showMode('quiz');
      address.push('quiz');
    } else {
      quiz.confirmLeave(leaveQuiz);
    }
  }

  function leaveQuiz() {
    showMode('explore');
    address.leave(explore.selected || '');
  }

  /* ---------------------------------------------------------------- Address and Back button */

  /** Shows what the address says: a card, the quiz, or else the list. Does nothing when it is already on screen. */
  function followAddress() {
    const { hash } = address;
    if (hash === 'quiz') {
      showMode('quiz');
      return;
    }
    showMode('explore');
    if (codes.includes(hash)) explore.open(hash, { from: 'address' });
    else explore.close({ from: 'address' });
  }

  global.addEventListener('popstate', () => {
    if (address.onPopState()) return;
    if (quiz.isPlaying && address.hash !== 'quiz') {
      // Back pressed during a game: ask first. The quiz is still on the screen, so the address returns to it.
      address.sync();
      quiz.confirmLeave(leaveQuiz);
      return;
    }
    address.accept();
    followAddress();
  });

  /* Reload, closed tab, Back out of the page: only the browser can ask, in its own words. */
  let isLeavingPage = false; // the player has already confirmed
  global.addEventListener('beforeunload', (event) => {
    if (!quiz.isPlaying || isLeavingPage) return;
    event.preventDefault();
    event.returnValue = true; // older browsers
  });
  global.addEventListener('pageshow', () => { isLeavingPage = false; });

  /* ---------------------------------------------------------------- What happens on the map */
  map.on('activate', (code, press) => {
    if (mode === 'quiz') quiz.press(press.codes, press);
    else explore.open(code, { from: 'map' });
  });

  map.on('context', (name, press) => {
    if (mode === 'quiz') quiz.pressOutside(name, press);
    else map.hint(tooltip(null, name), press);
  });

  map.on('background', () => {
    if (mode === 'quiz') quiz.resume();
    else explore.close();
  });

  map.on('focus', (code) => announce(mode === 'quiz' ? quiz.describe(code) : regions[code].name));

  /* ---------------------------------------------------------------- Buttons, links and keys of the page */
  Atlas.ignoreStraySecondClicks();
  Atlas.initToolbar({ map, sound, prefs, savePrefs });

  $$('button[data-mode]').forEach((button) => button.addEventListener('click', () => chooseMode(button.dataset.mode)));

  // "Toutes les cartes" during a game: same confirmation as the other ways out.
  $('.topbar__back').addEventListener('click', (event) => {
    if (!quiz.isPlaying || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const { href } = event.currentTarget;
    quiz.confirmLeave(() => {
      isLeavingPage = true;
      global.location.href = href;
    });
  });

  // To the first control of the notebook or, during a game, to the map: it is where one plays.
  skipLink.addEventListener('click', (event) => {
    event.preventDefault();
    const target = sheet.visible ? $('input, button:not(.sheet__handle)', sheet.root) : map.root;
    target.focus();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.target.closest('input')) return;
    if (mode === 'explore') explore.close();
    else quiz.resume();
  });

  let resizeTimer = 0;
  global.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => sheet.refresh(), 120);
  });

  /* ---------------------------------------------------------------- Start */
  showMode(address.hash === 'quiz' ? 'quiz' : 'explore');
  sheet.refresh();
  map.home(false);
  followAddress();

  /** For the browser console and the tests. */
  Atlas.app = { map, sheet, explore, quiz };
})(window);
