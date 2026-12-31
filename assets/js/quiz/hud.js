/*
 * Cartes interactives — the bar at the top of the map during a game (".hud"). It is always redrawn from the state of the
 * game, never patched by hand, so it cannot disagree with it.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});
  const { icon } = Atlas;
  const { $, $$, prefersReducedMotion, nudge, escapeHtml, plural, buttonHtml, format } = Atlas.utils;

  /**
   * @param {object} parts
   * @param {HTMLElement} parts.element the .hud element
   * @param {HTMLElement} parts.stage the area shared with the map, for the "+1"
   * @param {object} parts.config window.ATLAS_MAP, from the data.js of the map
   * @param {(action: 'skip' | 'next' | 'stop' | 'resume' | 'leave') => void} parts.onAction a button was pressed
   */
  Atlas.createQuizHud = function createQuizHud({ element, stage, config, onAction }) {
    const { regions } = config;
    const { askedValue, countHits } = Atlas.quizShared;
    const nameOf = (code) => regions[code].name;
    const button = (action) => $(`[data-act="${action}"]`, element);

    element.addEventListener('click', (event) => {
      const action = event.target.closest('[data-act]')?.dataset.act;
      if (action) onAction(action);
    });
    // Enter held down would press "Suivant", then the next button that takes the focus, and so on.
    element.addEventListener('keydown', (event) => { if (event.repeat && event.key === 'Enter') event.preventDefault(); });

    /* ---------------------------------------------------------------- HTML of the bar */

    const flagHtml = (code, className, alt) => `
      <img class="hud__flag ${className}" src="${escapeHtml(config.flags + regions[code].flag)}" alt="${alt}">`;

    /** "Trouve : Pologne", "Trouve le département n° 64", or a flag. */
    function questionHtml(code, question) {
      const { lead, prompt } = question;
      const intro = `<span class="hud__lead">${escapeHtml(lead)}${lead.endsWith('°') ? '' : '&nbsp;:'}</span>`;
      if (prompt === 'flag') return `${intro} ${flagHtml(code, '', 'Drapeau à retrouver')}`;
      const className = prompt === 'code' ? 'hud__target hud__target--code' : 'hud__target';
      return `${intro} <strong class="${className}">${escapeHtml(askedValue(regions, question, code))}</strong>`;
    }

    /** The answer recalls what was asked, so that the two are learned together: "Pologne, capitale Varsovie". */
    function answerHtml(code, question, phase) {
      const { prompt, recall } = question;
      let detail = phase === 'shown' ? '<span class="hud__lead">est ici</span>' : '';
      if (prompt === 'flag') {
        detail = flagHtml(code, 'hud__flag--recall', '');
      } else if (recall) {
        detail = `<span class="hud__lead">${escapeHtml(recall)} ${escapeHtml(askedValue(regions, question, code))}</span>`;
      }
      const sign = icon(phase === 'found' ? 'check' : 'locate');
      return `${sign} <strong class="hud__target">${escapeHtml(nameOf(code))}${recall ? ',' : ''}</strong> ${detail}`;
    }

    /** Question or answer, tries left, score, time, and the button to go on. */
    function playHtml(game, question, maxTries) {
      const { queue, index, phase, tries, streak, clock, results } = game;
      const code = queue[index];
      const left = maxTries - tries;
      const isLast = index === queue.length - 1;
      const tone = { found: ' is-hit', shown: ' is-miss' }[phase] || '';
      const dots = Array.from({ length: maxTries }, (_, i) => `<i${i < tries ? ' class="is-used"' : ''}></i>`).join('');
      const prompt = phase === 'question' ? questionHtml(code, question) : answerHtml(code, question, phase);
      const next = isLast ? 'Voir le bilan' : 'Suivant';
      const action = phase === 'shown'
        ? buttonHtml('next', next, { icon: 'next', className: 'btn--primary hud__action' })
        : buttonHtml('skip', 'Je ne sais pas', { className: 'hud__action', disabled: phase === 'found' });
      return `
        <p class="hud__prompt${tone}">${prompt}</p>
        <div class="hud__side">
          <div class="hud__stat hud__stat--tries">
            <span class="tries" aria-hidden="true">${dots}</span>
            <span>${left} ${plural(left, 'essai')}</span>
          </div>
          <div class="hud__stat hud__stat--score">
            <strong data-score>${countHits(results)}</strong>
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

    /**
     * @param {object} game see start() in quiz.js
     * @param {object} question the type of question, see data.js
     * @param {{ isLeaving: boolean, maxTries: number }} state isLeaving: the player is asked to confirm
     */
    function render(game, question, { isLeaving, maxTries }) {
      const tone = isLeaving ? 'is-leaving' : { found: 'is-hit', shown: 'is-miss' }[game.phase] || '';
      element.className = `hud ${tone}`;
      element.innerHTML = `
        <div class="hud__progress">
          <span><span class="sr-only">Question </span>${game.index + 1}<small>/${game.queue.length}</small></span>
          <span class="hud__clock" data-time>${format.duration(game.clock.elapsed)}</span>
        </div>
        ${isLeaving ? leaveHtml() : playHtml(game, question, maxTries)}`;
    }

    /* ---------------------------------------------------------------- Small effects */

    /** "+1" flies from the region to the score. */
    function flyPoint({ clientX, clientY }) {
      const score = $('[data-score]', element);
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

    return {
      render,
      flyPoint,
      show() {
        element.classList.remove('is-hidden');
      },
      /** Hides the bar, and any "+1" still on its way. */
      hide() {
        $$('.fly-point', stage).forEach((point) => point.remove());
        element.classList.add('is-hidden');
      },
      showTime(ms) {
        $$('[data-time]', element).forEach((time) => { time.textContent = format.duration(ms); });
      },
      /** A shake after a wrong answer; the next render() ends it. */
      shake() {
        element.classList.add('is-wrong');
      },
      focus(action) {
        button(action).focus({ preventScroll: true });
      },
      nudge(action) {
        nudge(button(action));
      },
    };
  };
})(window);
