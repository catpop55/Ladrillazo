import { describe, it, expect } from 'vitest';
import { stepBall, hitBrick, scoreGoal, ballMovesThisTick } from '../../src/game/ball.js';
import { idx, getCell } from '../../src/game/board.js';
import {
  PADDLE_ROW,
  START_LIFE,
  GOAL_DAMAGE,
  SERVE_WAIT,
  SPEEDUP_TICK,
} from '../../src/game/constants.js';
import { emptyState, putBrick, fakeRng } from './helpers.js';

const NO_DROP = () => fakeRng(0.99); // el RNG nunca suelta poder
const T = 100;

function run(state, rng = NO_DROP()) {
  const changes = [];
  stepBall(state, T, changes, rng);
  return changes;
}

describe('bola: velocidad', () => {
  it('a media velocidad hasta el último minuto, después en todos los ticks', () => {
    expect(ballMovesThisTick(100)).toBe(true);
    expect(ballMovesThisTick(101)).toBe(false);
    expect(ballMovesThisTick(SPEEDUP_TICK + 1)).toBe(true);
  });

  it('en un tick impar (antes de la aceleración) la bola no se mueve', () => {
    const s = emptyState();
    stepBall(s, 101, [], NO_DROP());
    expect(s.ball).toMatchObject({ x: 7, y: 10 });
  });
});

describe('bola: movimiento libre y paredes', () => {
  it('se mueve una celda en diagonal', () => {
    const s = emptyState();
    run(s);
    expect(s.ball).toMatchObject({ x: 8, y: 11, dx: 1, dy: 1 });
  });

  it('mientras espera el saque sigue a la plataforma de quien saca', () => {
    const s = emptyState();
    s.ball = { x: 7, y: 19, dx: 1, dy: -1, owner: 'A', waitUntil: T + 5 };
    s.paddles.A = 3;
    run(s);
    expect(s.ball).toMatchObject({ x: 3, y: 19 });
  });

  it('rebota en la pared derecha y en la izquierda', () => {
    const s = emptyState({ ball: { x: 14, y: 10, dx: 1, dy: 1, owner: 'A', waitUntil: 0 } });
    run(s);
    expect(s.ball).toMatchObject({ x: 13, y: 11, dx: -1 });
    s.ball = { x: 0, y: 10, dx: -1, dy: -1, owner: 'A', waitUntil: 0 };
    run(s);
    expect(s.ball).toMatchObject({ x: 1, y: 9, dx: 1 });
  });
});

describe('bola: ladrillos', () => {
  it('vecino horizontal: golpe y rebote en x', () => {
    const s = emptyState();
    putBrick(s, 8, 10, 2);
    const changes = run(s);
    expect(changes).toEqual([[idx(8, 10), 1]]);
    expect(s.ball).toMatchObject({ x: 6, y: 11, dx: -1, dy: 1 });
  });

  it('vecino vertical: golpe y rebote en y', () => {
    const s = emptyState();
    putBrick(s, 7, 11, 2);
    run(s);
    expect(s.ball).toMatchObject({ x: 8, y: 9, dx: 1, dy: -1 });
  });

  it('los dos vecinos a la vez: golpea ambos y rebota en esquina', () => {
    const s = emptyState();
    putBrick(s, 8, 10, 2);
    putBrick(s, 7, 11, 2);
    const changes = run(s);
    expect(changes).toHaveLength(2);
    expect(s.ball).toMatchObject({ x: 6, y: 9, dx: -1, dy: -1 });
  });

  it('solo la diagonal: golpea y vuelve por donde venía', () => {
    const s = emptyState();
    putBrick(s, 8, 11, 3);
    run(s);
    expect(getCell(s.bricks, 8, 11)).toBe(2);
    expect(s.ball).toMatchObject({ x: 6, y: 9, dx: -1, dy: -1 });
  });

  it('si tras rebotar el destino está ocupado, la bola espera un tick', () => {
    const s = emptyState();
    putBrick(s, 8, 10, 2);
    putBrick(s, 6, 11, 2);
    run(s);
    expect(s.ball).toMatchObject({ x: 7, y: 10, dx: -1, dy: 1 });
  });

  it('si tras rebotar apunta a la pared, solo avanza en vertical', () => {
    const s = emptyState({ ball: { x: 0, y: 10, dx: -1, dy: 1, owner: 'A', waitUntil: 0 } });
    putBrick(s, 1, 10, 2);
    run(s);
    expect(s.ball).toMatchObject({ x: 0, y: 11, dx: -1 });
  });

  it('romper un ladrillo suma al dueño de la bola y puede soltar un poder hacia él', () => {
    const s = emptyState();
    s.ball.owner = 'B';
    putBrick(s, 8, 10, 1);
    run(s, fakeRng(0.1, 0));
    expect(s.broken.B).toBe(1);
    expect(s.drops).toEqual([{ x: 8, y: 10, kind: 'freeze', to: 'B' }]);
  });

  it('hitBrick sin romper no suma ni suelta nada', () => {
    const s = emptyState();
    putBrick(s, 2, 2, 3);
    const changes = [];
    hitBrick(s, 2, 2, changes, fakeRng(0));
    expect(changes).toEqual([[idx(2, 2), 2]]);
    expect(s.broken.A).toBe(0);
    expect(s.drops).toEqual([]);
  });
});

