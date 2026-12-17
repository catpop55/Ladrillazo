import { describe, it, expect } from 'vitest';
import { idx, toXY, inBounds, getCell, createBricks, countBricks } from '../../src/game/board.js';
import { createRng } from '../../src/game/rng.js';
import { COLS, ROWS, BRICK_HP_BY_ROW } from '../../src/game/constants.js';
import { fakeRng } from './helpers.js';

describe('board: índice plano', () => {
  it('idx y toXY son inversos', () => {
    expect(idx(0, 0)).toBe(0);
    expect(idx(3, 2)).toBe(2 * COLS + 3);
    expect(toXY(idx(14, 20))).toEqual({ x: 14, y: 20 });
  });

  it('inBounds detecta los bordes', () => {
    expect(inBounds(0, 0)).toBe(true);
    expect(inBounds(COLS - 1, ROWS - 1)).toBe(true);
    expect(inBounds(-1, 0)).toBe(false);
    expect(inBounds(COLS, 0)).toBe(false);
    expect(inBounds(0, -1)).toBe(false);
    expect(inBounds(0, ROWS)).toBe(false);
  });

  it('getCell devuelve 0 fuera del tablero', () => {
    const bricks = new Uint8Array(COLS * ROWS);
    bricks[idx(2, 3)] = 2;
    expect(getCell(bricks, 2, 3)).toBe(2);
    expect(getCell(bricks, -1, 3)).toBe(0);
  });
});

describe('board: generación de ladrillos', () => {
  it('es un Uint8Array de COLS*ROWS', () => {
    const bricks = createBricks(createRng(1));
    expect(bricks).toBeInstanceOf(Uint8Array);
    expect(bricks.length).toBe(COLS * ROWS);
  });

  it('es simétrica respecto a la fila central', () => {
    const bricks = createBricks(createRng(7));
    for (let x = 0; x < COLS; x++) {
      expect(bricks[idx(x, 8)] > 0).toBe(bricks[idx(x, 12)] > 0);
      expect(bricks[idx(x, 9)] > 0).toBe(bricks[idx(x, 11)] > 0);
    }
  });

  it('solo hay ladrillos en las filas del centro, con la vida de su fila', () => {
    const bricks = createBricks(createRng(3));
    bricks.forEach((v, i) => {
      if (v > 0) expect(v).toBe(BRICK_HP_BY_ROW[toXY(i).y]);
    });
  });

  it('con un RNG que siempre llena, llena las 5 filas; con uno que nunca llena, ninguna', () => {
    expect(countBricks(createBricks(fakeRng(0)))).toBe(5 * COLS);
    expect(countBricks(createBricks(fakeRng(0.99)))).toBe(0);
  });
});
