import { describe, it, expect } from 'vitest';
import { step, checkEnd } from '../../src/game/step.js';
import { createGame } from '../../src/game/state.js';
import { applyDiff, mergeDiffs } from '../../src/game/diff.js';
import { createRng } from '../../src/game/rng.js';
import { END_TICK, PADDLE_ROW, EFFECT_TICKS } from '../../src/game/constants.js';
import { emptyState } from './helpers.js';

/** Inputs aleatorios (pero reproducibles) para simular partidas enteras. */
function randomInputs(rng) {
  const pick = () => [-1, 0, 1][Math.floor(rng.next() * 3)];
  return {
    A: { dir: pick(), fire: rng.next() < 0.05 },
    B: { dir: pick(), fire: rng.next() < 0.05 },
  };
}

describe('step', () => {
  it('es pura: no modifica el estado recibido', () => {
    const s = createGame(3);
    const copy = structuredClone(s);
    step(s, { A: { dir: 1, fire: false } });
    expect(s).toEqual(copy);
  });

  it('avanza el tick y mueve las plataformas según los inputs', () => {
    const s = emptyState();
    const { state, diff } = step(s, { A: { dir: 1, fire: false }, B: { dir: -1, fire: false } });
    expect(state.tick).toBe(101);
    expect(state.paddles).toEqual({ A: 8, B: 6 });
    expect(diff.t).toBe(101);
    expect(diff.s.paddles).toEqual({ A: 8, B: 6 });
  });

  it('sin inputs, las plataformas no se mueven', () => {
    const s = emptyState();
    expect(step(s).state.paddles).toEqual(s.paddles);
  });

  it('el disparo sale antes de mover la plataforma', () => {
    const s = emptyState();
    s.inv.A = ['slow'];
    const { state } = step(s, { A: { dir: 1, fire: true } });
    expect(state.shots[0]).toMatchObject({ x: 7, y: PADDLE_ROW.A - 2 });
  });

  it('el rival puede esquivar en el mismo tick en que llega el proyectil', () => {
    const s = emptyState();
    s.shots = [{ x: 8, y: 2, kind: 'freeze', from: 'A' }];
    s.paddles.B = 7; // cubre 6..8; se mueve a 6 (cubre 5..7) → esquiva
    const { state } = step(s, { B: { dir: -1, fire: false } });
    expect(state.fx.B.freeze).toBe(0);
  });

  it('una partida terminada no cambia', () => {
    const s = { ...emptyState(), status: 'finished' };
    const { state, diff } = step(s, {});
    expect(state).toBe(s);
    expect(diff).toEqual({ t: s.tick, b: [], s: {} });
  });

  it('aplicar todos los diffs reproduce exactamente el estado final', () => {
    const inputsRng = createRng(555);
    let real = createGame(42);
    let replica = structuredClone(real);
    for (let i = 0; i < 600; i++) {
      const { state, diff } = step(real, randomInputs(inputsRng));
      real = state;
      replica = applyDiff(replica, diff);
    }
    expect(replica).toEqual(real);
  });

  it('agrupando diffs de 2 en 2 (envío a 5 Hz) también se reproduce', () => {
    const inputsRng = createRng(777);
    let real = createGame(9);
    let replica = structuredClone(real);
    for (let i = 0; i < 300; i++) {
      const r1 = step(real, randomInputs(inputsRng));
      const r2 = step(r1.state, randomInputs(inputsRng));
      real = r2.state;
      replica = applyDiff(replica, mergeDiffs(r1.diff, r2.diff));
    }
    expect(replica).toEqual(real);
  });

  it('una partida completa termina como mucho al acabar el tiempo', () => {
    const inputsRng = createRng(1);
    let s = createGame(1234);
    while (s.status !== 'finished') s = step(s, randomInputs(inputsRng)).state;
    expect(s.tick).toBeLessThanOrEqual(END_TICK);
    expect(['ko', 'time', 'draw']).toContain(s.reason);
  });

  it('los efectos caducan solos al pasar su tick de fin', () => {
    let s = emptyState();
    s.fx.A.freeze = s.tick + 2;
    s = step(s, { A: { dir: 1, fire: false } }).state; // tick 101: congelada
    expect(s.paddles.A).toBe(7);
    s = step(s, { A: { dir: 1, fire: false } }).state; // tick 102: ya no
    expect(s.paddles.A).toBe(8);
    expect(EFFECT_TICKS.freeze).toBe(20);
  });
});

describe('checkEnd', () => {
  it('sigue jugando si nadie está KO y queda tiempo', () => {
    const s = emptyState();
    checkEnd(s, END_TICK - 1);
    expect(s.status).toBe('playing');
  });

  it('KO: gana el que tiene vida', () => {
    const s = emptyState();
    s.lives = { A: 0, B: 40 };
    checkEnd(s, 200);
    expect(s).toMatchObject({ status: 'finished', winner: 'B', reason: 'ko' });
  });

  it('se acaba el tiempo: gana quien tiene más vida', () => {
    const s = emptyState();
    s.lives = { A: 60, B: 40 };
    checkEnd(s, END_TICK);
    expect(s).toMatchObject({ status: 'finished', winner: 'A', reason: 'time' });
  });

  it('empate total', () => {
    const s = emptyState();
    checkEnd(s, END_TICK);
    expect(s).toMatchObject({ status: 'finished', winner: null, reason: 'draw' });
  });
});
