// Matriz de ladrillos: un Uint8Array plano con los DOS campos seguidos.
//   celdas 0 .. FIELD_CELLS-1           → campo de A
//   celdas FIELD_CELLS .. BOARD_CELLS-1 → campo de B
// Valor de cada celda: 0 = vacía, 1..3 = golpes que le quedan al ladrillo.
// Índice plano: i = inicioDelCampo + y * COLS + x (acceso O(1), memoria contigua, 1 byte por celda).

import { COLS, ROWS, FIELD_CELLS, BOARD_CELLS, BRICK_HP_BY_ROW, BRICK_FILL } from './constants.js';

/** Primera celda del campo de cada jugador. */
export function fieldStart(player) {
  return player === 'A' ? 0 : FIELD_CELLS;
}

export function idx(player, x, y) {
  return fieldStart(player) + y * COLS + x;
}

/** Índice plano → { player, x, y }. */
export function toCell(i) {
  const player = i < FIELD_CELLS ? 'A' : 'B';
  const j = i - fieldStart(player);
  return { player, x: j % COLS, y: Math.floor(j / COLS) };
}

export function inBounds(x, y) {
  return x >= 0 && x < COLS && y >= 0 && y < ROWS;
}

/** Valor de una celda del campo de `player`; fuera del campo cuenta como vacía. */
export function getCell(bricks, player, x, y) {
  return inBounds(x, y) ? bricks[idx(player, x, y)] : 0;
}

/**
 * Genera los ladrillos: el dibujo es simétrico de izquierda a derecha
 * y es EL MISMO en los dos campos, para que nadie tenga ventaja.
 */
export function createBricks(rng) {
  const bricks = new Uint8Array(BOARD_CELLS);
  const half = Math.ceil(COLS / 2);
  for (const [row, hp] of Object.entries(BRICK_HP_BY_ROW)) {
    const y = Number(row);
    for (let x = 0; x < half; x++) {
      if (rng.next() >= BRICK_FILL) continue;
      for (const player of ['A', 'B']) {
        bricks[idx(player, x, y)] = hp;
        bricks[idx(player, COLS - 1 - x, y)] = hp;
      }
    }
  }
  return bricks;
}

/** Ladrillos que le quedan a un jugador en su campo. */
export function countBricks(bricks, player) {
  let n = 0;
  const start = fieldStart(player);
  for (let i = start; i < start + FIELD_CELLS; i++) if (bricks[i] > 0) n++;
  return n;
}
