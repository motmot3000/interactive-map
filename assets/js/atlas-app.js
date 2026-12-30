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

  const prefs = { sound: false, labels: true, ...store.get('prefs', {}) };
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
   * `depth` counts the steps added by this page; at 0 there is nothing of ours to go back to.
   *
   * The browser takes a few milliseconds to move in its history. What is asked meanwhile waits in `next`, or it would be
   * written at the wrong step. */
  const address = {
    moving: false,
    next: null,
    timer: 0,

    get depth() { return global.history.state?.depth || 0; },

    /** Adds a step: Back will undo it. */
    push(hash) { this.write('pushState', 1, hash); },

    /** Changes the place without adding a step. */
    replace(hash) { this.write('replaceState', 0, hash); },

    write(method, step, hash) {
      if (this.moving) {
        this.next = () => this.write(method, step, hash);
        return;
      }
      const { pathname, search } = global.location;
      try {
        global.history[method]({ depth: this.depth + step }, '', pathname + search + (hash && `#${hash}`));
      } catch { /* some browsers refuse this on file:// pages; the app works without it */ }
    },

    /** Undoes the last step; `hash` is the place to show when the page was opened directly on this step. */
    leave(hash = '') {
      if (this.moving) this.next = () => this.leave(hash);
      else if (this.depth) this.move(-1);
      else this.replace(hash);
    },

    /** Moves in the history, then runs `next`. The timer is for a move that leads nowhere, which sends no event. */
    move(steps, next = null) {
      this.moving = true;
      this.next = next;
      this.timer = setTimeout(() => this.arrive(), 500);
      global.history.go(steps);
    },

    /** To call when the browser has moved. Returns true if we had asked for it: the screen is then up to date. */
    arrive() {
      if (!this.moving) return false;
      const { next } = this;
      clearTimeout(this.timer);
      this.moving = false;
      this.next = null;
      if (next) next();
      return true;
    },
  };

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
  const quiz = Atlas.createQuiz({ config, codes, map, sheet, hud, stage, sound, announce });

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

  function showMode(next) {
    if (next === mode) return;
    if (mode) modes[mode].leave();
    mode = next;
    document.body.dataset.mode = mode;
    $$('button[data-mode]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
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

  const currentHash = () => global.location.hash.slice(1);

  /** Shows what the address says. Does nothing when it is already on screen. */
  function followAddress() {
    const hash = currentHash();
    if (hash === 'quiz') {
      showMode('quiz');
    } else if (codes.includes(hash)) {
      showMode('explore');
      explore.open(hash, { from: 'address' });
    } else if (!hash) {
      showMode('explore');
      explore.close({ from: 'address' });
    }
  }

  global.addEventListener('popstate', () => {
    if (address.arrive()) return;
    if (quiz.isPlaying && currentHash() !== 'quiz') {
      // Back pressed during a game: return to its step, then ask before leaving it.
      address.move(1, () => quiz.confirmLeave(leaveQuiz));
      return;
    }
    followAddress();
  });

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

  map.on('focus', (code) => {
    if (mode === 'explore') announce(regions[code].name);
  });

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
    quiz.confirmLeave(() => { global.location.href = href; });
  });

  $('.skip-link').addEventListener('click', (event) => {
    event.preventDefault();
    $('input, button:not(.sheet__handle)', sheet.root)?.focus();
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
