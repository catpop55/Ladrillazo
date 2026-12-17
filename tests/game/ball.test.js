import { describe, it, expect } from 'vitest';
import { hitBrick, ballMovesThisTick, bounceOffBricks, stepBall, loseBall } from '../../src/game/ball.js';
import { getCell, idx } from '../../src/game/board.js';
import { PADDLE_ROW, ROWS, BALL_LOST_DAMAGE, SERVE_WAIT, SPEEDUP_TICK, DEBUFF_EVERY, BALL_SKIP_EVERY } from '../../src/game/constants.js';
import { emptyState, putBrick, fakeRng } from './helpers.js';

const rng = () => fakeRng(0.9);

/** Estado con la bola de A en (x, y) moviéndose en (dx, dy), en un tick en que se mueve. */
function withBall(x, y, dx, dy) {
  const s = emptyState();
  s.balls.A = { x, y, dx, dy, waitUntil: 0 };
  return s;
}

// Tick 101: la bola se mueve (con BALL_SKIP_EVERY = 5 se salta los múltiplos de 5).
function stepA(s, tick = 101) {
  const changes = [];
  stepBall(s, 'A', tick, changes, rng());
  return changes;
}

describe('hitBrick', () => {
  it('resta un golpe y lo anota en los cambios', () => {
    const s = emptyState();
    putBrick(s, 'A', 3, 3, 2);
    const changes = [];
    hitBrick(s, 'A', 3, 3, changes, rng());
    expect(getCell(s.bricks, 'A', 3, 3)).toBe(1);
    expect(changes).toEqual([[idx('A', 3, 3), 1]]);
    expect(s.broken.A).toBe(0);
  });

  it('al romperlo suma 1 a los rotos de ese jugador', () => {
    const s = emptyState();
    putBrick(s, 'B', 3, 3, 1);
    hitBrick(s, 'B', 3, 3, [], rng());
    expect(s.broken).toEqual({ A: 0, B: 1 });
    expect(s.drops).toEqual([]);
  });

  it(`cada ${DEBUFF_EVERY} ladrillos rotos cae un debuff en el campo rival, desde esa posición`, () => {
    const s = emptyState();
    s.broken.A = DEBUFF_EVERY - 1;
    putBrick(s, 'A', 4, 2, 1);
    hitBrick(s, 'A', 4, 2, [], fakeRng(0));
    expect(s.drops).toEqual([{ x: 4, y: 2, kind: 'freeze', to: 'B' }]);
  });
});

describe('ballMovesThisTick', () => {
  it(`normal: se salta 1 de cada ${BALL_SKIP_EVERY} ticks`, () => {
    const s = emptyState();
    const t = BALL_SKIP_EVERY * 20;
    expect(ballMovesThisTick(s, 'A', t)).toBe(false);
    expect(ballMovesThisTick(s, 'A', t + 1)).toBe(true);
    expect(ballMovesThisTick(s, 'A', t - 1)).toBe(true);
  });

  it('con "bola rápida" o en el último minuto: todos los ticks', () => {
    const s = emptyState();
    s.fx.A.fast = 200;
    const t = BALL_SKIP_EVERY * 20; // tick que normalmente se salta
    expect(ballMovesThisTick(s, 'A', t)).toBe(true);
    expect(ballMovesThisTick(s, 'B', t)).toBe(false);
    expect(ballMovesThisTick(s, 'B', BALL_SKIP_EVERY * Math.ceil(SPEEDUP_TICK / BALL_SKIP_EVERY))).toBe(true);
  });
});

