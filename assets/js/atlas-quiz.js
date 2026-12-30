/*
 * Cartes interactives — Quiz mode: the settings, the game, and the report.
 *
 * A game moves from phase to phase, and the bar at the top of the map (the "hud") is always drawn from them:
 *
 *   question --right answer--> found --short pause--> next question, or the report
 *            --third mistake or "Je ne sais pas"--> shown --"Suivant"--> next question, or the report
 *
 * The clock only runs during "question": reading a correction costs nothing, and nobody is hurried to the next one.
 * Leaving a game that has begun is confirmed in the same bar, without a dialog over the map.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});
  const { icon } = Atlas;
  const {
    $, $$, prefersReducedMotion, nudge, escapeHtml, plural, buttonHtml, format, store, starsFor, starRow,
  } = Atlas.utils;

  const LENGTHS = [10, 20, 'all'];
  const MAX_TRIES = 3;
  const FOUND_PAUSE = 900;    // ms: time to see the right answer before the next question
  const MISTAKE_PAUSE = 2000; // ms: how long the name of a wrong region stays on the map
  const PLAYED_STATES = ['hit', 'retry', 'miss', 'wrong', 'target'];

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

  /** Random order, every order being equally likely (Fisher-Yates). */
  function shuffle(list) {
    const shuffled = [...list];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }

  /** Sample of a correction, with its pattern: colour never carries the meaning alone. */
  const swatch = (result) => `
    <svg class="swatch swatch--${result}" viewBox="0 0 22 16" aria-hidden="true" focusable="false">
      <rect width="22" height="16" rx="3"/>
    </svg>`;

  /**
   * @param {object} app
   * @param {object} app.config           window.ATLAS_MAP, from the data.js of the map
   * @param {string[]} app.codes          codes of the regions
   * @param {Atlas.MapView} app.map
   * @param {Atlas.Sheet} app.sheet
   * @param {HTMLElement} app.hud         the bar at the top of the map
   * @param {HTMLElement} app.stage
   * @param {{ play: (name: string) => void }} app.sound
   * @param {(text: string) => void} app.announce  tells screen readers
   */
  Atlas.createQuiz = function createQuiz({ config, codes, map, sheet, hud, stage, sound, announce }) {
    const { regions, questions, noun } = config;
    const small = config.small || [];
    const nameOf = (code) => regions[code].name;

    /** @type {'settings' | 'play' | 'report'} */
    let status = 'settings';
    let game = null;      // see start()
    let leaving = null;   // what to do once the player confirms that the game stops
    let mistake = null;   // the wrong region named on the map: { code, pin, timer }

    /* ---------------------------------------------------------------- Settings, kept from one visit to the next */
    const settings = (() => {
      const saved = store.get(`quiz:${config.id}`, null) || {};
      return {
        type: questions.some(({ id }) => id === saved.type) ? saved.type : questions[0].id,
        length: LENGTHS.includes(saved.length) ? saved.length : LENGTHS[0],
        small: saved.small !== false,
      };
    })();

    const question = () => questions.find(({ id }) => id === settings.type);

    /** Regions that can be asked with these settings. */
    function pool() {
      const { prompt } = question();
      return codes.filter((code) => {
        if (!settings.small && small.includes(code)) return false;
        return prompt === 'code' || Boolean(regions[code][prompt]);
      });
    }

    /** One record per combination of settings. Pupils have saved records under this key: do not change its shape. */
    const recordKey = () => `record:${config.id}:${settings.type}:${settings.length}:${settings.small ? 1 : 0}`;

    function recordHtml() {
      const record = store.get(recordKey(), null);
      if (!record) return '<span>Pas encore de record pour ce réglage.</span>';
      return `
        <span class="record__label">${icon('award')} Ton record</span>
        ${starRow(starsFor(record.hits, record.total))}
        <strong>${record.hits}/${record.total} · ${format.duration(record.time)}</strong>`;
    }

    function renderSettings() {
      status = 'settings';
      const choice = (legend, name, values, labelOf) => `
        <fieldset>
          <legend>${legend}</legend>
          <div class="segmented segmented--block">
            ${values.map((v) => `<button type="button" data-${name}="${v}">${escapeHtml(labelOf(v))}</button>`).join('')}
          </div>
        </fieldset>`;
      const types = questions.map(({ id }) => id);
      const smallSwitch = `
        <label class="switch">
          <span class="switch__label">
            ${escapeHtml(config.smallLabel)}
            <small>${escapeHtml(small.map(nameOf).join(', '))}</small>
          </span>
          <input type="checkbox" data-small>
          <span class="switch__track" aria-hidden="true"></span>
        </label>`;

      sheet.setContent({
        fitted: true,
        head: '',
        body: `
          <section class="setup" aria-labelledby="setup-title">
            <h2 id="setup-title">Quiz</h2>
            <p class="setup__lead">
              Retrouve chaque ${escapeHtml(noun.one)} sur la carte. Après trois essais, elle montre la réponse.
              <span class="setup__touch">Écarte deux doigts pour l'agrandir.</span>
            </p>
            ${choice('Je cherche…', 'type', types, (type) => questions.find(({ id }) => id === type).label)}
            ${choice('Nombre de questions', 'length', LENGTHS, (length) => length)}
            ${small.length ? smallSwitch : ''}
            <div class="record" aria-live="polite"></div>
            <ul class="legend" aria-label="Légende de la correction">
              <li>${swatch('hit')}Trouvé du premier coup</li>
              <li>${swatch('retry')}Trouvé au 2e ou 3e essai</li>
              <li>${swatch('miss')}Manqué&nbsp;: la carte montre la bonne réponse</li>
            </ul>
          </section>`,
        foot: `
          <div class="actions">
            ${buttonHtml('start', 'Commencer', { icon: 'quiz', className: 'btn--primary btn--lg' })}
          </div>`,
      });

      $$('[data-type]', sheet.body).forEach((button) => button.addEventListener('click', () => {
        changeSettings({ type: button.dataset.type });
      }));
      $$('[data-length]', sheet.body).forEach((button) => button.addEventListener('click', () => {
        const { length } = button.dataset;
        changeSettings({ length: length === 'all' ? length : Number(length) });
      }));
      $('[data-small]', sheet.body)?.addEventListener('change', (event) => {
        changeSettings({ small: event.target.checked });
      });
      $('[data-act="start"]', sheet.foot).addEventListener('click', () => start());
      showSettings();
    }

    function changeSettings(change) {
      Object.assign(settings, change);
      store.set(`quiz:${config.id}`, settings);
      showSettings();
    }

    /** Writes the current choices into the panel without rebuilding it: focus and scrolling stay where they are. */
    function showSettings() {
      const press = (name, value) => $$(`[data-${name}]`, sheet.body).forEach((button) => {
        button.setAttribute('aria-pressed', String(button.dataset[name] === String(value)));
      });
      press('type', settings.type);
      press('length', settings.length);
      $('[data-length="all"]', sheet.body).textContent = `Tous (${pool().length})`;
      const checkbox = $('[data-small]', sheet.body);
      if (checkbox) checkbox.checked = settings.small;
      $('.record', sheet.body).innerHTML = recordHtml();
    }

    /* ---------------------------------------------------------------- Game */
    const target = () => game.queue[game.index];
    const hitCount = () => [...game.results.values()].filter((result) => result === 'hit').length;

    /** @param {string[]} [only] regions to ask again after a game, instead of a new draw */
    function start(only) {
      const queue = shuffle(only || pool());
      if (!only && settings.length !== 'all') queue.splice(settings.length);
      if (!queue.length) return;
      status = 'play';
      game = {
        queue,
        isReview: Boolean(only),
        index: 0,
        tries: 0,
        phase: 'question',
        results: new Map(),   // code -> 'hit' (first try), 'retry' (second or third) or 'miss'
        streak: 0,
        bestStreak: 0,
        clock: new Stopwatch(),
        ticker: setInterval(showTime, 250),
        pause: 0,
        viewBefore: null,     // where the map was before a correction moved it
      };
      map.clearPins();
      map.clearStates(PLAYED_STATES);
      map.setLabelMode('answered');
      focusMap();
      sheet.hide();
      hud.classList.remove('is-hidden');
      ask();
      sheet.layout('measure');
      map.home();
    }

    /** The map takes the keyboard focus: it is where one plays. */
    const focusMap = () => map.root.focus({ preventScroll: true });

    function ask() {
      game.phase = 'question';
      runClock();
      renderHud();
      const { lead, prompt } = question();
      const asked = prompt === 'flag' ? 'le drapeau affiché' : askedValue(target());
      announce(`Question ${game.index + 1} sur ${game.queue.length}. ${lead} : ${asked}.`);
    }

    /** The clock runs while a question waits for its answer, and only if someone is looking at it. */
    function runClock() {
      if (status === 'play' && game.phase === 'question' && !leaving && !document.hidden) game.clock.start();
      else game?.clock.stop();
    }
    document.addEventListener('visibilitychange', runClock);

    function showTime() {
      const time = $('[data-time]', hud);
      if (time) time.textContent = format.duration(game.clock.elapsed);
    }

    /** @param {string[]} touched the regions under the finger: the right one only has to be among them */
    function answer(touched, press) {
      if (touched.includes(target())) markFound(press);
      else markMistake(touched[0]);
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
      if (result === 'hit') flyPoint(press);
      announce(`Correct : ${nameOf(code)}.`);
      game.pause = setTimeout(goOn, FOUND_PAUSE);
    }

    function markMistake(code) {
      game.tries += 1;
      game.streak = 0;
      showMistake(code);
      if (game.tries === MAX_TRIES) {
        reveal(`Raté, c'est ${nameOf(code)}.`);
        return;
      }
      sound.play('wrong');
      renderHud();
      hud.classList.add('is-wrong');
      const left = MAX_TRIES - game.tries;
      announce(`Non, c'est ${nameOf(code)}. Encore ${left} ${plural(left, 'essai')}.`);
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
      // A small region is shown closer, together with the one chosen instead; the view comes back for the next question.
      const before = map.destination;
      const shown = mistake ? [code, mistake.code] : code;
      const moves = map.flyTo(shown, { ifNeeded: true, minSize: 44, maxZoom: 5, padding: 0.45 });
      game.viewBefore = moves ? before : null;
      sound.play('miss');
      renderHud();
      $('[data-act="next"]', hud).focus({ preventScroll: true });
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
      $('[data-act="resume"]', hud).focus({ preventScroll: true });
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
      if (game.phase === 'shown') $('[data-act="next"]', hud).focus({ preventScroll: true });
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
      hud.classList.add('is-hidden');
    }

    /* ---------------------------------------------------------------- Bar at the top of the map */
    /** What is asked about a region: its name, its capital, its number... */
    function askedValue(code) {
      const { prompt } = question();
      return prompt === 'code' ? code : regions[code][prompt];
    }

    const flagHtml = (code, className, alt) => `
      <img class="hud__flag ${className}" src="${escapeHtml(config.flags + regions[code].flag)}" alt="${alt}">`;

    /** "Trouve : Pologne", "Trouve le département n° 64", or a flag. */
    function questionHtml(code) {
      const { lead, prompt } = question();
      const intro = `<span class="hud__lead">${escapeHtml(lead)}${lead.endsWith('°') ? '' : '&nbsp;:'}</span>`;
      if (prompt === 'flag') return `${intro} ${flagHtml(code, '', 'Drapeau à retrouver')}`;
      const className = prompt === 'code' ? 'hud__target hud__target--code' : 'hud__target';
      return `${intro} <strong class="${className}">${escapeHtml(askedValue(code))}</strong>`;
    }

    /** The answer recalls what was asked, so that the two are learned together: "Pologne, capitale Varsovie". */
    function answerHtml(code) {
      const { prompt, recall } = question();
      let detail = game.phase === 'shown' ? '<span class="hud__lead">est ici</span>' : '';
      if (prompt === 'flag') detail = flagHtml(code, 'hud__flag--recall', '');
      else if (recall) detail = `<span class="hud__lead">${escapeHtml(recall)} ${escapeHtml(askedValue(code))}</span>`;
      const sign = icon(game.phase === 'found' ? 'check' : 'locate');
      return `${sign} <strong class="hud__target">${escapeHtml(nameOf(code))}</strong> ${detail}`;
    }

    function playHtml() {
      const code = target();
      const { phase, tries, streak, clock } = game;
      const left = MAX_TRIES - tries;
      const isLast = game.index === game.queue.length - 1;
      const tone = { found: ' is-hit', shown: ' is-miss' }[phase] || '';
      const dots = Array.from({ length: MAX_TRIES }, (_, i) => `<i${i < tries ? ' class="is-used"' : ''}></i>`).join('');
      const action = phase === 'shown'
        ? buttonHtml('next', isLast ? 'Voir le bilan' : 'Suivant', { icon: 'next', className: 'btn--primary hud__action' })
        : buttonHtml('skip', 'Je ne sais pas', { className: 'hud__action' });
      return `
        <p class="hud__prompt${tone}">${phase === 'question' ? questionHtml(code) : answerHtml(code)}</p>
        <div class="hud__side">
          <div class="hud__stat hud__stat--tries">
            <span class="tries" aria-hidden="true">${dots}</span>
            <span>${left} ${plural(left, 'essai')}</span>
          </div>
          <div class="hud__stat hud__stat--score">
            <strong data-score>${hitCount()}</strong>
            <span>du 1er coup</span>
            ${streak >= 2 ? `<span class="hud__streak">${streak} d'affilée</span>` : ''}
          </div>
          <div class="hud__stat hud__stat--time">
            <strong data-time>${format.duration(clock.elapsed)}</strong>
            <span>temps</span>
          </div>
        </div>
        ${action}
        <button type="button" class="icon-btn hud__stop" data-act="stop"
          title="Arrêter la partie" aria-label="Arrêter la partie">${icon('close')}</button>`;
    }

    const leaveHtml = () => `
      <p class="hud__prompt"><strong class="hud__ask">Arrêter la partie&nbsp;?</strong></p>
      <div class="hud__choice">
        ${buttonHtml('resume', 'Continuer', { className: 'btn--primary' })}
        ${buttonHtml('leave', 'Arrêter')}
      </div>`;

    function renderHud() {
      const tone = leaving ? 'is-leaving' : { found: 'is-hit', shown: 'is-miss' }[game.phase] || '';
      hud.className = `hud ${tone}`;
      hud.innerHTML = `
        <div class="hud__progress">
          <span class="sr-only">Question </span>${game.index + 1}<small>/${game.queue.length}</small>
        </div>
        ${leaving ? leaveHtml() : playHtml()}`;
      map.refreshOccluders();
    }

    hud.addEventListener('click', (event) => {
      const action = event.target.closest('[data-act]')?.dataset.act;
      if (action === 'skip' && game.phase === 'question') reveal();
      if (action === 'next') goOn();
      if (action === 'stop') confirmLeave(() => finish({ stopped: true }));
      if (action === 'resume') resume();
      if (action === 'leave') leaving();
    });

    /** "+1" flies from the region to the score. */
    function flyPoint({ clientX, clientY }) {
      const score = $('[data-score]', hud);
      const to = score.getBoundingClientRect();
      if (prefersReducedMotion() || clientX === undefined || !to.width) return;
      const from = stage.getBoundingClientRect();
      const x = clientX - from.left - 16;
      const y = clientY - from.top - 28;
      const point = document.createElement('div');
      point.className = 'fly-point';
      point.textContent = '+1';
      stage.appendChild(point);
      point.animate([
        { transform: `translate(${x}px, ${y}px) scale(0.6)`, opacity: 0 },
        { transform: `translate(${x}px, ${y - 18}px) scale(1)`, opacity: 1, offset: 0.25 },
        { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(0.7)`, opacity: 0.9 },
      ], { duration: 720, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }).onfinish = () => {
        point.remove();
        score.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
      };
    }

    /* ---------------------------------------------------------------- Report: the legend of the corrected map */
    function finish({ stopped = false } = {}) {
      endGame();
      if (!game.results.size) {
        // Stopped before the first answer: there is nothing to report.
        backToSettings();
        return;
      }
      status = 'report';
      sound.play('done');
      renderReport({ stopped, record: stopped || game.isReview ? null : saveRecord() });
      sheet.show();
      const toReview = missedCodes();
      if (toReview.length) map.flyTo(toReview, { padding: 0.5, maxZoom: 3 });
      else map.home();
      $('#report-title', sheet.body).focus({ preventScroll: true });
    }

    const missedCodes = () => [...game.results.keys()].filter((code) => game.results.get(code) !== 'hit');

    /** Keeps the best game: most regions found on the first try, then the shortest time. Returns the badge to show. */
    function saveRecord() {
      const hits = hitCount();
      const time = Math.round(game.clock.elapsed);
      const best = store.get(recordKey(), null);
      if (best && (hits < best.hits || (hits === best.hits && time >= best.time))) return null;
      store.set(recordKey(), { hits, total: game.results.size, time });
      return best ? 'Nouveau record' : 'Premier record';
    }

    function renderReport({ stopped, record }) {
      const { results, clock, bestStreak, isReview } = game;
      const total = results.size;
      const count = { hit: 0, retry: 0, miss: 0 };
      results.forEach((result) => { count[result] += 1; });
      const toReview = missedCodes();
      const stars = starsFor(count.hit, total);
      const title = stopped
        ? 'Partie arrêtée'
        : ['Continue l’exploration', 'Expédition réussie', 'Bien joué\u00a0!', 'Sans faute, bravo\u00a0!'][stars];
      const context = [config.title, question().label, ...(isReview ? ['révision des erreurs'] : [])].join(' · ');
      const badge = `<span class="report__record">${icon('award')}${record}</span>`;
      const chips = toReview.map((code) => `
        <button type="button" class="chip" data-code="${escapeHtml(code)}">
          ${swatch(results.get(code))}${escapeHtml(nameOf(code))}
        </button>`).join('');
      const review = toReview.length > 1 ? `Rejouer mes ${toReview.length} erreurs` : 'Rejouer mon erreur';

      sheet.setContent({
        fitted: true,
        head: '',
        body: `
          <section class="report" aria-labelledby="report-title">
            <img class="report__seal" src="../../assets/img/boussole.webp" alt="" width="64" height="64">
            <div class="report__stars">${starRow(stars)}</div>
            <h2 id="report-title" tabindex="-1">${title}</h2>
            <p class="report__context">${escapeHtml(context)}</p>
            <p class="report__score"><strong>${count.hit}</strong><span>/ ${total}</span>${record ? badge : ''}</p>
            <dl class="report__stats">
              <div><dt>du 1er coup</dt><dd>${Math.round(count.hit / total * 100)} %</dd></div>
              <div><dt>au chrono</dt><dd>${format.duration(clock.elapsed)}</dd></div>
              <div><dt>d’affilée</dt><dd>${bestStreak}</dd></div>
            </dl>
            ${toReview.length ? `
              <section class="report__section" aria-labelledby="review-title">
                <h3 id="review-title">À revoir sur la carte</h3>
                <div class="chips">${chips}</div>
              </section>` : `
              <p class="report__perfect">
                Tous trouvés du premier coup. Essaie une autre série ou un autre type de question.
              </p>`}
            <section class="report__section" aria-labelledby="key-title">
              <h3 id="key-title">Sur la carte</h3>
              <ul class="legend legend--counts">
                <li>${swatch('hit')}<span>Trouvé du premier coup</span><strong>${count.hit}</strong></li>
                <li>${swatch('retry')}<span>Trouvé au 2e ou 3e essai</span><strong>${count.retry}</strong></li>
                <li>${swatch('miss')}<span>Manqué&nbsp;: la réponse est hachurée</span><strong>${count.miss}</strong></li>
              </ul>
            </section>
          </section>`,
        foot: `
          <div class="actions">
            ${toReview.length ? buttonHtml('review', review, { icon: 'replay', className: 'btn--primary btn--lg' }) : ''}
            <div class="actions__row">
              ${buttonHtml('again', 'Nouvelle partie', { icon: 'quiz', className: toReview.length ? '' : 'btn--primary' })}
              ${buttonHtml('settings', 'Réglages', { icon: 'settings' })}
            </div>
          </div>`,
      });

      $('[data-act="review"]', sheet.foot)?.addEventListener('click', () => start(toReview));
      $('[data-act="again"]', sheet.foot).addEventListener('click', () => start());
      $('[data-act="settings"]', sheet.foot).addEventListener('click', backToSettings);
      $$('.chip', sheet.body).forEach((chip) => {
        chip.addEventListener('click', () => showAnswer(chip.dataset.code, { closer: true }));
      });
      sheet.linkToMap(sheet.body.firstElementChild);
      announce(`${title} : ${count.hit} sur ${total}, ${stars} ${plural(stars, 'étoile')} sur 3.`);
    }

    /** Names a region of the corrected map, and goes there from the report. */
    function showAnswer(code, { closer = false } = {}) {
      map.clearPins();
      map.pin(code, `${icon('locate')}<span>${escapeHtml(nameOf(code))}</span>`);
      if (closer) map.flyTo(code, { maxZoom: 5, padding: 0.6 });
      map.flash(code);
    }

    function backToSettings() {
      map.clearPins();
      map.clearStates(PLAYED_STATES);
      map.setLabelMode('none');
      renderSettings();
      sheet.show();
    }

    return {
      get status() { return status; },
      get game() { return game; },
      get isPlaying() { return status === 'play' && game.results.size > 0; },
      confirmLeave,
      resume,

      enter() {
        // Two quick answers must not be taken for a double tap.
        map.doubleTapZoom = false;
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
        if (status === 'settings') nudge($('[data-act="start"]', sheet.foot));
        else if (status === 'report') showAnswer(touched[0]);
        else if (leaving) resume();
        else if (game.phase === 'question') answer(touched, press);
        else nudge($('[data-act="next"]', hud));
      },

      /** A neighbouring country was pressed: it is not part of the game. */
      pressOutside(name, press) {
        map.hint(`${escapeHtml(name)} <span class="code">hors du quiz</span>`, press);
      },
    };
  };
})(window);
