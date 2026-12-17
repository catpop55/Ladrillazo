import { describe, it, expect } from 'vitest';
import {
  maybeSpawnDrop,
  moveDrops,
  firePower,
  applyImpact,
  moveShots,
} from '../../src/game/powers.js';
import {
  PADDLE_ROW,
  EFFECT_TICKS,
  DIRECT_DAMAGE,
  START_LIFE,
  DROP_CHANCE,
} from '../../src/game/constants.js';
import { emptyState, fakeRng } from './helpers.js';

const T = 100;

describe('poderes: aparición', () => {
  it('si el RNG sale por debajo de DROP_CHANCE suelta un poder elegido por peso', () => {
    const s = emptyState();
    maybeSpawnDrop(s, 3, 10, 'A', fakeRng(DROP_CHANCE - 0.01, 0.99));
    expect(s.drops).toEqual([{ x: 3, y: 10, kind: 'shield', to: 'A' }]);
  });

  it('si el RNG sale igual o por encima de DROP_CHANCE no suelta nada', () => {
    const s = emptyState();
    maybeSpawnDrop(s, 3, 10, 'A', fakeRng(DROP_CHANCE));
    expect(s.drops).toEqual([]);
  });
});

describe('poderes: caída y recogida', () => {
  it('cae hacia A (hacia abajo) y hacia B (hacia arriba)', () => {
    const s = emptyState();
    s.drops = [
      { x: 1, y: 10, kind: 'slow', to: 'A' },
      { x: 1, y: 10, kind: 'slow', to: 'B' },
    ];
    moveDrops(s, T);
    expect(s.drops.map((d) => d.y)).toEqual([11, 9]);
  });

  it('se recoge si la plataforma lo cubre al llegar', () => {
    const s = emptyState();
    s.paddles.A = 5;
    s.drops = [{ x: 6, y: PADDLE_ROW.A - 1, kind: 'invert', to: 'A' }];
    moveDrops(s, T);
    expect(s.drops).toEqual([]);
    expect(s.inv.A).toEqual(['invert']);
  });

  it('se pierde si la plataforma no está', () => {
    const s = emptyState();
    s.paddles.B = 10;
    s.drops = [{ x: 2, y: PADDLE_ROW.B + 1, kind: 'invert', to: 'B' }];
    moveDrops(s, T);
    expect(s.drops).toEqual([]);
    expect(s.inv.B).toEqual([]);
  });

  it('se pierde si el inventario está lleno (máximo 2)', () => {
    const s = emptyState();
    s.inv.A = ['slow', 'freeze'];
    s.drops = [{ x: 7, y: PADDLE_ROW.A - 1, kind: 'invert', to: 'A' }];
    moveDrops(s, T);
    expect(s.inv.A).toEqual(['slow', 'freeze']);
  });

  it('encogida, solo recoge con la celda central', () => {
    const s = emptyState();
    s.fx.A.shrink = T + 10;
    s.drops = [{ x: 8, y: PADDLE_ROW.A - 1, kind: 'slow', to: 'A' }];
    moveDrops(s, T);
    expect(s.inv.A).toEqual([]);
  });
});

describe('poderes: disparo', () => {
  it('sin poderes no hace nada', () => {
    const s = emptyState();
    firePower(s, 'A', T);
    expect(s.shots).toEqual([]);
  });

  it('usa el primero del inventario (FIFO) y sale desde el centro de la plataforma', () => {
    const s = emptyState();
    s.inv.A = ['freeze', 'slow'];
    s.paddles.A = 4;
    firePower(s, 'A', T);
    expect(s.inv.A).toEqual(['slow']);
    expect(s.shots).toEqual([{ x: 4, y: PADDLE_ROW.A, kind: 'freeze', from: 'A' }]);
  });

  it('el escudo se activa sobre uno mismo', () => {
    const s = emptyState();
    s.inv.B = ['shield'];
    firePower(s, 'B', T);
    expect(s.shots).toEqual([]);
    expect(s.fx.B.shield).toBe(T + EFFECT_TICKS.shield);
  });
});

describe('poderes: proyectiles', () => {
  it('avanzan 2 celdas por tick hacia el rival', () => {
    const s = emptyState();
    s.shots = [
      { x: 3, y: 20, kind: 'slow', from: 'A' },
      { x: 3, y: 0, kind: 'slow', from: 'B' },
    ];
    moveShots(s, T);
    expect(s.shots.map((p) => p.y)).toEqual([18, 2]);
  });

  it('al llegar a la fila rival impacta si la plataforma lo cubre', () => {
    const s = emptyState();
    s.paddles.B = 3;
    s.shots = [{ x: 4, y: 1, kind: 'freeze', from: 'A' }]; // se pasaría de la fila 0: se ajusta
    moveShots(s, T);
    expect(s.shots).toEqual([]);
    expect(s.fx.B.freeze).toBe(T + EFFECT_TICKS.freeze);
  });

  it('se esquiva si la plataforma no está', () => {
    const s = emptyState();
    s.paddles.A = 12;
    s.shots = [{ x: 4, y: 19, kind: 'direct', from: 'B' }];
    moveShots(s, T);
    expect(s.shots).toEqual([]);
    expect(s.lives.A).toBe(START_LIFE);
  });

  it('encoger ayuda a esquivar', () => {
    const s = emptyState();
    s.paddles.A = 5;
    s.fx.A.shrink = T + 10;
    s.shots = [{ x: 6, y: 19, kind: 'direct', from: 'B' }];
    moveShots(s, T);
    expect(s.lives.A).toBe(START_LIFE);
  });
});

describe('poderes: impactos', () => {
  it('disparo directo quita vida (sin bajar de 0)', () => {
    const s = emptyState();
    applyImpact(s, 'A', 'direct', T);
    expect(s.lives.A).toBe(START_LIFE - DIRECT_DAMAGE);
    s.lives.A = 5;
    applyImpact(s, 'A', 'direct', T);
    expect(s.lives.A).toBe(0);
  });

  it.each(['freeze', 'slow', 'invert', 'shrink'])('%s guarda su tick de fin', (kind) => {
    const s = emptyState();
    applyImpact(s, 'B', kind, T);
    expect(s.fx.B[kind]).toBe(T + EFFECT_TICKS[kind]);
  });

  it('el mismo efecto otra vez reinicia la duración, no la suma', () => {
    const s = emptyState();
    applyImpact(s, 'B', 'slow', T);
    applyImpact(s, 'B', 'slow', T + 10);
    expect(s.fx.B.slow).toBe(T + 10 + EFFECT_TICKS.slow);
  });

  it('el escudo bloquea un impacto y se gasta', () => {
    const s = emptyState();
    s.fx.A.shield = T + 50;
    applyImpact(s, 'A', 'direct', T);
    expect(s.lives.A).toBe(START_LIFE);
    expect(s.fx.A.shield).toBe(0);
    applyImpact(s, 'A', 'direct', T);
    expect(s.lives.A).toBe(START_LIFE - DIRECT_DAMAGE);
  });

  it('un escudo caducado no protege', () => {
    const s = emptyState();
    s.fx.A.shield = T;
    applyImpact(s, 'A', 'freeze', T);
    expect(s.fx.A.freeze).toBe(T + EFFECT_TICKS.freeze);
  });
});
