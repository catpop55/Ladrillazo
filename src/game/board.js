// Matriz de ladrillos: un Uint8Array plano de COLS * ROWS celdas.
// Valor de cada celda: 0 = vacía, 1..3 = golpes que le quedan al ladrillo.
// Índice plano: i = y * COLS + x (acceso O(1), memoria contigua, 1 byte por celda).

import { COLS, ROWS, BRICK_HP_BY_ROW, BRICK_FILL } from './constants.js';

export function idx(x, y) {
  return y * COLS + x;
}

export function toXY(i) {
  return { x: i % COLS, y: Math.floor(i / COLS) };
}

export function inBounds(x, y) {
  return x >= 0 && x < COLS && y >= 0 && y < ROWS;
}

/** Devuelve el valor de una celda; fuera del tablero cuenta como vacía. */
export function getCell(bricks, x, y) {
  return inBounds(x, y) ? bricks[idx(x, y)] : 0;
}

/**
 * Genera los ladrillos con simetría de espejo respecto a la fila central,
 * para que ninguno de los dos jugadores tenga ventaja.
 */
export function createBricks(rng) {
  const bricks = new Uint8Array(COLS * ROWS);
  const rows = Object.keys(BRICK_HP_BY_ROW).map(Number);
  const center = (ROWS - 1) / 2; // fila 10
  for (const y of rows.filter((row) => row <= center)) {
    const mirrorY = 2 * center - y;
    for (let x = 0; x < COLS; x++) {
      if (rng.next() < BRICK_FILL) {
        bricks[idx(x, y)] = BRICK_HP_BY_ROW[y];
        bricks[idx(x, mirrorY)] = BRICK_HP_BY_ROW[mirrorY];
      }
    }
  }
  return bricks;
}

export function countBricks(bricks) {
  return bricks.reduce((n, v) => n + (v > 0 ? 1 : 0), 0);
}
