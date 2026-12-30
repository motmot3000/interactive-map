/*
 * Cartes interactives — home page: the best quiz of each map, and the year in the footer.
 */
(function (global) {
  'use strict';

  const { $, $$, store, starsFor, starRow } = global.Atlas.utils;

  $('[data-year]').textContent = String(new Date().getFullYear());

  // A map has one record per quiz setting (see recordKey in atlas-quiz.js); its card shows the best one.
  $$('[data-record]').forEach((line) => {
    const records = store.list(`record:${line.dataset.record}:`).filter(Boolean);
    if (!records.length) return;
    const best = Math.max(...records.map(({ hits, total }) => starsFor(hits, total)));
    line.innerHTML = `<span>Ton record</span>${starRow(best)}`;
    line.hidden = false;
  });
})(window);
