import { describe, it, expect } from 'vitest';
import { validDiff, validSnapshot, validInput, validEnd, toResult } from '../../src/net/protocol.js';
import { createGame } from '../../src/game/state.js';
import { toSnapshot } from '../../src/game/diff.js';
import { BOARD_CELLS } from '../../src/game/constants.js';

describe('protocol: validación de mensajes', () => {
  it('diff válido', () => {
    expect(validDiff({ f: 0, t: 2, b: [[0, 1], [314, 0]], s: { lives: {} } })).toBe(true);
    expect(validDiff({ f: 0, t: 2, b: [], s: {} })).toBe(true);
  });

  it.each([
    ['no es objeto', null],
    ['array', []],
    ['sin f', { t: 1, b: [], s: {} }],
    ['t no entero', { f: 0, t: 1.5, b: [], s: {} }],
    ['b no es array', { f: 0, t: 1, b: {}, s: {} }],
    ['celda no es array', { f: 0, t: 1, b: [5], s: {} }],
    ['índice negativo', { f: 0, t: 1, b: [[-1, 0]], s: {} }],
    ['índice fuera', { f: 0, t: 1, b: [[BOARD_CELLS, 0]], s: {} }],
    ['índice no entero', { f: 0, t: 1, b: [['a', 0]], s: {} }],
    ['valor no entero', { f: 0, t: 1, b: [[0, 'x']], s: {} }],
    ['valor negativo', { f: 0, t: 1, b: [[0, -1]], s: {} }],
    ['valor > 3', { f: 0, t: 1, b: [[0, 4]], s: {} }],
    ['s no es objeto', { f: 0, t: 1, b: [], s: null }],
    ['s con campo desconocido', { f: 0, t: 1, b: [], s: { __proto__x: 1, hack: 1 } }],
  ])('diff inválido: %s', (_, payload) => {
    expect(validDiff(payload)).toBe(false);
  });

  it('snapshot', () => {
    expect(validSnapshot({ state: toSnapshot(createGame(1)) })).toBe(true);
    expect(validSnapshot(null)).toBe(false);
    expect(validSnapshot({ state: null })).toBe(false);
    expect(validSnapshot({ state: { tick: 'x', bricks: [] } })).toBe(false);
    expect(validSnapshot({ state: { tick: 0, bricks: {} } })).toBe(false);
    expect(validSnapshot({ state: { tick: 0, bricks: [1, 2] } })).toBe(false);
  });

  it('input', () => {
    expect(validInput({ d: -1 })).toBe(true);
    expect(validInput({ d: 0 })).toBe(true);
    expect(validInput({ f: 1 })).toBe(true);
    expect(validInput({ d: 2 })).toBe(false);
    expect(validInput({ f: true })).toBe(false);
    expect(validInput('x')).toBe(false);
  });

  it('end', () => {
    const ok = { winner: 'A', reason: 'ko', lives: { A: 1, B: 0 }, broken: { A: 0, B: 0 } };
    expect(validEnd(ok)).toBe(true);
    expect(validEnd({ ...ok, winner: null, reason: 'draw' })).toBe(true);
    expect(validEnd(null)).toBe(false);
    expect(validEnd({ ...ok, winner: 'C' })).toBe(false);
    expect(validEnd({ ...ok, reason: 3 })).toBe(false);
    expect(validEnd({ ...ok, lives: null })).toBe(false);
    expect(validEnd({ ...ok, broken: 1 })).toBe(false);
  });

  it('toResult copia el resultado de un estado', () => {
    const s = { ...createGame(1), winner: 'B', reason: 'time' };
    const r = toResult(s);
    expect(r).toEqual({ winner: 'B', reason: 'time', lives: s.lives, broken: s.broken });
    expect(r.lives).not.toBe(s.lives);
  });
});
