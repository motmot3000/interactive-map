/*
 * Cartes interactives — the HTML of Explore mode: search field, list of the regions, card of a region.
 * These functions only write HTML; explore.js puts it on screen and reacts to it.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});
  const { icon } = Atlas;
  const { escapeHtml, plural, buttonHtml, format } = Atlas.utils;

  /** How the facts of data.js are written, by `format`: (value, config) -> HTML. The others are shown as they are. */
  const FACT_FORMATS = {
    population: (count, { populationYear }) => `${format.population(count)} <small>(${populationYear})</small>`,
    area: (squareKm) => format.area(squareKm),
    eu: (year) => (year ? `Membre depuis ${year}` : 'Non membre'),
  };

  /** @param {object} config window.ATLAS_MAP, from the data.js of the map */
  Atlas.createExploreViews = function createExploreViews(config) {
    const { regions, noun } = config;
    const nameOf = (code) => regions[code].name;
    const flagOf = (code) => (regions[code].flag ? config.flags + regions[code].flag : null);

    /* ---------------------------------------------------------------- Head and foot of the notebook */

    function searchHtml() {
      const hint = escapeHtml(noun.search);
      return `
        <label class="search">
          <span class="sr-only">Rechercher : ${hint}</span>
          ${icon('search')}
          <input type="search" autocomplete="off" spellcheck="false" placeholder="${hint}">
          <button type="button" class="icon-btn search__clear" aria-label="Effacer la recherche">${icon('close')}</button>
        </label>`;
    }

    const namesSwitchHtml = (checked) => `
      <label class="switch names-switch">
        <span>Noms sur la carte</span>
        <input type="checkbox"${checked ? ' checked' : ''}>
        <span class="switch__track" aria-hidden="true"></span>
      </label>`;

    /* ---------------------------------------------------------------- List */

    /** What stands above the list: a hint, the number of results, or the "did you mean" message. */
    function listHeadHtml({ matches, guesses }, query, total) {
      if (!query) {
        const order = config.sort === 'code' ? 'Par numéro' : 'De A à Z';
        return `
          <p class="index__hint">Choisis un ${escapeHtml(noun.one)}, ici ou sur la carte.</p>
          <p class="index__meta"><span>${total} ${escapeHtml(noun.many)}</span><span>${order}</span></p>`;
      }
      if (!guesses) {
        return `<p class="index__meta is-search"><span>${matches.length} ${plural(matches.length, 'résultat')}</span></p>`;
      }
      const next = matches.length
        ? '<p>Tu cherches peut-être&nbsp;:</p>'
        : `<p>Vérifie l'orthographe, ou cherche autrement&nbsp;: ${escapeHtml(noun.search.toLowerCase())}.</p>
           ${buttonHtml('reset', `Voir tous les ${noun.many}`, { icon: 'list' })}`;
      return `
        <div class="index__empty">
          <strong>Aucun résultat pour «&nbsp;${escapeHtml(query)}&nbsp;»</strong>
          ${next}
        </div>`;
    }

    /** One row: flag, name, code. Without a flag, the code comes first. */
    function rowHtml({ code, viaRegion }) {
      const { name, capital, region, square } = regions[code];
      const flag = flagOf(code);
      const badge = `<span class="code">${escapeHtml(code)}</span>`;
      const image = `<img class="index__flag${square ? ' index__flag--square' : ''}" src="${escapeHtml(flag)}"
        alt="" loading="lazy" width="42" height="28">`;
      // A department found through its region says so: "Bourges · Centre-Val de Loire".
      const detail = viaRegion ? `${capital} · ${region}` : capital;
      return `
        <li>
          <button type="button" class="index__item" data-code="${escapeHtml(code)}">
            ${flag ? image : badge}
            <span class="index__text">
              <span class="index__name">${escapeHtml(name)}</span>
              <span class="index__sub">${escapeHtml(detail)}</span>
            </span>
            ${flag ? badge : ''}
          </button>
        </li>`;
    }

    /**
     * @param {{ matches: object[], guesses: boolean }} found what the search gives, see search.js
     * @param {string} query what is typed in the search field
     * @param {number} total number of regions of the map
     */
    function listHtml(found, query, total) {
      const rows = found.matches.map(rowHtml).join('');
      return `
        ${listHeadHtml(found, query, total)}
        ${rows && `<ul class="index__list" role="list">${rows}</ul>`}
        <p class="sources sources--list">${config.sources}</p>`;
    }

    /* ---------------------------------------------------------------- Card */

    function factHtml({ key, label, format: formatName, wide }, region) {
      const value = region[key];
      const text = FACT_FORMATS[formatName] ? FACT_FORMATS[formatName](value, config) : escapeHtml(value ?? '—');
      return `<div${wide ? ' class="is-wide"' : ''}><dt>${escapeHtml(label)}</dt><dd>${text}</dd></div>`;
    }

    /** Neighbours in alphabetical order; those outside the map are named but cannot be opened. */
    function neighborsHtml({ neighbors, neighborsOutside }) {
      if (!neighbors.length && !neighborsOutside.length) return '';
      const inside = [...neighbors]
        .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'fr'))
        .map((c) => `<button type="button" class="chip" data-code="${escapeHtml(c)}">${escapeHtml(nameOf(c))}</button>`);
      const outside = neighborsOutside.map((name) => `
        <span class="chip chip--static" title="Hors de cette carte">
          ${escapeHtml(name)}<span class="sr-only"> (hors de cette carte)</span>
        </span>`);
      return `
        <section class="card__section">
          <h3>${escapeHtml(noun.neighbors)}</h3>
          <div class="chips">${[...inside, ...outside].join('')}</div>
        </section>`;
    }

    /**
     * @param {string} code
     * @param {object} shape the region on the map (see MapView._readRegions), for its neighbours
     * @param {string} backLabel text of the button going back
     */
    function cardHtml(code, shape, backLabel) {
      const region = regions[code];
      const flag = flagOf(code);
      const badge = `<span class="card__badge" aria-hidden="true">${escapeHtml(code)}</span>`;
      const image = `<img class="card__flag${region.square ? ' card__flag--square' : ''}" src="${escapeHtml(flag)}"
        alt="Drapeau : ${escapeHtml(region.name)}">`;
      return `
        <article class="card" aria-labelledby="card-title">
          <div class="card__nav">
            ${buttonHtml('back', backLabel, { icon: 'back', className: 'btn--quiet' })}
            ${flag ? `<span class="code">${escapeHtml(code)}</span>` : ''}
          </div>
          <div class="card__head">
            <div>
              <h2 id="card-title" tabindex="-1">${escapeHtml(region.name)}</h2>
              ${region.official ? `<p class="card__official">${escapeHtml(region.official)}</p>` : ''}
            </div>
            ${flag ? image : badge}
          </div>
          <dl class="facts">${config.facts.map((fact) => factHtml(fact, region)).join('')}</dl>
          ${region.note ? `<p class="card__note">${escapeHtml(region.note)}</p>` : ''}
          ${neighborsHtml(shape)}
          <div class="card__actions">
            ${buttonHtml('locate', 'Centrer', { icon: 'locate' })}
            ${buttonHtml('quiz', 'Se tester', { icon: 'quiz', className: 'btn--primary' })}
          </div>
          <p class="sources">${config.sources}</p>
        </article>`;
    }

    return { searchHtml, namesSwitchHtml, listHtml, cardHtml };
  };
})(window);
