/*
 * Cartes interactives — Explore mode: the search, the list of regions, and the card of each one.
 * The search itself is in search.js and the HTML in views.js; this file puts them on screen and reacts.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});
  const { $, $$, plural } = Atlas.utils;

  /**
   * @param {object} app
   * @param {object} app.config           window.ATLAS_MAP, from the data.js of the map
   * @param {string[]} app.codes          codes of the regions, in the order of the list
   * @param {Atlas.MapView} app.map
   * @param {Atlas.Sheet} app.sheet
   * @param {object} app.prefs            preferences kept in the browser ({ labels, sound })
   * @param {() => void} app.savePrefs
   * @param {(text: string) => void} app.announce  tells screen readers
   * @param {object} app.address          address bar and Back button, see app/address-bar.js
   * @param {() => void} app.openQuiz
   */
  Atlas.createExplore = function createExplore(app) {
    const { config, codes, map, sheet, prefs, savePrefs, announce, address, openQuiz } = app;
    const { regions, noun } = config;
    const search = Atlas.createSearch(regions, codes);
    const views = Atlas.createExploreViews(config);

    let selected = null;   // code of the open card, null when the list is shown
    let query = '';
    let listScroll = 0;    // where the list was when the card was opened

    const nameOf = (code) => regions[code].name;
    const showNames = () => map.setLabelMode(prefs.labels ? 'names' : 'none');

    /* ---------------------------------------------------------------- Search field and "names" switch
     * They stay in place while the list and the cards come and go between them. */

    function renderFrame() {
      sheet.setContent({ head: views.searchHtml(), foot: views.namesSwitchHtml(prefs.labels) });
      setQuery(query);
      bindSearch($('input', sheet.head));
      $('input', sheet.foot).addEventListener('change', (event) => {
        prefs.labels = event.target.checked;
        savePrefs();
        showNames();
      });
    }

    function bindSearch(input) {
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
    }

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

    function renderList() {
      sheet.setContent({ body: views.listHtml(search(query), query, codes.length) });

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
      // Up and down arrows move from row to row, and back to the search field from the first one.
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

    function renderCard(code) {
      const backLabel = query ? 'Retour aux résultats' : `Tous les ${noun.many}`;
      sheet.setContent({ body: views.cardHtml(code, map.region(code), backLabel) });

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
