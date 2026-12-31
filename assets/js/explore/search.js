/*
 * Cartes interactives — the search of a map: by name, capital, code or region, and forgiving of typos.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});
  const { fold } = Atlas.utils;

  /** Rank of the matches found through the name of the region only. */
  const RANK_BY_REGION = 6;

  /** Number of one-letter changes that turn one word into the other (Levenshtein distance). */
  function editDistance(a, b) {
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

  const startsWord = (text, query) => ` ${text}`.includes(` ${query}`);

  /**
   * How well a region matches: 0 is the best, null is no match. Without ranks, "Loire" + Enter would open Cher: the first
   * department, in number order, to belong to the region "Centre-Val de Loire".
   */
  function rank({ key, name, capital, region, other }, query) {
    const words = query.split(' ');
    const hasAllWords = (text) => words.every((word) => text.includes(word));
    if (key === query || key === `0${query}` || name === query) return 0; // exact code or name
    if (name.startsWith(query)) return 1;
    if (startsWord(name, query)) return 2;                                // start of a word of the name
    if (startsWord(capital, query) || startsWord(other, query)) return 3; // capital, official name, other name
    if (key.startsWith(query) || name.includes(query) || capital.includes(query)) return 4;
    if (hasAllWords(`${name} ${capital} ${other}`)) return 5;             // words in any order
    return hasAllWords(`${name} ${capital} ${other} ${region}`) ? RANK_BY_REGION : null;
  }

  /**
   * Builds the search of a map.
   * @param {Record<string, object>} regions the regions of data.js
   * @param {string[]} codes in the order of the list
   * @returns {(text: string) => { matches: { code: string, viaRegion: boolean }[], guesses: boolean }} the best match
   *   comes first, because Enter opens it. `guesses` means nothing matched and these are likely misspellings.
   */
  Atlas.createSearch = function createSearch(regions, codes) {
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

    /** Regions whose name or capital is one or two letters away from the query ("portugual", "zurick"). */
    function guess(query) {
      const allowed = query.length < 4 ? 0 : query.length < 7 ? 1 : 2;
      if (!allowed) return [];
      const isClose = (word) => editDistance(query, word) <= allowed
        || editDistance(query, word.slice(0, query.length)) <= allowed; // word not finished yet
      return entries.filter(({ name, capital }) => isClose(name) || isClose(capital));
    }

    return function search(text) {
      const query = fold(text);
      if (!query) return { matches: codes.map((code) => ({ code, viaRegion: false })), guesses: false };

      const matches = entries
        .map((entry) => ({ code: entry.code, rank: rank(entry, query) }))
        .filter((match) => match.rank !== null)
        .sort((a, b) => a.rank - b.rank) // stable: the order of the list remains within a rank
        .map((match) => ({ code: match.code, viaRegion: match.rank === RANK_BY_REGION }));
      if (matches.length) return { matches, guesses: false };

      return { matches: guess(query).map(({ code }) => ({ code, viaRegion: false })), guesses: true };
    };
  };
})(window);
