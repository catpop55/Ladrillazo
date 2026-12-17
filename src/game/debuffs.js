// Debuffs: al romper ladrillos, caen en el campo RIVAL. Si tocan su plataforma, le afectan;
// si los esquiva, se pierden. Todas las funciones modifican el estado que reciben,
// que ya es una copia (step() clona el estado antes de llamarlas).

import {
  DEBUFF_WEIGHTS,
  PADDLE_ROW,
  DROP_SPEED,
  EFFECT_TICKS,
  DEBUFF_DAMAGE,
  REBUILD_BRICKS,
  BRICK_HP_BY_ROW,
  COLS,
} from './constants.js';
import { pickWeighted } from './rng.js';
import { covers, paddleHalf } from './paddle.js';
import { idx } from './board.js';
import { other } from './state.js';

/**
 * `from` acaba de romper un ladrillo en (x, y): cae un debuff en el campo rival
 * desde esa misma posición.
 */
export function sendDebuff(state, from, x, y, rng) {
  state.drops.push({ x, y, kind: pickWeighted(rng, DEBUFF_WEIGHTS), to: other(from) });
}

/** Mueve los debuffs que caen; al llegar a la fila de la plataforma, impactan o se pierden. */
export function moveDrops(state, tick, changes, rng) {
  const remaining = [];
  for (const drop of state.drops) {
    const y = Math.min(drop.y + DROP_SPEED, PADDLE_ROW);
    if (y < PADDLE_ROW) {
      remaining.push({ ...drop, y });
      continue;
    }
    const half = paddleHalf(state.fx[drop.to], tick);
    if (covers(state.paddles[drop.to], half, drop.x)) {
      applyDebuff(state, drop.to, drop.kind, tick, changes, rng);
    }
  }
  state.drops = remaining;
}

/** Aplica un debuff al jugador alcanzado. */
export function applyDebuff(state, target, kind, tick, changes, rng) {
  if (kind === 'damage') {
    state.lives[target] = Math.max(0, state.lives[target] - DEBUFF_DAMAGE);
  } else if (kind === 'rebuild') {
    rebuildBricks(state, target, changes, rng);
  } else {
    // El mismo efecto otra vez reinicia la duración (no se acumula).
    state.fx[target][kind] = tick + EFFECT_TICKS[kind];
  }
}

/**
 * "Reconstruir": hasta REBUILD_BRICKS celdas vacías de la zona de ladrillos
 * vuelven a tener un ladrillo de 1 golpe (nunca donde está la bola).
 * Es una modificación parcial de la matriz: solo cambian esas celdas.
 */
export function rebuildBricks(state, player, changes, rng) {
  const ball = state.balls[player];
  const empty = [];
  for (const row of Object.keys(BRICK_HP_BY_ROW)) {
    const y = Number(row);
    for (let x = 0; x < COLS; x++) {
      const isBall = ball.x === x && ball.y === y;
      if (state.bricks[idx(player, x, y)] === 0 && !isBall) empty.push(idx(player, x, y));
    }
  }
  for (let n = 0; n < REBUILD_BRICKS && empty.length > 0; n++) {
    const [i] = empty.splice(Math.floor(rng.next() * empty.length), 1);
    state.bricks[i] = 1;
    changes.push([i, 1]);
  }
}
