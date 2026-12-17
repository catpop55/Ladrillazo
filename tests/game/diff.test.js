import { describe, it, expect } from 'vitest';
import {
  changedFields,
  applyDiff,
  mergeDiffs,
  isEmptyDiff,
  toSnapshot,
  fromSnapshot,
} from '../../src/game/diff.js';
import { createGame } from '../../src/game/state.js';

describe('diff', () => {
  it('changedFields solo incluye lo que ha cambiado', () => {
    const a = createGame(1);
    const b = structuredClone(a);
    b.lives.A = 80;
    expect(changedFields(a, b)).toEqual({ lives: { A: 80, B: 100 } });
    expect(changedFields(a, a)).toEqual({});
  });

  it('changedFields copia los valores (no comparte referencias)', () => {
    const a = createGame(1);
    const b = structuredClone(a);
    b.drops.push({ x: 1, y: 1, kind: 'slow', to: 'A' });
    const s = changedFields(a, b);
    b.drops[0].y = 99;
    expect(s.drops[0].y).toBe(1);
  });

  it('applyDiff aplica celdas y campos sin modificar el original', () => {
    const a = createGame(1);
    const diff = { t: 5, b: [[0, 3]], s: { lives: { A: 1, B: 2 } } };
    const b = applyDiff(a, diff);
    expect(b.tick).toBe(5);
    expect(b.bricks[0]).toBe(3);
    expect(b.lives).toEqual({ A: 1, B: 2 });
    expect(a.bricks[0]).toBe(0);
    expect(a.tick).toBe(0);
  });

  it('mergeDiffs junta dos ticks: gana el valor más reciente', () => {
    const d1 = { t: 1, b: [[5, 2]], s: { lives: { A: 90, B: 100 }, paddles: { A: 6, B: 7 } } };
    const d2 = { t: 2, b: [[5, 1]], s: { lives: { A: 80, B: 100 } } };
    const merged = mergeDiffs(d1, d2);
    expect(merged.t).toBe(2);
    expect(merged.s).toEqual({ lives: { A: 80, B: 100 }, paddles: { A: 6, B: 7 } });
    expect(applyDiff(createGame(1), merged).bricks[5]).toBe(1);
  });

  it('isEmptyDiff', () => {
    expect(isEmptyDiff({ t: 1, b: [], s: {} })).toBe(true);
    expect(isEmptyDiff({ t: 1, b: [[0, 1]], s: {} })).toBe(false);
    expect(isEmptyDiff({ t: 1, b: [], s: { status: 'finished' } })).toBe(false);
  });

  it('snapshot: ida y vuelta por JSON da el mismo estado', () => {
    const state = createGame(77);
    const json = JSON.stringify(toSnapshot(state));
    const back = fromSnapshot(JSON.parse(json));
    expect(back).toEqual(state);
    expect(back.bricks).toBeInstanceOf(Uint8Array);
  });
});
