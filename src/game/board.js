// Matriz de ladrillos: un Uint8Array plano con los DOS campos seguidos.
//   celdas 0 .. FIELD_CELLS-1           → campo de A
//   celdas FIELD_CELLS .. BOARD_CELLS-1 → campo de B
// Valor de cada celda: 0 = vacía, 1..3 = golpes que le quedan al ladrillo.
// Índice plano: i = inicioDelCampo + y * COLS + x (acceso O(1), memoria contigua, 1 byte por celda).

import { COLS, ROWS, FIELD_CELLS, BOARD_CELLS, BRICK_HP_BY_ROW, BRICK_FILL, PLAYERS } from './constants.js';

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
 * Elige `count` columnas distintas al azar (mezcla de Fisher-Yates, solo las primeras).
 */
export function randomColumns(rng, count) {
  const cols = Array.from({ length: COLS }, (_, x) => x);
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(rng.next() * (COLS - i));
    [cols[i], cols[j]] = [cols[j], cols[i]];
  }
  return cols.slice(0, count);
}

/**
 * Genera los ladrillos. Para que sea justo pero no idéntico:
 * - en cada fila, los dos campos tienen EL MISMO número de ladrillos (y los mismos golpes),
 * - pero cada campo los tiene en columnas distintas, elegidas al azar.
 */
export function createBricks(rng) {
  const bricks = new Uint8Array(BOARD_CELLS);
  for (const [row, hp] of Object.entries(BRICK_HP_BY_ROW)) {
    const y = Number(row);
    let count = 0;
    for (let x = 0; x < COLS; x++) if (rng.next() < BRICK_FILL) count++;
    for (const player of PLAYERS) {
      for (const x of randomColumns(rng, count)) bricks[idx(player, x, y)] = hp;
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
