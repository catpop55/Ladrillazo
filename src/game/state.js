// Creación del estado inicial y reglas de saque y de victoria.

import { COUNTDOWN_TICKS, PADDLE_ROW, START_LIFE, COLS } from './constants.js';
import { createRng } from './rng.js';
import { createBricks, countBricks } from './board.js';

export function other(player) {
  return player === 'A' ? 'B' : 'A';
}

function emptyEffects() {
  return { freeze: 0, slow: 0, invert: 0, shrink: 0, fast: 0 };
}

/**
 * Coloca la bola de `player` encima de su plataforma, parada hasta waitUntil.
 * dx: dirección horizontal con la que saldrá (-1 o +1). Siempre sale hacia arriba.
 */
export function serveBall(state, player, waitUntil, dx) {
  state.balls[player] = {
    x: state.paddles[player],
    y: PADDLE_ROW - 1,
    dx,
    dy: -1,
    waitUntil,
  };
}

/** Dirección de saque al azar. */
export function randomDx(rng) {
  return rng.next() < 0.5 ? -1 : 1;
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
    balls: { A: null, B: null },
    paddles: { A: center, B: center },
    lives: { A: START_LIFE, B: START_LIFE },
    broken: { A: 0, B: 0 },
    fx: { A: emptyEffects(), B: emptyEffects() },
    drops: [],
    status: 'playing',
    winner: null,
    reason: null,
  };
  // Los dos sacan a la vez y en la misma dirección: salida idéntica.
  const dx = randomDx(rng);
  serveBall(state, 'A', COUNTDOWN_TICKS, dx);
  serveBall(state, 'B', COUNTDOWN_TICKS, dx);
  state.rngState = rng.getState();
  return state;
}

/**
 * Desempate: gana quien tenga MENOS ladrillos por romper; si empatan,
 * quien tenga más vida; si sigue el empate, null (empate).
 */
export function decideWinner(state) {
  const left = { A: countBricks(state.bricks, 'A'), B: countBricks(state.bricks, 'B') };
  if (left.A !== left.B) return left.A < left.B ? 'A' : 'B';
  const { lives } = state;
  if (lives.A !== lives.B) return lives.A > lives.B ? 'A' : 'B';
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
