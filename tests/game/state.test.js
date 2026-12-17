import { describe, it, expect } from 'vitest';
import { other, serveBall, randomDx, createGame, decideWinner, forfeit, isCountdown } from '../../src/game/state.js';
import { COUNTDOWN_TICKS, PADDLE_ROW, START_LIFE, COLS } from '../../src/game/constants.js';
import { countBricks } from '../../src/game/board.js';
import { emptyState, putBrick, fakeRng } from './helpers.js';

describe('state', () => {
  it('other', () => {
    expect(other('A')).toBe('B');
    expect(other('B')).toBe('A');
  });

  it('randomDx: -1 o +1 según el RNG', () => {
    expect(randomDx(fakeRng(0.2))).toBe(-1);
    expect(randomDx(fakeRng(0.7))).toBe(1);
  });

  it('serveBall: la bola espera encima de la plataforma y sale hacia arriba', () => {
    const s = emptyState();
    s.paddles.B = 3;
    serveBall(s, 'B', 120, -1);
    expect(s.balls.B).toEqual({ x: 3, y: PADDLE_ROW - 1, dx: -1, dy: -1, waitUntil: 120 });
  });

  it('createGame: estado inicial', () => {
    const s = createGame(5);
    const center = Math.floor(COLS / 2);
    expect(s.tick).toBe(0);
    expect(s.paddles).toEqual({ A: center, B: center });
    expect(s.lives).toEqual({ A: START_LIFE, B: START_LIFE });
    expect(s.broken).toEqual({ A: 0, B: 0 });
    expect(s.drops).toEqual([]);
    expect(s.status).toBe('playing');
    // Las dos bolas salen igual cuando acaba la cuenta atrás.
    expect(s.balls.A).toEqual(s.balls.B);
    expect(s.balls.A.waitUntil).toBe(COUNTDOWN_TICKS);
    expect(countBricks(s.bricks, 'A')).toBe(countBricks(s.bricks, 'B'));
    expect(countBricks(s.bricks, 'A')).toBeGreaterThan(0);
  });

  it('createGame es determinista: misma semilla, mismo estado', () => {
    expect(createGame(77)).toEqual(createGame(77));
    expect(createGame(77).bricks).not.toEqual(createGame(78).bricks);
  });

  it('decideWinner: menos ladrillos por romper gana', () => {
    const s = emptyState();
    putBrick(s, 'A', 1, 2);
    putBrick(s, 'A', 2, 2);
    putBrick(s, 'B', 1, 2);
    s.lives = { A: 100, B: 10 };
    expect(decideWinner(s)).toBe('B');
  });

  it('decideWinner: mismos ladrillos → más vida gana; si no, empate', () => {
    const s = emptyState();
    s.lives = { A: 50, B: 70 };
    expect(decideWinner(s)).toBe('B');
    s.lives = { A: 80, B: 70 };
    expect(decideWinner(s)).toBe('A');
    s.lives = { A: 70, B: 70 };
    expect(decideWinner(s)).toBeNull();
  });

  it('forfeit: gana el otro, sin modificar el original', () => {
    const s = emptyState();
    const f = forfeit(s, 'A');
    expect(f).toMatchObject({ status: 'finished', winner: 'B', reason: 'abandon' });
    expect(s.status).toBe('playing');
  });

  it('isCountdown', () => {
    expect(isCountdown({ tick: COUNTDOWN_TICKS - 1 })).toBe(true);
    expect(isCountdown({ tick: COUNTDOWN_TICKS })).toBe(false);
  });
});
