/*
 * Cartes interactives — Quiz mode: the rules of the game.
 *
 * A game moves from phase to phase, and the bar at the top of the map is always drawn from them:
 *
 *   question --right answer--> found --short pause--> next question, or the report
 *            --third mistake or "Je ne sais pas"--> shown --"Suivant"--> next question, or the report
 *
 * The clock only runs during "question": reading a correction costs nothing, and nobody is hurried to the next one.
 * Leaving a game that has begun is confirmed in the same bar, without a dialog over the map.
 *
 * The screens are in the other files: settings.js (choosing a game), hud.js (the bar) and report.js (the end).
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});
  const { icon } = Atlas;
  const { $, nudge, escapeHtml, plural } = Atlas.utils;

  const MAX_TRIES = 3;
  const FOUND_PAUSE = 900;    // ms: time to see the right answer before the next question
  const MISTAKE_PAUSE = 2000; // ms: how long the name of a wrong region stays on the map
  const PLAYED_STATES = ['hit', 'retry', 'miss', 'wrong', 'target']; // region states of a game

  /** A clock that can be stopped and started again. */
  class Stopwatch {
    constructor() {
      this.total = 0;
      this.startedAt = null;
    }

    get elapsed() {
      return this.total + (this.startedAt === null ? 0 : performance.now() - this.startedAt);
    }

    start() {
      if (this.startedAt === null) this.startedAt = performance.now();
    }

    stop() {
      this.total = this.elapsed;
      this.startedAt = null;
    }
  }

  /**
   * @param {object} app
   * @param {object} app.config           window.ATLAS_MAP, from the data.js of the map
   * @param {string[]} app.codes          codes of the regions
   * @param {Atlas.MapView} app.map
   * @param {Atlas.Sheet} app.sheet
   * @param {HTMLElement} app.hud         the bar at the top of the map
   * @param {HTMLElement} app.stage       the area shared by the map and the panels
   * @param {{ play: (name: string) => void }} app.sound
   * @param {(text: string) => void} app.announce  tells screen readers
   * @param {() => void} app.onStart      called when a game begins
   */
  Atlas.createQuiz = function createQuiz({ config, codes, map, sheet, hud: hudElement, stage, sound, announce, onStart }) {
    const { regions, noun } = config;
    const { askedValue, countHits, missedCodes, describeRegion } = Atlas.quizShared;
    const nameOf = (code) => regions[code].name;

    /** @type {'settings' | 'play' | 'report'} */
    let status = 'settings';
    let game = null;      // see start()
    let leaving = null;   // what to do once the player confirms that the game stops
    let mistake = null;   // the wrong region named on the map: { code, pin, timer }

    const settings = Atlas.createQuizSettings({ config, codes, sheet, onStart: () => start() });
    const hud = Atlas.createQuizHud({ element: hudElement, stage, config, onAction: onHudButton });

    const target = () => game.queue[game.index];
    /** The map takes the keyboard focus: it is where one plays. */
    const focusMap = () => map.root.focus({ preventScroll: true });

    function renderHud() {
      hud.render(game, settings.question(), { isLeaving: Boolean(leaving), maxTries: MAX_TRIES });
      map.refreshOccluders();
    }

    function onHudButton(action) {
      if (action === 'skip' && game.phase === 'question') reveal();
      if (action === 'next') goOn();
      if (action === 'stop') confirmLeave(() => finish({ stopped: true }));
      if (action === 'resume') resume();
      if (action === 'leave') leaving();
    }

    /* ---------------------------------------------------------------- Questions */

    /** @param {string[]} [only] regions to ask again after a game, instead of a new draw */
    function start(only) {
      // Atlas.utils.shuffle is read on each call: the tests replace it to choose the questions.
      const queue = Atlas.utils.shuffle(only || settings.pool());
      const { length } = settings.choices;
      if (!only && length !== 'all') queue.splice(length);
      if (!queue.length) return;

      status = 'play';
      game = {
        queue,                // codes of the regions to find
        isReview: Boolean(only),
        index: 0,
        tries: 0,
        phase: 'question',    // 'question' | 'found' | 'shown'
        results: new Map(),   // code -> 'hit', 'retry' or 'miss'
        streak: 0,            // found at the first try in a row
        bestStreak: 0,
        clock: new Stopwatch(),
        ticker: setInterval(() => hud.showTime(game.clock.elapsed), 250),
        pause: 0,             // timer before the next question, after a right answer
        viewBefore: null,     // where the map was before a correction moved it
      };
      onStart();
      map.clearPins();
      map.clearStates(PLAYED_STATES);
      map.setLabelMode('answered');
      focusMap();
      sheet.hide();
      hud.show();
      ask();
      sheet.layout('measure');
      map.home();
    }

    function ask() {
      game.phase = 'question';
      runClock();
      renderHud();
      const question = settings.question();
      const asked = question.prompt === 'flag' ? 'le drapeau affiché' : askedValue(regions, question, target());
      announce(`Question ${game.index + 1} sur ${game.queue.length}. ${question.lead} : ${asked}.`);
    }

    /** The clock runs while a question waits for its answer, and only if someone is looking at it. */
    function runClock() {
      if (status === 'play' && game.phase === 'question' && !leaving && !document.hidden) game.clock.start();
      else game?.clock.stop();
    }
    document.addEventListener('visibilitychange', runClock);

    /* ---------------------------------------------------------------- Answers */

    /**
     * @param {string[]} touched the regions under the finger: the right one only has to be among them
     * @param {{ clientX: number, clientY: number }} press where the screen was pressed
     */
    function answer(touched, press) {
      // The smallest countries may be left out in the settings: they are still on the map, but not in the game.
      const asked = settings.pool();
      const inGame = touched.filter((code) => asked.includes(code));
      const [first] = inGame;
      if (inGame.includes(target())) markFound(press);
      else if (!first) pressOutside(nameOf(touched[0]), press);
      else if (first === mistake?.code) nudge(mistake.pin.el.firstElementChild); // a double click is one mistake
      else markMistake(first);
    }

    /** A country that is not part of the game was pressed: it costs nothing. */
    function pressOutside(name, press) {
      map.hint(`${escapeHtml(name)} <span class="code">hors du quiz</span>`, press);
      announce(`${name} : hors du quiz.`);
    }

    function markFound(press) {
      const code = target();
      const result = game.tries ? 'retry' : 'hit';
      game.phase = 'found';
      game.results.set(code, result);
      game.streak = result === 'hit' ? game.streak + 1 : 0;
      game.bestStreak = Math.max(game.bestStreak, game.streak);
      runClock();
      hideMistake();
      map.setState(code, result);
      map.flash(code);
      sound.play(result);
      renderHud();
      if (result === 'hit') hud.flyPoint(press);
      announce(`Correct : ${nameOf(code)}.`);
      game.pause = setTimeout(goOn, FOUND_PAUSE);
    }

    function markMistake(code) {
      game.tries += 1;
      game.streak = 0;
      showMistake(code);
      if (game.tries === MAX_TRIES) {
        reveal(`Raté, tu as choisi : ${nameOf(code)}.`);
        return;
      }
      sound.play('wrong');
      renderHud();
      hud.shake();
      const left = MAX_TRIES - game.tries;
      announce(`Non, tu as choisi : ${nameOf(code)}. Encore ${left} ${plural(left, 'essai')}.`);
    }

    /** Names the region chosen by mistake: one also learns from the wrong ones. */
    function showMistake(code) {
      hideMistake();
      map.setState(code, 'wrong');
      const pin = map.pin(code, `${icon('cross')}<span>${escapeHtml(nameOf(code))}</span>`, { variant: 'miss' });
      mistake = { code, pin, timer: setTimeout(hideMistake, MISTAKE_PAUSE) };
    }

    function hideMistake() {
      if (!mistake) return;
      clearTimeout(mistake.timer);
      map.setState(mistake.code, 'wrong', false);
      map.removePin(mistake.pin);
      mistake = null;
    }

    /** Shows the answer on the map and waits for "Suivant". */
    function reveal(comment = '') {
      const code = target();
      game.phase = 'shown';
      game.streak = 0;
      game.results.set(code, 'miss');
      runClock();
      map.setState(code, 'miss');
      map.setState(code, 'target');
      map.pin(code, `${icon('locate')}<span>${escapeHtml(nameOf(code))}</span>`, { pulse: true });
      // A small region is shown closer, with the one chosen instead; the view comes back for the next question.
      const before = map.destination;
      const shown = mistake ? [code, mistake.code] : code;
      const moves = map.flyTo(shown, { ifNeeded: true, minSize: 44, maxZoom: 5, padding: 0.45 });
      game.viewBefore = moves ? before : null;
      sound.play('miss');
      renderHud();
      hud.focus('next');
      announce(`${comment} La réponse est montrée sur la carte : ${nameOf(code)}.`);
    }

    /** Next question, or the report after the last one. */
    function goOn() {
      hideMistake();
      map.clearPins();
      map.setState(target(), 'target', false);
      if (game.viewBefore) map.returnTo(game.viewBefore);
      game.viewBefore = null;
      game.index += 1;
      game.tries = 0;
      if (game.index === game.queue.length) {
        finish();
        return;
      }
      ask();
      focusMap();
    }

    /* ---------------------------------------------------------------- Leaving a game */

    /** Runs `leave` at once if there is nothing to lose, or once the player has confirmed. */
    function confirmLeave(leave) {
      if (status !== 'play' || !game.results.size) {
        leave();
        return;
      }
      clearTimeout(game.pause);
      leaving = leave;
      runClock();
      renderHud();
      hud.focus('resume');
      announce('Arrêter la partie ?');
    }

    function resume() {
      if (!leaving) return;
      leaving = null;
      if (game.phase === 'found') {
        goOn();
        return;
      }
      runClock();
      renderHud();
      if (game.phase === 'shown') hud.focus('next');
      else focusMap();
    }

    /** Stops the clock, the timers and the bar, whatever the phase. */
    function endGame() {
      leaving = null;
      if (!game) return;
      clearTimeout(game.pause);
      clearInterval(game.ticker);
      game.clock.stop();
      hideMistake();
      map.clearPins();
      map.clearStates(['target']);
      hud.hide();
    }

    /* ---------------------------------------------------------------- End of a game */

    function finish({ stopped = false } = {}) {
      endGame();
      if (!game.results.size) {
        // Stopped before the first answer: there is nothing to report.
        backToSettings();
        return;
      }
      status = 'report';
      sound.play('done');
      const record = stopped || game.isReview ? null : settings.saveRecord({
        hits: countHits(game.results),
        total: game.results.size,
        time: Math.round(game.clock.elapsed),
      });
      announce(Atlas.showQuizReport({
        sheet,
        config,
        question: settings.question(),
        game,
        record,
        stopped,
        actions: {
          replay: (codesToReview) => start(codesToReview),
          playAgain: () => start(),
          openSettings: () => backToSettings(),
          showRegion: (code) => showAnswer(code, { closer: true }),
        },
      }));
      sheet.show();
      const toReview = missedCodes(game.results);
      if (toReview.length) map.flyTo(toReview, { padding: 0.5, maxZoom: 3 });
      else map.home();
      $('#report-title', sheet.body).focus({ preventScroll: true });
    }

    /** Names a region of the corrected map, and goes closer to it when asked from the report. */
    function showAnswer(code, { closer = false } = {}) {
      map.clearPins();
      map.pin(code, `${icon('locate')}<span>${escapeHtml(nameOf(code))}</span>`);
      if (closer) map.flyTo(code, { maxZoom: 5, padding: 0.6 });
      map.flash(code);
    }

    function backToSettings() {
      status = 'settings';
      map.clearPins();
      map.clearStates(PLAYED_STATES);
      map.setLabelMode('none');
      settings.render();
      sheet.show();
    }

    return {
      get status() { return status; },
      get game() { return game; },
      get isPlaying() { return status === 'play' && game.results.size > 0; },
      confirmLeave,
      resume,
      pressOutside,

      /** Text for screen readers about a region reached with the arrows. */
      describe: (code) => describeRegion(code, { map, noun, nameOf, status, results: game?.results }),

      enter() {
        map.doubleTapZoom = false; // two quick answers must not be taken for a double tap
        backToSettings();
      },

      leave() {
        endGame();
        status = 'settings';
        map.clearStates(PLAYED_STATES);
        map.doubleTapZoom = true;
      },

      /** A region of the map was pressed. Every press gets an answer, whatever the moment. */
      press(touched, press) {
        if (status === 'settings') settings.nudgeStart();
        else if (status === 'report') showAnswer(touched[0]);
        else if (leaving) resume();
        else if (game.phase === 'question') answer(touched, press);
        else hud.nudge('next');
      },
    };
  };
})(window);
