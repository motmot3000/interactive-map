/*
 * Cartes interactives — what the screens of the quiz share: the question asked, the results in words and in legend
 * samples, and what a screen reader hears.
 *
 * The result of a question is 'hit' (found at the first try), 'retry' (second or third try) or 'miss'.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});
  const { plural } = Atlas.utils;

  /** What the colours and patterns of the corrected map say to the eye, in words. */
  const RESULT_NAMES = { hit: 'trouvé du premier coup', retry: 'trouvé au 2e ou 3e essai', miss: 'manqué' };

  /** Parts of the map, from north to south, then from west to east. */
  const PLACES = [
    ['au nord-ouest', 'au nord', 'au nord-est'],
    ["à l'ouest", 'au centre', "à l'est"],
    ['au sud-ouest', 'au sud', 'au sud-est'],
  ];

  /** What is asked about a region: its name, its capital, its number... */
  const askedValue = (regions, { prompt }, code) => (prompt === 'code' ? code : regions[code][prompt]);

  /** Sample of a correction, with its pattern: colour never carries the meaning alone. */
  const swatch = (result) => `
    <svg class="swatch swatch--${result}" viewBox="0 0 22 16" aria-hidden="true" focusable="false">
      <rect width="22" height="16" rx="3"/>
    </svg>`;

  /** Number of regions found at the first try. */
  const countHits = (results) => [...results.values()].filter((result) => result === 'hit').length;

  /** Regions not found at the first try: those to review. */
  const missedCodes = (results) => [...results.keys()].filter((code) => results.get(code) !== 'hit');

  /**
   * What a screen reader says of the region reached with the arrows. During a game it tells what the blank map shows to
   * the others: where the region is and what surrounds it, but its name only once it has been played.
   */
  function describeRegion(code, { map, noun, nameOf, status, results }) {
    const result = status !== 'settings' && results.get(code);
    if (result) return `${nameOf(code)}, ${RESULT_NAMES[result]}`;
    if (status === 'report') return nameOf(code);

    const { x, y, neighbors } = map.region(code);
    const { homeBox } = map;
    const third = (value, start, size) => Math.max(0, Math.min(2, Math.floor((value - start) / size * 3)));
    const place = PLACES[third(y, homeBox.y, homeBox.h)][third(x, homeBox.x, homeBox.w)];
    const around = neighbors.length ? `${neighbors.length} ${plural(neighbors.length, 'voisin')}` : 'sans voisin';
    const played = status === 'play' ? neighbors.filter((other) => results.has(other)).map(nameOf) : [];
    return `${noun.one} sans nom, ${place}, ${around}${played.length ? `, dont ${played.join(', ')}` : ''}`;
  }

  Atlas.quizShared = { RESULT_NAMES, askedValue, swatch, countHits, missedCodes, describeRegion };
})(window);
