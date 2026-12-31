/*
 * Cartes interactives — double clicks. Many pupils double-click everything. The first click often puts another button, or
 * the map, under the pointer, and the second one is not meant for it: after "Suivant", it would press the "Je ne sais
 * pas" that has taken its place.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});

  const DOUBLE_CLICK = { delay: 400, distance: 24 }; // ms, pixels

  /** Cancels the second click of a double click when it lands on something else than the first one. */
  Atlas.ignoreStraySecondClicks = function ignoreStraySecondClicks() {
    const controlOf = (event) => event.target.closest('a, button, label, .map-view');
    let lastClick = { time: -Infinity, x: 0, y: 0, control: null };
    let isStray = false;

    // Capture phase: these listeners run before those of the buttons and of the map.
    global.addEventListener('pointerdown', (event) => {
      const isQuick = event.timeStamp - lastClick.time < DOUBLE_CLICK.delay
        && Math.hypot(event.clientX - lastClick.x, event.clientY - lastClick.y) < DOUBLE_CLICK.distance;
      isStray = isQuick && lastClick.control !== null && controlOf(event) !== lastClick.control;
      if (isStray) event.stopPropagation(); // the map chooses with this event, the buttons with the next one
    }, true);

    global.addEventListener('click', (event) => {
      if (!event.detail) return; // pressed with the keyboard
      if (isStray) {
        event.stopPropagation();
        event.preventDefault();
        lastClick.time = event.timeStamp;
      } else {
        lastClick = { time: event.timeStamp, x: event.clientX, y: event.clientY, control: controlOf(event) };
      }
    }, true);
  };
})(window);
