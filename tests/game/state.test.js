import { describe, it, expect } from 'vitest';
import {
  other,
  forwardDy,
  createGame,
  serveBall,
  decideWinner,
  forfeit,
  isCountdown,
} from '../../src/game/state.js';
import { COUNTDOWN_TICKS, START_LIFE, PADDLE_ROW } from '../../src/game/constants.js';
import { emptyState, fakeRng } from './helpers.js';

describe('state', () => {
  it('other y forwardDy', () => {
    expect(other('A')).toBe('B');
    expect(other('B')).toBe('A');
    expect(forwardDy('A')).toBe(-1);
    expect(forwardDy('B')).toBe(1);
  });

  it('createGame es reproducible con la misma semilla', () => {
    const g1 = createGame(2024);
    const g2 = createGame(2024);
    expect(g1).toEqual(g2);
    expect(createGame(2025).bricks).not.toEqual(g1.bricks);
  });

  it('estado inicial: vidas, plataformas centradas, bola en espera', () => {
    const g = createGame(1);
    expect(g.lives).toEqual({ A: START_LIFE, B: START_LIFE });
    expect(g.paddles).toEqual({ A: 7, B: 7 });
    expect(g.ball.waitUntil).toBe(COUNTDOWN_TICKS);
    expect(g.status).toBe('playing');
    expect(g.rngState).not.toBe(0);
  });

  it('serveBall coloca la bola delante de quien saca, hacia el rival', () => {
    const s = emptyState();
    s.paddles.A = 3;
    serveBall(s, 'A', 50, fakeRng(0.1));
    expect(s.ball).toEqual({ x: 3, y: PADDLE_ROW.A - 1, dx: -1, dy: -1, owner: 'A', waitUntil: 50 });
    serveBall(s, 'B', 50, fakeRng(0.9));
    expect(s.ball).toMatchObject({ y: PADDLE_ROW.B + 1, dx: 1, dy: 1, owner: 'B' });
  });

  it('decideWinner: vida, luego ladrillos, luego empate', () => {
    const s = emptyState();
    s.lives = { A: 60, B: 40 };
    expect(decideWinner(s)).toBe('A');
    s.lives = { A: 40, B: 60 };
    expect(decideWinner(s)).toBe('B');
    s.lives = { A: 40, B: 40 };
    s.broken = { A: 5, B: 2 };
    expect(decideWinner(s)).toBe('A');
    s.broken = { A: 1, B: 2 };
    expect(decideWinner(s)).toBe('B');
    s.broken = { A: 2, B: 2 };
    expect(decideWinner(s)).toBe(null);
  });

  it('forfeit termina la partida a favor del rival sin tocar el original', () => {
    const s = emptyState();
    const f = forfeit(s, 'B');
    expect(f).toMatchObject({ status: 'finished', winner: 'A', reason: 'abandon' });
    expect(s.status).toBe('playing');
  });

  it('isCountdown', () => {
    expect(isCountdown(createGame(1))).toBe(true);
    expect(isCountdown(emptyState())).toBe(false);
  });
});
