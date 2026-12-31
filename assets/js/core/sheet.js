/*
 * Cartes interactives — the notebook (".sheet"): the panel that holds the list, the cards, the quiz settings and the
 * report. Each mode writes its own content in the three parts of the sheet: head, body (which scrolls) and foot.
 *
 * Wide screens: a column docked on the right. Phones and portrait tablets: a sheet at the bottom, with three heights
 * one can pull with the handle: 'peek' (head and foot only), 'half', and 'full' (search results above the keyboard).
 *
 * The sheet also tells the map which part of the screen is left free, so that what we frame is never hidden.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});

  /** Bottom sheet instead of a side column: the same query is used in sheet.css, map.css and quiz.css. */
  const NARROW = '(max-width: 900px) and (orientation: portrait), (max-width: 600px)';

  const HALF_MAX_HEIGHT = 420;
  const DRAG_SLOP = 6;           // px: under this, a press on the handle is a simple click
  const FLICK_SPEED = 0.45;      // px per ms: above this, the sheet follows the throw instead of the nearest height
  const ZOOM_BUTTONS_ROOM = 56;  // px kept free on the right, above a bottom sheet

  class Sheet {
    /**
     * @param {object} parts
     * @param {HTMLElement} parts.root      the .sheet element
     * @param {HTMLElement} parts.stage     the area shared with the map
     * @param {HTMLElement} parts.hud       the quiz bar, which also covers part of the map
     * @param {HTMLElement} parts.controls  the zoom buttons, moved aside by the sheet
     * @param {Atlas.MapView} parts.map
     */
    constructor({ root, stage, hud, controls, map }) {
      Object.assign(this, { root, stage, hud, controls, map });
      this.handle = root.querySelector('.sheet__handle');
      this.head = root.querySelector('.sheet__head');
      this.body = root.querySelector('.sheet__body');
      this.foot = root.querySelector('.sheet__foot');
      this.narrowQuery = global.matchMedia(NARROW);
      this.size = 'half';
      this._bindHandle();
      this._watchKeyboard();
    }

    get narrow() {
      return this.narrowQuery.matches;
    }

    get visible() {
      return !this.root.classList.contains('is-hidden');
    }

    /**
     * Replaces the content of the sheet. A part that is not given stays as it is; an empty string removes it.
     * @param {{ head?: string, body?: string, foot?: string, fitted?: boolean }} content HTML of each part; `fitted`
     *   makes the side column only as tall as its content
     */
    setContent({ head, body, foot, fitted = false }) {
      const fill = (part, html) => {
        if (html === undefined) return;
        part.innerHTML = html;
        part.hidden = !html;
      };
      // The row or the chip under the mouse is about to disappear without a "leave" event.
      this.map.highlight(null);
      fill(this.head, head);
      fill(this.body, body);
      fill(this.foot, foot);
      this.root.classList.toggle('is-fitted', fitted);
      this.body.scrollTop = 0;
    }

    /** Brings the sheet back, at its normal height: its content has just changed. */
    show() {
      this.root.classList.remove('is-hidden');
      this.root.inert = false;
      this.resize('half');
    }

    /** Slides the sheet away. `inert` keeps its buttons out of reach of the keyboard and of screen readers. */
    hide() {
      this.root.classList.add('is-hidden');
      this.root.inert = true;
    }

    /** Rows and chips light up their region on the map, under the mouse as well as with the keyboard. */
    linkToMap(container) {
      const light = (event) => this.map.highlight(event.target.closest('[data-code]')?.dataset.code || null);
      const putOut = () => this.map.highlight(null);
      container.addEventListener('pointerover', (event) => { if (event.pointerType === 'mouse') light(event); });
      container.addEventListener('pointerleave', putOut);
      container.addEventListener('focusin', (event) => { if (event.target.matches(':focus-visible')) light(event); });
      container.addEventListener('focusout', putOut);
    }

    /* ---------------------------------------------------------------- Heights on narrow screens */
    _heights() {
      const { stage, handle, head, foot } = this;
      const half = Math.min(Math.round(global.innerHeight * 0.46), HALF_MAX_HEIGHT);
      return {
        peek: Math.min(handle.offsetHeight + head.offsetHeight + foot.offsetHeight, half),
        half,
        full: stage.clientHeight - 8,
      };
    }

    /**
     * Changes the height of the bottom sheet; on wide screens the size is only remembered.
     * @param {'peek' | 'half' | 'full'} size
     * @param {{ instant?: boolean }} [options] without animation: needed when the keyboard is about to open, because
     *   phones decide at once whether the field has to be scrolled into view
     */
    resize(size, { instant = false } = {}) {
      this.size = size;
      this.handle.setAttribute('aria-expanded', String(size !== 'peek'));
      this._applyHeight(instant);
      this.layout(instant ? 'jump' : 'animate');
    }

    _applyHeight(instant) {
      const { style, classList } = this.root;
      if (!this.narrow) {
        style.removeProperty('--sheet-height');
        return;
      }
      classList.toggle('is-instant', instant);
      style.setProperty('--sheet-height', `${this._heights()[this.size]}px`);
      if (!instant) return;
      void this.root.offsetHeight; // applies the height before transitions are allowed again
      classList.remove('is-instant');
    }

    /** To call when the window changes: rotation, resizing, fullscreen. */
    refresh() {
      this._applyHeight(true);
      this.layout('jump');
    }

    /**
     * The keyboard of phones and tablets slides over the page without telling the layout: the end of the results would
     * stay under it, out of reach. The sheet keeps this strip empty.
     */
    _watchKeyboard() {
      const viewport = global.visualViewport;
      if (!viewport) return;
      const measure = () => {
        // A page zoomed with two fingers shows less of itself too, but there is no keyboard.
        const covered = viewport.scale > 1.01 ? 0 : global.innerHeight - viewport.offsetTop - viewport.height;
        this.root.style.setProperty('--keyboard', `${Math.max(0, Math.round(covered))}px`);
      };
      viewport.addEventListener('resize', measure);
      viewport.addEventListener('scroll', measure);
    }

    /* ---------------------------------------------------------------- Free area of the map */
    /** @param {'animate' | 'jump' | 'measure'} mode see MapView.setInsets */
    layout(mode = 'animate') {
      const insets = { top: 0, right: 0, bottom: 0, hidden: 0 };
      let controlsX = 0;
      let controlsY = 0;
      if (this.visible && this.narrow) {
        // Under a full sheet the map stays framed for the half height, where the sheet will come back.
        const height = this._heights()[this.size === 'peek' ? 'peek' : 'half'];
        insets.right = ZOOM_BUTTONS_ROOM;
        insets.bottom = height + 12;
        insets.hidden = height - 20; // the rounded corners let the map show through
        controlsY = 4 - height;
      } else if (this.visible) {
        insets.right = this.root.offsetWidth + 24;
        controlsX = -this.root.offsetWidth - 16;
      }
      if (!this.hud.classList.contains('is-hidden')) insets.top = this.hud.offsetHeight + 20;
      this._moveControls(controlsX, controlsY, mode === 'jump');
      this.map.setInsets(insets, mode);
    }

    /** The zoom buttons glide with a transform: no layout, whatever the size of the map. */
    _moveControls(x, y, instant) {
      const { style } = this.controls;
      if (instant) style.transition = 'none';
      style.transform = x || y ? `translate(${x}px, ${y}px)` : '';
      if (!instant) return;
      void this.controls.offsetWidth;
      style.transition = '';
    }

    /* ---------------------------------------------------------------- Handle: click to fold, or pull */
    _bindHandle() {
      const { root, handle } = this;
      let drag = null;
      let dragged = false;

      handle.addEventListener('pointerdown', (event) => {
        dragged = false;
        drag = { y: event.clientY, height: root.offsetHeight, last: event, speed: 0 };
        handle.setPointerCapture(event.pointerId);
      });

      handle.addEventListener('pointermove', (event) => {
        if (!drag) return;
        const pulled = drag.y - event.clientY; // upwards
        if (!dragged && Math.abs(pulled) < DRAG_SLOP) return;
        dragged = true;
        root.classList.add('is-dragging');
        const elapsed = event.timeStamp - drag.last.timeStamp;
        if (elapsed > 0) drag.speed = (drag.last.clientY - event.clientY) / elapsed;
        drag.last = event;
        const { peek, full } = this._heights();
        root.style.setProperty('--sheet-height', `${Math.max(peek, Math.min(full, drag.height + pulled))}px`);
      });

      const release = () => {
        if (drag && dragged) {
          root.classList.remove('is-dragging');
          this.resize(this._sizeAfterPull(root.offsetHeight, drag.speed));
        }
        drag = null;
      };
      handle.addEventListener('pointerup', release);
      handle.addEventListener('pointercancel', release);

      handle.addEventListener('click', (event) => {
        // The browser also sends a click at the end of a drag; a key press has no pointer (detail 0) and always counts.
        if (dragged && event.detail) return;
        this.resize(this.size === 'half' ? 'peek' : 'half');
      });
    }

    /** Size on which the sheet settles once released: the next one in the direction of a throw, or the nearest. */
    _sizeAfterPull(height, speed) {
      const sizes = Object.entries(this._heights());
      if (Math.abs(speed) > FLICK_SPEED) {
        const next = speed > 0
          ? sizes.find(([, h]) => h > height)
          : [...sizes].reverse().find(([, h]) => h < height);
        if (next) return next[0];
      }
      const gap = ([, h]) => Math.abs(h - height);
      return sizes.reduce((best, size) => (gap(size) < gap(best) ? size : best))[0];
    }
  }

  Atlas.Sheet = Sheet;
})(window);