describe('stepBall', () => {
  it('esperando el saque, sigue a la plataforma', () => {
    const s = withBall(6, PADDLE_ROW - 1, 1, -1);
    s.balls.A.waitUntil = 200;
    s.paddles.A = 3;
    stepA(s);
    expect(s.balls.A).toMatchObject({ x: 3, y: PADDLE_ROW - 1 });
  });

  it('en un tick sin movimiento no se mueve', () => {
    const s = withBall(6, 10, 1, 1);
    stepA(s, BALL_SKIP_EVERY * 20);
    expect(s.balls.A).toMatchObject({ x: 6, y: 10 });
  });

  it('avanza en diagonal', () => {
    const s = withBall(6, 10, 1, 1);
    stepA(s);
    expect(s.balls.A).toMatchObject({ x: 7, y: 11 });
  });

  it('rebota en las paredes laterales', () => {
    const s = withBall(12, 10, 1, 1);
    stepA(s);
    expect(s.balls.A).toMatchObject({ x: 11, y: 11, dx: -1 });
    const t = withBall(0, 10, -1, 1);
    stepA(t);
    expect(t.balls.A).toMatchObject({ x: 1, dx: 1 });
  });

  it('rebota en el techo', () => {
    const s = withBall(6, 0, 1, -1);
    stepA(s);
    expect(s.balls.A).toMatchObject({ x: 7, y: 1, dy: 1 });
  });

  it('ladrillo en horizontal: lo golpea e invierte dx', () => {
    const s = withBall(5, 8, 1, -1);
    putBrick(s, 'A', 6, 8, 1);
    const changes = stepA(s);
    expect(changes).toEqual([[idx('A', 6, 8), 0]]);
    expect(s.balls.A).toMatchObject({ x: 4, y: 7, dx: -1, dy: -1 });
  });

  it('ladrillo en vertical: lo golpea e invierte dy', () => {
    const s = withBall(5, 8, 1, -1);
    putBrick(s, 'A', 5, 7, 2);
    stepA(s);
    expect(getCell(s.bricks, 'A', 5, 7)).toBe(1);
    expect(s.balls.A).toMatchObject({ x: 6, y: 9, dx: 1, dy: 1 });
  });

  it('ladrillos en horizontal y vertical a la vez: golpea los dos', () => {
    const s = withBall(5, 8, 1, -1);
    putBrick(s, 'A', 6, 8, 1);
    putBrick(s, 'A', 5, 7, 1);
    const changes = stepA(s);
    expect(changes).toHaveLength(2);
    expect(s.balls.A).toMatchObject({ x: 4, y: 9, dx: -1, dy: 1 });
  });

  it('solo en diagonal: lo golpea e invierte las dos direcciones', () => {
    const s = withBall(5, 8, 1, -1);
    putBrick(s, 'A', 6, 7, 1);
    stepA(s);
    expect(s.balls.A).toMatchObject({ x: 4, y: 9, dx: -1, dy: 1 });
  });

  it('si tras rebotar el destino sigue ocupado, espera un tick', () => {
    const s = withBall(5, 8, 1, -1);
    putBrick(s, 'A', 6, 7, 1);
    putBrick(s, 'A', 4, 9, 3);
    stepA(s);
    expect(s.balls.A).toMatchObject({ x: 5, y: 8, dx: -1, dy: 1 });
  });

  it('si tras un ladrillo apunta a la pared, solo avanza en vertical', () => {
    const s = withBall(0, 8, -1, -1);
    putBrick(s, 'A', 1, 8, 1); // la pared le da dx=+1 y el ladrillo se lo vuelve a girar
    stepA(s);
    expect(s.balls.A).toMatchObject({ x: 0, y: 7, dx: -1 });
  });

  it('si tras un ladrillo apunta al techo, espera un tick', () => {
    const s = withBall(5, 0, 1, 1);
    putBrick(s, 'A', 5, 1, 1);
    stepA(s);
    expect(s.balls.A).toMatchObject({ x: 5, y: 0, dy: -1 });
  });

  it('cada bola solo choca con los ladrillos de su campo', () => {
    const s = withBall(5, 8, 1, -1);
    putBrick(s, 'B', 6, 8, 1);
    stepA(s);
    expect(getCell(s.bricks, 'B', 6, 8)).toBe(1);
    expect(s.balls.A).toMatchObject({ x: 6, y: 7 });
  });

  // Tras rebotar, la bola sale desde su celda (no desde la de destino).
  it('plataforma: el lado izquierdo la manda a la izquierda y el derecho a la derecha', () => {
    const s = withBall(5, PADDLE_ROW - 1, -1, 1);
    s.paddles.A = 5; // cubre 4..6; destino x=4 → lado izquierdo
    stepA(s);
    expect(s.balls.A).toMatchObject({ x: 4, y: PADDLE_ROW - 2, dx: -1, dy: -1 });
    const t = withBall(5, PADDLE_ROW - 1, 1, 1);
    t.paddles.A = 5; // destino x=6 → lado derecho
    stepA(t);
    expect(t.balls.A).toMatchObject({ x: 6, dx: 1, dy: -1 });
  });

  it('plataforma: lado contrario a la bola le cambia la dirección', () => {
    const s = withBall(6, PADDLE_ROW - 1, 1, 1);
    s.paddles.A = 8; // destino x=7 → lado izquierdo
    stepA(s);
    expect(s.balls.A).toMatchObject({ x: 5, dx: -1, dy: -1 });
  });

  it('plataforma: el centro mantiene la dirección', () => {
    const s = withBall(6, PADDLE_ROW - 1, 1, 1);
    s.paddles.A = 7;
    stepA(s);
    expect(s.balls.A).toMatchObject({ x: 7, dx: 1, dy: -1 });
  });

  it('plataforma: golpe de canto (cubre la celda de la bola pero no el destino)', () => {
    const s = withBall(5, PADDLE_ROW - 1, 1, 1);
    s.paddles.A = 4; // cubre 3..5; destino 6 no, pero 5 sí
    stepA(s);
    expect(s.balls.A).toMatchObject({ x: 6, dx: 1, dy: -1 });
  });

  it('plataforma junto a la pared: tras rebotar no se sale', () => {
    const s = withBall(0, PADDLE_ROW - 1, -1, 1);
    s.paddles.A = 2; // la pared le da dx=+1, destino 1 → lado izquierdo → dx=-1 → pared otra vez
    stepA(s);
    expect(s.balls.A).toMatchObject({ x: 1, y: PADDLE_ROW - 2, dx: 1 });
  });

  it('plataforma encogida: solo la celda central', () => {
    const s = withBall(5, PADDLE_ROW - 1, 1, 1);
    s.paddles.A = 6;
    s.fx.A.shrink = 200;
    stepA(s);
    expect(s.balls.A).toMatchObject({ x: 6, dx: 1, dy: -1 });
  });

  it('si no la toca, pierde la bola', () => {
    const s = withBall(5, PADDLE_ROW - 1, 1, 1);
    s.paddles.A = 10;
    stepA(s);
    expect(s.lives.A).toBe(100 - BALL_LOST_DAMAGE);
    expect(s.balls.A).toMatchObject({ x: 10, y: PADDLE_ROW - 1, dy: -1, waitUntil: 101 + SERVE_WAIT });
  });
});

describe('bounceOffBricks y loseBall', () => {
  it('bounceOffBricks sin ladrillos no cambia nada', () => {
    const s = withBall(5, 8, 1, -1);
    const changes = [];
    bounceOffBricks(s, 'A', changes, rng());
    expect(changes).toEqual([]);
    expect(s.balls.A).toMatchObject({ dx: 1, dy: -1 });
  });

  it('loseBall no baja la vida de 0 y saca en dirección aleatoria', () => {
    const s = emptyState();
    s.lives.B = 5;
    loseBall(s, 'B', 300, fakeRng(0.1));
    expect(s.lives.B).toBe(0);
    expect(s.balls.B).toMatchObject({ dx: -1, waitUntil: 300 + SERVE_WAIT, y: ROWS - 2 });
  });
});
