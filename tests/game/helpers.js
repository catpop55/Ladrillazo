import { createGame } from '../../src/game/state.js';
import { BOARD_CELLS } from '../../src/game/constants.js';
import { idx } from '../../src/game/board.js';

/** Estado de partida sin ladrillos y con la cuenta atrás ya pasada, para tests controlados. */
export function emptyState(overrides = {}) {
  const state = createGame(1);
  state.bricks = new Uint8Array(BOARD_CELLS);
  state.tick = 100;
  state.balls = {
    A: { x: 6, y: 10, dx: 1, dy: 1, waitUntil: 0 },
    B: { x: 6, y: 10, dx: 1, dy: 1, waitUntil: 0 },
  };
  return { ...state, ...overrides };
}

export function putBrick(state, player, x, y, hp = 1) {
  state.bricks[idx(player, x, y)] = hp;
}

/**
 * Un ladrillo en la esquina de cada campo: así la partida no termina
 * "por limpieza" en los tests de step() que empiezan sin ladrillos.
 */
export function withKeepers(state) {
  putBrick(state, 'A', 0, 0);
  putBrick(state, 'B', 0, 0);
  return state;
}

/** RNG falso que devuelve los valores indicados en orden (y luego repite el último). */
export function fakeRng(...values) {
  let i = 0;
  return {
    next: () => values[Math.min(i++, values.length - 1)],
    getState: () => 42,
  };
}
