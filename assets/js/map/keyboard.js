/*
 * Cartes interactives — the map with a keyboard. Arrows move the map, + and − zoom, 0 shows the whole country.
 * Enter starts going from region to region with the arrows, then chooses one; Escape stops.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});

  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const PAN_STEP = 90; // px

  class MapKeyboard {
    /** @param {Atlas.MapView} map */
    constructor(map) {
      this.map = map;
      this.isBrowsing = false; // going from region to region
      this.focusCode = null;
      map.root.addEventListener('keydown', (e) => this._onKey(e));
      map.root.addEventListener('blur', () => this._stopBrowsing());
    }

    _onKey(event) {
      const { map } = this;
      if (event.target !== map.root) return;
      const direction = ARROWS[event.key];
      if (direction) {
        if (this.isBrowsing) this._focusNext(direction);
        else map.camera.panBy(-direction[0] * PAN_STEP, -direction[1] * PAN_STEP);
      } else if (event.key === '+' || event.key === '=') {
        map.zoomIn();
      } else if (event.key === '-' || event.key === '_') {
        map.zoomOut();
      } else if (event.key === '0') {
        map.home();
      } else if (event.key === 'Enter' || event.key === ' ') {
        // Not when the key is still held down from the button that has just given us the focus
        if (!event.repeat) this._choose();
      } else if (event.key === 'Escape' && this.isBrowsing) {
        this._stopBrowsing();
      } else {
        return;
      }
      event.preventDefault();
    }

    /** The first Enter starts browsing the regions; the next one chooses the region reached. */
    _choose() {
      if (!this.isBrowsing) {
        this._startBrowsing();
        return;
      }
      // Counts as a press in the middle of the region.
      const { x, y } = this.map.screenPointOf(this.focusCode);
      const box = this.map.root.getBoundingClientRect();
      this.map.emit('activate', this.focusCode, { codes: [this.focusCode], clientX: box.left + x, clientY: box.top + y });
    }

    /** Starts from the region nearest to the middle of the screen. */
    _startBrowsing() {
      const { map } = this;
      const { cx, cy } = map.camera.freeArea();
      const distance = (region) => {
        const point = map.screenPointOf(region.code);
        return Math.hypot(point.x - cx, point.y - cy);
      };
      const nearest = map.bySize.reduce((best, region) => (distance(region) < distance(best) ? region : best));
      this.isBrowsing = true;
      map.root.classList.add('is-keynav');
      this._focus(nearest.code);
    }

    _stopBrowsing() {
      this.isBrowsing = false;
      this.map.root.classList.remove('is-keynav');
      this._focus(null);
    }

    _focus(code) {
      const { map } = this;
      if (this.focusCode) map.setState(this.focusCode, 'focus', false);
      this.focusCode = code;
      if (!code) return;
      map.setState(code, 'focus', true);
      map.flyTo(code, { ifNeeded: true, maxZoom: map.options.maxZoom, padding: 0.6 });
      map.emit('focus', code);
    }

    /** Next region in a direction: near, well aligned, and a direct neighbour if possible. */
    _focusNext([dx, dy]) {
      const current = this.map.region(this.focusCode);
      let best = null;
      let bestScore = Infinity;
      this.map.regions.forEach((region) => {
        const vx = region.x - current.x;
        const vy = region.y - current.y;
        const distance = Math.hypot(vx, vy);
        if (!distance) return;
        const alignment = (vx * dx + vy * dy) / distance; // 1 is straight ahead
        if (alignment < 0.35) return;
        const bonus = current.neighbors.includes(region.code) ? distance * 0.25 : 0;
        const score = distance * (2.2 - alignment * 1.2) - bonus; // the lowest wins
        if (score < bestScore) {
          bestScore = score;
          best = region;
        }
      });
      if (best) this._focus(best.code);
    }
  }

  Atlas.MapKeyboard = MapKeyboard;
})(window);
