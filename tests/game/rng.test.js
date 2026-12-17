import { describe, it, expect } from 'vitest';
import { nextRandom, createRng, pickWeighted } from '../../src/game/rng.js';
import { fakeRng } from './helpers.js';

describe('rng (mulberry32)', () => {
  it('es determinista: misma semilla, misma secuencia', () => {
    const a = createRng(123);
    const b = createRng(123);
    const seqA = [a.next(), a.next(), a.next()];
    const seqB = [b.next(), b.next(), b.next()];
    expect(seqA).toEqual(seqB);
  });

  it('semillas distintas dan secuencias distintas', () => {
    expect(createRng(1).next()).not.toBe(createRng(2).next());
  });

  it('devuelve valores en [0, 1)', () => {
    const rng = createRng(99);
    for (let i = 0; i < 1000; i++) {
      const v = rng.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('nextRandom es pura y getState permite continuar la secuencia', () => {
    const r1 = nextRandom(5);
    expect(nextRandom(5)).toEqual(r1);
    const rng = createRng(5);
    rng.next();
    expect(rng.getState()).toBe(r1.state);
    expect(createRng(rng.getState()).next()).toBe(nextRandom(r1.state).value);
  });
});

describe('pickWeighted', () => {
  const entries = [['a', 1], ['b', 3]];

  it('elige según el peso acumulado', () => {
    expect(pickWeighted(fakeRng(0), entries)).toBe('a');
    expect(pickWeighted(fakeRng(0.24), entries)).toBe('a');
    expect(pickWeighted(fakeRng(0.26), entries)).toBe('b');
  });

  it('si el redondeo deja el valor justo en el total, devuelve el último', () => {
    expect(pickWeighted(fakeRng(1), entries)).toBe('b');
  });
});
