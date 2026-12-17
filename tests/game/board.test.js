import { describe, it, expect } from 'vitest';
import { fieldStart, idx, toCell, inBounds, getCell, createBricks, countBricks } from '../../src/game/board.js';
import { COLS, ROWS, FIELD_CELLS, BOARD_CELLS, BRICK_HP_BY_ROW } from '../../src/game/constants.js';
import { createRng } from '../../src/game/rng.js';
import { fakeRng } from './helpers.js';

describe('board', () => {
  it('los dos campos van seguidos en el mismo array', () => {
    expect(fieldStart('A')).toBe(0);
    expect(fieldStart('B')).toBe(FIELD_CELLS);
    expect(idx('A', 0, 0)).toBe(0);
    expect(idx('A', 2, 1)).toBe(COLS + 2);
    expect(idx('B', 0, 0)).toBe(FIELD_CELLS);
    expect(idx('B', COLS - 1, ROWS - 1)).toBe(BOARD_CELLS - 1);
  });

  it('toCell es la inversa de idx en los dos campos', () => {
    for (const player of ['A', 'B']) {
      for (const [x, y] of [[0, 0], [5, 3], [COLS - 1, ROWS - 1]]) {
        expect(toCell(idx(player, x, y))).toEqual({ player, x, y });
      }
    }
  });

  it('inBounds', () => {
    expect(inBounds(0, 0)).toBe(true);
    expect(inBounds(COLS - 1, ROWS - 1)).toBe(true);
    expect(inBounds(-1, 0)).toBe(false);
    expect(inBounds(COLS, 0)).toBe(false);
    expect(inBounds(0, -1)).toBe(false);
    expect(inBounds(0, ROWS)).toBe(false);
  });

  it('getCell lee el campo de cada jugador; fuera del campo es 0', () => {
    const bricks = new Uint8Array(BOARD_CELLS);
    bricks[idx('A', 3, 4)] = 2;
    bricks[idx('B', 3, 4)] = 1;
    expect(getCell(bricks, 'A', 3, 4)).toBe(2);
    expect(getCell(bricks, 'B', 3, 4)).toBe(1);
    expect(getCell(bricks, 'A', -1, 4)).toBe(0);
    expect(getCell(bricks, 'A', COLS, 4)).toBe(0);
  });

  it('createBricks: los dos campos son idénticos y simétricos', () => {
    const bricks = createBricks(createRng(99));
    expect(bricks).toBeInstanceOf(Uint8Array);
    expect(bricks.length).toBe(BOARD_CELLS);
    expect(Array.from(bricks.slice(0, FIELD_CELLS))).toEqual(Array.from(bricks.slice(FIELD_CELLS)));
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const v = getCell(bricks, 'A', x, y);
        expect(v).toBe(getCell(bricks, 'A', COLS - 1 - x, y));
        // Solo hay ladrillos en las filas definidas, con su número de golpes.
        expect([0, BRICK_HP_BY_ROW[y] ?? 0]).toContain(v);
      }
    }
  });

  it('createBricks: el RNG decide qué celdas tienen ladrillo', () => {
    const rows = Object.keys(BRICK_HP_BY_ROW).length;
    expect(countBricks(createBricks(fakeRng(0)), 'A')).toBe(rows * COLS);
    expect(countBricks(createBricks(fakeRng(0.99)), 'B')).toBe(0);
  });

  it('countBricks cuenta solo el campo pedido', () => {
    const bricks = new Uint8Array(BOARD_CELLS);
    bricks[idx('A', 1, 1)] = 1;
    bricks[idx('A', 2, 1)] = 3;
    bricks[idx('B', 1, 1)] = 2;
    expect(countBricks(bricks, 'A')).toBe(2);
    expect(countBricks(bricks, 'B')).toBe(1);
  });
});
