/*
 * Cartes interactives — the buttons of a map page: zoom, sound and fullscreen.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});
  const { $ } = Atlas.utils;

  /**
   * @param {object} parts
   * @param {Atlas.MapView} parts.map
   * @param {{ play: (name: string) => void }} parts.sound
   * @param {{ sound: boolean }} parts.prefs
   * @param {() => void} parts.savePrefs
   */
  Atlas.initToolbar = function initToolbar({ map, sound, prefs, savePrefs }) {
    const action = (name) => $(`[data-action="${name}"]`);

    /* ---------------------------------------------------------------- Zoom */
    action('zoom-in').addEventListener('click', () => map.zoomIn());
    action('zoom-out').addEventListener('click', () => map.zoomOut());
    action('fit').addEventListener('click', () => map.home());
    map.on('camera', ({ atMin, atMax }) => {
      action('zoom-in').disabled = atMax;
      action('zoom-out').disabled = atMin;
    });

    /* ---------------------------------------------------------------- Sound */
    function showSound() {
      const button = action('sound');
      button.setAttribute('aria-pressed', String(prefs.sound));
      button.title = prefs.sound ? 'Couper le son' : 'Activer le son';
      button.innerHTML = Atlas.icon(prefs.sound ? 'soundOn' : 'soundOff');
    }
    action('sound').addEventListener('click', () => {
      prefs.sound = !prefs.sound;
      savePrefs();
      showSound();
      sound.play('hit');
    });
    showSound();

    /* ---------------------------------------------------------------- Fullscreen */
    function showFullscreen() {
      const button = action('fullscreen');
      const isOn = Boolean(document.fullscreenElement);
      button.setAttribute('aria-pressed', String(isOn));
      button.title = isOn ? 'Quitter le plein écran' : 'Plein écran';
      button.innerHTML = Atlas.icon(isOn ? 'shrink' : 'expand');
      document.body.classList.toggle('is-fullscreen', isOn);
    }
    action('fullscreen').hidden = !document.documentElement.requestFullscreen; // iPhone
    action('fullscreen').addEventListener('click', () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => { /* refused by the browser: nothing changes */ });
    });
    document.addEventListener('fullscreenchange', showFullscreen);
    showFullscreen();
  };
})(window);
