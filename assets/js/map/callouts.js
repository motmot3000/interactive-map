/*
 * Cartes interactives — texts that pop over the map: pins above a region ("Espagne") and the tooltip beside the mouse.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});
  const { clamp, createElement, overlaps } = Atlas.utils;

  class MapPins {
    /**
     * @param {HTMLElement} layer where the pins are added
     * @param {Atlas.Camera} camera
     * @param {Map<string, object>} regions
     */
    constructor(layer, camera, regions) {
      Object.assign(this, { layer, camera, regions });
      this.list = []; // { code, el, w, h, box }
    }

    /**
     * Pins a text above a region.
     * @param {string} code
     * @param {string} html
     * @param {{ variant?: 'miss', pulse?: boolean }} [options]
     * @returns {object} the pin, to give to remove()
     */
    add(code, html, { variant = '', pulse = false } = {}) {
      // Two elements: the outer one is placed on every frame, the inner one plays the entrance animation.
      const el = createElement('div', `map-pin${variant ? ` map-pin--${variant}` : ''}${pulse ? ' is-pulse' : ''}`);
      el.innerHTML = `<div class="map-pin__body">${html}</div>`;
      this.layer.appendChild(el);
      const pin = { code, el, w: el.offsetWidth, h: el.offsetHeight };
      this.list.push(pin);
      this.place();
      return pin;
    }

    remove(pin) {
      pin.el.remove();
      this.list = this.list.filter((other) => other !== pin);
    }

    /** A pin goes above its region, or under it when it would hide another pin or the region that pin points at. */
    place() {
      this.list.forEach((pin, i) => {
        const above = this._boxFor(pin, false);
        const below = this.list.some((other, j) => other !== pin && (
          overlaps(above, this.camera.boxToScreen(this.regions.get(other.code).box))
          || (j < i && overlaps(above, other.box))
        ));
        pin.box = below ? this._boxFor(pin, true) : above;
        pin.el.classList.toggle('is-below', below);
        pin.el.style.transform = `translate(${pin.box.x}px, ${pin.box.y}px)`;
      });
    }

    _boxFor({ code, w, h }, below) {
      const region = this.regions.get(code);
      const { x, y } = this.camera.toScreen(region.x, region.y);
      const shape = this.camera.boxToScreen(region.box);
      // Near the edge of the shape, but never far from its name: some countries own very distant islands.
      const depth = Math.min(shape.h * 0.35, 40);
      const top = below
        ? Math.round(clamp(shape.y + shape.h - depth, y + 6, y + 64) + 8)
        : Math.round(clamp(shape.y + depth, y - 64, y - 6) - h - 8);
      return { x: Math.round(x - w / 2), y: top, w, h };
    }
  }

  class MapTooltip {
    /**
     * @param {HTMLElement} root the map element
     * @param {Atlas.Camera} camera gives the size of the map, to stay inside it
     */
    constructor(root, camera) {
      this.camera = camera;
      this.html = '';
      this.hideTimer = 0;
      this.element = createElement('div', 'map-tooltip');
      this.element.setAttribute('aria-hidden', 'true');
      root.appendChild(this.element);
    }

    /**
     * @param {string} html
     * @param {{ x: number, y: number }} point where the mouse is, in map pixels
     * @param {boolean} muted greyed out, for what is not part of the map
     */
    show(html, point, muted) {
      const { element, camera } = this;
      clearTimeout(this.hideTimer);
      if (this.html !== html) element.innerHTML = html;
      this.html = html;
      element.classList.toggle('map-tooltip--muted', muted);
      // To the lower right of the pointer, or on the other side near the edges.
      let x = point.x + 14;
      let y = point.y + 16;
      if (x + element.offsetWidth > camera.viewWidth - 8) x = Math.max(8, point.x - element.offsetWidth - 12);
      if (y + element.offsetHeight > camera.viewHeight - 8) y = point.y - 40;
      element.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      element.classList.add('is-on');
    }

    hide() {
      clearTimeout(this.hideTimer);
      this.element.classList.remove('is-on');
    }

    /** Shows a muted text for a moment: the answer to a press that has no other effect. */
    flash(html, point) {
      this.show(html, point, true);
      this.hideTimer = setTimeout(() => this.hide(), 1800);
    }
  }

  Atlas.MapPins = MapPins;
  Atlas.MapTooltip = MapTooltip;
})(window);
