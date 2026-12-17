// Sonido sintetizado con la Web Audio API: sin archivos de audio, todo son ondas
// cuadradas/triangulares cortas al estilo de las consolas de 8 bits.
// El navegador solo permite crear audio tras una interacción del usuario,
// por eso el AudioContext se crea en la primera pulsación de tecla.

const MUTE_KEY = 'ladrillazo.muted';

// Cada sonido: lista de notas [frecuencia inicial, frecuencia final, duración s, tipo de onda, retraso s]
const SOUNDS = {
  hit: [[520, 520, 0.05, 'square', 0]],
  break: [[660, 990, 0.09, 'square', 0]],
  bounce: [[300, 300, 0.05, 'triangle', 0]],
  lost: [[440, 110, 0.45, 'sawtooth', 0]],
  damage: [[200, 80, 0.25, 'square', 0]],
  debuff: [[300, 120, 0.3, 'sawtooth', 0]],
  rebuild: [[180, 360, 0.2, 'square', 0]],
  send: [
    [520, 520, 0.06, 'square', 0],
    [700, 700, 0.06, 'square', 0.06],
    [940, 940, 0.08, 'square', 0.12],
  ],
  win: [
    [523, 523, 0.12, 'square', 0],
    [659, 659, 0.12, 'square', 0.12],
    [784, 784, 0.12, 'square', 0.24],
    [1046, 1046, 0.3, 'square', 0.36],
  ],
  lose: [
    [392, 392, 0.2, 'triangle', 0],
    [330, 330, 0.2, 'triangle', 0.2],
    [262, 262, 0.4, 'triangle', 0.4],
  ],
};

export function createSound() {
  let ctx = null;
  let muted = localStorage.getItem(MUTE_KEY) === '1';

  function unlock() {
    if (!ctx && window.AudioContext) ctx = new AudioContext();
  }
  window.addEventListener('keydown', unlock, { once: true });
  window.addEventListener('pointerdown', unlock, { once: true });

  function tone([from, to, duration, type, delay]) {
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(to, start + duration);
    gain.gain.setValueAtTime(0.08, start); // volumen bajo: son muchos sonidos seguidos
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration);
  }

  return {
    play(name) {
      if (muted || !ctx || !SOUNDS[name]) return;
      for (const note of SOUNDS[name]) tone(note);
    },
    toggle() {
      muted = !muted;
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      return muted;
    },
    isMuted: () => muted,
    destroy() {
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('pointerdown', unlock);
      ctx?.close();
    },
  };
}

/**
 * Traduce los eventos del juego a sonidos. `me` = jugador local (null en el modo local).
 * En online solo suena lo que pasa en tu campo, para no oír también la partida del rival.
 */
export function playEvents(sound, events, me = null) {
  for (const e of events) {
    if (e.type === 'end') sound.play(me === null || e.winner === me ? 'win' : 'lose');
    else if (me === null || e.player === me) sound.play(e.type);
  }
}
