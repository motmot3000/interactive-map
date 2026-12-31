/*
 * Cartes interactives — the address bar and the Back button of a map page.
 *
 * The list, a card and the quiz are three steps: Back undoes the last one instead of leaving the map, which is what one
 * expects on a phone. Going from card to card stays on the same step, so Back returns to the list at once.
 *
 * The screen changes first, and `target` says where the browser has to follow: which hash, and how many steps added by
 * this page (at 0 there is nothing of ours to go back to). The browser takes a few milliseconds to move in its history,
 * and the visitor may press Back meanwhile: sync() makes one move at a time, looks where it has led, and goes on until
 * the address says what is on the screen.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});

  Atlas.createAddressBar = function createAddressBar() {
    const address = {
      target: null,   // { hash, depth, isNew }; isNew: this step does not exist yet in the history of the browser
      movingTo: null, // depth the browser is moving to, null when it is still
      timer: 0,
      tries: 0,

      /** What the address says: the text after "#". */
      get hash() { return global.location.hash.slice(1); },

      /** Number of our steps up to the one the browser is on. */
      get depth() { return global.history.state?.depth || 0; },

      /** Adds a step: Back will undo it. */
      push(hash) { this.goTo({ hash, depth: this.target.depth + 1, isNew: true }); },

      /** Changes the place without adding a step. */
      replace(hash) { this.goTo({ ...this.target, hash }); },

      /** Undoes the last step; `hash` is the place to show when the page was opened directly on this step. */
      leave(hash = '') { this.goTo({ hash, depth: Math.max(0, this.target.depth - 1), isNew: false }); },

      /** The visitor has moved, with Back, Forward or a link: this time the screen follows the address. */
      accept() { this.target = { hash: this.hash, depth: this.depth, isNew: false }; },

      /** Puts the list under a step opened by a direct link: Back then stays in the page, which can refuse it. */
      putListBelow() {
        const { hash, depth } = this.target;
        if (depth) return;
        this.replace('');
        this.push(hash);
      },

      goTo(place) {
        this.target = place;
        this.tries = 0;
        this.sync();
      },

      /** Brings the browser to the target: one move, or one entry written in its history. */
      sync() {
        if (this.movingTo !== null) return; // on its way: onArrival() calls again
        const { hash, depth, isNew } = this.target;
        const steps = depth - this.depth;
        const isAdded = isNew && steps > 0;
        if (steps && !isAdded && this.tries < 3) {
          this.tries += 1;
          this.movingTo = depth;
          this.timer = setTimeout(() => this.onArrival(), 500); // a move that leads nowhere sends no event
          global.history.go(steps);
          return;
        }
        this.tries = 0;
        this.target.isNew = false;
        if (steps || hash !== this.hash) this.write(isAdded ? 'pushState' : 'replaceState');
      },

      write(method) {
        const { hash, depth } = this.target;
        const { pathname, search } = global.location;
        try {
          global.history[method]({ depth }, '', pathname + search + (hash && `#${hash}`));
        } catch {
          this.sync = () => {}; // some browsers refuse this on file:// pages; the app works without it
        }
      },

      /** To call when the browser has moved. Returns false if we had not asked for it: it was the visitor. */
      onPopState() {
        if (this.movingTo === null) return false;
        if (this.depth === this.movingTo) {
          this.onArrival();
        } else {
          // The visitor pressed Back meanwhile: look again once the browser is still.
          clearTimeout(this.timer);
          this.timer = setTimeout(() => this.onArrival(), 100);
        }
        return true;
      },

      onArrival() {
        clearTimeout(this.timer);
        this.movingTo = null;
        this.sync();
      },
    };

    address.accept();
    return address;
  };
})(window);
