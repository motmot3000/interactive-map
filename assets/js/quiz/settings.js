/*
 * Cartes interactives — the settings of the quiz: the screen where a game is chosen, the choices remembered from one
 * visit to the next, and the records.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});
  const { icon } = Atlas;
  const { $, $$, nudge, escapeHtml, buttonHtml, format, store, isRecord, starsFor, starRow } = Atlas.utils;

  const LENGTHS = [10, 20, 'all'];

  /**
   * @param {object} quiz
   * @param {object} quiz.config window.ATLAS_MAP, from the data.js of the map
   * @param {string[]} quiz.codes codes of the regions
   * @param {Atlas.Sheet} quiz.sheet
   * @param {() => void} quiz.onStart "Commencer" was pressed
   */
  Atlas.createQuizSettings = function createQuizSettings({ config, codes, sheet, onStart }) {
    const { regions, questions, noun } = config;
    const { swatch } = Atlas.quizShared;
    const small = config.small || [];

    // The choices of the last visit, checked: the data of the map may have changed since.
    const saved = store.get(`quiz:${config.id}`, null) || {};
    const choices = {
      type: questions.some(({ id }) => id === saved.type) ? saved.type : questions[0].id,
      length: LENGTHS.includes(saved.length) ? saved.length : LENGTHS[0],
      small: saved.small !== false, // whether the very small regions are asked too
    };

    /** The type of question chosen, see `questions` in data.js. */
    const question = () => questions.find(({ id }) => id === choices.type);

    /** Regions that can be asked with these choices. */
    function pool() {
      const { prompt } = question();
      return codes.filter((code) => {
        if (!choices.small && small.includes(code)) return false;
        return prompt === 'code' || Boolean(regions[code][prompt]);
      });
    }

    /* ---------------------------------------------------------------- Records */

    /** One record per combination of settings. Pupils have saved records under this key: do not change its shape. */
    const recordKey = () => `record:${config.id}:${choices.type}:${choices.length}:${choices.small ? 1 : 0}`;

    /** The best game with these settings, or null. */
    function savedRecord() {
      const record = store.get(recordKey(), null);
      return isRecord(record) ? record : null;
    }

    /**
     * Keeps the best game: most regions found on the first try, then the shortest time.
     * @param {{ hits: number, total: number, time: number }} game
     * @returns {string | null} the badge to show when this game is the new record
     */
    function saveRecord({ hits, total, time }) {
      const best = savedRecord();
      if (!hits || (best && (hits < best.hits || (hits === best.hits && time >= best.time)))) return null;
      store.set(recordKey(), { hits, total, time });
      return best ? 'Nouveau record' : 'Premier record';
    }

    /* ---------------------------------------------------------------- Screen */

    function recordHtml() {
      const record = savedRecord();
      if (!record) return '<span>Pas encore de record pour ce réglage.</span>';
      return `
        <span class="record__label">${icon('award')} Ton record</span>
        ${starRow(starsFor(record.hits, record.total))}
        <strong>${record.hits}/${record.total} · ${format.duration(record.time)}</strong>`;
    }

    /** A question with buttons as answers. */
    const choiceHtml = (legend, name, values, labelOf) => `
      <fieldset>
        <legend>${legend}</legend>
        <div class="segmented segmented--block">
          ${values.map((v) => `<button type="button" data-${name}="${v}">${escapeHtml(labelOf(v))}</button>`).join('')}
        </div>
      </fieldset>`;

    const smallSwitchHtml = () => `
      <label class="switch">
        <span class="switch__label">
          ${escapeHtml(config.smallLabel)}
          <small>${escapeHtml(small.map((code) => regions[code].name).join(', '))}</small>
        </span>
        <input type="checkbox" data-small>
        <span class="switch__track" aria-hidden="true"></span>
      </label>`;

    function screenHtml() {
      const types = questions.map(({ id }) => id);
      const typeLabel = (type) => questions.find(({ id }) => id === type).label;
      return `
        <section class="setup" aria-labelledby="setup-title">
          <h2 id="setup-title">Quiz</h2>
          <p class="setup__lead">
            Retrouve chaque ${escapeHtml(noun.one)} sur la carte. Après trois essais, elle montre la réponse.
            <span class="setup__touch">Écarte deux doigts pour l'agrandir.</span>
          </p>
          ${choiceHtml('Je cherche…', 'type', types, typeLabel)}
          ${choiceHtml('Nombre de questions', 'length', LENGTHS, (length) => length)}
          ${small.length ? smallSwitchHtml() : ''}
          <div class="record" aria-live="polite"></div>
          <ul class="legend" aria-label="Légende de la correction">
            <li>${swatch('hit')}Trouvé du premier coup</li>
            <li>${swatch('retry')}Trouvé au 2e ou 3e essai</li>
            <li>${swatch('miss')}Manqué&nbsp;: la carte montre la bonne réponse</li>
          </ul>
        </section>`;
    }

    function render() {
      sheet.setContent({
        fitted: true,
        head: '',
        body: screenHtml(),
        foot: `
          <div class="actions">
            ${buttonHtml('start', 'Commencer', { icon: 'quiz', className: 'btn--primary btn--lg' })}
          </div>`,
      });

      $$('[data-type]', sheet.body).forEach((button) => button.addEventListener('click', () => {
        change({ type: button.dataset.type });
      }));
      $$('[data-length]', sheet.body).forEach((button) => button.addEventListener('click', () => {
        const { length } = button.dataset;
        change({ length: length === 'all' ? length : Number(length) });
      }));
      $('[data-small]', sheet.body)?.addEventListener('change', (event) => {
        change({ small: event.target.checked });
      });
      $('[data-act="start"]', sheet.foot).addEventListener('click', () => onStart());
      showChoices();
    }

    function change(update) {
      Object.assign(choices, update);
      store.set(`quiz:${config.id}`, choices);
      showChoices();
    }

    /** Writes the choices into the screen without rebuilding it: focus and scrolling stay where they are. */
    function showChoices() {
      const press = (name, value) => $$(`[data-${name}]`, sheet.body).forEach((button) => {
        button.setAttribute('aria-pressed', String(button.dataset[name] === String(value)));
      });
      press('type', choices.type);
      press('length', choices.length);
      $('[data-length="all"]', sheet.body).textContent = `Tous (${pool().length})`;
      const checkbox = $('[data-small]', sheet.body);
      if (checkbox) checkbox.checked = choices.small;
      $('.record', sheet.body).innerHTML = recordHtml();
    }

    return {
      choices,
      question,
      pool,
      saveRecord,
      render,
      /** Points at "Commencer" when the map is pressed before a game has begun. */
      nudgeStart: () => nudge($('[data-act="start"]', sheet.foot)),
    };
  };
})(window);
