/*
 * Cartes interactives — map engine.
 *
 * MapView turns the SVG embedded in a map page into a map one can zoom, drag, click and read. It knows nothing about
 * cards or quizzes: it reports what was touched through events, and draws the states it is given.
 *
 * Coordinates. The drawing has its own units (data-width x data-height). The camera is { k, x, y }, as in d3-zoom:
 *     screen = drawing * k + (x, y)
 * k0 is the scale that fits the whole country in the free area, so "zoom" always means k / k0.
 *
 * Layers, bottom to top: the SVG, then HTML for everything that keeps its size on screen (names, round markers, pins,
 * tooltip, scale bar, minimap).
 *
 * Frames. Camera changes only mark the map as dirty; a single animation frame then draws everything once.
 *
 * Events, received through on(name, callback):
 *     activate (code, press)   a region was chosen; press.codes lists every region under the finger, best match first
 *     context (name, press)    a neighbouring country, drawn around the map but not part of it
 *     background ()            the sea
 *     focus (code)             keyboard navigation reached a region
 *     camera ({ atMin, atMax })
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});
  const { prefersReducedMotion } = Atlas.utils;

  const SVG_NS = 'http://www.w3.org/2000/svg';

  const DEFAULTS = {
    names: {},            // code -> name written on the map
    shortNames: null,     // code -> text used when the name does not fit (department number, canton code)
    capsNames: false,     // names in capitals
    small: [],            // codes that always get a round marker when they are too small to see
    maxZoom: 12,          // times the scale that fits the whole country
    occluders: '',        // selector of the panels lying on the map: no name is written under them
    tooltip: () => null,  // (code, neighbourName) -> HTML shown next to the mouse, or null
  };

  /** Gestures, in screen pixels and milliseconds. */
  const MOUSE_SLOP = 5;           // a mouse press that travels further is a drag
  const TOUCH_SLOP = 10;          // fingers are less steady
  const SHAKY_TAP = { distance: 14, duration: 350 }; // a short slip is still a tap: common on interactive whiteboards
  const DOUBLE_TAP = { distance: 26, delay: 320 };
  const FINGER_RADIUS = 12;       // a finger that lands beside a region takes the nearest one within this distance
  const MARKER_DOT = 11;          // visible part of a round marker; around it, the country underneath comes first

  /** A region smaller than this (drawing units, squared) gets a round marker, even if it is not listed as small. */
  const TINY_AREA = 40;
  /** States drawn with a thick outline: the shape goes on top, or its neighbours would hide half of the line. */
  const OUTLINED = ['selected', 'focus', 'target'];
  /** Strip kept free at the bottom of the map for the scale bar, in pixels. */
  const SCALE_BAR_ROOM = 40;
  /** Round lengths offered by the scale bar, in km. */
  const SCALE_STEPS = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
  const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  function element(tag, className) {
    const el = document.createElement(tag);
    el.className = className;
    return el;
  }

  class MapView {
    /**
     * @param {HTMLElement} root the .map-view element, which contains the SVG written by tools/cartes/build.mjs
     * @param {Partial<typeof DEFAULTS>} options
     */
    constructor(root, options) {
      this.root = root;
      this.options = { ...DEFAULTS, ...options };
      this.svg = root.querySelector('.map-svg');
      this.svg.removeAttribute('viewBox');
      this.cameraLayer = this.svg.querySelector('.map-camera');
      this.patterns = Array.from(this.svg.querySelectorAll('pattern'));

      const { width, height, home, km } = this.svg.dataset;
      const [x, y, w, h] = home.split(' ').map(Number);
      this.W = Number(width);
      this.H = Number(height);
      this.kmPerUnit = Number(km);
      this.homeBox = { x, y, w, h };

      // Camera, and the room taken by the panels
      this.k = 1;
      this.x = 0;
      this.y = 0;
      this.insets = { top: 0, right: 0, bottom: 0, left: 0 };
      this.hiddenBottom = 0;
      this.motion = null;
      this.raf = 0;
      this.dirty = false;

      // Interaction
      this.handlers = {};
      this.pointers = new Map();
      this.drag = null;
      this.pinch = null;
      this.lastTap = null;
      this.doubleTapZoom = true;
      this.hoverCode = null;
      this.focusCode = null;
      this.keyNav = false;

      // Writing
      this.labelMode = 'names';
      this.pins = [];
      this.occluderBoxes = null;

      this.regions = this._readRegions();
      this.bySize = Array.from(this.regions.values()).sort((a, b) => b.area - a.area);
      this.notes = this._readNotes();
      this._buildOverlay();
      this._buildMinimap();
      this._bind();
      this._measure();
      this.home(false);
      this._watchLayout();
    }

    /** Subscribes to an event; see the list at the top of the file. */
    on(name, callback) {
      (this.handlers[name] = this.handlers[name] || []).push(callback);
      return this;
    }

    _emit(name, ...args) {
      (this.handlers[name] || []).forEach((callback) => callback(...args));
    }

    region(code) {
      return this.regions.get(code) || null;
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

    /* ---------------------------------------------------------------- HTML layers */
    _buildOverlay() {
      const { small, capsNames } = this.options;
      this.labelsLayer = element('div', 'map-labels');
      this.labelsLayer.setAttribute('aria-hidden', 'true');
      this.root.appendChild(this.labelsLayer);

      this.regions.forEach((region) => {
        region.label = element('span', `map-label${capsNames ? ' map-label--caps' : ''}`);
        this.labelsLayer.appendChild(region.label);
        if (small.includes(region.code) || region.area < TINY_AREA) {
          region.marker = element('span', 'map-marker');
          region.marker.dataset.code = region.code;
          this.labelsLayer.appendChild(region.marker);
        }
      });

      this.notes.forEach((note) => {
        note.el = element('span', `map-label map-label--${note.kind} rank-${note.rank}`);
        note.el.textContent = note.text;
        this.labelsLayer.appendChild(note.el);
      });

      this.tooltip = element('div', 'map-tooltip');
      this.tooltip.setAttribute('aria-hidden', 'true');
      this.root.appendChild(this.tooltip);

      this.scaleBar = element('div', 'scalebar');
      this.scaleBar.setAttribute('aria-hidden', 'true');
      this.scaleBar.innerHTML = '<span class="scalebar__label"></span><span class="scalebar__bar"><i></i></span>';
      this.root.appendChild(this.scaleBar);

      this._measureNames();
    }

    /** Returns a function that measures a text with the real CSS of a label, whatever its size (larger in fullscreen). */
    _ruler(className) {
      const probe = element('span', `map-label ${className}`);
      this.labelsLayer.appendChild(probe);
      const css = getComputedStyle(probe);
      const context = document.createElement('canvas').getContext('2d');
      context.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
      const spacing = parseFloat(css.letterSpacing) || 0;
      const padding = parseFloat(css.paddingLeft) + parseFloat(css.paddingRight);
      const inCapitals = css.textTransform === 'uppercase';
      probe.remove();
      return (text) => context.measureText(inCapitals ? text.toUpperCase() : text).width + spacing * text.length + padding;
    }

    /** Widths are read once here: placing the names on every frame then costs no layout. */
    _measureNames() {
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

    /* ---------------------------------------------------------------- Framing */
    /** The part of the screen that no panel covers: whatever we frame goes there. */
    freeArea() {
      const { left, top } = this.insets;
      const right = Math.max(left + 80, this.vw - this.insets.right);
      const bottom = Math.max(top + 80, this.vh - this.insets.bottom - SCALE_BAR_ROOM);
      return {
        left, top, right, bottom,
        width: right - left,
        height: bottom - top,
        cx: (left + right) / 2,
        cy: (top + bottom) / 2,
      };
    }

    _measure() {
      this.vw = this.root.clientWidth || 1;
      this.vh = this.root.clientHeight || 1;
      this.svg.setAttribute('viewBox', `0 0 ${this.vw} ${this.vh}`);
      // The start view shows the whole country in the free area. The drawing is much larger than the country and must
      // always cover the screen, so its edge is never seen, even when zooming out.
      const area = this.freeArea();
      const fit = Math.min(area.width / this.homeBox.w, area.height / this.homeBox.h) * 0.94;
      const cover = Math.max(this.vw / this.W, (this.vh - this.hiddenBottom) / this.H);
      this.k0 = Math.max(fit, cover);
      this.minK = Math.max(cover, this.k0 * 0.45);
      this.maxK = this.k0 * this.options.maxZoom;
    }

    _watchLayout() {
      new ResizeObserver(() => this._onResize()).observe(this.root);
      document.fonts.ready.then(() => {
        this._measureNames();
        this._redraw();
      });
      // A panel that has finished sliding leaves more or less room for the names.
      const { occluders } = this.options;
      document.addEventListener('transitionend', (event) => {
        if (event.target === this.minimap || (occluders && event.target.matches?.(occluders))) this.refreshOccluders();
      });
    }

    /** Keeps the same place in the middle, at the same zoom, when the window changes. */
    _onResize() {
      const before = this.freeArea();
      const centerX = (before.cx - this.x) / this.k;
      const centerY = (before.cy - this.y) / this.k;
      const zoom = this.k / this.k0;
      this.occluderBoxes = null;
      this._measure();
      this._measureNames();
      const k = clamp(this.k0 * zoom, this.minK, this.maxK);
      const after = this.freeArea();
      this._setCamera(k, after.cx - centerX * k, after.cy - centerY * k);
    }

    /**
     * Tells the map how much room the panels take on each side.
     * @param {{ top?: number, right?: number, bottom?: number, left?: number, hidden?: number }} insets `hidden` is the
     *   strip at the bottom that an opaque panel covers: the drawing does not need to reach it
     * @param {'animate' | 'jump' | 'measure'} mode keep the view, smoothly or at once, or leave the camera alone
     */
    setInsets(insets, mode) {
      const before = this.freeArea();
      const from = this.destination;
      const centerX = (before.cx - from.x) / from.k;
      const centerY = (before.cy - from.y) / from.k;
      const zoom = from.k / this.k0;
      this.occluderBoxes = null;
      this.insets = { top: 0, right: 0, bottom: 0, left: 0, ...insets };
      this.hiddenBottom = Math.max(0, insets.hidden || 0);
      this._measure();
      if (mode === 'measure') {
        this._redraw();
        return;
      }
      const k = clamp(this.k0 * zoom, this.minK, this.maxK);
      const after = this.freeArea();
      this._moveTo(k, after.cx - centerX * k, after.cy - centerY * k, mode === 'jump' ? 0 : 420);
    }

    /* ---------------------------------------------------------------- Camera */
    /** Where the camera is. */
    get view() {
      return { k: this.k, x: this.x, y: this.y };
    }

    /** Where the camera is going, or where it is when it does not move: this is how quick clicks on "+" add up. */
    get destination() {
      return this.motion?.type === 'tween' ? this.motion.to : this.view;
    }

    /** Brings a camera position back to where the drawing still covers the screen. */
    _bounded(k, x, y) {
      const range = (screen, size) => {
        const low = screen - size;
        return low > 0 ? [low / 2, low / 2] : [low, 0];
      };
      const [minX, maxX] = range(this.vw, this.W * k);
      const [minY, maxY] = range(this.vh - this.hiddenBottom, this.H * k);
      return { k, x: clamp(x, minX, maxX), y: clamp(y, minY, maxY) };
    }

    _setCamera(k, x, y) {
      Object.assign(this, this._bounded(clamp(k, this.minK, this.maxK), x, y));
      this._redraw();
    }

    _moveTo(k, x, y, duration) {
      const to = this._bounded(clamp(k, this.minK, this.maxK), x, y);
      if (!duration || prefersReducedMotion()) {
        this.motion = null;
        this._setCamera(to.k, to.x, to.y);
        return;
      }
      this.motion = { type: 'tween', from: this.view, to, start: performance.now(), duration };
      this._redraw();
    }

    /** The whole country, as at the start. */
    home(animate = true) {
      const area = this.freeArea();
      const { x, y, w, h } = this.homeBox;
      const k = this.k0;
      this._moveTo(k, area.cx - (x + w / 2) * k, area.cy - (y + h / 2) * k, animate ? 600 : 0);
    }

    zoomIn() { this._zoomBy(1.8); }

    zoomOut() { this._zoomBy(1 / 1.8); }

    /** Zooms around a point of the screen, the middle of the free area by default. */
    _zoomBy(factor, screenX, screenY, duration = 340) {
      const area = this.freeArea();
      const px = screenX ?? area.cx;
      const py = screenY ?? area.cy;
      const from = this.destination;
      const k = clamp(from.k * factor, this.minK, this.maxK);
      this._moveTo(k, px - (px - from.x) / from.k * k, py - (py - from.y) / from.k * k, duration);
    }

    _panBy(dx, dy) {
      const from = this.destination;
      this._moveTo(from.k, from.x + dx, from.y + dy, 220);
    }

    /** Goes back to a camera position read earlier from `destination`. */
    returnTo(view) {
      this._moveTo(view.k, view.x, view.y, 600);
    }

    /**
     * Frames one or several regions.
     * @param {string | string[]} codes
     * @param {object} [options]
     * @param {number} [options.padding] room around the regions, as a share of their size
     * @param {number} [options.maxZoom] never closer than this
     * @param {boolean} [options.ifNeeded] stay still when the regions are already visible and large enough
     * @param {number} [options.minSize] what "large enough" means, in pixels
     * @returns {boolean} whether the camera moves
     */
    flyTo(codes, { padding = 0.35, maxZoom = 6, ifNeeded = false, minSize = 26 } = {}) {
      const box = this._boxAround([].concat(codes));
      if (!box) return false;
      const area = this.freeArea();
      if (ifNeeded) {
        const left = box.x * this.k + this.x;
        const top = box.y * this.k + this.y;
        const width = box.w * this.k;
        const height = box.h * this.k;
        const inside = left >= area.left + 12 && top >= area.top + 12
          && left + width <= area.right - 12 && top + height <= area.bottom - 12;
        if (inside && Math.max(width, height) >= minSize) return false;
      }
      const room = 1 + padding * 2;
      const closest = Math.min(this.maxK, this.k0 * maxZoom);
      let k = Math.min(area.width / (Math.max(box.w, 1) * room), area.height / (Math.max(box.h, 1) * room));
      k = clamp(k, this.k0, closest);
      // A region that is merely off screen is brought into view without zooming out.
      if (ifNeeded) k = Math.max(k, Math.min(this.k, closest));

      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      const distance = Math.hypot(area.cx - this.x - cx * this.k, area.cy - this.y - cy * this.k);
      const duration = clamp(380 + distance * 0.35 + Math.abs(Math.log(k / this.k)) * 160, 420, 1100);
      this._moveTo(k, area.cx - cx * k, area.cy - cy * k, duration);
      return true;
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

    /* ---------------------------------------------------------------- Frames */
    _redraw() {
      this.dirty = true;
      if (!this.raf) this.raf = requestAnimationFrame((time) => this._frame(time));
    }

    _frame(time) {
      this.raf = 0;
      if (this.motion) {
        this._step(time);
        this.dirty = true;
      }
      if (this.dirty) {
        this.dirty = false;
        this._draw();
      }
      if (this.motion) this._redraw();
    }

    /** Moves the camera one frame further; clears `motion` when it has arrived. */
    _step(time) {
      const motion = this.motion;
      if (motion.type === 'tween') this._stepTween(motion, time);
      else if (motion.type === 'follow') this._stepFollow(motion, time);
      else this._stepGlide(motion, time);
    }

    /** Programmed move, from one view to another. The scale is interpolated on a log scale, so the zoom feels even. */
    _stepTween({ from, to, start, duration }, time) {
      const progress = clamp((time - start) / duration, 0, 1);
      if (progress === 1) {
        Object.assign(this, to);
        this.motion = null;
        return;
      }
      const eased = easeInOut(progress);
      const { cx, cy } = this.freeArea();
      const between = (a, b) => a + (b - a) * eased;
      this.k = Math.exp(between(Math.log(from.k), Math.log(to.k)));
      this.x = cx - between((cx - from.x) / from.k, (cx - to.x) / to.k) * this.k;
      this.y = cy - between((cy - from.y) / from.k, (cy - to.y) / to.k) * this.k;
    }

    /** Mouse wheel: the scale catches up with its target while the point under the cursor stays in place. */
    _stepFollow(motion, time) {
      const elapsed = motion.last ? Math.min(64, time - motion.last) : 16.7;
      if (elapsed <= 0) return;
      motion.last = time;
      let k = this.k + (motion.k - this.k) * (1 - 0.76 ** (elapsed / 16.7));
      if (Math.abs(motion.k - k) / motion.k < 0.0015) k = motion.k;
      Object.assign(this, this._bounded(k, motion.screenX - motion.mapX * k, motion.screenY - motion.mapY * k));
      if (k === motion.k) this.motion = null;
    }

    /** Momentum after a drag, slowed down until it stops or reaches the edge of the drawing. */
    _stepGlide(motion, time) {
      const elapsed = Math.min(64, time - motion.last);
      if (elapsed <= 0) return;
      motion.last = time;
      const friction = 0.0035 ** (elapsed / 1000);
      motion.vx *= friction;
      motion.vy *= friction;
      const next = this._bounded(this.k, this.x + motion.vx * elapsed, this.y + motion.vy * elapsed);
      const stuck = next.x === this.x && next.y === this.y;
      Object.assign(this, next);
      if (stuck || Math.hypot(motion.vx, motion.vy) < 0.02) this.motion = null;
    }

    _draw() {
      if (this.motion || this.drag || this.pinch) this._hideTooltip();
      this.cameraLayer.setAttribute('transform', `matrix(${this.k} 0 0 ${this.k} ${this.x} ${this.y})`);
      // The hatching and the dots of the corrected map keep the same size at every zoom.
      this.patterns.forEach((pattern) => {
        const turn = pattern.id.startsWith('hatch') ? ' rotate(45)' : '';
        pattern.setAttribute('patternTransform', `scale(${1 / this.k})${turn}`);
      });
      this._placePins();
      this._placeLabels();
      this._drawMinimap();
      this._drawScaleBar();
      this._emit('camera', { atMin: this.k <= this.minK * 1.001, atMax: this.k >= this.maxK * 0.999 });
    }

    /* ---------------------------------------------------------------- Pointer: mouse, fingers, pen */
    _bind() {
      const { root } = this;
      root.addEventListener('wheel', (e) => this._onWheel(e), { passive: false });
      root.addEventListener('pointerdown', (e) => this._onDown(e));
      root.addEventListener('pointermove', (e) => this._onMove(e));
      root.addEventListener('pointerup', (e) => this._onUp(e));
      root.addEventListener('pointercancel', (e) => this._onCancel(e));
      root.addEventListener('lostpointercapture', (e) => this._onCancel(e));
      root.addEventListener('pointerleave', (e) => {
        if (e.pointerType !== 'mouse' || this.pointers.size) return;
        this.highlight(null);
        this._hideTooltip();
      });
      root.addEventListener('keydown', (e) => this._onKey(e));
      root.addEventListener('blur', () => this._endKeyNav());
      root.addEventListener('dblclick', (e) => e.preventDefault());
      root.addEventListener('contextmenu', (e) => { if (this.pointers.size > 1) e.preventDefault(); });
      // Safari: a pinch on the map must not zoom the page.
      root.addEventListener('gesturestart', (e) => e.preventDefault());
    }

    _local(event) {
      const box = this.root.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    }

    _onWheel(event) {
      event.preventDefault();
      // Over the minimap, the place under the cursor is hidden: the zoom goes to the middle of the view instead.
      const { cx, cy } = this.freeArea();
      const point = this.minimap.contains(event.target) ? { x: cx, y: cy } : this._local(event);
      // Firefox counts in lines (1) or pages (2) instead of pixels.
      const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? this.vh : 1;
      const intensity = event.ctrlKey ? 0.012 : 0.0021; // ctrlKey: pinch on a trackpad
      const factor = Math.exp(-clamp(event.deltaY * unit, -260, 260) * intensity);
      const from = this.motion?.type === 'follow' ? this.motion.k : this.k;
      const k = clamp(from * factor, this.minK, this.maxK);
      const mapX = (point.x - this.x) / this.k;
      const mapY = (point.y - this.y) / this.k;
      if (prefersReducedMotion()) {
        this.motion = null;
        this._setCamera(k, point.x - mapX * k, point.y - mapY * k);
        return;
      }
      this.motion = { type: 'follow', k, screenX: point.x, screenY: point.y, mapX, mapY, last: 0 };
      this._redraw();
    }

    _onDown(event) {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      const point = this._local(event);
      this.pointers.set(event.pointerId, point);
      try {
        this.root.setPointerCapture(event.pointerId);
      } catch { /* pointer already released */ }
      // The finger stops a glide; a programmed move goes on until a real drag starts.
      if (this.motion && this.motion.type !== 'tween') this.motion = null;
      if (this.pointers.size === 1) this._startDrag(event, point);
      else if (this.pointers.size === 2) this._startPinch();
    }

    _startDrag(event, point) {
      this.drag = {
        id: event.pointerId,
        type: event.pointerType,
        start: point,
        time: performance.now(),
        moved: false,
        // What was pressed is decided now: the map may move a little before the finger is lifted.
        codes: this._codesAt(event.clientX, event.clientY, event.pointerType),
        neighbour: event.target.closest('.ctx')?.dataset.name,
      };
    }

    _startPinch() {
      const [a, b] = this.pointers.values();
      this.drag = null;
      this.motion = null;
      this.pinch = {
        distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        k: this.k,
        mapX: ((a.x + b.x) / 2 - this.x) / this.k,
        mapY: ((a.y + b.y) / 2 - this.y) / this.k,
      };
      this._hideTooltip();
    }

    _onMove(event) {
      const point = this._local(event);
      // Nothing is pressed any more: the button was released where we could not see it, in another window for example.
      if (!event.buttons) this._onCancel(event);
      if (!this.pointers.has(event.pointerId)) {
        if (event.pointerType === 'mouse') this._hover(event, point);
        return;
      }
      this.pointers.set(event.pointerId, point);
      if (this.pinch) this._movePinch();
      else if (this.drag?.id === event.pointerId) this._moveDrag(point);
    }

    _movePinch() {
      const [a, b] = this.pointers.values();
      if (!b) return;
      const { distance, mapX, mapY } = this.pinch;
      const k = clamp(this.pinch.k * Math.hypot(a.x - b.x, a.y - b.y) / distance, this.minK, this.maxK);
      this._setCamera(k, (a.x + b.x) / 2 - mapX * k, (a.y + b.y) / 2 - mapY * k);
    }

    _moveDrag(point) {
      const { drag } = this;
      if (!drag.moved) {
        const slop = drag.type === 'mouse' ? MOUSE_SLOP : TOUCH_SLOP;
        if (Math.hypot(point.x - drag.start.x, point.y - drag.start.y) < slop) return;
        // The drag starts from here, so the map does not jump by the few pixels already travelled.
        this.motion = null;
        Object.assign(drag, { moved: true, grip: point, from: this.view, samples: [] });
        this.root.classList.add('is-dragging');
        this.highlight(null);
      }
      this._setCamera(this.k, drag.from.x + point.x - drag.grip.x, drag.from.y + point.y - drag.grip.y);
      const now = performance.now();
      drag.samples.push({ ...point, time: now });
      while (drag.samples.length > 2 && now - drag.samples[0].time > 90) drag.samples.shift();
    }

    _onUp(event) {
      if (!this.pointers.delete(event.pointerId)) return;
      if (this.pinch) {
        this._endPinch();
        return;
      }
      const { drag } = this;
      if (drag?.id !== event.pointerId) return;
      this.drag = null;
      this.root.classList.remove('is-dragging');
      const point = this._local(event);
      const shaky = Math.hypot(point.x - drag.start.x, point.y - drag.start.y) < SHAKY_TAP.distance
        && performance.now() - drag.time < SHAKY_TAP.duration;
      if (!drag.moved || shaky) this._tap(event, point, drag);
      else this._throw(drag.samples);
    }

    /** A finger is lifted during a pinch: the last one goes on as a drag; if two are left, they go on as a pinch. */
    _endPinch() {
      this.pinch = null;
      if (this.pointers.size > 1) {
        this._startPinch();
        return;
      }
      const [rest] = this.pointers.entries();
      if (!rest) return;
      const [id, point] = rest;
      this.drag = {
        id,
        type: 'touch',
        start: point,
        time: -Infinity, // too long ago to be taken for a tap
        moved: true,
        grip: point,
        from: this.view,
        samples: [],
      };
    }

    /** The browser has taken the pointer back: the press ends without choosing anything. */
    _onCancel(event) {
      if (!this.pointers.delete(event.pointerId)) return; // already ended by _onUp
      if (this.pinch) {
        this._endPinch();
        return;
      }
      this.drag = null;
      this.root.classList.remove('is-dragging');
    }

    _tap(event, point, { codes, neighbour }) {
      const now = performance.now();
      const last = this.lastTap;
      if (this.doubleTapZoom && last && now - last.time < DOUBLE_TAP.delay
        && Math.hypot(point.x - last.x, point.y - last.y) < DOUBLE_TAP.distance) {
        this.lastTap = null;
        this._zoomBy(event.shiftKey ? 0.5 : 2, point.x, point.y, 360);
        return;
      }
      this.lastTap = { ...point, time: now };
      this._hideTooltip(); // the press gets its own answer
      const press = { codes, clientX: event.clientX, clientY: event.clientY };
      if (codes.length) this._emit('activate', codes[0], press);
      else if (neighbour) this._emit('context', neighbour, press);
      else this._emit('background');
    }

    _throw(samples) {
      if (samples.length < 2 || prefersReducedMotion()) return;
      const first = samples[0];
      const last = samples[samples.length - 1];
      const elapsed = Math.max(1, last.time - first.time);
      const vx = (last.x - first.x) / elapsed;
      const vy = (last.y - first.y) / elapsed;
      const now = performance.now();
      if (now - last.time > 60 || Math.hypot(vx, vy) < 0.08) return; // the finger had stopped before lifting
      this.motion = { type: 'glide', vx, vy, last: now };
      this._redraw();
    }

    /* ---------------------------------------------------------------- What is under the pointer */
    /**
     * Regions meant by a press, best match first.
     * A round marker counts together with the country it sits on: on a phone, San Marino and the Vatican cover most of
     * Italy, and the quiz must be able to accept either. A finger that lands beside a region takes the nearest one.
     */
    _codesAt(clientX, clientY, pointerType) {
      const direct = this._codesUnder(clientX, clientY);
      if (direct.length || pointerType === 'mouse') return direct;
      for (const radius of [FINGER_RADIUS / 2, FINGER_RADIUS]) {
        const near = new Set();
        for (let angle = 0; angle < 2 * Math.PI; angle += Math.PI / 4) {
          this._codesUnder(clientX + Math.cos(angle) * radius, clientY + Math.sin(angle) * radius)
            .forEach((code) => near.add(code));
        }
        if (near.size) return [...near];
      }
      return [];
    }

    _codesUnder(clientX, clientY) {
      const codes = [];
      const around = [];
      for (const el of document.elementsFromPoint(clientX, clientY)) {
        if (!this.root.contains(el)) break; // a panel covers the map here
        const { code } = el.dataset;
        if (el.matches('.region')) {
          codes.push(code);
        } else if (el.matches('.map-marker')) {
          const box = el.getBoundingClientRect();
          const distance = Math.hypot(clientX - box.left - box.width / 2, clientY - box.top - box.height / 2);
          (distance <= MARKER_DOT ? codes : around).push(code);
        }
      }
      return codes.concat(around);
    }

    _hover(event, point) {
      const target = event.target.closest('.region, .map-marker, .ctx');
      const [code = null] = target && !target.matches('.ctx') ? this._codesUnder(event.clientX, event.clientY) : [];
      this.highlight(code);
      const neighbour = target?.matches('.ctx') ? target.dataset.name : null;
      const html = code || neighbour ? this.options.tooltip(code, neighbour) : null;
      if (html) this._showTooltip(html, point, !code);
      else this._hideTooltip();
    }

    /** Lights up one region, under the mouse or pointed at from the panel; null lights up none. */
    highlight(code) {
      if (code === this.hoverCode) return;
      if (this.hoverCode) this.setState(this.hoverCode, 'hover', false);
      this.hoverCode = code;
      if (code) this.setState(code, 'hover', true);
    }

    _showTooltip(html, point, muted) {
      const { tooltip } = this;
      clearTimeout(this.hintTimer);
      if (this.tooltipHtml !== html) tooltip.innerHTML = html;
      this.tooltipHtml = html;
      tooltip.classList.toggle('map-tooltip--muted', muted);
      // To the lower right of the pointer, or on the other side near the edges.
      let x = point.x + 14;
      let y = point.y + 16;
      if (x + tooltip.offsetWidth > this.vw - 8) x = Math.max(8, point.x - tooltip.offsetWidth - 12);
      if (y + tooltip.offsetHeight > this.vh - 8) y = point.y - 40;
      tooltip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      tooltip.classList.add('is-on');
    }

    _hideTooltip() {
      clearTimeout(this.hintTimer);
      this.tooltip.classList.remove('is-on');
    }

    /** Shows a short text beside a press that has no other effect, so that no tap is left without an answer. */
    hint(html, { clientX, clientY }) {
      this._showTooltip(html, this._local({ clientX, clientY }), true);
      this.hintTimer = setTimeout(() => this._hideTooltip(), 1800);
    }

    /* ---------------------------------------------------------------- Keyboard
     * Arrows move the map. Enter starts moving from region to region with the arrows, then chooses; Escape stops. */
    _onKey(event) {
      if (event.target !== this.root) return;
      const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (direction) {
        if (this.keyNav) this._focusNext(direction);
        else this._panBy(-direction[0] * 90, -direction[1] * 90);
      } else if (event.key === '+' || event.key === '=') {
        this.zoomIn();
      } else if (event.key === '-' || event.key === '_') {
        this.zoomOut();
      } else if (event.key === '0') {
        this.home();
      } else if (event.key === 'Enter' || event.key === ' ') {
        // Not when the key is still held down from the button that has just given us the focus
        if (!event.repeat) this._chooseWithKey();
      } else if (event.key === 'Escape' && this.keyNav) {
        this._endKeyNav();
      } else {
        return;
      }
      event.preventDefault();
    }

    _chooseWithKey() {
      if (!this.keyNav) {
        this._startKeyNav();
        return;
      }
      // Counts as a press in the middle of the region.
      const { x, y } = this.screenPointOf(this.focusCode);
      const box = this.root.getBoundingClientRect();
      this._emit('activate', this.focusCode, { codes: [this.focusCode], clientX: box.left + x, clientY: box.top + y });
    }

    _startKeyNav() {
      const { cx, cy } = this.freeArea();
      const distance = (region) => {
        const point = this._screenPoint(region);
        return Math.hypot(point.x - cx, point.y - cy);
      };
      const nearest = this.bySize.reduce((best, region) => (distance(region) < distance(best) ? region : best));
      this.keyNav = true;
      this.root.classList.add('is-keynav');
      this._setFocus(nearest.code);
    }

    _endKeyNav() {
      this.keyNav = false;
      this.root.classList.remove('is-keynav');
      this._setFocus(null);
    }

    _setFocus(code) {
      if (this.focusCode) this.setState(this.focusCode, 'focus', false);
      this.focusCode = code;
      if (!code) return;
      this.setState(code, 'focus', true);
      this.flyTo(code, { ifNeeded: true, maxZoom: this.options.maxZoom, padding: 0.6 });
      this._emit('focus', code);
    }

    /** Next region in a direction: near, well aligned, and a direct neighbour if possible. */
    _focusNext([dx, dy]) {
      const current = this.regions.get(this.focusCode);
      let best = null;
      let bestScore = Infinity;
      this.regions.forEach((region) => {
        const vx = region.x - current.x;
        const vy = region.y - current.y;
        const distance = Math.hypot(vx, vy);
        if (!distance) return;
        const alignment = (vx * dx + vy * dy) / distance;
        if (alignment < 0.35) return;
        const bonus = current.neighbors.includes(region.code) ? distance * 0.25 : 0;
        const score = distance * (2.2 - alignment * 1.2) - bonus;
        if (score < bestScore) {
          bestScore = score;
          best = region;
        }
      });
      if (best) this._setFocus(best.code);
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

    /** Thickens the outline for a moment. */
    flash(code) {
      const region = this.regions.get(code);
      if (!region || prefersReducedMotion()) return;
      region.el.classList.remove('is-flash');
      void region.el.getBBox(); // restarts the animation if it is already running
      region.el.classList.add('is-flash');
      region.el.addEventListener('animationend', () => region.el.classList.remove('is-flash'), { once: true });
    }

    /* ---------------------------------------------------------------- Names
     * Nothing overlaps: every box already taken (panels, pins, markers, then names from the largest region to the
     * smallest, then seas and neighbours) is kept in `taken`, and a text that touches one of them is not written. */

    /** @param {'names' | 'answered' | 'none'} mode 'answered' names only the regions already played in the quiz */
    setLabelMode(mode) {
      this.labelMode = mode;
      this._redraw();
    }

    _placeLabels() {
      const taken = [...this._occluders()];
      this.pins.forEach(({ box }) => taken.push({ x: box.x - 2, y: box.y - 6, w: box.w + 4, h: box.h + 12 }));
      this._placeMarkers(taken);
      this._placeNames(taken);
      this._placeNotes(taken);
    }

    _placeMarkers(taken) {
      this.regions.forEach((region) => {
        if (!region.marker) return;
        const { x, y } = this._screenPoint(region);
        region.tiny = Math.max(region.box.width, region.box.height) * this.k < 12;
        const visible = region.tiny && this._isNear(x, y, 20);
        if (visible) {
          region.marker.style.transform = `translate(${x}px, ${y}px)`;
          taken.push({ x: x - 9, y: y - 9, w: 18, h: 18 });
        }
        region.marker.classList.toggle('is-on', visible);
      });
    }

    _placeNames(taken) {
      const pinned = new Set(this.pins.map((pin) => pin.code));
      const isForced = ({ states }) => states.has('selected') || states.has('target');
      // The chosen region is named first, so the others make room for it.
      const ordered = [...this.bySize.filter(isForced), ...this.bySize.filter((region) => !isForced(region))];

      ordered.forEach((region) => {
        const forced = isForced(region);
        const { x, y } = this._screenPoint(region);
        const wanted = !pinned.has(region.code) && this._isNear(x, y, 60) && this._mayName(region, forced);
        const text = wanted ? this._textFor(region, forced) : null;
        const box = text && {
          // Beside its round marker when the region is too small to hold its own name
          x: region.tiny ? x + 12 : x - text.width / 2,
          y: y - 8,
          w: text.width,
          h: 16,
        };
        const visible = !!text && (forced || !taken.some((other) => overlaps(box, other)));
        if (visible) {
          taken.push({ x: box.x - 2, y: box.y - 1, w: box.w + 4, h: box.h + 2 });
          if (region.written !== text.value) region.label.textContent = text.value;
          region.written = text.value;
          region.label.classList.toggle('map-label--short', text.short);
          region.label.classList.toggle('is-on-dark', region.states.has('hit') && !region.tiny && text.fits);
          region.label.style.transform = `translate(${box.x}px, ${box.y}px)`;
        }
        region.label.classList.toggle('is-on', visible);
      });
    }

    _mayName({ states }, forced) {
      if (forced || this.labelMode === 'names') return true;
      return this.labelMode === 'answered' && ['hit', 'retry', 'miss'].some((state) => states.has(state));
    }

    /** The full name when it fits in the shape, else the short one, else nothing. */
    _textFor({ box, name, nameWidth, shortName, shortWidth }, forced) {
      const width = box.width * this.k;
      const height = box.height * this.k;
      const fits = nameWidth <= width * 0.94 && height >= 15;
      if (fits || forced) return { value: name, width: nameWidth, short: false, fits };
      if (shortName && shortWidth <= width * 0.95 && height >= 13) {
        return { value: shortName, width: shortWidth, short: true, fits: true };
      }
      return null;
    }

    _placeNotes(taken) {
      const zoom = this.k / this.k0;
      const minZoom = { 1: 0, 2: 1.7, 3: 3 };
      this.notes.forEach((note) => {
        // The slanted tails of engraved sea and lake names stick out of their line.
        const tail = note.kind === 'country' ? 0 : 3;
        const x = note.x * this.k + this.x - note.w / 2;
        const y = note.y * this.k + this.y - note.h / 2;
        const box = { x: x - 1, y: y - tail, w: note.w + 2, h: note.h + 2 * tail };
        const inside = x > 2 && x + note.w < this.vw - 2 && y > 0 && y + note.h < this.vh;
        const visible = zoom >= minZoom[note.rank] && inside && !taken.some((other) => overlaps(box, other));
        if (visible) {
          taken.push(box);
          note.el.style.transform = `translate(${x}px, ${y}px)`;
        }
        note.el.classList.toggle('is-on', visible);
      });
    }

    _screenPoint(region) {
      return { x: region.x * this.k + this.x, y: region.y * this.k + this.y };
    }

    /** Position of a region on the map element, in pixels. */
    screenPointOf(code) {
      return this._screenPoint(this.regions.get(code));
    }

    _screenBox(code) {
      const { x, y, width, height } = this.regions.get(code).box;
      return { x: x * this.k + this.x, y: y * this.k + this.y, w: width * this.k, h: height * this.k };
    }

    _isNear(x, y, margin) {
      return x > -margin && x < this.vw + margin && y > -margin && y < this.vh + margin;
    }

    /* ---------------------------------------------------------------- Pins ("Espagne", with a pointer) */
    /**
     * Pins a text above a region.
     * @param {string} code
     * @param {string} html
     * @param {{ variant?: 'miss', pulse?: boolean }} [options]
     * @returns {object} the pin, to give to removePin()
     */
    pin(code, html, { variant = '', pulse = false } = {}) {
      // Two elements: the outer one is placed on every frame, the inner one plays the entrance animation.
      const el = element('div', `map-pin${variant ? ` map-pin--${variant}` : ''}${pulse ? ' is-pulse' : ''}`);
      el.innerHTML = `<div class="map-pin__body">${html}</div>`;
      this.labelsLayer.appendChild(el);
      const pin = { code, el, w: el.offsetWidth, h: el.offsetHeight };
      this.pins.push(pin);
      this._placePins();
      this._redraw();
      return pin;
    }

    removePin(pin) {
      pin.el.remove();
      this.pins = this.pins.filter((other) => other !== pin);
      this._redraw();
    }

    clearPins() {
      [...this.pins].forEach((pin) => this.removePin(pin));
    }

    /** A pin goes above its region, or under it when it would hide another pin or the region that pin points at. */
    _placePins() {
      this.pins.forEach((pin, i) => {
        const above = this._pinBox(pin, false);
        const below = this.pins.some((other, j) => (
          other !== pin && (overlaps(above, this._screenBox(other.code)) || (j < i && overlaps(above, other.box)))
        ));
        pin.box = below ? this._pinBox(pin, true) : above;
        pin.el.classList.toggle('is-below', below);
        pin.el.style.transform = `translate(${pin.box.x}px, ${pin.box.y}px)`;
      });
    }

    _pinBox({ code, w, h }, below) {
      const region = this.regions.get(code);
      const { x, y } = this._screenPoint(region);
      const shape = this._screenBox(code);
      const left = Math.round(x - w / 2);
      // Near the edge of the shape, but never far from its name: some countries own very distant islands.
      const depth = Math.min(shape.h * 0.35, 40);
      if (below) return { x: left, y: Math.round(clamp(shape.y + shape.h - depth, y + 6, y + 64) + 8), w, h };
      return { x: left, y: Math.round(clamp(shape.y + depth, y - 64, y - 6) - h - 8), w, h };
    }

    /* ---------------------------------------------------------------- Panels lying on the map */
    /** To call when a panel changes size or content. */
    refreshOccluders() {
      this.occluderBoxes = null;
      this._redraw();
    }

    /** Boxes of the visible panels. Reading them costs a layout, so they are kept until something changes. */
    _occluders() {
      if (this.occluderBoxes) return this.occluderBoxes;
      const { occluders } = this.options;
      const panels = Array.from(occluders ? document.querySelectorAll(occluders) : [])
        .filter((el) => !el.classList.contains('is-hidden') && getComputedStyle(el).opacity !== '0');
      if (this.minimap.classList.contains('is-on')) panels.push(this.minimap);
      const root = this.root.getBoundingClientRect();
      this.occluderBoxes = [...panels, this.scaleBar].map((el) => {
        const box = el.getBoundingClientRect();
        return { x: box.left - root.left - 4, y: box.top - root.top - 4, w: box.width + 8, h: box.height + 8 };
      });
      return this.occluderBoxes;
    }

    /* ---------------------------------------------------------------- Minimap: shown once zoomed in */
    _buildMinimap() {
      const { x, y, w, h } = this.homeBox;
      const area = { x: x - w * 0.12, y: y - h * 0.12, w: w * 1.24, h: h * 1.24 };
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', `${area.x} ${area.y} ${area.w} ${area.h}`);
      // The same drawing, shown a second time.
      const copy = document.createElementNS(SVG_NS, 'use');
      copy.setAttribute('href', `#${this.svg.querySelector('.map-content').id}`);
      this.minimapView = document.createElementNS(SVG_NS, 'rect');
      this.minimapView.setAttribute('class', 'minimap__view');
      this.minimapView.setAttribute('rx', String(this.W / 120));
      svg.append(copy, this.minimapView);
      this.minimap = element('div', 'minimap');
      this.minimap.setAttribute('aria-hidden', 'true');
      this.minimap.appendChild(svg);
      this.root.appendChild(this.minimap);

      const goTo = (event, duration) => {
        const box = svg.getBoundingClientRect();
        const mapX = area.x + (event.clientX - box.left) / box.width * area.w;
        const mapY = area.y + (event.clientY - box.top) / box.height * area.h;
        const { cx, cy } = this.freeArea();
        this._moveTo(this.k, cx - mapX * this.k, cy - mapY * this.k, duration);
      };
      // The minimap lies inside the map: its presses must not reach the map underneath.
      this.minimap.addEventListener('pointerdown', (event) => {
        event.stopPropagation();
        this.minimap.setPointerCapture(event.pointerId);
        goTo(event, 420);
      });
      this.minimap.addEventListener('pointermove', (event) => {
        if (!this.minimap.hasPointerCapture(event.pointerId)) return;
        event.stopPropagation();
        goTo(event, 0);
      });
      this.minimap.addEventListener('pointerup', (event) => event.stopPropagation());
    }

    _drawMinimap() {
      const area = this.freeArea();
      this.minimapView.setAttribute('x', (area.left - this.x) / this.k);
      this.minimapView.setAttribute('y', (area.top - this.y) / this.k);
      this.minimapView.setAttribute('width', area.width / this.k);
      this.minimapView.setAttribute('height', area.height / this.k);
      const useful = this.k > this.k0 * 1.35;
      if (this.minimap.classList.contains('is-on') === useful) return;
      this.minimap.classList.toggle('is-on', useful);
      this.occluderBoxes = null;
    }

    /* ---------------------------------------------------------------- Scale bar: a round length, 120 px at most */
    _drawScaleBar() {
      const pixelsPerKm = this.k / this.kmPerUnit;
      const km = SCALE_STEPS.filter((step) => step * pixelsPerKm <= 120).pop() || SCALE_STEPS[0];
      const width = Math.round(km * pixelsPerKm);
      if (this.scaleWidth !== width) {
        this.scaleWidth = width;
        this.scaleBar.lastChild.style.width = `${width}px`;
        this.scaleBar.firstChild.textContent = `${km.toLocaleString('fr-FR')} km`;
      }
      // It rests on the panel at the bottom of a phone. No slide the first time.
      const lift = this.insets.bottom;
      if (this.scaleLift === lift) return;
      const first = this.scaleLift === undefined;
      this.scaleLift = lift;
      if (first) this.scaleBar.style.transition = 'none';
      this.scaleBar.style.transform = lift ? `translateY(${-lift}px)` : '';
      if (first) {
        void this.scaleBar.offsetWidth;
        this.scaleBar.style.transition = '';
      }
    }
  }

  Atlas.MapView = MapView;
})(window);
