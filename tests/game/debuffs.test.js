import { describe, it, expect } from 'vitest';
import { sendDebuff, moveDrops, applyDebuff, rebuildBricks } from '../../src/game/debuffs.js';
import { getCell, idx, countBricks } from '../../src/game/board.js';
import { PADDLE_ROW, EFFECT_TICKS, DEBUFF_DAMAGE, REBUILD_BRICKS, BRICK_HP_BY_ROW, COLS } from '../../src/game/constants.js';
import { emptyState, putBrick, fakeRng } from './helpers.js';

describe('sendDebuff', () => {
  it('cae en el campo del rival, desde la posición del ladrillo, con un tipo al azar', () => {
    const s = emptyState();
    sendDebuff(s, 'B', 3, 4, fakeRng(0.99));
    expect(s.drops).toEqual([{ x: 3, y: 4, kind: 'damage', to: 'A' }]);
  });
});

describe('moveDrops', () => {
  it('bajan una celda por tick', () => {
    const s = emptyState();
    s.drops = [{ x: 3, y: 4, kind: 'slow', to: 'A' }];
    moveDrops(s, 100, [], fakeRng(0));
    expect(s.drops).toEqual([{ x: 3, y: 5, kind: 'slow', to: 'A' }]);
  });

  it('si tocan la plataforma, se aplican; si no, se pierden', () => {
    const s = emptyState();
    s.paddles = { A: 3, B: 10 };
    s.drops = [
      { x: 4, y: PADDLE_ROW - 1, kind: 'slow', to: 'A' },
      { x: 4, y: PADDLE_ROW - 1, kind: 'slow', to: 'B' },
    ];
    moveDrops(s, 100, [], fakeRng(0));
    expect(s.drops).toEqual([]);
    expect(s.fx.A.slow).toBe(100 + EFFECT_TICKS.slow);
    expect(s.fx.B.slow).toBe(0);
  });

  it('la plataforma encogida es más fácil de esquivar', () => {
    const s = emptyState();
    s.paddles.A = 3;
    s.fx.A.shrink = 200;
    s.drops = [{ x: 4, y: PADDLE_ROW - 1, kind: 'invert', to: 'A' }];
    moveDrops(s, 100, [], fakeRng(0));
    expect(s.fx.A.invert).toBe(0);
  });
});

describe('applyDebuff', () => {
  it('efectos con duración: se reinicia si ya estaba activo', () => {
    const s = emptyState();
    for (const kind of Object.keys(EFFECT_TICKS)) {
      applyDebuff(s, 'B', kind, 100, [], fakeRng(0));
      expect(s.fx.B[kind]).toBe(100 + EFFECT_TICKS[kind]);
    }
    applyDebuff(s, 'B', 'freeze', 110, [], fakeRng(0));
    expect(s.fx.B.freeze).toBe(110 + EFFECT_TICKS.freeze);
  });

  it('daño: quita vida sin bajar de 0', () => {
    const s = emptyState();
    applyDebuff(s, 'A', 'damage', 100, [], fakeRng(0));
    expect(s.lives.A).toBe(100 - DEBUFF_DAMAGE);
    s.lives.A = 3;
    applyDebuff(s, 'A', 'damage', 100, [], fakeRng(0));
    expect(s.lives.A).toBe(0);
  });

  it('reconstruir: le reaparecen ladrillos al rival', () => {
    const s = emptyState();
    const changes = [];
    applyDebuff(s, 'B', 'rebuild', 100, changes, fakeRng(0));
    expect(countBricks(s.bricks, 'B')).toBe(REBUILD_BRICKS);
    expect(countBricks(s.bricks, 'A')).toBe(0);
    expect(changes).toHaveLength(REBUILD_BRICKS);
  });
});

describe('rebuildBricks', () => {
  const rows = Object.keys(BRICK_HP_BY_ROW).map(Number);
  const top = rows[0];

  it('solo rellena celdas vacías de las filas de ladrillos, con 1 golpe', () => {
    const s = emptyState();
    const changes = [];
    rebuildBricks(s, 'A', changes, fakeRng(0));
    // Con RNG = 0 siempre coge la primera celda libre: (0, top), (1, top), (2, top)
    expect(changes).toEqual([0, 1, 2].map((x) => [idx('A', x, top), 1]));
    expect(getCell(s.bricks, 'A', 0, top)).toBe(1);
  });

  it('nunca pone un ladrillo donde está la bola ni encima de otro', () => {
    const s = emptyState();
    s.balls.A = { x: 0, y: top, dx: 1, dy: 1, waitUntil: 0 };
    putBrick(s, 'A', 1, top, 2);
    const changes = [];
    rebuildBricks(s, 'A', changes, fakeRng(0));
    expect(changes.map(([i]) => i)).toEqual([idx('A', 2, top), idx('A', 3, top), idx('A', 4, top)]);
    expect(getCell(s.bricks, 'A', 1, top)).toBe(2);
  });

  it('si quedan menos huecos que ladrillos a reconstruir, rellena los que haya', () => {
    const s = emptyState();
    for (const y of rows) for (let x = 0; x < COLS; x++) putBrick(s, 'A', x, y, 1);
    s.bricks[idx('A', 5, top)] = 0;
    const changes = [];
    rebuildBricks(s, 'A', changes, fakeRng(0.5));
    expect(changes).toEqual([[idx('A', 5, top), 1]]);
  });
});
