// step(state, inputs) → { state, diff }
// Función pura: no modifica el estado recibido, devuelve uno nuevo y la lista de cambios.
// inputs = { A: { dir: -1|0|1, fire: boolean }, B: { dir, fire } }
// `fire` (Espacio) saca la bola antes de tiempo si está esperando en la plataforma.

import { PLAYERS, END_TICK, COUNTDOWN_TICKS } from './constants.js';
import { createRng } from './rng.js';
import { movePaddle } from './paddle.js';
import { moveDrops } from './debuffs.js';
import { stepBall } from './ball.js';
import { decideWinner } from './state.js';
import { countBricks } from './board.js';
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

  for (const player of PLAYERS) {
    const input = inputs[player] ?? NO_INPUT;
    // 1. Saque anticipado (no durante la cuenta atrás)
    const ball = next.balls[player];
    if (input.fire && tick >= COUNTDOWN_TICKS && tick < ball.waitUntil) ball.waitUntil = tick;
    // 2. Plataforma
    next.paddles[player] = movePaddle(next.paddles[player], input.dir, next.fx[player], tick);
  }

  // 3. Debuffs que caen (después de mover: se pueden esquivar en el mismo tick)
  moveDrops(next, tick, changes, rng);

  // 4. Bolas
  for (const player of PLAYERS) stepBall(next, player, tick, changes, rng);
  next.rngState = rng.getState();

  // 5. Fin de partida
  checkEnd(next, tick);

  return { state: next, diff: { t: tick, b: changes, s: changedFields(state, next) } };
}

/**
 * Fin de partida:
 * - KO: quien llega a 0 de vida pierde.
 * - Limpieza: quien rompe todos sus ladrillos gana.
 * - Tiempo: menos ladrillos por romper; si empatan, más vida.
 * Si pasan dos cosas a la vez a los dos jugadores (los dos a 0, o los dos limpian), se desempata igual que por tiempo.
 */
export function checkEnd(state, tick) {
  const dead = { A: state.lives.A <= 0, B: state.lives.B <= 0 };
  const clear = { A: countBricks(state.bricks, 'A') === 0, B: countBricks(state.bricks, 'B') === 0 };

  let winner;
  let reason;
  if (dead.A !== dead.B) {
    winner = dead.A ? 'B' : 'A';
    reason = 'ko';
  } else if (clear.A !== clear.B) {
    winner = clear.A ? 'A' : 'B';
    reason = 'clear';
  } else if (dead.A || clear.A || tick >= END_TICK) {
    // Los dos a la vez (o se acabó el tiempo): se desempata.
    winner = decideWinner(state);
    if (dead.A) reason = 'ko';
    else if (clear.A) reason = 'clear';
    else reason = 'time';
  } else {
    return;
  }
  state.status = 'finished';
  state.winner = winner;
  state.reason = winner === null ? 'draw' : reason;
}
