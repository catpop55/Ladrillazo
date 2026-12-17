// step(state, inputs) → { state, diff }
// Función pura: no modifica el estado recibido, devuelve uno nuevo y la lista de cambios.
// inputs = { A: { dir: -1|0|1, fire: boolean }, B: { dir, fire } }

import { PLAYERS, END_TICK } from './constants.js';
import { createRng } from './rng.js';
import { movePaddle } from './paddle.js';
import { firePower, moveShots, moveDrops } from './powers.js';
import { stepBall } from './ball.js';
import { decideWinner } from './state.js';
import { changedFields } from './diff.js';

const NO_INPUT = { dir: 0, fire: false };

export function step(state, inputs = {}) {
  if (state.status === 'finished') {
    return { state, diff: { t: state.tick, b: [], s: {} } };
  }

  const next = structuredClone(state);
  const tick = state.tick + 1;
  next.tick = tick;
  const rng = createRng(state.rngState);
  const changes = []; // celdas de ladrillos modificadas en este tick

  // 1. Disparos (antes de mover: el proyectil sale de la posición actual)
  for (const player of PLAYERS) {
    const input = inputs[player] ?? NO_INPUT;
    if (input.fire) firePower(next, player, tick);
  }

  // 2. Plataformas
  for (const player of PLAYERS) {
    const input = inputs[player] ?? NO_INPUT;
    next.paddles[player] = movePaddle(next.paddles[player], input.dir, next.fx[player], tick);
  }

  // 3. Proyectiles y poderes que caen (después de mover: se pueden esquivar en el mismo tick)
  moveShots(next, tick);
  moveDrops(next, tick);

  // 4. Bola
  stepBall(next, tick, changes, rng);
  next.rngState = rng.getState();

  // 5. Fin de partida
  checkEnd(next, tick);

  return { state: next, diff: { t: tick, b: changes, s: changedFields(state, next) } };
}

/** KO si alguien llega a 0 de vida; si se acaba el tiempo, decide el desempate. */
export function checkEnd(state, tick) {
  const ko = state.lives.A <= 0 || state.lives.B <= 0;
  if (!ko && tick < END_TICK) return;
  state.status = 'finished';
  state.winner = decideWinner(state);
  if (state.winner === null) state.reason = 'draw';
  else state.reason = ko ? 'ko' : 'time';
}
