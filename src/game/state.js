// Creación del estado inicial y reglas de saque y de victoria.

import {
  COUNTDOWN_TICKS,
  PADDLE_ROW,
  START_LIFE,
  COLS,
} from './constants.js';
import { createRng } from './rng.js';
import { createBricks } from './board.js';

export function other(player) {
  return player === 'A' ? 'B' : 'A';
}

/** Dirección vertical hacia el rival: A (abajo) sube, B (arriba) baja. */
export function forwardDy(player) {
  return player === 'A' ? -1 : 1;
}

function emptyEffects() {
  return { freeze: 0, slow: 0, invert: 0, shrink: 0, shield: 0 };
}

/**
 * Coloca la bola encima de la plataforma de quien saca, parada hasta waitUntil.
 * La dirección horizontal la decide el RNG.
 */
export function serveBall(state, server, waitUntil, rng) {
  state.ball = {
    x: state.paddles[server],
    y: PADDLE_ROW[server] + forwardDy(server),
    dx: rng.next() < 0.5 ? -1 : 1,
    dy: forwardDy(server),
    owner: server,
    waitUntil,
  };
}

/** Estado inicial de una partida a partir de una semilla. */
export function createGame(seed) {
  const rng = createRng(seed);
  const center = Math.floor(COLS / 2);
  const state = {
    seed,
    rngState: 0,
    tick: 0,
    bricks: createBricks(rng),
    ball: null,
    paddles: { A: center, B: center },
    lives: { A: START_LIFE, B: START_LIFE },
    broken: { A: 0, B: 0 },
    inv: { A: [], B: [] },
    fx: { A: emptyEffects(), B: emptyEffects() },
    drops: [],
    shots: [],
    status: 'playing',
    winner: null,
    reason: null,
  };
  const firstServer = rng.next() < 0.5 ? 'A' : 'B';
  serveBall(state, firstServer, COUNTDOWN_TICKS, rng);
  state.rngState = rng.getState();
  return state;
}

/**
 * Desempate: más vida gana; si hay empate, más ladrillos rotos;
 * si sigue el empate, null (empate).
 */
export function decideWinner(state) {
  const { lives, broken } = state;
  if (lives.A !== lives.B) return lives.A > lives.B ? 'A' : 'B';
  if (broken.A !== broken.B) return broken.A > broken.B ? 'A' : 'B';
  return null;
}

/** Abandono: devuelve un estado nuevo con la partida terminada. */
export function forfeit(state, loser) {
  return {
    ...structuredClone(state),
    status: 'finished',
    winner: other(loser),
    reason: 'abandon',
  };
}

/** ¿Está en la cuenta atrás inicial? Útil para el HUD. */
export function isCountdown(state) {
  return state.tick < COUNTDOWN_TICKS;
}
