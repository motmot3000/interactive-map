/*
 * Cartes interactives — the report at the end of a game: stars, score, the mistakes to review on the map, and the legend
 * of the corrected map.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});
  const { icon } = Atlas;
  const { $, $$, escapeHtml, plural, buttonHtml, format, starsFor, starRow } = Atlas.utils;

  /** Title of the report, by number of stars. */
  const TITLES = ['Continue l’exploration', 'Expédition réussie', 'Bien joué\u00a0!', 'Sans faute, bravo\u00a0!'];

  /**
   * Shows the report in the notebook.
   * @param {object} report
   * @param {Atlas.Sheet} report.sheet
   * @param {object} report.config window.ATLAS_MAP, from the data.js of the map
   * @param {object} report.question the type of question of the game
   * @param {object} report.game the finished game, see start() in quiz.js
   * @param {string | null} report.record badge to show when this game is a record
   * @param {boolean} report.stopped the game was stopped before the end
   * @param {object} report.actions what the buttons do: replay(codes), playAgain(), openSettings(), showRegion(code)
   * @returns {string} the summary to tell screen readers
   */
  Atlas.showQuizReport = function showQuizReport({ sheet, config, question, game, record, stopped, actions }) {
    const { swatch, missedCodes, RESULT_NAMES } = Atlas.quizShared;
    const { results, clock, bestStreak, isReview } = game;
    const total = results.size;
    const count = { hit: 0, retry: 0, miss: 0 };
    results.forEach((result) => { count[result] += 1; });
    const toReview = missedCodes(results);
    const stars = starsFor(count.hit, total);
    const title = stopped ? 'Partie arrêtée' : TITLES[stars];
    const context = [config.title, question.label, ...(isReview ? ['révision des erreurs'] : [])].join(' · ');

    /** One button per region to review: it shows the region on the map. */
    function chipHtml(code) {
      const result = results.get(code);
      const name = escapeHtml(config.regions[code].name);
      return `
        <button type="button" class="chip" data-code="${escapeHtml(code)}">
          ${swatch(result)}${name}<span class="sr-only">, ${RESULT_NAMES[result]}</span>
        </button>`;
    }

    function bodyHtml() {
      const badge = `<span class="report__record">${icon('award')}${record}</span>`;
      return `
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
              <div class="chips">${toReview.map(chipHtml).join('')}</div>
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
        </section>`;
    }

    function footHtml() {
      const reviewLabel = toReview.length > 1 ? `Rejouer mes ${toReview.length} erreurs` : 'Rejouer mon erreur';
      const review = buttonHtml('review', reviewLabel, { icon: 'replay', className: 'btn--primary btn--lg' });
      return `
        <div class="actions">
          ${toReview.length ? review : ''}
          <div class="actions__row">
            ${buttonHtml('again', 'Nouvelle partie', { icon: 'quiz', className: toReview.length ? '' : 'btn--primary' })}
            ${buttonHtml('settings', 'Réglages', { icon: 'settings' })}
          </div>
        </div>`;
    }

    sheet.setContent({ fitted: true, head: '', body: bodyHtml(), foot: footHtml() });

    $('[data-act="review"]', sheet.foot)?.addEventListener('click', () => actions.replay(toReview));
    $('[data-act="again"]', sheet.foot).addEventListener('click', () => actions.playAgain());
    $('[data-act="settings"]', sheet.foot).addEventListener('click', () => actions.openSettings());
    $$('.chip', sheet.body).forEach((chip) => {
      chip.addEventListener('click', () => actions.showRegion(chip.dataset.code));
    });
    sheet.linkToMap(sheet.body.firstElementChild);
    return `${title} : ${count.hit} sur ${total}, ${stars} ${plural(stars, 'étoile')} sur 3.`;
  };
})(window);
