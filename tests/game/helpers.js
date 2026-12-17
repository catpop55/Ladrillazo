import { createGame } from '../../src/game/state.js';
import { COLS, ROWS } from '../../src/game/constants.js';
import { idx } from '../../src/game/board.js';

/** Estado de partida sin ladrillos y con la cuenta atrás ya pasada, para tests controlados. */
export function emptyState(overrides = {}) {
  const state = createGame(1);
  state.bricks = new Uint8Array(COLS * ROWS);
  state.tick = 100;
  state.ball = { x: 7, y: 10, dx: 1, dy: 1, owner: 'A', waitUntil: 0 };
  return { ...state, ...overrides };
}

export function putBrick(state, x, y, hp = 1) {
  state.bricks[idx(x, y)] = hp;
}

/** RNG falso que devuelve los valores indicados en orden (y luego repite el último). */
export function fakeRng(...values) {
  let i = 0;
  return {
    next: () => values[Math.min(i++, values.length - 1)],
    getState: () => 42,
  };
}
