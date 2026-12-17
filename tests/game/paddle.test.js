import { describe, it, expect } from 'vitest';
import { isActive, paddleHalf, covers, movePaddle } from '../../src/game/paddle.js';
import { COLS } from '../../src/game/constants.js';

const noFx = { freeze: 0, slow: 0, invert: 0, shrink: 0, shield: 0 };
const fx = (over) => ({ ...noFx, ...over });

describe('paddle', () => {
  it('isActive: activo mientras tick < fin', () => {
    expect(isActive(10, 9)).toBe(true);
    expect(isActive(10, 10)).toBe(false);
  });

  it('paddleHalf: 1 normal, 0 encogida', () => {
    expect(paddleHalf(noFx, 5)).toBe(1);
    expect(paddleHalf(fx({ shrink: 10 }), 5)).toBe(0);
  });

  it('covers: comprueba si la columna está dentro de la plataforma', () => {
    expect(covers(5, 1, 4)).toBe(true);
    expect(covers(5, 1, 6)).toBe(true);
    expect(covers(5, 1, 7)).toBe(false);
    expect(covers(5, 0, 6)).toBe(false);
  });

  it('se mueve 1 celda en la dirección indicada', () => {
    expect(movePaddle(7, 1, noFx, 0)).toBe(8);
    expect(movePaddle(7, -1, noFx, 0)).toBe(6);
    expect(movePaddle(7, 0, noFx, 0)).toBe(7);
  });

  it('no se sale de los bordes', () => {
    expect(movePaddle(1, -1, noFx, 0)).toBe(1);
    expect(movePaddle(COLS - 2, 1, noFx, 0)).toBe(COLS - 2);
  });

  it('encogida puede llegar a la última columna, y al crecer se recoloca', () => {
    expect(movePaddle(COLS - 2, 1, fx({ shrink: 10 }), 0)).toBe(COLS - 1);
    expect(movePaddle(COLS - 1, 0, noFx, 0)).toBe(COLS - 2);
  });

  it('congelada no se mueve', () => {
    expect(movePaddle(7, 1, fx({ freeze: 10 }), 5)).toBe(7);
  });

  it('ralentizada solo se mueve en ticks pares', () => {
    expect(movePaddle(7, 1, fx({ slow: 10 }), 4)).toBe(8);
    expect(movePaddle(7, 1, fx({ slow: 10 }), 5)).toBe(7);
  });

  it('con controles invertidos va al revés', () => {
    expect(movePaddle(7, 1, fx({ invert: 10 }), 5)).toBe(6);
  });
});
