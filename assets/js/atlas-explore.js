/*
 * Cartes interactives — Explore mode: the search, the list of regions, and the card of each region.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});
  const { icon } = Atlas;
  const { $, $$, escapeHtml, fold, plural, buttonHtml, format } = Atlas.utils;

  /* ------------------------------------------------------------------ Search */
  /** Number of one-letter corrections that turn one word into the other (Levenshtein distance). */
  function corrections(a, b) {
    let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i += 1) {
      const row = [i];
      for (let j = 1; j <= b.length; j += 1) {
        const change = a[i - 1] === b[j - 1] ? 0 : 1;
        row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + change);
      }
      previous = row;
    }
    return previous[b.length];
  }

  /**
   * Builds the search of a map.
   * @param {Record<string, object>} regions the regions of data.js
   * @param {string[]} codes in the order of the list
   * @returns {(text: string) => { matches: { code: string, viaRegion: boolean }[], guesses: boolean }} the best match
   *   comes first, because Enter opens it. `guesses` means nothing matched and these are likely misspellings.
   */
  function createSearch(regions, codes) {
    const entries = codes.map((code) => {
      const { name, capital, region, official, aliases } = regions[code];
      return {
        code,
        key: fold(code),
        name: fold(name),
        capital: fold(capital),
        region: fold(region),
        other: fold(`${official || ''} ${aliases || ''}`),
      };
    });

    const startsWord = (text, query) => ` ${text}`.includes(` ${query}`);

    /**
     * 0 is the best rank, null is no match. Without ranks, "Loire" + Enter would open Cher: the first department, in
     * number order, to belong to the region "Centre-Val de Loire".
     */
    function rank({ key, name, capital, region, other }, query) {
      if (key === query || key === `0${query}` || name === query) return 0;
      if (name.startsWith(query)) return 1;
      if (startsWord(name, query)) return 2;
      if (startsWord(capital, query) || startsWord(other, query)) return 3;
      if (key.startsWith(query) || name.includes(query) || capital.includes(query)) return 4;
      const words = query.split(' ');
      if (words.every((word) => `${name} ${capital} ${other}`.includes(word))) return 5;
      return words.every((word) => `${name} ${capital} ${other} ${region}`.includes(word)) ? 6 : null;
    }

    /** Regions whose name or capital is one or two letters away from the query ("portugual", "zurick"). */
    function guess(query) {
      const allowed = query.length < 4 ? 0 : query.length < 7 ? 1 : 2;
      if (!allowed) return [];
      const isClose = (word) => corrections(query, word) <= allowed
        || corrections(query, word.slice(0, query.length)) <= allowed; // word not finished yet
      return entries.filter(({ name, capital }) => isClose(name) || isClose(capital));
    }

    return function search(text) {
      const query = fold(text);
      if (!query) return { matches: codes.map((code) => ({ code, viaRegion: false })), guesses: false };
      const matches = entries
        .map((entry) => ({ code: entry.code, rank: rank(entry, query) }))
        .filter((match) => match.rank !== null)
        .sort((a, b) => a.rank - b.rank) // stable: the order of the list remains within a rank
        .map((match) => ({ code: match.code, viaRegion: match.rank === 6 }));
      if (matches.length) return { matches, guesses: false };
      return { matches: guess(query).map(({ code }) => ({ code, viaRegion: false })), guesses: true };
    };
  }

  /* ------------------------------------------------------------------ Mode */
  /**
   * @param {object} app
   * @param {object} app.config           window.ATLAS_MAP, from the data.js of the map
   * @param {string[]} app.codes          codes of the regions, in the order of the list
   * @param {Atlas.MapView} app.map
   * @param {Atlas.Sheet} app.sheet
   * @param {object} app.prefs            preferences kept in the browser ({ labels, sound })
   * @param {() => void} app.savePrefs
   * @param {(text: string) => void} app.announce  tells screen readers
   * @param {object} app.address          address bar and Back button, see atlas-app.js
   * @param {() => void} app.openQuiz
   */
  Atlas.createExplore = function createExplore(app) {
    const { config, codes, map, sheet, prefs, savePrefs, announce, address, openQuiz } = app;
    const { regions, noun } = config;
    const search = createSearch(regions, codes);

    let selected = null;   // code of the open card, null when the list is shown
    let query = '';
    let listScroll = 0;    // where the list was when the card was opened

    const nameOf = (code) => regions[code].name;
    const flagOf = (code) => (regions[code].flag ? config.flags + regions[code].flag : null);

    /* ---------------------------------------------------------------- Head and foot of the sheet */
    /** Search field and "names" switch: they stay while the list and the cards come and go between them. */
    function renderFrame() {
      const hint = escapeHtml(noun.search);
      sheet.setContent({
        head: `
          <label class="search">
            <span class="sr-only">Rechercher : ${hint}</span>
            ${icon('search')}
            <input type="search" autocomplete="off" spellcheck="false" placeholder="${hint}">
            <button type="button" class="icon-btn search__clear" aria-label="Effacer la recherche">${icon('close')}</button>
          </label>`,
        foot: `
          <label class="switch names-switch">
            <span>Noms sur la carte</span>
            <input type="checkbox"${prefs.labels ? ' checked' : ''}>
            <span class="switch__track" aria-hidden="true"></span>
          </label>`,
      });

      setQuery(query);
      const input = $('input', sheet.head);
      input.addEventListener('input', () => {
        setQuery(input.value);
        if (selected) close({ focus: false });
        else renderList();
        announceResults();
      });
      input.addEventListener('focus', () => {
        input.select(); // typing starts a new search
        // On a phone the keyboard hides the lower half of the screen: the field and its results move to the top.
        if (sheet.narrow) sheet.resize('full', { instant: true });
      });
      // Left empty: the map takes its place back. Not at once, or the row being pressed would slide from under the finger.
      input.addEventListener('blur', () => setTimeout(() => {
        const isOver = !query && !selected && document.activeElement !== input;
        if (isOver && sheet.size === 'full') sheet.resize('half');
      }, 300));
      input.addEventListener('keydown', (event) => {
        const first = $('.index__item', sheet.body);
        if (event.key === 'Enter' && query && first) first.click();
        if (event.key === 'ArrowDown' && first) {
          event.preventDefault();
          first.focus();
        }
      });
      $('.search__clear', sheet.head).addEventListener('click', () => {
        clearSearch();
        input.focus();
      });

      $('input', sheet.foot).addEventListener('change', (event) => {
        prefs.labels = event.target.checked;
        savePrefs();
        showNames();
      });
    }

    const showNames = () => map.setLabelMode(prefs.labels ? 'names' : 'none');

    function setQuery(text) {
      query = text;
      const input = $('input', sheet.head);
      if (input.value !== text) input.value = text;
      $('.search__clear', sheet.head).hidden = !text;
    }

    function clearSearch() {
      setQuery('');
      if (!selected) renderList();
    }

    function announceResults() {
      const { matches, guesses } = search(query);
      const count = matches.length;
      if (!guesses) announce(`${count} ${plural(count, 'résultat')}`);
      else if (!count) announce('Aucun résultat');
      else announce(`Aucun résultat. Tu cherches peut-être : ${matches.map(({ code }) => nameOf(code)).join(', ')}.`);
    }

    /* ---------------------------------------------------------------- List */
    function listHead({ matches, guesses }) {
      if (!query) {
        const order = config.sort === 'code' ? 'Par numéro' : 'De A à Z';
        return `
          <p class="index__hint">Choisis un ${escapeHtml(noun.one)}, ici ou sur la carte.</p>
          <p class="index__meta"><span>${codes.length} ${escapeHtml(noun.many)}</span><span>${order}</span></p>`;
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

    /** Flag, name, code; without a flag, the code comes first. */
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

    function renderList() {
      const found = search(query);
      const rows = found.matches.map(rowHtml).join('');
      sheet.setContent({
        body: `
          ${listHead(found)}
          ${rows && `<ul class="index__list" role="list">${rows}</ul>`}
          <p class="sources sources--list">${config.sources}</p>`,
      });

      $('[data-act="reset"]', sheet.body)?.addEventListener('click', () => {
        clearSearch();
        $('input', sheet.head).focus();
      });
      const list = $('.index__list', sheet.body);
      if (!list) return;
      sheet.linkToMap(list);
      list.addEventListener('click', (event) => {
        const row = event.target.closest('.index__item');
        if (row) open(row.dataset.code, { from: 'list' });
      });
      list.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        const items = $$('.index__item', list);
        const next = items.indexOf(event.target) + (event.key === 'ArrowDown' ? 1 : -1);
        if (next < 0) $('input', sheet.head).focus();
        else items[next]?.focus();
      });
    }

    /* ---------------------------------------------------------------- Card */
    /** How the facts of data.js are written, by `format`; the others are shown as they are. */
    const factFormats = {
      population: (count, { populationYear }) => `${format.population(count)} <small>(${populationYear})</small>`,
      area: (squareKm) => format.area(squareKm),
      eu: (year) => (year ? `Membre depuis ${year}` : 'Non membre'),
    };

    function factHtml({ key, label, format: name, wide }, region) {
      const value = region[key];
      const text = factFormats[name] ? factFormats[name](value, region) : escapeHtml(value ?? '—');
      return `<div${wide ? ' class="is-wide"' : ''}><dt>${escapeHtml(label)}</dt><dd>${text}</dd></div>`;
    }

    function neighborsHtml(code) {
      const { neighbors, neighborsOutside } = map.region(code);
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

    function renderCard(code) {
      const region = regions[code];
      const flag = flagOf(code);
      const badge = `<span class="card__badge" aria-hidden="true">${escapeHtml(code)}</span>`;
      const image = `<img class="card__flag${region.square ? ' card__flag--square' : ''}" src="${escapeHtml(flag)}"
        alt="Drapeau : ${escapeHtml(region.name)}">`;
      const back = query ? 'Retour aux résultats' : `Tous les ${noun.many}`;
      sheet.setContent({
        body: `
          <article class="card" aria-labelledby="card-title">
            <div class="card__nav">
              ${buttonHtml('back', back, { icon: 'back', className: 'btn--quiet' })}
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
            ${neighborsHtml(code)}
            <div class="card__actions">
              ${buttonHtml('locate', 'Centrer', { icon: 'locate' })}
              ${buttonHtml('quiz', 'Se tester', { icon: 'quiz', className: 'btn--primary' })}
            </div>
            <p class="sources">${config.sources}</p>
          </article>`,
      });

      $('[data-act="back"]', sheet.body).addEventListener('click', () => close());
      $('[data-act="locate"]', sheet.body).addEventListener('click', () => map.flyTo(code, { maxZoom: config.maxZoom }));
      $('[data-act="quiz"]', sheet.body).addEventListener('click', openQuiz);
      const chips = $('.chips', sheet.body);
      if (!chips) return;
      sheet.linkToMap(chips);
      chips.addEventListener('click', (event) => {
        const chip = event.target.closest('button');
        if (chip) open(chip.dataset.code, { from: 'neighbor' });
      });
    }

    /**
     * Opens the card of a region.
     * @param {string} code
     * @param {{ from: 'map' | 'list' | 'neighbor' | 'address' }} source where the choice was made: it decides how far
     *   the map moves, and whether the keyboard focus goes to the card
     */
    function open(code, { from }) {
      if (!regions[code]) return;
      if (code === selected) {
        if (from === 'map') map.flyTo(code, { maxZoom: 5 }); // second click on the same region: look closer
        return;
      }
      const fromList = !selected;
      if (fromList) listScroll = sheet.body.scrollTop;
      if (selected) map.setState(selected, 'selected', false);
      selected = code;
      map.setState(code, 'selected');
      renderCard(code);
      if (sheet.size !== 'half') sheet.resize('half'); // the map has to be seen too
      map.flyTo(code, from === 'map' ? { ifNeeded: true, maxZoom: 4 } : { maxZoom: 6 });

      if (from !== 'address') address[fromList ? 'push' : 'replace'](code);
      announce(`Fiche ouverte : ${nameOf(code)}`);
      if (from === 'list' || from === 'neighbor') $('#card-title').focus({ preventScroll: true });
    }

    /**
     * Goes back to the list, at the place where it was left.
     * @param {{ from?: 'panel' | 'address', focus?: boolean }} [options]
     */
    function close({ from = 'panel', focus = true } = {}) {
      if (!selected) return;
      const last = selected;
      selected = null;
      map.setState(last, 'selected', false);
      renderList();
      // A region chosen on the map is not always among the results of the search.
      const row = $(`.index__item[data-code="${last}"]`, sheet.body) || $('.index__item', sheet.body);
      if (focus && row) {
        sheet.body.scrollTop = listScroll;
        row.scrollIntoView({ block: 'nearest' });
        row.focus({ preventScroll: true });
      }
      if (from !== 'address') address.leave();
    }

    return {
      /** Code of the open card, or null. */
      get selected() { return selected; },
      open,
      close,

      enter() {
        showNames();
        renderFrame();
        if (selected) {
          map.setState(selected, 'selected');
          renderCard(selected);
        } else {
          renderList();
        }
        sheet.show();
      },

      /** Leaves the card open behind the quiz: it is there again on the way back. */
      leave() {
        if (selected) map.setState(selected, 'selected', false);
      },
    };
  };
})(window);
