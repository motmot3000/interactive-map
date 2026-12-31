/*
 * Cartes interactives — home page: the best quiz of each map, and the year in the footer.
 */
(function (global) {
  'use strict';

  const { $, $$, store, isRecord, starsFor, starRow } = global.Atlas.utils;

  $('[data-year]').textContent = String(new Date().getFullYear());

  // A map has one record per quiz setting (see recordKey() in quiz/settings.js); its card shows the best one.
  function showRecords() {
    $$('[data-record]').forEach((line) => {
      const records = store.list(`record:${line.dataset.record}:`).filter(isRecord);
      if (!records.length) return;
      const best = Math.max(...records.map(({ hits, total }) => starsFor(hits, total)));
      line.innerHTML = `<span>Ton record</span>${starRow(best)}`;
      line.hidden = false;
    });
  }

  showRecords();
  // Back may bring the page out of the browser's memory, as it was before the game: the scripts do not run again then.
  global.addEventListener('pageshow', (event) => { if (event.persisted) showRecords(); });
})(window);
