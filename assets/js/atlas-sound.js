/*
 * Cartes interactives — quiz sounds, synthesised in the browser: no audio file to load. Off by default.
 */
(function (global) {
  'use strict';

  const Atlas = (global.Atlas = global.Atlas || {});

  /** Notes of each sound: [frequency in Hz, start in s, duration in s, waveform]. */
  const SOUNDS = {
    hit: [[660, 0, 0.09, 'sine'], [990, 0.08, 0.14, 'sine']],
    retry: [[620, 0, 0.12, 'sine']],
    wrong: [[196, 0, 0.16, 'triangle']],
    miss: [[330, 0, 0.12, 'triangle'], [262, 0.12, 0.2, 'triangle']],
    done: [[523, 0, 0.12, 'sine'], [659, 0.1, 0.12, 'sine'], [784, 0.2, 0.12, 'sine'], [1047, 0.3, 0.3, 'sine']],
  };
  const VOLUME = 0.16;
  const SILENCE = 0.0001; // exponential ramps cannot reach zero

  /**
   * @param {() => boolean} isEnabled read before each sound, so the toolbar button acts at once
   * @returns {{ play: (name: keyof typeof SOUNDS) => void }}
   */
  Atlas.createSound = function createSound(isEnabled) {
    let context = null;

    function playNote([frequency, delay, duration, waveform], now) {
      const start = now + delay;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = waveform;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(SILENCE, start);
      gain.gain.exponentialRampToValueAtTime(VOLUME, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(SILENCE, start + duration);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.02);
    }

    return {
      play(name) {
        if (!isEnabled()) return;
        try {
          // Created on the first sound: browsers only allow audio after a click.
          context = context || new global.AudioContext();
          SOUNDS[name].forEach((note) => playNote(note, context.currentTime + 0.01));
        } catch { /* no audio on this device: the quiz never depends on it */ }
      },
    };
  };
})(window);