describe('bola: plataformas', () => {
  const nearA = (x, dx) => ({ x, y: PADDLE_ROW.A - 1, dx, dy: 1, owner: 'B', waitUntil: 0 });

  it('celda central: mantiene dx, invierte dy y la bola pasa a ser de A', () => {
    const s = emptyState({ ball: nearA(7, 1) });
    s.paddles.A = 8;
    run(s);
    expect(s.ball).toMatchObject({ x: 8, y: PADDLE_ROW.A - 2, dx: 1, dy: -1, owner: 'A' });
  });

  it('celda izquierda: sale hacia la izquierda', () => {
    const s = emptyState({ ball: nearA(7, 1) });
    s.paddles.A = 9;
    run(s);
    expect(s.ball).toMatchObject({ x: 6, dx: -1, dy: -1 });
  });

  it('celda derecha: sale hacia la derecha', () => {
    const s = emptyState({ ball: nearA(9, -1) });
    s.paddles.A = 7;
    run(s);
    expect(s.ball).toMatchObject({ x: 10, dx: 1, dy: -1 });
  });

  it('golpe de canto: usa la celda bajo la bola', () => {
    const s = emptyState({ ball: nearA(7, 1) });
    s.paddles.A = 6; // cubre 5..7; el destino (8) no, pero la bola (7) sí
    run(s);
    expect(s.ball).toMatchObject({ x: 8, dx: 1, dy: -1 });
  });

  it('rebote junto a la pared: si sale hacia fuera, se corrige', () => {
    const s = emptyState({ ball: nearA(14, -1) });
    s.paddles.A = 12; // destino 13 = celda derecha → dx = +1 → fuera → -1
    run(s);
    expect(s.ball).toMatchObject({ x: 13, y: PADDLE_ROW.A - 2, dx: -1 });
  });

  it('plataforma encogida: cuenta como centro', () => {
    const s = emptyState({ ball: nearA(7, 1) });
    s.paddles.A = 8;
    s.fx.A.shrink = T + 10;
    run(s);
    expect(s.ball).toMatchObject({ dx: 1, dy: -1 });
  });

  it('rebote en la plataforma de arriba (B)', () => {
    const s = emptyState({ ball: { x: 7, y: 1, dx: 1, dy: -1, owner: 'A', waitUntil: 0 } });
    s.paddles.B = 8;
    run(s);
    expect(s.ball).toMatchObject({ x: 8, y: 2, dy: 1, owner: 'B' });
  });
});

describe('bola: goles', () => {
  it('si A no la para, A pierde vida y saca él tras una pausa', () => {
    const s = emptyState({ ball: { x: 7, y: 19, dx: 1, dy: 1, owner: 'B', waitUntil: 0 } });
    s.paddles.A = 2;
    run(s, fakeRng(0.9));
    expect(s.lives.A).toBe(START_LIFE - GOAL_DAMAGE);
    expect(s.ball).toMatchObject({ x: 2, y: PADDLE_ROW.A - 1, dy: -1, owner: 'A', waitUntil: T + SERVE_WAIT });
  });

  it('gol contra B', () => {
    const s = emptyState({ ball: { x: 7, y: 1, dx: 1, dy: -1, owner: 'A', waitUntil: 0 } });
    s.paddles.B = 12;
    run(s);
    expect(s.lives.B).toBe(START_LIFE - GOAL_DAMAGE);
    expect(s.ball.owner).toBe('B');
  });

  it('la vida no baja de 0', () => {
    const s = emptyState();
    s.lives.A = 10;
    scoreGoal(s, 'A', T, fakeRng(0.5));
    expect(s.lives.A).toBe(0);
  });
});
