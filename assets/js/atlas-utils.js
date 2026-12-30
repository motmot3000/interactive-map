/*
 * Cartes interactives — helpers shared by the home page and the maps.
 *
 * How the scripts fit together: there is no build step, and the site must also work when index.html is opened straight
 * from disk, where browsers refuse ES modules. Every file is therefore a classic script that adds to one global,
 * `Atlas`, and the order of the <script> tags is the order of the dependencies:
 *
 *   icons -> utils -> sound -> map (engine) -> sheet (panel) -> explore, quiz (modes) -> app (wiring)
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});

  /* ------------------------------------------------------------------ Page */
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

  const prefersReducedMotion = () => global.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Small bounce that points at the control the visitor is looking for. */
  function nudge(element) {
    if (!element || prefersReducedMotion()) return;
    element.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.05)' }, { transform: 'scale(1)' }],
      { duration: 320, easing: 'ease-out' },
    );
  }

  /* ------------------------------------------------------------------ Text */
  const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  /** Escapes a value before it goes into an HTML template. */
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ENTITIES[char]);

  /** Search form of a text, without accents, case, apostrophes or hyphens: "Côte-d'Or" becomes "cote d or". */
  const fold = (text) => String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  /** French plural: 0 and 1 are both singular. */
  const plural = (count, word) => (count > 1 ? `${word}s` : word);

  /**
   * HTML of a button. The click handlers find it through data-act.
   * @param {string} act
   * @param {string} label
   * @param {{ icon?: string, className?: string }} [options] name of an icon, and extra classes (btn--primary...)
   */
  const buttonHtml = (act, label, { icon = '', className = '' } = {}) => `
    <button type="button" class="btn ${className}" data-act="${act}">
      ${icon && Atlas.icon(icon)}<span>${escapeHtml(label)}</span>
    </button>`;

  /* ------------------------------------------------------------------ Numbers, written the French way */
  const format = {
    population(count) {
      if (count == null) return '—';
      if (count < 1e6) return `${count.toLocaleString('fr-FR')} hab.`;
      const millions = count / 1e6;
      return `${millions.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} ${millions >= 2 ? 'millions' : 'million'}`;
    },

    area: (squareKm) => (squareKm == null ? '—' : `${squareKm.toLocaleString('fr-FR')} km²`),

    /** 83 000 ms becomes "1:23". */
    duration(ms) {
      const seconds = Math.max(0, Math.round(ms / 1000));
      return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    },
  };

  /* ------------------------------------------------------------------ Storage
   * Preferences and records stay in the visitor's browser, under the "cartes:" prefix; nothing is sent anywhere.
   * Private windows may refuse storage: reads then give the fallback and writes are dropped, the app still works. */
  const PREFIX = 'cartes:';

  const store = {
    get(key, fallback) {
      try {
        const saved = global.localStorage.getItem(PREFIX + key);
        return saved === null ? fallback : JSON.parse(saved);
      } catch {
        return fallback;
      }
    },

    set(key, value) {
      try {
        global.localStorage.setItem(PREFIX + key, JSON.stringify(value));
      } catch { /* storage refused */ }
    },

    /** Every saved value whose key starts with `start`. */
    list(start) {
      try {
        return Object.keys(global.localStorage)
          .filter((key) => key.startsWith(PREFIX + start))
          .map((key) => store.get(key.slice(PREFIX.length), null));
      } catch {
        return [];
      }
    },
  };

  /* ------------------------------------------------------------------ Quiz stars */
  /** Three stars for a perfect game, two from 80 % found on the first try, one from 50 %. */
  function starsFor(hits, total) {
    const share = total ? hits / total : 0;
    if (share >= 1) return 3;
    if (share >= 0.8) return 2;
    return share >= 0.5 ? 1 : 0;
  }

  const starRow = (count) => {
    const stars = [0, 1, 2].map((i) => Atlas.icon('star', i < count ? 'is-on' : '')).join('');
    return `<span class="stars" role="img" aria-label="${count} ${plural(count, 'étoile')} sur 3">${stars}</span>`;
  };

  Atlas.utils = {
    $, $$, prefersReducedMotion, nudge, escapeHtml, fold, plural, buttonHtml, format, store, starsFor, starRow,
  };
})(window);
