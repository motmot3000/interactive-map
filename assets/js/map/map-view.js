/*
 * Cartes interactives — the map.
 *
 * MapView turns the SVG embedded in a map page into a map one can zoom, drag, click and read. It knows nothing about
 * cards or quizzes: it reports what was touched through events, and draws the states it is given.
 *
 * It is made of small parts, one per file in this folder:
 *     camera.js     position, zoom and movements
 *     labels.js     names written on the map
 *     callouts.js   pins and tooltip
 *     overview.js   scale bar and minimap
 *     gestures.js   mouse, fingers, pen
 *     keyboard.js   keyboard
 *
 * Layers, bottom to top: the SVG (written by tools/cartes), then HTML for everything that keeps its size on screen.
 * Camera changes only mark the map as dirty; a single animation frame then draws everything once.
 *
 * Events, received through on(name, callback):
 *     activate (code, press)     a region was chosen; press.codes lists every region under the finger, best match first
 *     context (name, press)      a neighbouring country, drawn around the map but not part of it
 *     background ()              the sea
 *     focus (code)               keyboard navigation reached a region
 *     camera ({ atMin, atMax })  the map was drawn again
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});
  const { prefersReducedMotion } = Atlas.utils;

  const DEFAULTS = {
    names: {},            // code -> name written on the map
    shortNames: null,     // code -> text used when the name does not fit (department number, canton code)
    capsNames: false,     // names in capitals
    small: [],            // codes that always get a round marker when they are too small to see
    maxZoom: 12,          // times the scale that fits the whole country
    occluders: '',        // selector of the panels lying on the map: no name is written under them
    tooltip: () => null,  // (code, neighbourName) -> HTML shown next to the mouse, or null
  };

  /** States drawn with a thick outline: the shape goes on top, or its neighbours would hide half of the line. */
  const OUTLINED = ['selected', 'focus', 'target'];
  /** Factor of one press on + or −. */
  const ZOOM_STEP = 1.8;

  class MapView {
    /**
     * @param {HTMLElement} root the .map-view element, which contains the SVG written by tools/cartes/build.mjs
     * @param {Partial<typeof DEFAULTS>} options
     */
    constructor(root, options) {
      this.root = root;
      this.options = { ...DEFAULTS, ...options };
      this.handlers = {};
      this.dirty = false;
      this.frameRequest = 0;
      this.hoverCode = null;
      this.doubleTapZoom = true; // the quiz turns it off: two quick answers are not a double tap

      // The drawing
      this.svg = root.querySelector('.map-svg');
      this.svg.removeAttribute('viewBox');
      this.cameraLayer = this.svg.querySelector('.map-camera');
      this.patterns = Array.from(this.svg.querySelectorAll('pattern'));
      const { width, height, home, km } = this.svg.dataset;
      const [x, y, w, h] = home.split(' ').map(Number);
      this.homeBox = { x, y, w, h };
      this.regions = this._readRegions();
      this.bySize = Array.from(this.regions.values()).sort((a, b) => b.area - a.area);
      this.notes = this._readNotes();

      // The parts. The order in which they add their elements is the stacking order on screen.
      this.camera = new Atlas.Camera(
        { width: Number(width), height: Number(height), homeBox: this.homeBox },
        this.options.maxZoom,
        () => this._redraw(),
      );
      this.labels = new Atlas.MapLabels({
        root,
        camera: this.camera,
        regions: this.regions,
        bySize: this.bySize,
        notes: this.notes,
        options: this.options,
        widgets: () => this._widgets(),
      });
      this.tooltip = new Atlas.MapTooltip(root, this.camera);
      this.scaleBar = new Atlas.ScaleBar(root, this.camera, Number(km));
      this.minimap = new Atlas.Minimap(root, this.svg, this.camera);
      this.pins = new Atlas.MapPins(this.labels.layer, this.camera, this.regions);
      this.gestures = new Atlas.MapGestures(this);
      this.keyboard = new Atlas.MapKeyboard(this);

      this._measure();
      this.camera.home(false);
      this._watchLayout();
    }

    /* ---------------------------------------------------------------- Events */

    /** Subscribes to an event; see the list at the top of the file. */
    on(name, callback) {
      (this.handlers[name] = this.handlers[name] || []).push(callback);
      return this;
    }

    emit(name, ...args) {
      (this.handlers[name] || []).forEach((callback) => callback(...args));
    }

    /* ---------------------------------------------------------------- Reading the drawing */

    _readRegions() {
      const regions = new Map();
      for (const el of this.svg.querySelectorAll('.region')) {
        const { code, lx, ly, neighbors = '', neighborsCtx = '' } = el.dataset;
        const box = el.getBBox();
        regions.set(code, {
          code,
          el,
          box,
          area: box.width * box.height,
          // Where the name goes: a point computed by the generator, well inside the shape
          x: lx === undefined ? box.x + box.width / 2 : Number(lx),
          y: ly === undefined ? box.y + box.height / 2 : Number(ly),
          neighbors: neighbors.split(' ').filter(Boolean),
          neighborsOutside: neighborsCtx.split('|').filter(Boolean),
          states: new Set(),
        });
      }
      return regions;
    }

    /** Names of seas, lakes and neighbouring countries. At equal rank water goes first: a country never hides a lake. */
    _readNotes() {
      const notes = JSON.parse(this.root.querySelector('.map-annotations').textContent);
      return notes.sort((a, b) => a.rank - b.rank || (a.kind === 'country') - (b.kind === 'country'));
    }

    region(code) {
      return this.regions.get(code) || null;
    }

    /** Position of a region on the map element, in pixels. */
    screenPointOf(code) {
      const { x, y } = this.regions.get(code);
      return this.camera.toScreen(x, y);
    }

    /** Position of a pointer event on the map element, in pixels. */
    localPoint({ clientX, clientY }) {
      const box = this.root.getBoundingClientRect();
      return { x: clientX - box.left, y: clientY - box.top };
    }

    /* ---------------------------------------------------------------- Moving around */

    /** The whole country, as at the start. */
    home(animate = true) {
      this.camera.home(animate);
    }

    zoomIn() {
      this.camera.zoomBy(ZOOM_STEP);
    }

    zoomOut() {
      this.camera.zoomBy(1 / ZOOM_STEP);
    }

    /** The view the map is heading to; give it to returnTo() to come back here. */
    get destination() {
      return this.camera.destination;
    }

    returnTo({ scale, x, y }) {
      this.camera.moveTo(scale, x, y, 600);
    }

    /**
     * Frames one or several regions.
     * @param {string | string[]} codes
     * @param {object} [options] see Camera.frame()
     * @returns {boolean} whether the map moves
     */
    flyTo(codes, options) {
      const box = this._boxAround([].concat(codes));
      return box ? this.camera.frame(box, options) : false;
    }

    _boxAround(codes) {
      const boxes = codes.map((code) => this.regions.get(code)?.box).filter(Boolean);
      if (!boxes.length) return null;
      const x = Math.min(...boxes.map((box) => box.x));
      const y = Math.min(...boxes.map((box) => box.y));
      return {
        x,
        y,
        w: Math.max(...boxes.map((box) => box.x + box.width)) - x,
        h: Math.max(...boxes.map((box) => box.y + box.height)) - y,
      };
    }

    /* ---------------------------------------------------------------- Layout */

    /**
     * Tells the map how much room the panels take on each side.
     * @param {{ top?: number, right?: number, bottom?: number, left?: number, hidden?: number }} insets see
     *   Camera.setInsets()
     * @param {'animate' | 'jump' | 'measure'} mode keep the view, smoothly or at once, or leave the camera alone
     */
    setInsets(insets, mode) {
      const { camera } = this;
      const restore = camera.rememberCenter(camera.destination);
      this.labels.forgetPanelBoxes();
      camera.setInsets(insets);
      this._measure();
      if (mode === 'measure') {
        this._redraw();
        return;
      }
      const { scale, x, y } = restore();
      camera.moveTo(scale, x, y, mode === 'jump' ? 0 : 420);
    }

    _measure() {
      const width = this.root.clientWidth || 1;
      const height = this.root.clientHeight || 1;
      this.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      this.camera.setViewSize(width, height);
    }

    _watchLayout() {
      new ResizeObserver(() => this._onResize()).observe(this.root);
      document.fonts.ready.then(() => {
        this.labels.measureNames();
        this._redraw();
      });
      // A panel that has finished sliding leaves more or less room for the names.
      const { occluders } = this.options;
      document.addEventListener('transitionend', ({ target }) => {
        if (target === this.minimap.element || (occluders && target.matches?.(occluders))) this.refreshOccluders();
      });
    }

    /** Keeps the same place in the middle, at the same zoom, when the window changes. */
    _onResize() {
      const { camera } = this;
      const restore = camera.rememberCenter(camera.view);
      this.labels.forgetPanelBoxes();
      this._measure();
      this.labels.measureNames();
      const { scale, x, y } = restore();
      camera.jumpTo(scale, x, y);
    }

    /* ---------------------------------------------------------------- Region states
     * A state is a CSS class (is-hit, is-selected...) on the shape, and a word in data-state on its round marker. */

    setState(code, state, on = true) {
      const region = this.regions.get(code);
      if (!region) return;
      if (on) region.states.add(state);
      else region.states.delete(state);
      region.el.classList.toggle(`is-${state}`, on);
      if (region.marker) region.marker.dataset.state = [...region.states].join(' ');
      if (on && OUTLINED.includes(state)) region.el.parentNode.appendChild(region.el);
      if (state !== 'hover' && state !== 'focus') this._redraw();
    }

    clearStates(states) {
      this.regions.forEach((region) => {
        states.filter((state) => region.states.has(state)).forEach((state) => this.setState(region.code, state, false));
      });
    }

    /** Lights up one region, under the mouse or pointed at from the panel; null lights up none. */
    highlight(code) {
      if (code === this.hoverCode) return;
      if (this.hoverCode) this.setState(this.hoverCode, 'hover', false);
      this.hoverCode = code;
      if (code) this.setState(code, 'hover', true);
    }

    /** Thickens the outline for a moment. */
    flash(code) {
      const region = this.regions.get(code);
      if (!region || prefersReducedMotion()) return;
      region.el.classList.remove('is-flash');
      void region.el.getBBox(); // restarts the animation if it is already running
      region.el.classList.add('is-flash');
      region.el.addEventListener('animationend', () => region.el.classList.remove('is-flash'), { once: true });
    }

    /* ---------------------------------------------------------------- Names, pins and hints */

    /** @param {'names' | 'answered' | 'none'} mode 'answered' names only the regions already played in the quiz */
    setLabelMode(mode) {
      this.labels.mode = mode;
      this._redraw();
    }

    /** To call when a panel lying on the map changes size or content. */
    refreshOccluders() {
      this.labels.forgetPanelBoxes();
      this._redraw();
    }

    /** Pins a text above a region, see MapPins.add(). */
    pin(code, html, options) {
      const pin = this.pins.add(code, html, options);
      this._redraw();
      return pin;
    }

    removePin(pin) {
      this.pins.remove(pin);
      this._redraw();
    }

    clearPins() {
      this.pins.list.forEach((pin) => this.removePin(pin));
    }

    /** Shows a short text beside a press that has no other effect, so that no tap is left without an answer. */
    hint(html, press) {
      this.tooltip.flash(html, this.localPoint(press));
    }

    /** Tools lying on the map: names are not written under them. */
    _widgets() {
      const { minimap, scaleBar } = this;
      return minimap.isShown ? [minimap.element, scaleBar.element] : [scaleBar.element];
    }

    /* ---------------------------------------------------------------- Frames */

    _redraw() {
      this.dirty = true;
      if (!this.frameRequest) this.frameRequest = requestAnimationFrame((time) => this._frame(time));
    }

    _frame(time) {
      const { camera } = this;
      this.frameRequest = 0;
      if (camera.motion) {
        camera.step(time);
        this.dirty = true;
      }
      if (this.dirty) {
        this.dirty = false;
        this._draw();
      }
      if (camera.motion) this._redraw();
    }

    _draw() {
      const { camera } = this;
      const { scale, x, y } = camera;
      if (camera.motion || this.gestures.isPressing) this.tooltip.hide();
      this.cameraLayer.setAttribute('transform', `matrix(${scale} 0 0 ${scale} ${x} ${y})`);
      // The hatching and the dots of the corrected map keep the same size at every zoom.
      this.patterns.forEach((pattern) => {
        const turn = pattern.id.startsWith('hatch') ? ' rotate(45)' : '';
        pattern.setAttribute('patternTransform', `scale(${1 / scale})${turn}`);
      });
      this.pins.place();
      this.labels.place(this.pins.list);
      if (this.minimap.draw()) this.labels.forgetPanelBoxes();
      this.scaleBar.draw();
      this.emit('camera', {
        atMin: camera.scale <= camera.minScale * 1.001,
        atMax: camera.scale >= camera.maxScale * 0.999,
      });
    }
  }

  Atlas.MapView = MapView;
})(window);
