/*
 * Cartes interactives — what is written on the map: names of the regions, round markers of the tiny states, names of
 * seas and neighbouring countries.
 *
 * Nothing overlaps. On each frame, the boxes already taken (panels, pins, then markers) are listed first; names are then
 * written from the largest region to the smallest, then seas and neighbours. A text that would touch one of these boxes
 * is simply not written.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});
  const { createElement, overlaps } = Atlas.utils;

  /** A region smaller than this (drawing units, squared) gets a round marker, even if it is not listed as small. */
  const TINY_AREA = 40;
  /** Zoom level from which a sea or a country is named, by rank (1 is the most important). */
  const NOTE_MIN_ZOOM = { 1: 0, 2: 1.7, 3: 3 };

  class MapLabels {
    /**
     * @param {object} parts
     * @param {HTMLElement} parts.root the map element
     * @param {Atlas.Camera} parts.camera
     * @param {Map<string, object>} parts.regions see MapView._readRegions()
     * @param {object[]} parts.bySize the regions, largest first
     * @param {object[]} parts.notes names of seas and neighbours, most important first
     * @param {object} parts.options the options of MapView
     * @param {() => HTMLElement[]} parts.widgets tools lying on the map (minimap, scale bar), never written over
     */
    constructor({ root, camera, regions, bySize, notes, options, widgets }) {
      Object.assign(this, { root, camera, regions, bySize, notes, options, widgets });
      this.mode = 'names';     // 'names' | 'answered' | 'none', see MapView.setLabelMode()
      this.panelBoxes = null;  // cache, see _panelBoxes()
      this.layer = createElement('div', 'map-labels');
      this.layer.setAttribute('aria-hidden', 'true');
      root.appendChild(this.layer);
      this._createElements();
      this.measureNames();
    }

    _createElements() {
      const { small, capsNames } = this.options;
      this.regions.forEach((region) => {
        region.label = createElement('span', `map-label${capsNames ? ' map-label--caps' : ''}`);
        this.layer.appendChild(region.label);
        if (small.includes(region.code) || region.area < TINY_AREA) {
          region.marker = createElement('span', 'map-marker');
          region.marker.dataset.code = region.code;
          this.layer.appendChild(region.marker);
        }
      });
      this.notes.forEach((note) => {
        note.el = createElement('span', `map-label map-label--${note.kind} rank-${note.rank}`);
        note.el.textContent = note.text;
        this.layer.appendChild(note.el);
      });
    }

    /* ---------------------------------------------------------------- Sizes of the texts */

    /** Widths are read once here: placing the names on every frame then costs no layout. */
    measureNames() {
      const { names, shortNames, capsNames } = this.options;
      const measureName = this._ruler(capsNames ? 'map-label--caps' : '');
      const measureShort = this._ruler('map-label--short');
      this.regions.forEach((region) => {
        region.name = names[region.code] || region.code;
        region.nameWidth = measureName(region.name);
        region.shortName = shortNames ? shortNames[region.code] : null;
        region.shortWidth = region.shortName ? measureShort(region.shortName) : 0;
      });
      this.notes.forEach((note) => {
        note.w = note.el.offsetWidth;
        note.h = note.el.offsetHeight;
      });
    }

    /** Returns a function measuring a text with the real CSS of a label, whatever its size (larger in fullscreen). */
    _ruler(className) {
      const probe = createElement('span', `map-label ${className}`);
      this.layer.appendChild(probe);
      const css = getComputedStyle(probe);
      const context = document.createElement('canvas').getContext('2d');
      context.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
      const spacing = parseFloat(css.letterSpacing) || 0;
      const padding = parseFloat(css.paddingLeft) + parseFloat(css.paddingRight);
      const inCapitals = css.textTransform === 'uppercase';
      probe.remove();
      return (text) => context.measureText(inCapitals ? text.toUpperCase() : text).width + spacing * text.length + padding;
    }

    /* ---------------------------------------------------------------- Placing, on every frame */

    /** @param {object[]} pins the pins on screen, see MapPins */
    place(pins) {
      const taken = [...this._panelBoxes()];
      pins.forEach(({ box }) => taken.push({ x: box.x - 2, y: box.y - 6, w: box.w + 4, h: box.h + 12 }));
      this._placeMarkers(taken);
      this._placeNames(taken, new Set(pins.map((pin) => pin.code)));
      this._placeNotes(taken);
    }

    /** Round markers, for the regions too small to be seen. */
    _placeMarkers(taken) {
      const { camera } = this;
      this.regions.forEach((region) => {
        if (!region.marker) return;
        const { x, y } = camera.toScreen(region.x, region.y);
        region.tiny = Math.max(region.box.width, region.box.height) * camera.scale < 12;
        const visible = region.tiny && camera.isNear(x, y, 20);
        if (visible) {
          region.marker.style.transform = `translate(${x}px, ${y}px)`;
          taken.push({ x: x - 9, y: y - 9, w: 18, h: 18 });
        }
        region.marker.classList.toggle('is-on', visible);
      });
    }

    _placeNames(taken, pinned) {
      // The chosen region is named first, so the others make room for it.
      const isForced = ({ states }) => states.has('selected') || states.has('target');
      const ordered = [...this.bySize.filter(isForced), ...this.bySize.filter((region) => !isForced(region))];
      ordered.forEach((region) => {
        const written = !pinned.has(region.code) && this._writeName(region, isForced(region), taken);
        region.label.classList.toggle('is-on', written);
      });
    }

    /** Writes the name of a region if there is room for it (always when `forced`). Returns whether it is written. */
    _writeName(region, forced, taken) {
      const { camera } = this;
      const { x, y } = camera.toScreen(region.x, region.y);
      if (!camera.isNear(x, y, 60) || !this._mayName(region, forced)) return false;
      const text = this._textFor(region, forced);
      if (!text) return false;
      // Beside its round marker when the region is too small to hold its own name
      const box = { x: region.tiny ? x + 12 : x - text.width / 2, y: y - 8, w: text.width, h: 16 };
      if (!forced && taken.some((other) => overlaps(box, other))) return false;

      taken.push({ x: box.x - 2, y: box.y - 1, w: box.w + 4, h: box.h + 2 });
      if (region.written !== text.value) region.label.textContent = text.value;
      region.written = text.value;
      region.label.classList.toggle('map-label--short', text.short);
      region.label.classList.toggle('is-on-dark', region.states.has('hit') && !region.tiny && text.fits);
      region.label.style.transform = `translate(${box.x}px, ${box.y}px)`;
      return true;
    }

    _mayName({ states }, forced) {
      if (forced || this.mode === 'names') return true;
      return this.mode === 'answered' && ['hit', 'retry', 'miss'].some((state) => states.has(state));
    }

    /** The full name when it fits in the shape, else the short one, else nothing. */
    _textFor({ box, name, nameWidth, shortName, shortWidth }, forced) {
      const width = box.width * this.camera.scale;
      const height = box.height * this.camera.scale;
      const fits = nameWidth <= width * 0.94 && height >= 15;
      if (fits || forced) return { value: name, width: nameWidth, short: false, fits };
      if (shortName && shortWidth <= width * 0.95 && height >= 13) {
        return { value: shortName, width: shortWidth, short: true, fits: true };
      }
      return null;
    }

    /** Names of seas and neighbouring countries: only the important ones until one zooms in. */
    _placeNotes(taken) {
      const { camera } = this;
      const zoom = camera.scale / camera.homeScale;
      this.notes.forEach((note) => {
        // The slanted tails of engraved sea and lake names stick out of their line.
        const tail = note.kind === 'country' ? 0 : 3;
        const center = camera.toScreen(note.x, note.y);
        const x = center.x - note.w / 2;
        const y = center.y - note.h / 2;
        const box = { x: x - 1, y: y - tail, w: note.w + 2, h: note.h + 2 * tail };
        const inside = x > 2 && x + note.w < camera.viewWidth - 2 && y > 0 && y + note.h < camera.viewHeight;
        const visible = zoom >= NOTE_MIN_ZOOM[note.rank] && inside && !taken.some((other) => overlaps(box, other));
        if (visible) {
          taken.push(box);
          note.el.style.transform = `translate(${x}px, ${y}px)`;
        }
        note.el.classList.toggle('is-on', visible);
      });
    }

    /* ---------------------------------------------------------------- Panels lying on the map */

    /** To call when a panel changes size or content. */
    forgetPanelBoxes() {
      this.panelBoxes = null;
    }

    /** Boxes of the visible panels. Reading them costs a layout, so they are kept until something changes. */
    _panelBoxes() {
      if (this.panelBoxes) return this.panelBoxes;
      const { occluders } = this.options;
      const panels = Array.from(occluders ? document.querySelectorAll(occluders) : [])
        .filter((el) => !el.classList.contains('is-hidden') && getComputedStyle(el).opacity !== '0');
      const origin = this.root.getBoundingClientRect();
      this.panelBoxes = [...panels, ...this.widgets()].map((el) => {
        const box = el.getBoundingClientRect();
        return { x: box.left - origin.left - 4, y: box.top - origin.top - 4, w: box.width + 8, h: box.height + 8 };
      });
      return this.panelBoxes;
    }
  }

  Atlas.MapLabels = MapLabels;
})(window);
