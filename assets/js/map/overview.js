/*
 * Cartes interactives — the two tools that tell where one is: the scale bar and the minimap (shown once zoomed in).
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});
  const { createElement } = Atlas.utils;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  /** Round lengths offered by the scale bar, in km. The bar is at most 120 px long. */
  const SCALE_STEPS = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];

  class ScaleBar {
    /**
     * @param {HTMLElement} root the map element
     * @param {Atlas.Camera} camera
     * @param {number} kmPerUnit length of one unit of the drawing
     */
    constructor(root, camera, kmPerUnit) {
      Object.assign(this, { camera, kmPerUnit });
      this.width = null;
      this.lift = undefined; // how far above the bottom it is; undefined before the first frame
      this.element = createElement('div', 'scalebar');
      this.element.setAttribute('aria-hidden', 'true');
      this.element.innerHTML = '<span class="scalebar__label"></span><span class="scalebar__bar"><i></i></span>';
      root.appendChild(this.element);
    }

    draw() {
      const [label, bar] = this.element.children;
      const pixelsPerKm = this.camera.scale / this.kmPerUnit;
      const km = SCALE_STEPS.filter((step) => step * pixelsPerKm <= 120).pop() || SCALE_STEPS[0];
      const width = Math.round(km * pixelsPerKm);
      if (this.width !== width) {
        this.width = width;
        bar.style.width = `${width}px`;
        label.textContent = `${km.toLocaleString('fr-FR')} km`;
      }
      this._restOnBottomPanel();
    }

    /** On a phone it sits on top of the panel at the bottom. It does not slide there the first time. */
    _restOnBottomPanel() {
      const lift = this.camera.insets.bottom;
      if (this.lift === lift) return;
      const first = this.lift === undefined;
      this.lift = lift;
      if (first) this.element.style.transition = 'none';
      this.element.style.transform = lift ? `translateY(${-lift}px)` : '';
      if (first) {
        void this.element.offsetWidth; // applies the position before the transition is allowed again
        this.element.style.transition = '';
      }
    }
  }

  class Minimap {
    /**
     * @param {HTMLElement} root the map element
     * @param {SVGElement} svg the map, drawn a second time in small
     * @param {Atlas.Camera} camera
     */
    constructor(root, svg, camera) {
      this.camera = camera;
      // It shows a little more than the country.
      const { x, y, w, h } = camera.homeBox;
      const area = { x: x - w * 0.12, y: y - h * 0.12, w: w * 1.24, h: h * 1.24 };

      const picture = document.createElementNS(SVG_NS, 'svg');
      picture.setAttribute('viewBox', `${area.x} ${area.y} ${area.w} ${area.h}`);
      const copy = document.createElementNS(SVG_NS, 'use');
      copy.setAttribute('href', `#${svg.querySelector('.map-content').id}`);
      this.frame = document.createElementNS(SVG_NS, 'rect'); // the part of the map on screen
      this.frame.setAttribute('class', 'minimap__view');
      this.frame.setAttribute('rx', String(camera.drawingWidth / 120));
      picture.append(copy, this.frame);

      this.element = createElement('div', 'minimap');
      this.element.setAttribute('aria-hidden', 'true');
      this.element.appendChild(picture);
      root.appendChild(this.element);
      this._bindPointer(picture, area);
    }

    get isShown() {
      return this.element.classList.contains('is-on');
    }

    /** A press or a drag on the minimap takes the view there. */
    _bindPointer(picture, area) {
      const goTo = (event, duration) => {
        const { camera } = this;
        const box = picture.getBoundingClientRect();
        const mapX = area.x + (event.clientX - box.left) / box.width * area.w;
        const mapY = area.y + (event.clientY - box.top) / box.height * area.h;
        const { cx, cy } = camera.freeArea();
        camera.moveTo(camera.scale, cx - mapX * camera.scale, cy - mapY * camera.scale, duration);
      };
      // The minimap lies inside the map: its presses must not reach the map underneath.
      this.element.addEventListener('pointerdown', (event) => {
        event.stopPropagation();
        this.element.setPointerCapture(event.pointerId);
        goTo(event, 420);
      });
      this.element.addEventListener('pointermove', (event) => {
        if (!this.element.hasPointerCapture(event.pointerId)) return;
        event.stopPropagation();
        goTo(event, 0);
      });
      this.element.addEventListener('pointerup', (event) => event.stopPropagation());
    }

    /** Draws the frame of the current view. Returns true when the minimap has just appeared or disappeared. */
    draw() {
      const { camera, frame } = this;
      const area = camera.freeArea();
      frame.setAttribute('x', (area.left - camera.x) / camera.scale);
      frame.setAttribute('y', (area.top - camera.y) / camera.scale);
      frame.setAttribute('width', area.width / camera.scale);
      frame.setAttribute('height', area.height / camera.scale);
      const useful = camera.scale > camera.homeScale * 1.35;
      if (this.isShown === useful) return false;
      this.element.classList.toggle('is-on', useful);
      return true;
    }
  }

  Atlas.ScaleBar = ScaleBar;
  Atlas.Minimap = Minimap;
})(window);
