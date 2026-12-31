/*
 * Cartes interactives — the camera of the map: which part of the drawing is on screen, and how it moves there.
 *
 * Coordinates. The drawing has its own units (data-width x data-height on the SVG). The camera is { scale, x, y }:
 *
 *     screen = drawing * scale + (x, y)
 *
 * homeScale fits the whole country in the free area of the screen, so the zoom level is scale / homeScale.
 *
 * There are three kinds of movement, kept in `motion` and advanced by step() once per frame:
 *     tween    a programmed move from one view to another (buttons, "show me this country")
 *     follow   the mouse wheel: the scale catches up with its target under the cursor
 *     glide    the momentum left after dragging the map
 * The camera never draws anything: it calls onChange(), and the map redraws.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});
  const { clamp, prefersReducedMotion } = Atlas.utils;

  /** Strip kept free at the bottom of the map for the scale bar, in pixels. */
  const SCALE_BAR_ROOM = 40;

  /** Starts slowly, speeds up, slows down again. */
  const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

  class Camera {
    /**
     * @param {object} drawing
     * @param {number} drawing.width
     * @param {number} drawing.height
     * @param {{ x: number, y: number, w: number, h: number }} drawing.homeBox the country, framed at the start
     * @param {number} maxZoom the closest one can get, in times the home scale
     * @param {() => void} onChange called whenever the map has to be drawn again
     */
    constructor({ width, height, homeBox }, maxZoom, onChange) {
      this.drawingWidth = width;
      this.drawingHeight = height;
      this.homeBox = homeBox;
      this.maxZoom = maxZoom;
      this.onChange = onChange;

      // Position
      this.scale = 1;
      this.x = 0;
      this.y = 0;
      this.motion = null;

      // Screen: its size, the room taken by the panels, and the zoom limits that follow from them
      this.viewWidth = 1;
      this.viewHeight = 1;
      this.insets = { top: 0, right: 0, bottom: 0, left: 0 };
      this.hiddenBottom = 0;
      this.homeScale = 1;
      this.minScale = 1;
      this.maxScale = 1;
    }

    /* ---------------------------------------------------------------- Screen */

    /** The part of the screen that no panel covers: whatever we frame goes there. */
    freeArea() {
      const { left, top } = this.insets;
      const right = Math.max(left + 80, this.viewWidth - this.insets.right);
      const bottom = Math.max(top + 80, this.viewHeight - this.insets.bottom - SCALE_BAR_ROOM);
      return {
        left, top, right, bottom,
        width: right - left,
        height: bottom - top,
        cx: (left + right) / 2,
        cy: (top + bottom) / 2,
      };
    }

    /**
     * Sets the room taken by the panels; call setViewSize() afterwards. `hidden` is the strip at the bottom that an
     * opaque panel covers: the drawing does not need to reach it.
     */
    setInsets(insets) {
      this.insets = { top: 0, right: 0, bottom: 0, left: 0, ...insets };
      this.hiddenBottom = Math.max(0, insets.hidden || 0);
    }

    /**
     * Updates the size of the screen and the zoom limits. The start view shows the whole country in the free area. The
     * drawing is much larger than the country and must always cover the screen: its edge is never seen.
     */
    setViewSize(width, height) {
      this.viewWidth = width;
      this.viewHeight = height;
      const area = this.freeArea();
      const fit = Math.min(area.width / this.homeBox.w, area.height / this.homeBox.h) * 0.94;
      const cover = Math.max(width / this.drawingWidth, (height - this.hiddenBottom) / this.drawingHeight);
      this.homeScale = Math.max(fit, cover);
      this.minScale = Math.max(cover, this.homeScale * 0.45);
      this.maxScale = this.homeScale * this.maxZoom;
    }

    /**
     * Notes what is in the middle of the free area, and at which zoom. Returns a function giving the view that puts it
     * back there after the screen has changed (window resized, panel opened or closed).
     */
    rememberCenter(view) {
      const before = this.freeArea();
      const centerX = (before.cx - view.x) / view.scale;
      const centerY = (before.cy - view.y) / view.scale;
      const zoom = view.scale / this.homeScale;
      return () => {
        const scale = this.clampScale(this.homeScale * zoom);
        const after = this.freeArea();
        return { scale, x: after.cx - centerX * scale, y: after.cy - centerY * scale };
      };
    }

    /* ---------------------------------------------------------------- Conversions */

    /** A point of the drawing, in screen pixels. */
    toScreen(x, y) {
      return { x: x * this.scale + this.x, y: y * this.scale + this.y };
    }

    /** A point of the screen, in the units of the drawing. */
    toDrawing(x, y) {
      return { x: (x - this.x) / this.scale, y: (y - this.y) / this.scale };
    }

    /** A box of the drawing, as given by getBBox(), in screen pixels. */
    boxToScreen({ x, y, width, height }) {
      const corner = this.toScreen(x, y);
      return { x: corner.x, y: corner.y, w: width * this.scale, h: height * this.scale };
    }

    /** Whether a point of the screen is on it, or less than `margin` pixels away. */
    isNear(x, y, margin) {
      return x > -margin && x < this.viewWidth + margin && y > -margin && y < this.viewHeight + margin;
    }

    /* ---------------------------------------------------------------- Position */

    /** Where the camera is. */
    get view() {
      return { scale: this.scale, x: this.x, y: this.y };
    }

    /** Where the camera is going, or where it is when it does not move: this is how quick clicks on "+" add up. */
    get destination() {
      return this.motion?.type === 'tween' ? this.motion.to : this.view;
    }

    clampScale(scale) {
      return clamp(scale, this.minScale, this.maxScale);
    }

    /** Brings a position back to where the drawing still covers the screen. */
    bounded(scale, x, y) {
      const range = (screen, size) => {
        const low = screen - size;
        return low > 0 ? [low / 2, low / 2] : [low, 0];
      };
      const [minX, maxX] = range(this.viewWidth, this.drawingWidth * scale);
      const [minY, maxY] = range(this.viewHeight - this.hiddenBottom, this.drawingHeight * scale);
      return { scale, x: clamp(x, minX, maxX), y: clamp(y, minY, maxY) };
    }

    /* ---------------------------------------------------------------- Moves */

    /** Goes to a position at once. */
    jumpTo(scale, x, y) {
      Object.assign(this, this.bounded(this.clampScale(scale), x, y));
      this.onChange();
    }

    /** Goes to a position smoothly, unless `duration` is 0 or the visitor prefers less motion. */
    moveTo(scale, x, y, duration) {
      const to = this.bounded(this.clampScale(scale), x, y);
      if (!duration || prefersReducedMotion()) {
        this.motion = null;
        this.jumpTo(to.scale, to.x, to.y);
        return;
      }
      this.motion = { type: 'tween', from: this.view, to, start: performance.now(), duration };
      this.onChange();
    }

    /** Shows the whole country, as at the start. */
    home(animate = true) {
      const area = this.freeArea();
      const { x, y, w, h } = this.homeBox;
      const scale = this.homeScale;
      this.moveTo(scale, area.cx - (x + w / 2) * scale, area.cy - (y + h / 2) * scale, animate ? 600 : 0);
    }

    /** Puts the point `anchor` of the drawing at the point `screen`, at the given scale. */
    zoomAt(scale, anchor, screen) {
      const next = this.clampScale(scale);
      this.jumpTo(next, screen.x - anchor.x * next, screen.y - anchor.y * next);
    }

    /** Zooms by a factor around a point of the screen: the middle of the free area by default. */
    zoomBy(factor, point, duration = 340) {
      const area = this.freeArea();
      const px = point?.x ?? area.cx;
      const py = point?.y ?? area.cy;
      const from = this.destination;
      const scale = this.clampScale(from.scale * factor);
      this.moveTo(scale, px - (px - from.x) / from.scale * scale, py - (py - from.y) / from.scale * scale, duration);
    }

    panBy(dx, dy) {
      const from = this.destination;
      this.moveTo(from.scale, from.x + dx, from.y + dy, 220);
    }

    /**
     * Frames a box of the drawing.
     * @param {{ x: number, y: number, w: number, h: number }} box
     * @param {object} [options]
     * @param {number} [options.padding] room around the box, as a share of its size
     * @param {number} [options.maxZoom] never closer than this
     * @param {boolean} [options.ifNeeded] stay still when the box is already visible and large enough
     * @param {number} [options.minSize] what "large enough" means, in pixels
     * @returns {boolean} whether the camera moves
     */
    frame(box, { padding = 0.35, maxZoom = 6, ifNeeded = false, minSize = 26 } = {}) {
      const area = this.freeArea();
      if (ifNeeded && this._isClearlyVisible(box, minSize)) return false;

      const room = 1 + padding * 2;
      const closest = Math.min(this.maxScale, this.homeScale * maxZoom);
      let scale = Math.min(area.width / (Math.max(box.w, 1) * room), area.height / (Math.max(box.h, 1) * room));
      scale = clamp(scale, this.homeScale, closest);
      // A region that is merely off screen is brought into view without zooming out.
      if (ifNeeded) scale = Math.max(scale, Math.min(this.scale, closest));

      // The further the move and the bigger the change of zoom, the longer it takes.
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      const distance = Math.hypot(area.cx - this.x - cx * this.scale, area.cy - this.y - cy * this.scale);
      const duration = clamp(380 + distance * 0.35 + Math.abs(Math.log(scale / this.scale)) * 160, 420, 1100);
      this.moveTo(scale, area.cx - cx * scale, area.cy - cy * scale, duration);
      return true;
    }

    /** Inside the free area with a little margin, and at least `minSize` pixels large. */
    _isClearlyVisible(box, minSize) {
      const area = this.freeArea();
      const left = box.x * this.scale + this.x;
      const top = box.y * this.scale + this.y;
      const width = box.w * this.scale;
      const height = box.h * this.scale;
      const inside = left >= area.left + 12 && top >= area.top + 12
        && left + width <= area.right - 12 && top + height <= area.bottom - 12;
      return inside && Math.max(width, height) >= minSize;
    }

    /* ---------------------------------------------------------------- Wheel and momentum */

    /** Mouse wheel: the scale glides to its new value while the point under the cursor stays still. */
    wheelZoom(factor, screen) {
      const from = this.motion?.type === 'follow' ? this.motion.scale : this.scale;
      const scale = this.clampScale(from * factor);
      const anchor = this.toDrawing(screen.x, screen.y);
      if (prefersReducedMotion()) {
        this.motion = null;
        this.zoomAt(scale, anchor, screen);
        return;
      }
      this.motion = { type: 'follow', scale, anchor, screen, last: 0 };
      this.onChange();
    }

    /** After a drag: the map keeps going at (vx, vy), in pixels per ms, and slows down. */
    glide(vx, vy) {
      this.motion = { type: 'glide', vx, vy, last: performance.now() };
      this.onChange();
    }

    /** Stops any movement. */
    stop() {
      this.motion = null;
    }

    /** Stops a glide or a wheel zoom; a programmed move goes on. */
    stopMomentum() {
      if (this.motion && this.motion.type !== 'tween') this.motion = null;
    }

    /* ---------------------------------------------------------------- Animation: one step per frame */

    /** Moves one frame further; `motion` is null once the camera has arrived. */
    step(time) {
      const { motion } = this;
      if (motion.type === 'tween') this._stepTween(motion, time);
      else if (motion.type === 'follow') this._stepFollow(motion, time);
      else this._stepGlide(motion, time);
    }

    /** Programmed move. The scale is interpolated on a log scale, so the zoom feels even. */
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
      this.scale = Math.exp(between(Math.log(from.scale), Math.log(to.scale)));
      // What is in the middle of the free area travels in a straight line.
      this.x = cx - between((cx - from.x) / from.scale, (cx - to.x) / to.scale) * this.scale;
      this.y = cy - between((cy - from.y) / from.scale, (cy - to.y) / to.scale) * this.scale;
    }

    _stepFollow(motion, time) {
      const elapsed = motion.last ? Math.min(64, time - motion.last) : 16.7;
      if (elapsed <= 0) return;
      motion.last = time;
      let scale = this.scale + (motion.scale - this.scale) * (1 - 0.76 ** (elapsed / 16.7));
      if (Math.abs(motion.scale - scale) / motion.scale < 0.0015) scale = motion.scale;
      const { anchor, screen } = motion;
      Object.assign(this, this.bounded(scale, screen.x - anchor.x * scale, screen.y - anchor.y * scale));
      if (scale === motion.scale) this.motion = null;
    }

    /** Slows down until it stops, or until it reaches the edge of the drawing. */
    _stepGlide(motion, time) {
      const elapsed = Math.min(64, time - motion.last);
      if (elapsed <= 0) return;
      motion.last = time;
      const friction = 0.0035 ** (elapsed / 1000);
      motion.vx *= friction;
      motion.vy *= friction;
      const next = this.bounded(this.scale, this.x + motion.vx * elapsed, this.y + motion.vy * elapsed);
      const stuck = next.x === this.x && next.y === this.y;
      Object.assign(this, next);
      if (stuck || Math.hypot(motion.vx, motion.vy) < 0.02) this.motion = null;
    }
  }

  Atlas.Camera = Camera;
})(window);
