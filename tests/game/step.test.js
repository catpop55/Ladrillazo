import { describe, it, expect } from 'vitest';
import { step, checkEnd } from '../../src/game/step.js';
import { createGame } from '../../src/game/state.js';
import { applyDiff, mergeDiffs } from '../../src/game/diff.js';
import { createRng } from '../../src/game/rng.js';
import { END_TICK, PADDLE_ROW, COUNTDOWN_TICKS } from '../../src/game/constants.js';
import { emptyState, putBrick, withKeepers } from './helpers.js';

/** Inputs aleatorios (pero reproducibles) para simular partidas enteras. */
function randomInputs(rng) {
  const pick = () => [-1, 0, 1][Math.floor(rng.next() * 3)];
  return {
    A: { dir: pick(), fire: rng.next() < 0.05 },
    B: { dir: pick(), fire: rng.next() < 0.05 },
  };
}

const play = () => withKeepers(emptyState());

describe('step', () => {
  it('es pura: no modifica el estado recibido', () => {
    const s = createGame(3);
    const copy = structuredClone(s);
    step(s, { A: { dir: 1, fire: false } });
    expect(s).toEqual(copy);
  });

  it('avanza el tick y mueve las plataformas según los inputs', () => {
    const s = play();
    const { state, diff } = step(s, { A: { dir: 1, fire: false }, B: { dir: -1, fire: false } });
    expect(state.tick).toBe(101);
    expect(state.paddles).toEqual({ A: 7, B: 5 });
    expect(diff.t).toBe(101);
    expect(diff.s.paddles).toEqual({ A: 7, B: 5 });
  });

  it('sin inputs, las plataformas no se mueven', () => {
    const s = play();
    expect(step(s).state.paddles).toEqual(s.paddles);
  });

  it('Espacio saca la bola antes de tiempo', () => {
    const s = play();
    s.balls.A.waitUntil = 150;
    s.balls.B.waitUntil = 150;
    const { state } = step(s, { A: { dir: 0, fire: true } });
    expect(state.balls.A.waitUntil).toBe(101);
    expect(state.balls.B.waitUntil).toBe(150);
  });

  it('Espacio no hace nada durante la cuenta atrás ni con la bola en juego', () => {
    const s = createGame(4);
    const { state } = step(s, { A: { dir: 0, fire: true } });
    expect(state.balls.A.waitUntil).toBe(COUNTDOWN_TICKS);
    const t = play();
    expect(step(t, { A: { dir: 0, fire: true } }).state.balls.A.waitUntil).toBe(0);
  });

  it('se puede esquivar un debuff en el mismo tick en que llega', () => {
    const s = play();
    s.drops = [{ x: 7, y: PADDLE_ROW - 1, kind: 'freeze', to: 'B' }];
    s.paddles.B = 6; // cubre 5..7; se mueve a 5 (cubre 4..6) → esquiva
    const { state } = step(s, { B: { dir: -1, fire: false } });
    expect(state.fx.B.freeze).toBe(0);
    expect(state.drops).toEqual([]);
  });

  it('las celdas que cambia "reconstruir" van en el diff', () => {
    const s = play();
    s.balls.A.waitUntil = 1e9;
    s.balls.B.waitUntil = 1e9;
    s.drops = [{ x: 6, y: PADDLE_ROW - 1, kind: 'rebuild', to: 'A' }];
    const { diff } = step(s);
    expect(diff.b).toHaveLength(3);
  });

  it('una partida terminada no cambia', () => {
    const s = { ...play(), status: 'finished' };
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
    expect(['ko', 'clear', 'time', 'draw']).toContain(s.reason);
  });

  it('los efectos caducan solos al pasar su tick de fin', () => {
    let s = play();
    s.fx.A.freeze = s.tick + 2;
    s = step(s, { A: { dir: 1, fire: false } }).state; // tick 101: congelada
    expect(s.paddles.A).toBe(6);
    s = step(s, { A: { dir: 1, fire: false } }).state; // tick 102: ya no
    expect(s.paddles.A).toBe(7);
  });
});

describe('checkEnd', () => {
  it('sigue jugando si nadie está KO, nadie ha limpiado y queda tiempo', () => {
    const s = play();
    checkEnd(s, END_TICK - 1);
    expect(s.status).toBe('playing');
  });

  it('KO: gana el que tiene vida', () => {
    const s = play();
    s.lives = { A: 0, B: 40 };
    checkEnd(s, 200);
    expect(s).toMatchObject({ status: 'finished', winner: 'B', reason: 'ko' });
    const t = play();
    t.lives = { A: 40, B: 0 };
    checkEnd(t, 200);
    expect(t).toMatchObject({ winner: 'A', reason: 'ko' });
  });

  it('gana quien rompe todos sus ladrillos', () => {
    const s = emptyState();
    putBrick(s, 'B', 3, 3);
    checkEnd(s, 200);
    expect(s).toMatchObject({ status: 'finished', winner: 'A', reason: 'clear' });
    const t = emptyState();
    putBrick(t, 'A', 3, 3);
    checkEnd(t, 200);
    expect(t).toMatchObject({ winner: 'B', reason: 'clear' });
  });

  it('los dos KO a la vez: desempata por ladrillos', () => {
    const s = play();
    putBrick(s, 'A', 3, 3);
    s.lives = { A: 0, B: 0 };
    checkEnd(s, 200);
    expect(s).toMatchObject({ status: 'finished', winner: 'B', reason: 'ko' });
  });

  it('los dos limpian a la vez: desempata por vida', () => {
    const s = emptyState();
    s.lives = { A: 30, B: 50 };
    checkEnd(s, 200);
    expect(s).toMatchObject({ status: 'finished', winner: 'B', reason: 'clear' });
  });

  it('se acaba el tiempo: gana quien tiene menos ladrillos', () => {
    const s = play();
    putBrick(s, 'B', 3, 3);
    checkEnd(s, END_TICK);
    expect(s).toMatchObject({ status: 'finished', winner: 'A', reason: 'time' });
  });

  it('empate total', () => {
    const s = play();
    checkEnd(s, END_TICK);
    expect(s).toMatchObject({ status: 'finished', winner: null, reason: 'draw' });
  });
});
