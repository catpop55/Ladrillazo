// Partida local: 2 jugadores en el mismo teclado (para probar el juego sin red).
// Bucle: setInterval ejecuta step() cada TICK_MS; requestAnimationFrame dibuja
// interpolando entre el tick anterior y el actual.

import { createGame } from '../../game/state.js';
import { step } from '../../game/step.js';
import { TICK_MS } from '../../game/constants.js';
import { createRenderer } from '../render/renderer.js';
import { createKeyboard } from '../input/keyboard.js';
import { playerHudHTML, updatePlayerHud, formatClock } from '../render/hud.js';
import { detectEvents } from '../render/events.js';
import { createSound, playEvents } from '../sound.js';
import { muteButtonHTML, bindMute } from './mute.js';

// A juega en el campo de la izquierda (A D + W) y B en el de la derecha (← → + ↑).
const BINDINGS = {
  A: { left: ['KeyA'], right: ['KeyD'], fire: ['KeyW'] },
  B: { left: ['ArrowLeft'], right: ['ArrowRight'], fire: ['ArrowUp'] },
};

const REASONS = { ko: 'por KO', clear: 'campo limpio', time: 'por tiempo', draw: '', abandon: 'por abandono' };

function endText(state) {
  if (state.winner === null) return { title: 'EMPATE', subtitle: 'Pulsa R para repetir' };
  const name = state.winner === 'A' ? 'IZQUIERDA' : 'DERECHA';
  return { title: `GANA ${name}`, subtitle: `${REASONS[state.reason]} · Pulsa R` };
}

export function mountLocalGame(root) {
  root.innerHTML = `
    <section class="game-page">
      <div class="huds">
        ${playerHudHTML('A', 'Izquierda · A D (W saca)')}
        <div class="clock"></div>
        ${playerHudHTML('B', 'Derecha · ← → (↑ saca)')}
      </div>
      <div class="board-wrap">
        <canvas class="board"></canvas>
      </div>
      <p class="hint">Modo local · R reinicia · M silencia ${muteButtonHTML()}</p>
    </section>`;

  const canvas = root.querySelector('canvas');
  const clock = root.querySelector('.clock');
  const renderer = createRenderer(canvas, { left: 'A' });
  const keyboard = createKeyboard(BINDINGS);
  const sound = createSound();
  const unbindMute = bindMute(root, sound);

  let prev;
  let curr;
  let lastTickAt;
  let timer;
  let frame;

  function start() {
    curr = createGame((Date.now() % 2147483647) | 0);
    prev = curr;
    lastTickAt = performance.now();
  }

  function tick() {
    if (curr.status === 'finished') return;
    const inputs = { A: keyboard.read('A'), B: keyboard.read('B') };
    prev = curr;
    curr = step(curr, inputs).state;
    lastTickAt = performance.now();
    const events = detectEvents(prev, curr);
    renderer.addEvents(events);
    playEvents(sound, events);
  }

  function render() {
    const alpha = (performance.now() - lastTickAt) / TICK_MS;
    renderer.draw(prev, curr, alpha, { endText: endText(curr) });
    updatePlayerHud(root, curr, 'A');
    updatePlayerHud(root, curr, 'B');
    clock.textContent = formatClock(curr);
    frame = requestAnimationFrame(render);
  }

  function onKey(e) {
    if (e.code === 'KeyR') start();
  }

  start();
  timer = setInterval(tick, TICK_MS);
  frame = requestAnimationFrame(render);
  window.addEventListener('keydown', onKey);

  // Devuelve una función para desmontar la página (la usará el router en la Fase 3).
  return () => {
    clearInterval(timer);
    cancelAnimationFrame(frame);
    keyboard.destroy();
    sound.destroy();
    unbindMute();
    window.removeEventListener('keydown', onKey);
  };
}
