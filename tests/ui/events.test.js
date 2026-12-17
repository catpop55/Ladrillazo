import { describe, it, expect } from 'vitest';
import { detectEvents } from '../../src/ui/render/events.js';
import { createGame } from '../../src/game/state.js';
import { idx } from '../../src/game/board.js';

const base = () => ({ ...createGame(1), tick: 100 });
const types = (events) => events.map((e) => e.type);

describe('detectEvents', () => {
  it('sin estados o con el mismo estado no hay eventos', () => {
    const s = base();
    expect(detectEvents(null, s)).toEqual([]);
    expect(detectEvents(s, s)).toEqual([]);
  });

  it('ladrillos: golpe y rotura con su posición', () => {
    const a = base();
    a.bricks[idx(2, 9)] = 2;
    a.bricks[idx(3, 9)] = 1;
    const b = structuredClone(a);
    b.bricks[idx(2, 9)] = 1;
    b.bricks[idx(3, 9)] = 0;
    expect(detectEvents(a, b)).toEqual([
      { type: 'hit', x: 2, y: 9, hp: 2 },
      { type: 'break', x: 3, y: 9, hp: 1 },
    ]);
  });

  it('gol (la bola espera saque) frente a daño por disparo', () => {
    const a = base();
    const goal = structuredClone(a);
    goal.lives.A -= 20;
    goal.ball.waitUntil = goal.tick + 10;
    expect(detectEvents(a, goal)).toEqual([{ type: 'goal', player: 'A', lost: 20 }]);
    const hit = structuredClone(a);
    hit.ball.waitUntil = 0;
    hit.lives.B -= 10;
    expect(types(detectEvents(a, hit))).toEqual(['damage']);
  });

  it('recoger poder, escudo, disparo y fin de partida', () => {
    const a = base();
    const b = structuredClone(a);
    b.inv.A = ['slow'];
    b.fx.B.shield = 300;
    b.shots = [{ x: 1, y: 1, kind: 'slow', from: 'A' }];
    b.status = 'finished';
    b.winner = 'A';
    expect(types(detectEvents(a, b))).toEqual(['pickup', 'shield', 'shoot', 'end']);
  });

  it('rebote en plataforma solo cerca de las filas de plataforma y con la bola en juego', () => {
    const a = base();
    a.ball = { x: 5, y: 19, dx: 1, dy: 1, owner: 'B', waitUntil: 0 };
    const b = structuredClone(a);
    b.ball = { ...a.ball, y: 18, dy: -1, owner: 'A' };
    expect(types(detectEvents(a, b))).toEqual(['bounce']);
    const middle = structuredClone(a);
    middle.ball = { ...a.ball, y: 10 };
    const middle2 = structuredClone(middle);
    middle2.ball.dy = -1;
    expect(detectEvents(middle, middle2)).toEqual([]);
  });
});
