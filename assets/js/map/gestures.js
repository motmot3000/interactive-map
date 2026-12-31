/*
 * Cartes interactives — mouse, fingers and pen on the map: wheel, drag, pinch, tap and double tap, and which region is
 * under them.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});
  const { clamp, prefersReducedMotion } = Atlas.utils;

  /** Screen pixels and milliseconds. */
  const MOUSE_SLOP = 5;           // a mouse press that travels further is a drag
  const TOUCH_SLOP = 10;          // fingers are less steady
  const SHAKY_TAP = { distance: 14, duration: 350 }; // a short slip is still a tap: common on interactive whiteboards
  const DOUBLE_TAP = { distance: 26, delay: 320 };
  const FINGER_RADIUS = 12;       // a finger that lands beside a region takes the nearest one within this distance
  const MARKER_DOT = 11;          // visible part of a round marker; around it, the country underneath comes first

  class MapGestures {
    /** @param {Atlas.MapView} map */
    constructor(map) {
      this.map = map;
      this.pointers = new Map(); // pointerId -> position on the map
      this.drag = null;          // one finger or mouse button down
      this.pinch = null;         // two fingers down
      this.lastTap = null;
      this._bind();
    }

    /** Whether a button or a finger is moving the map. */
    get isPressing() {
      return Boolean(this.drag || this.pinch);
    }

    _bind() {
      const { root } = this.map;
      root.addEventListener('wheel', (e) => this._onWheel(e), { passive: false });
      root.addEventListener('pointerdown', (e) => this._onDown(e));
      root.addEventListener('pointermove', (e) => this._onMove(e));
      root.addEventListener('pointerup', (e) => this._onUp(e));
      root.addEventListener('pointercancel', (e) => this._onCancel(e));
      root.addEventListener('lostpointercapture', (e) => this._onCancel(e));
      root.addEventListener('pointerleave', (e) => this._onLeave(e));
      // The gestures of the browser would get in the way.
      root.addEventListener('dblclick', (e) => e.preventDefault());
      root.addEventListener('contextmenu', (e) => { if (this.pointers.size > 1) e.preventDefault(); });
      root.addEventListener('gesturestart', (e) => e.preventDefault()); // Safari: a pinch must not zoom the page
    }

    /* ---------------------------------------------------------------- Wheel */

    _onWheel(event) {
      event.preventDefault();
      const { camera, minimap } = this.map;
      // Over the minimap, the place under the cursor is hidden: the zoom goes to the middle of the view instead.
      const { cx, cy } = camera.freeArea();
      const point = minimap.element.contains(event.target) ? { x: cx, y: cy } : this.map.localPoint(event);
      // Firefox counts in lines (1) or pages (2) instead of pixels.
      const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? camera.viewHeight : 1;
      const intensity = event.ctrlKey ? 0.012 : 0.0021; // ctrlKey: pinch on a trackpad
      camera.wheelZoom(Math.exp(-clamp(event.deltaY * unit, -260, 260) * intensity), point);
    }

    /* ---------------------------------------------------------------- Press, move, release */

    _onDown(event) {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      const point = this.map.localPoint(event);
      this.pointers.set(event.pointerId, point);
      try {
        this.map.root.setPointerCapture(event.pointerId);
      } catch { /* pointer already released */ }
      // The finger stops a glide; a programmed move goes on until a real drag starts.
      this.map.camera.stopMomentum();
      if (this.pointers.size === 1) this._startDrag(event, point);
      else if (this.pointers.size === 2) this._startPinch();
    }

    _onMove(event) {
      const point = this.map.localPoint(event);
      // Nothing is pressed any more: the button was released where we could not see it, in another window for example.
      if (!event.buttons) this._onCancel(event);
      if (!this.pointers.has(event.pointerId)) {
        if (event.pointerType === 'mouse') this._onHover(event, point);
        return;
      }
      this.pointers.set(event.pointerId, point);
      if (this.pinch) this._movePinch();
      else if (this.drag?.id === event.pointerId) this._moveDrag(point);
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
      this.map.root.classList.remove('is-dragging');
      const point = this.map.localPoint(event);
      const shaky = Math.hypot(point.x - drag.start.x, point.y - drag.start.y) < SHAKY_TAP.distance
        && performance.now() - drag.time < SHAKY_TAP.duration;
      if (!drag.moved || shaky) this._onTap(event, point, drag);
      else this._throw(drag.samples);
    }

    /** The browser has taken the pointer back: the press ends without choosing anything. */
    _onCancel(event) {
      if (!this.pointers.delete(event.pointerId)) return; // already ended by _onUp
      if (this.pinch) {
        this._endPinch();
        return;
      }
      this.drag = null;
      this.map.root.classList.remove('is-dragging');
    }

    /* ---------------------------------------------------------------- Drag */

    _startDrag(event, point) {
      this.drag = {
        id: event.pointerId,
        type: event.pointerType,
        start: point,
        time: performance.now(),
        moved: false,
        // What was pressed is decided now: the map may move a little before the finger is lifted.
        codes: this._regionsAt(event.clientX, event.clientY, event.pointerType),
        neighbour: event.target.closest('.ctx')?.dataset.name,
      };
    }

    _moveDrag(point) {
      const { drag } = this;
      const { camera, root } = this.map;
      if (!drag.moved) {
        const slop = drag.type === 'mouse' ? MOUSE_SLOP : TOUCH_SLOP;
        if (Math.hypot(point.x - drag.start.x, point.y - drag.start.y) < slop) return;
        // The drag starts from here, so the map does not jump by the few pixels already travelled.
        camera.stop();
        Object.assign(drag, { moved: true, grip: point, from: camera.view, samples: [] });
        root.classList.add('is-dragging');
        this.map.highlight(null);
      }
      camera.jumpTo(camera.scale, drag.from.x + point.x - drag.grip.x, drag.from.y + point.y - drag.grip.y);
      // The positions of the last 90 ms give the speed of a throw.
      const now = performance.now();
      drag.samples.push({ ...point, time: now });
      while (drag.samples.length > 2 && now - drag.samples[0].time > 90) drag.samples.shift();
    }

    /** A drag released in movement: the map keeps going. */
    _throw(samples) {
      if (samples.length < 2 || prefersReducedMotion()) return;
      const first = samples[0];
      const last = samples[samples.length - 1];
      const elapsed = Math.max(1, last.time - first.time);
      const vx = (last.x - first.x) / elapsed;
      const vy = (last.y - first.y) / elapsed;
      // Nothing if the finger had stopped before lifting
      if (performance.now() - last.time > 60 || Math.hypot(vx, vy) < 0.08) return;
      this.map.camera.glide(vx, vy);
    }

    /* ---------------------------------------------------------------- Pinch */

    _startPinch() {
      const [a, b] = this.pointers.values();
      const { camera, tooltip } = this.map;
      this.drag = null;
      camera.stop();
      this.pinch = {
        distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        scale: camera.scale,
        anchor: camera.toDrawing((a.x + b.x) / 2, (a.y + b.y) / 2),
      };
      tooltip.hide();
    }

    _movePinch() {
      const [a, b] = this.pointers.values();
      if (!b) return;
      const { distance, scale, anchor } = this.pinch;
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      this.map.camera.zoomAt(scale * Math.hypot(a.x - b.x, a.y - b.y) / distance, anchor, middle);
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
        from: this.map.camera.view,
        samples: [],
      };
    }

    /* ---------------------------------------------------------------- Tap */

    _onTap(event, point, { codes, neighbour }) {
      const now = performance.now();
      const last = this.lastTap;
      const isDoubleTap = this.map.doubleTapZoom && last && now - last.time < DOUBLE_TAP.delay
        && Math.hypot(point.x - last.x, point.y - last.y) < DOUBLE_TAP.distance;
      if (isDoubleTap) {
        this.lastTap = null;
        this.map.camera.zoomBy(event.shiftKey ? 0.5 : 2, point, 360);
        return;
      }
      this.lastTap = { ...point, time: now };
      this.map.tooltip.hide(); // the press gets its own answer
      const press = { codes, clientX: event.clientX, clientY: event.clientY };
      if (codes.length) this.map.emit('activate', codes[0], press);
      else if (neighbour) this.map.emit('context', neighbour, press);
      else this.map.emit('background');
    }

    /* ---------------------------------------------------------------- Mouse over the map */

    _onHover(event, point) {
      const { map } = this;
      const target = event.target.closest('.region, .map-marker, .ctx');
      const [code = null] = target && !target.matches('.ctx') ? this._regionsUnder(event.clientX, event.clientY) : [];
      map.highlight(code);
      const neighbour = target?.matches('.ctx') ? target.dataset.name : null;
      const html = code || neighbour ? map.options.tooltip(code, neighbour) : null;
      if (html) map.tooltip.show(html, point, !code);
      else map.tooltip.hide();
    }

    _onLeave(event) {
      if (event.pointerType !== 'mouse' || this.pointers.size) return;
      this.map.highlight(null);
      this.map.tooltip.hide();
    }

    /* ---------------------------------------------------------------- What is under the pointer */

    /**
     * Regions meant by a press, best match first.
     * A round marker counts together with the country it sits on: on a phone, San Marino and the Vatican cover most of
     * Italy, and the quiz must be able to accept either. A finger that lands beside a region takes the nearest one.
     */
    _regionsAt(clientX, clientY, pointerType) {
      const direct = this._regionsUnder(clientX, clientY);
      if (direct.length || pointerType === 'mouse') return direct;
      for (const radius of [FINGER_RADIUS / 2, FINGER_RADIUS]) {
        const near = new Set();
        for (let angle = 0; angle < 2 * Math.PI; angle += Math.PI / 4) {
          this._regionsUnder(clientX + Math.cos(angle) * radius, clientY + Math.sin(angle) * radius)
            .forEach((code) => near.add(code));
        }
        if (near.size) return [...near];
      }
      return [];
    }

    _regionsUnder(clientX, clientY) {
      const codes = [];
      const around = []; // markers pressed beside their dot: they come last
      for (const el of document.elementsFromPoint(clientX, clientY)) {
        if (!this.map.root.contains(el)) break; // a panel covers the map here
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
  }

  Atlas.MapGestures = MapGestures;
})(window);
