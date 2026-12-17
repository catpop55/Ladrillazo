import { describe, it, expect } from 'vitest';
import { detectEvents } from '../../src/ui/render/events.js';
import { createGame } from '../../src/game/state.js';
import { idx } from '../../src/game/board.js';
import { PADDLE_ROW, DEBUFF_EVERY } from '../../src/game/constants.js';

const base = () => {
  const s = { ...createGame(1), tick: 100 };
  s.balls.A.waitUntil = 0;
  s.balls.B.waitUntil = 0;
  return s;
};
const types = (events) => events.map((e) => e.type);

describe('detectEvents', () => {
  it('sin estados o con el mismo estado no hay eventos', () => {
    const s = base();
    expect(detectEvents(null, s)).toEqual([]);
    expect(detectEvents(s, s)).toEqual([]);
  });

  it('ladrillos: golpe, rotura y reconstrucción, con su campo y posición', () => {
    const a = base();
    const b = structuredClone(a);
    a.bricks[idx('A', 2, 3)] = 2;
    a.bricks[idx('B', 3, 3)] = 1;
    a.bricks[idx('B', 4, 3)] = 0;
    b.bricks[idx('A', 2, 3)] = 1;
    b.bricks[idx('B', 3, 3)] = 0;
    b.bricks[idx('B', 4, 3)] = 1;
    expect(detectEvents(a, b)).toEqual([
      { type: 'hit', player: 'A', x: 2, y: 3, hp: 2 },
      { type: 'break', player: 'B', x: 3, y: 3, hp: 1 },
      { type: 'rebuild', player: 'B', x: 4, y: 3, hp: 1 },
    ]);
  });

  it('pierde vida: bola perdida (espera saque) o daño de un debuff', () => {
    const a = base();
    const lost = structuredClone(a);
    lost.lives.A = 90;
    lost.balls.A.waitUntil = lost.tick + 10;
    expect(detectEvents(a, lost)).toEqual([{ type: 'lost', player: 'A', lost: 10 }]);
    const hit = structuredClone(a);
    hit.lives.B = 90;
    expect(detectEvents(a, hit)).toEqual([{ type: 'damage', player: 'B', lost: 10 }]);
  });

  it('debuff aplicado, debuff enviado y fin de partida', () => {
    const a = base();
    a.broken.A = DEBUFF_EVERY - 1;
    const b = structuredClone(a);
    b.fx.B.slow = 200;
    b.broken.A = DEBUFF_EVERY;
    b.status = 'finished';
    b.winner = 'A';
    expect(detectEvents(a, b)).toEqual([
      { type: 'send', player: 'A' },
      { type: 'debuff', player: 'B', kind: 'slow' },
      { type: 'end', winner: 'A' },
    ]);
    // Romper un ladrillo que no es múltiplo de DEBUFF_EVERY no envía nada.
    const c = structuredClone(b);
    c.broken.A += 1;
    expect(types(detectEvents(b, c))).toEqual([]);
  });

  it('rebote en la plataforma solo cerca de ella y con la bola en juego', () => {
    const a = base();
    a.balls.A = { x: 5, y: PADDLE_ROW - 1, dx: 1, dy: 1, waitUntil: 0 };
    const b = structuredClone(a);
    b.balls.A = { ...a.balls.A, y: PADDLE_ROW - 2, dy: -1 };
    expect(types(detectEvents(a, b))).toEqual(['bounce']);
    // Lejos de la plataforma (rebote en un ladrillo): no
    const far = structuredClone(a);
    far.balls.A.y = 5;
    const far2 = structuredClone(far);
    far2.balls.A.dy = -1;
    expect(types(detectEvents(far, far2))).toEqual([]);
    // Bola esperando saque: no
    const wait = structuredClone(b);
    wait.balls.A.waitUntil = 500;
    expect(types(detectEvents(a, wait))).toEqual([]);
  });
});
