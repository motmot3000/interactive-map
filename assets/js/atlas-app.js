/*
 * Cartes interactives — wiring of a map page: preferences, toolbar, modes, and address bar.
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

  const saved = store.get('prefs', null) || {};
  const prefs = { sound: saved.sound === true, labels: saved.labels !== false };
  const savePrefs = () => store.set('prefs', prefs);

  /** Tells screen readers. The text is emptied first, or the same message twice in a row would be read only once. */
  function announce(text) {
    const live = $('.live');
    live.textContent = '';
    setTimeout(() => { live.textContent = text; }, 30);
  }

  /* ------------------------------------------------------------------ Regions, in the order of the list */
  /** Corsica has letters (2A, 2B) but comes between 19 and 21. */
  const numberOf = (code) => parseFloat(code.replace('2A', '20.1').replace('2B', '20.2'));

  const codes = Object.keys(regions).sort(config.sort === 'code'
    ? (a, b) => numberOf(a) - numberOf(b)
    : (a, b) => regions[a].name.localeCompare(regions[b].name, 'fr'));

  /* ------------------------------------------------------------------ Address bar and Back button
   * The list, a card and the quiz are three steps: Back undoes the last one instead of leaving the map, which is what
   * one expects on a phone. Going from card to card stays on the same step, so Back returns to the list at once.
   *
   * The screen changes first, and `wanted` says where the browser has to follow: which hash, and how many steps added by
   * this page (at 0 there is nothing of ours to go back to). The browser takes a few milliseconds to move in its history,
   * and the visitor may press Back meanwhile: follow() makes one move at a time, looks where it has led, and goes on
   * until the address says what is on the screen. */
  const currentHash = () => global.location.hash.slice(1);

  const address = {
    wanted: null,  // { hash, depth, isNew }; isNew: this step does not exist yet in the history of the browser
    aim: null,     // depth the browser is moving to, null when it is still
    timer: 0,
    tries: 0,

    /** Number of our steps up to the one the browser is on. */
    get depth() { return global.history.state?.depth || 0; },

    /** Adds a step: Back will undo it. */
    push(hash) { this.want({ hash, depth: this.wanted.depth + 1, isNew: true }); },

    /** Changes the place without adding a step. */
    replace(hash) { this.want({ ...this.wanted, hash }); },

    /** Undoes the last step; `hash` is the place to show when the page was opened directly on this step. */
    leave(hash = '') { this.want({ hash, depth: Math.max(0, this.wanted.depth - 1), isNew: false }); },

    /** The visitor has moved, with Back, Forward or a link: this time the screen follows the address. */
    accept() { this.wanted = { hash: currentHash(), depth: this.depth, isNew: false }; },

    /** Puts the list under a step opened by a direct link: Back then stays in the page, which can refuse it. */
    putListBelow() {
      const { hash, depth } = this.wanted;
      if (depth) return;
      this.replace('');
      this.push(hash);
    },

    want(place) {
      this.wanted = place;
      this.tries = 0;
      this.follow();
    },

    /** Brings the browser to the wanted place: one move, or one entry written in its history. */
    follow() {
      if (this.aim !== null) return; // on its way: settle() calls again
      const { hash, depth, isNew } = this.wanted;
      const steps = depth - this.depth;
      const isAdded = isNew && steps > 0;
      if (steps && !isAdded && this.tries < 3) {
        this.tries += 1;
        this.aim = depth;
        this.timer = setTimeout(() => this.settle(), 500); // a move that leads nowhere sends no event
        global.history.go(steps);
        return;
      }
      this.tries = 0;
      this.wanted.isNew = false;
      if (steps || hash !== currentHash()) this.write(isAdded ? 'pushState' : 'replaceState');
    },

    write(method) {
      const { hash, depth } = this.wanted;
      const { pathname, search } = global.location;
      try {
        global.history[method]({ depth }, '', pathname + search + (hash && `#${hash}`));
      } catch {
        this.follow = () => {}; // some browsers refuse this on file:// pages; the app works without it
      }
    },

    /** To call when the browser has moved. Returns false if we had not asked for it: it was the visitor. */
    arrive() {
      if (this.aim === null) return false;
      if (this.depth === this.aim) {
        this.settle();
      } else {
        // The visitor pressed Back meanwhile: look again once the browser is still.
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.settle(), 100);
      }
      return true;
    },

    settle() {
      clearTimeout(this.timer);
      this.aim = null;
      this.follow();
    },
  };
  address.accept();

  /* ------------------------------------------------------------------ Pieces */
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

  /* ------------------------------------------------------------------ Modes */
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

  /** Shows what the address says: a card, the quiz, or else the list. Does nothing when it is already on screen. */
  function followAddress() {
    const hash = currentHash();
    if (hash === 'quiz') {
      showMode('quiz');
      return;
    }
    showMode('explore');
    if (codes.includes(hash)) explore.open(hash, { from: 'address' });
    else explore.close({ from: 'address' });
  }

  global.addEventListener('popstate', () => {
    if (address.arrive()) return;
    if (quiz.isPlaying && currentHash() !== 'quiz') {
      // Back pressed during a game: ask first. The quiz is still on the screen, so the address returns to it.
      address.follow();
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

  /* ------------------------------------------------------------------ What happens on the map */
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

  /* ------------------------------------------------------------------ Double clicks
   * Many pupils double-click everything. The first click often puts another button, or the map, under the pointer, and
   * the second one is not meant for it: after "Suivant", it would press the "Je ne sais pas" that has taken its place. */
  const DOUBLE_CLICK = { delay: 400, distance: 24 }; // ms, pixels
  const controlOf = (event) => event.target.closest('a, button, label, .map-view');
  let lastClick = { time: -Infinity, x: 0, y: 0, control: null };
  let isStray = false;

  global.addEventListener('pointerdown', (event) => {
    const isQuick = event.timeStamp - lastClick.time < DOUBLE_CLICK.delay
      && Math.hypot(event.clientX - lastClick.x, event.clientY - lastClick.y) < DOUBLE_CLICK.distance;
    isStray = isQuick && lastClick.control !== null && controlOf(event) !== lastClick.control;
    if (isStray) event.stopPropagation(); // the map chooses with this event, the buttons with the next one
  }, true);

  global.addEventListener('click', (event) => {
    if (!event.detail) return; // pressed with the keyboard
    if (isStray) {
      event.stopPropagation();
      event.preventDefault();
      lastClick.time = event.timeStamp;
    } else {
      lastClick = { time: event.timeStamp, x: event.clientX, y: event.clientY, control: controlOf(event) };
    }
  }, true);

  /* ------------------------------------------------------------------ Toolbar and zoom buttons */
  const action = (name) => $(`[data-action="${name}"]`);

  $$('button[data-mode]').forEach((button) => button.addEventListener('click', () => chooseMode(button.dataset.mode)));

  action('zoom-in').addEventListener('click', () => map.zoomIn());
  action('zoom-out').addEventListener('click', () => map.zoomOut());
  action('fit').addEventListener('click', () => map.home());
  map.on('camera', ({ atMin, atMax }) => {
    action('zoom-in').disabled = atMax;
    action('zoom-out').disabled = atMin;
  });

  function showSound() {
    const button = action('sound');
    button.setAttribute('aria-pressed', String(prefs.sound));
    button.title = prefs.sound ? 'Couper le son' : 'Activer le son';
    button.innerHTML = Atlas.icon(prefs.sound ? 'soundOn' : 'soundOff');
  }
  action('sound').addEventListener('click', () => {
    prefs.sound = !prefs.sound;
    savePrefs();
    showSound();
    sound.play('hit');
  });
  showSound();

  function showFullscreen() {
    const button = action('fullscreen');
    const isOn = Boolean(document.fullscreenElement);
    button.setAttribute('aria-pressed', String(isOn));
    button.title = isOn ? 'Quitter le plein écran' : 'Plein écran';
    button.innerHTML = Atlas.icon(isOn ? 'shrink' : 'expand');
    document.body.classList.toggle('is-fullscreen', isOn);
  }
  action('fullscreen').hidden = !document.documentElement.requestFullscreen; // iPhone
  action('fullscreen').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => { /* refused by the browser: nothing changes */ });
  });
  document.addEventListener('fullscreenchange', showFullscreen);
  showFullscreen();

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

  /* ------------------------------------------------------------------ Start */
  showMode(currentHash() === 'quiz' ? 'quiz' : 'explore');
  sheet.refresh();
  map.home(false);
  followAddress();

  /** For the browser console and the tests. */
  Atlas.app = { map, sheet, explore, quiz };
})(window);
